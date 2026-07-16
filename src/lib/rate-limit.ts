/**
 * Shared per-IP sliding-window rate limiter + client-IP extraction for API
 * routes. Extracted from the ~14 identical inline copies so the semantics live
 * (and are pinned by tests) in exactly one place:
 *
 *   - at most `max` requests per `windowMs` per IP; request max+1 is rejected;
 *   - blocked requests still record their timestamp, so hammering while
 *     blocked EXTENDS the block (deliberately punitive toward floods);
 *   - the per-IP map is garbage-collected opportunistically once it passes
 *     MAX_TRACKED_IPS keys, evicting only fully-expired entries.
 *
 * clientIp() trusts only proxy-set headers: x-real-ip first, then the
 * RIGHTMOST x-forwarded-for entry (appended by the trusted edge). Leftmost
 * XFF entries are client-supplied and spoofable — never limit on them.
 */

const MAX_TRACKED_IPS = 5000;

export function createRateLimiter({
  windowMs,
  max,
}: {
  windowMs: number;
  max: number;
}): (ip: string, now: number) => boolean {
  const hits = new Map<string, number[]>();
  return function isRateLimited(ip: string, now: number): boolean {
    const recent = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
    recent.push(now);
    hits.set(ip, recent);
    if (hits.size > MAX_TRACKED_IPS) {
      for (const [k, times] of hits) {
        if (times.every((t) => now - t >= windowMs)) hits.delete(k);
      }
    }
    return recent.length > max;
  };
}

/** Client IP for rate limiting: x-real-ip, else the rightmost XFF hop, else "local". */
export function clientIp(request: Request): string {
  return (
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    "local"
  );
}
