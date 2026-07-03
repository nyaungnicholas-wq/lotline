import { NextResponse } from "next/server";
import { autocomplete } from "@/lib/providers/places";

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

  // Prefer x-real-ip (set by the edge/proxy, not client-spoofable). Only fall
  // back to XFF, and use its RIGHTMOST entry (the proxy-appended real client IP).
  const ip =
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    "local";

  if (isRateLimited(ip, Date.now())) {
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
