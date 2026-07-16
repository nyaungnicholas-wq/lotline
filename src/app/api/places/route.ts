import { NextResponse } from "next/server";
import { autocomplete } from "@/lib/providers/places";
import { createRateLimiter, clientIp } from "@/lib/rate-limit";

/**
 * Address autocomplete proxy. Keeps any Google Places key on the server.
 * GET /api/places?q=...
 *
 * Hardened with input length/content validation and a lightweight in-memory,
 * per-IP sliding-window rate limit so the (paid) upstream Places quota can't be
 * drained. The in-memory store is per-instance — fine for this app; swap for a
 * shared store (Redis/Upstash) if you run many instances. A global backstop
 * limiter also runs in src/middleware.ts.
 */
const MAX_Q = 200;
const WINDOW_MS = 60_000;
const MAX_REQ_PER_WINDOW = 40;
const isRateLimited = createRateLimiter({ windowMs: WINDOW_MS, max: MAX_REQ_PER_WINDOW });

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  // Strip control/non-printable chars, cap length, and trim.
  const q = (searchParams.get("q") ?? "").replace(/[\u0000-\u001f\u007f]/g, "").slice(0, MAX_Q).trim();

  // Empty/garbage query returns immediately WITHOUT spending a rate-limit slot,
  // so it can't be weaponized to exhaust a victim IP's budget.
  if (!q) {
    return NextResponse.json(
      { suggestions: [], source: process.env.GOOGLE_PLACES_API_KEY ? "google" : "demo" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  if (isRateLimited(clientIp(request), Date.now())) {
    return NextResponse.json(
      { suggestions: [], source: "demo", error: "rate_limited" },
      { status: 429, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { suggestions, source } = await autocomplete(q);
  return NextResponse.json(
    { suggestions, source },
    { headers: { "Cache-Control": "no-store" } },
  );
}
