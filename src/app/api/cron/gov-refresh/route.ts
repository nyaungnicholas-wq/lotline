import { NextResponse } from "next/server";
import { govLiveRecordByAddress, cookLatestCertifiedYear } from "@/lib/providers/gov-live";
import { getGovWatchlist } from "@/lib/providers/gov-watch";
import * as kv from "@/lib/kv";

/**
 * GET /api/cron/gov-refresh — the daily "keep the gov records fresh" job
 * (registered in vercel.json, 0 8 * * * UTC).
 *
 * What it does, politely:
 *   1. Re-fetches the cached county record for every address on the kv watch
 *      list (addresses users actually looked up) — SEQUENTIALLY, small batch,
 *      with a delay between requests, under an overall time budget. Free
 *      county portals get a trickle, never a burst.
 *   2. One cheap freshness probe: the latest Cook County tax year with a
 *      certified assessed total (a single indexed Socrata row), stored in kv
 *      so the app can tell when the county publishes a new roll.
 *
 * No-op-safe: an empty watch list refreshes nothing and returns ok.
 *
 * Auth: requires `Authorization: Bearer ${CRON_SECRET}`. Vercel Cron sends
 * that header automatically once the CRON_SECRET env var is set. Without a
 * configured secret the route fails CLOSED (401) — it never runs open.
 */

const MAX_PER_RUN = 15; // small daily batch — politeness over completeness
const TIME_BUDGET_MS = 45_000; // stay well inside the 60s function budget
const DELAY_MS = 250; // pause between county requests

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const started = Date.now();
  const watchlist = await getGovWatchlist();
  const batch = watchlist.slice(0, MAX_PER_RUN);

  let refreshed = 0;
  let misses = 0;
  let skipped = 0;
  for (const [i, address] of batch.entries()) {
    if (Date.now() - started > TIME_BUDGET_MS) {
      skipped = batch.length - i;
      console.log(`[gov-refresh] time budget hit — skipping ${skipped} remaining`);
      break;
    }
    // refresh:true bypasses the cache read and re-fills it; never throws.
    const record = await govLiveRecordByAddress(address, { refresh: true });
    if (record) refreshed += 1;
    else misses += 1;
    console.log(`[gov-refresh] ${address} → ${record ? `ok (${record.source})` : "no record"}`);
    if (i < batch.length - 1) await sleep(DELAY_MS);
  }

  // Cheap county-roll freshness probe (one indexed row; null on any failure).
  const cookYear = await cookLatestCertifiedYear();
  try {
    if (cookYear) await kv.set("lotline:gov:cook-latest-certified-year", cookYear);
    await kv.set("lotline:gov:last-refresh", new Date().toISOString());
  } catch {
    // kv bookkeeping is best-effort — the refresh work above already happened.
  }

  const summary = {
    ok: true as const,
    watchlist: watchlist.length,
    attempted: batch.length - skipped,
    refreshed,
    misses,
    skipped,
    cookLatestCertifiedYear: cookYear,
    tookMs: Date.now() - started,
  };
  console.log(`[gov-refresh] done: ${JSON.stringify(summary)}`);
  return NextResponse.json(summary, { headers: { "Cache-Control": "no-store" } });
}
