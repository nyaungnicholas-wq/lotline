import { NextResponse, type NextRequest } from "next/server";

/**
 * Edge rate-limiting (Next 16 "proxy", formerly middleware) for the
 * "expensive" surfaces:
 *   - /api/places       (proxies the paid Google Places quota)
 *   - /property/:path*  (a real address triggers billed RentCast calls)
 *   - /listings         (each novel ?city=/?state= metro costs one billed
 *                        RentCast call — 400s/404s are billed too)
 *   - /api/listings     (Sentinel feed — same RentCast-backed surface as
 *                        /listings, JSON shape)
 *
 * Two layers so a single spoofed-IP flood still hits a ceiling:
 *   1. a per-IP sliding window, and
 *   2. a GLOBAL sliding-window backstop across all IPs.
 *
 * In-memory + per-instance (fine for a single / internal deployment). For a
 * horizontally-scaled public deployment, back these counters with Redis/Upstash.
 * The RentCast monthly cap is the real $$ protection; this prevents nuisance
 * denial-of-service that burns the free lookups / Google quota.
 */

const WINDOW_MS = 60_000;
const PER_IP_MAX = Number(process.env.RATE_LIMIT_PER_IP ?? "45"); // req/min/IP
const GLOBAL_MAX = Number(process.env.RATE_LIMIT_GLOBAL ?? "200"); // req/min total

const perIp = new Map<string, number[]>();
let globalHits: number[] = [];

function clientIp(req: NextRequest): string {
  // Prefer the proxy-set x-real-ip; fall back to the rightmost XFF entry.
  return (
    req.headers.get("x-real-ip") ||
    req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    "local"
  );
}

const limited = () =>
  NextResponse.json(
    { error: "rate_limited" },
    { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "60" } },
  );

export function proxy(req: NextRequest) {
  const now = Date.now();

  // Global backstop first (independent of IP trust).
  globalHits = globalHits.filter((t) => now - t < WINDOW_MS);
  if (globalHits.length + 1 > GLOBAL_MAX) return limited();
  globalHits.push(now);

  // Per-IP window.
  const ip = clientIp(req);
  const recent = (perIp.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length + 1 > PER_IP_MAX) return limited();
  recent.push(now);
  perIp.set(ip, recent);

  // Opportunistic cleanup so the map can't grow unbounded.
  if (perIp.size > 5000) {
    for (const [k, v] of perIp) if (v.every((t) => now - t >= WINDOW_MS)) perIp.delete(k);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/api/places",
    "/api/listings",
    "/api/sentinel/notify",
    "/api/concierge",
    "/api/inspector",
    "/api/counsel",
    "/api/studio",
    "/api/enrichment",
    "/api/portal/:path*",
    "/property/:path*",
    "/listings",
  ],
};
