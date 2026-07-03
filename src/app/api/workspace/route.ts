import { NextResponse } from "next/server";
import { auth } from "@/auth";
import * as kv from "@/lib/kv";

/**
 * /api/workspace — cross-device workspace SYNC for signed-in users.
 *
 * localStorage stays the offline source of truth; THIS route is the sync layer
 * layered on top. When a user is signed in we mirror their workspace blob (saved
 * homes, saved searches, Concierge prefs, brand, Concierge memory, Sentinel
 * state) into the kv store under `workspace:${session.user.id}` so it follows
 * them across devices/browsers once they log in.
 *
 * HONESTY: a Google account has one stable id across devices, so it genuinely
 * syncs. A GUEST id is random per login (see src/auth.ts guestId), so guest sync
 * only works within that one guest session — real cross-device sync needs Google
 * login. We do NOT pretend guests sync across devices.
 *
 * GET  → { workspace: <parsed JSON|null>, signedIn: boolean }. No session is a
 *        normal state, not an error: returns { workspace:null, signedIn:false }.
 * PUT  → requires a session (401 otherwise). Body is the workspace blob (a JSON
 *        object). We cap the raw JSON size to bound abuse and store it verbatim.
 *
 * Per-IP rate limited (same pattern as the other routes, e.g. api/enrichment).
 * This handler NEVER throws — every branch resolves to a JSON body.
 */

const WINDOW_MS = 60_000;
const MAX_REQ_PER_WINDOW = 60; // read/write of one's own workspace — generous but bounded
const hits = new Map<string, number[]>();

function isRateLimited(ip: string, now: number): boolean {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) {
    for (const [k, times] of hits) if (times.every((t) => now - t >= WINDOW_MS)) hits.delete(k);
  }
  return recent.length > MAX_REQ_PER_WINDOW;
}

function clientIp(request: Request): string {
  return (
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    "local"
  );
}

// Cap the stored blob so a signed-in user can't dump unbounded data into the KV
// store. 200KB of JSON comfortably holds every workspace key; beyond that is abuse.
const MAX_BYTES = 200 * 1024;

export async function GET(request: Request) {
  if (isRateLimited(clientIp(request), Date.now())) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  let userId: string | undefined;
  try {
    const session = await auth();
    userId = session?.user?.id;
  } catch (e) {
    console.error("[workspace] auth() failed on GET:", e);
  }
  if (!userId) {
    return NextResponse.json(
      { workspace: null, signedIn: false },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  let workspace: unknown = null;
  try {
    const raw = await kv.get(`workspace:${userId}`);
    if (raw) workspace = JSON.parse(raw);
  } catch (e) {
    // A corrupt/unreadable stored blob reads as "no server copy" — the client
    // keeps its localStorage. Never throw from the sync path.
    console.error("[workspace] read/parse failed:", e);
    workspace = null;
  }

  return NextResponse.json(
    { workspace, signedIn: true },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function PUT(request: Request) {
  if (isRateLimited(clientIp(request), Date.now())) {
    return NextResponse.json({ ok: false, error: "rate_limited" }, { status: 429 });
  }

  let userId: string | undefined;
  try {
    const session = await auth();
    userId = session?.user?.id;
  } catch (e) {
    console.error("[workspace] auth() failed on PUT:", e);
  }
  if (!userId) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  }

  // Must be a plain JSON object (the workspace blob), not an array or scalar.
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  }

  // Re-serialize ourselves so what we size-check is exactly what we store.
  let serialized: string;
  try {
    serialized = JSON.stringify(body);
  } catch {
    return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  }
  if (Buffer.byteLength(serialized, "utf8") > MAX_BYTES) {
    return NextResponse.json({ ok: false, error: "too_large" }, { status: 413 });
  }

  try {
    await kv.set(`workspace:${userId}`, serialized);
  } catch (e) {
    console.error("[workspace] write failed:", e);
    return NextResponse.json({ ok: false, error: "write_failed" }, { status: 502 });
  }

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
