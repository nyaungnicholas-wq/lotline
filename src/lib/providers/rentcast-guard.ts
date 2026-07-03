import "server-only";
import * as kv from "../kv";

/**
 * RentCast usage guard. The free tier allows ~50 requests/month, so this:
 *   1. Counts every live RentCast call in a PERSISTENT monthly counter.
 *   2. HARD-STOPS at RENTCAST_MONTHLY_CAP (default 49) — once reached it throws
 *      RentCastCapError and never calls RentCast again until the month rolls over.
 *   3. Caches identical requests in-process so repeat views cost ZERO calls.
 *
 * The counter lives in the swappable KV store (src/lib/kv.ts): Upstash Redis
 * when UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN are set (a real shared
 * budget on serverless — atomic across instances, no per-cold-start reset), else
 * a local JSON file (durable across restarts for a single instance). With no
 * Upstash env, behavior is identical to the previous per-file counter.
 */

const BASE = "https://api.rentcast.io/v1";
const CAP = Math.max(0, Number(process.env.RENTCAST_MONTHLY_CAP ?? "49"));

export class RentCastCapError extends Error {
  constructor(
    public readonly used: number,
    public readonly cap: number,
  ) {
    super(`RentCast monthly cap reached (${used}/${cap}). No further calls this month.`);
    this.name = "RentCastCapError";
  }
}

/** RentCast returned 404 — no record for this address/endpoint. */
export class RentCastNotFound extends Error {
  constructor(pathname: string) {
    super(`RentCast ${pathname} -> no data (404)`);
    this.name = "RentCastNotFound";
  }
}

function currentMonth(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

// The counter key is scoped to the month, so a new month is automatically a
// fresh budget: the key doesn't exist yet, so it reads as 0. No rollover logic.
function usageKey(): string {
  return `rentcast:usage:${currentMonth()}`;
}

/**
 * Current used count for this month, clamped to >= 0. On a KV read error we
 * fail SAFE (treat as AT CAP) so a flaky store can never silently grant fresh
 * spend budget — same protection the old unreadable-file branch gave.
 */
async function readUsedCount(): Promise<number> {
  try {
    const raw = await kv.get(usageKey());
    return Math.max(0, Number(raw ?? "0") || 0);
  } catch (err) {
    console.error(
      "[rentcast-guard] usage store unreadable — treating as AT CAP to protect your budget.",
      err,
    );
    return CAP;
  }
}

export async function getRentcastUsage(): Promise<{
  used: number;
  cap: number;
  remaining: number;
  month: string;
  atCap: boolean;
}> {
  const used = await readUsedCount();
  return {
    used,
    cap: CAP,
    remaining: Math.max(0, CAP - used),
    month: currentMonth(),
    atCap: used >= CAP,
  };
}

type CacheEntry = { ok: true; data: unknown } | { ok: false; error: string };
const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();

/**
 * Atomically reserve a budget slot BEFORE the call; throws if at cap.
 *
 * We increment first, then check the returned value: kv.incrBy is atomic
 * (across instances on Upstash, serialized within the instance on the file
 * backend), so two concurrent reservations get distinct counts and the cap can
 * never overshoot. If the increment pushed us past the cap, we immediately
 * refund it and throw — so an at-cap request costs no budget.
 */
async function reserveSlot(): Promise<void> {
  let reserved: number;
  try {
    reserved = await kv.incrBy(usageKey(), 1);
  } catch (err) {
    // Store write failed — fail safe: do NOT let the call through uncounted.
    console.error("[rentcast-guard] usage store write failed — refusing the call to protect your budget.", err);
    throw new RentCastCapError(CAP, CAP);
  }
  if (reserved > CAP) {
    await refundSlot();
    throw new RentCastCapError(reserved - 1, CAP);
  }
}

/** Give a reserved slot back (non-billed responses / network errors). */
async function refundSlot(): Promise<void> {
  try {
    await kv.incrBy(usageKey(), -1);
  } catch (err) {
    console.error("[rentcast-guard] failed to refund a usage slot:", err);
  }
}

/**
 * Cap-guarded RentCast GET. Reserves a budget slot BEFORE the request (no
 * overshoot), refunds it on any non-billed response, caches successes + 404s,
 * and de-duplicates concurrent identical requests (e.g. generateMetadata + the
 * page) so a cold property view costs 3 calls, not 6.
 */
export async function rentcastGet<T>(
  pathname: string,
  params: Record<string, string>,
  opts?: {
    /**
     * Skip the process-lifetime memo cache for this read. For callers with
     * their OWN TTL'd cache (the 24h listings store): without this, a server
     * process alive past the TTL would "refresh" from this never-expiring memo
     * and re-stamp day-old data as fresh. Billing is unaffected — every real
     * request still passes reserveSlot, and in-flight dedupe still applies.
     */
    fresh?: boolean;
  },
): Promise<T> {
  // Encode manually: URLSearchParams encodes spaces as "+", which RentCast
  // rejects (400). RentCast expects %20, which encodeURIComponent produces.
  const qs = Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");
  const url = `${BASE}${pathname}?${qs}`;

  const hit = opts?.fresh ? undefined : cache.get(url);
  if (hit) {
    if (hit.ok) return hit.data as T;
    throw new RentCastNotFound(pathname); // cached definitive "no data"
  }

  // Share a single in-flight request between concurrent identical callers.
  const existing = inflight.get(url) as Promise<T> | undefined;
  if (existing) return existing;

  const promise = doRentcastGet<T>(url, pathname);
  inflight.set(url, promise);
  try {
    return await promise;
  } finally {
    inflight.delete(url);
  }
}

async function doRentcastGet<T>(url: string, pathname: string): Promise<T> {
  // Reserve the slot up front — concurrent calls for OTHER addresses serialize
  // through the lock and see the reserved count, so the cap can never overshoot.
  await reserveSlot(); // throws RentCastCapError at the cap

  const key = process.env.RENTCAST_API_KEY ?? "";
  let res: Response;
  try {
    res = await fetch(url, { headers: { "X-Api-Key": key }, cache: "no-store" });
  } catch (e) {
    await refundSlot(); // network error — request never reached RentCast, not billed
    throw e;
  }

  // RentCast BILLS PER REQUEST — including 400 rate-limit responses. So we keep
  // the reservation for any request RentCast actually processed. We only refund
  // a clear auth rejection (401/403), which RentCast does not bill.
  if (res.status === 401 || res.status === 403) {
    await refundSlot();
  }

  if (res.status === 404) {
    cache.set(url, { ok: false, error: "NOTFOUND" });
    throw new RentCastNotFound(pathname);
  }
  if (!res.ok) {
    // Transient (rate limit / hiccup) — surface to the caller, do NOT cache.
    throw new Error(`RentCast ${pathname} -> HTTP ${res.status}`);
  }

  const data = (await res.json()) as T;
  cache.set(url, { ok: true, data });
  return data;
}
