import { NextResponse } from "next/server";
import {
  liveSaleListings,
  MetroNotAvailableError,
  DEFAULT_METRO,
} from "@/lib/providers/rentcast-listings";
import { RentCastCapError } from "@/lib/providers/rentcast-guard";
import type { Address } from "@/lib/types";

/**
 * Live-listings feed for the in-app Sentinel briefing.
 * GET /api/listings?city=Austin&state=TX
 *
 * BUDGET SAFETY: this endpoint adds NO spend paths of its own. It only calls
 * liveSaleListings, which is cache-first (a cached metro costs ZERO RentCast
 * calls) and already gates novel metros behind shape validation + a small
 * per-day budget. Its errors map to honest responses here:
 *   - RentCastCapError        → { error: "cap" }               503
 *   - MetroNotAvailableError  → { error: "metro_unavailable" } 200 (soft)
 *
 * Hardened with the same input validation as the /listings page (letters-only
 * city ≤40 chars, 2-letter state) and a lightweight in-memory per-IP sliding-
 * window rate limit (same pattern as /api/places). A global backstop limiter
 * also runs in src/proxy.ts.
 */

const CITY_RE = /^[a-zA-Z .'’-]{2,40}$/;
const STATE_RE = /^[A-Za-z]{2}$/;

const WINDOW_MS = 60_000;
const MAX_REQ_PER_WINDOW = 20;
const hits = new Map<string, number[]>();

function isRateLimited(ip: string, now: number): boolean {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) {
    for (const [key, times] of hits) {
      if (times.every((t) => now - t >= WINDOW_MS)) hits.delete(key);
    }
  }
  return recent.length > MAX_REQ_PER_WINDOW;
}

/** Minimal listing shape the Sentinel feed needs — nothing more leaves the server. */
export interface SentinelListing {
  id: string;
  address: Address;
  listPrice: number;
  beds: number;
  baths: number;
  sqft: number;
  pricePerSqft: number;
  daysOnMarket?: number;
  mlsNumber?: string;
}

const noStore = { "Cache-Control": "no-store" } as const;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const city = (searchParams.get("city") ?? "").trim() || DEFAULT_METRO.city;
  const state = (searchParams.get("state") ?? "").trim() || DEFAULT_METRO.state;

  // Shape validation BEFORE anything else — junk never reaches the provider.
  if (!CITY_RE.test(city) || !STATE_RE.test(state)) {
    return NextResponse.json(
      { error: "metro_unavailable", reason: "invalid" },
      { status: 200, headers: noStore },
    );
  }

  // Prefer x-real-ip (proxy-set); fall back to the RIGHTMOST XFF entry.
  const ip =
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    "local";

  if (isRateLimited(ip, Date.now())) {
    return NextResponse.json(
      { error: "rate_limited" },
      { status: 429, headers: { ...noStore, "Retry-After": "60" } },
    );
  }

  try {
    const result = await liveSaleListings(city, state);
    const listings: SentinelListing[] = result.listings.map((p) => ({
      id: p.id,
      address: p.address,
      listPrice: p.listPrice ?? 0,
      beds: p.beds,
      baths: p.baths,
      sqft: p.sqft,
      pricePerSqft: p.pricePerSqft,
      daysOnMarket: p.daysOnMarket,
      mlsNumber: p.mlsNumber || undefined,
    }));
    return NextResponse.json(
      { listings, fetchedAt: result.fetchedAt, stale: result.stale },
      { headers: noStore },
    );
  } catch (e) {
    if (e instanceof RentCastCapError) {
      return NextResponse.json({ error: "cap" }, { status: 503, headers: noStore });
    }
    if (e instanceof MetroNotAvailableError) {
      // Soft failure — the metro simply isn't fetchable right now (invalid
      // shape or the per-day new-metro budget is spent). No API call was made.
      return NextResponse.json(
        { error: "metro_unavailable", reason: e.reason },
        { status: 200, headers: noStore },
      );
    }
    // Transient upstream failure with no cache to fall back on — degrade
    // gracefully; the Sentinel feed shows a soft note instead of crashing.
    console.error("[api/listings] feed error:", e);
    return NextResponse.json({ error: "feed_error" }, { status: 502, headers: noStore });
  }
}
