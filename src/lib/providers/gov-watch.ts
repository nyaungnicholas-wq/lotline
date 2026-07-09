import "server-only";
import * as kv from "@/lib/kv";

/**
 * Server-side watch list of addresses whose live gov records should be
 * refreshed by the daily cron (/api/cron/gov-refresh).
 *
 * Saved properties live in localStorage only (no accounts, no server copy),
 * so the server can't read them — instead, every successful /api/gov-record
 * lookup enrolls its address here. The cron then re-pulls those records once
 * a day so a returning user sees fresh county data instead of a week-old
 * cache entry.
 *
 * Stored as one JSON array in the kv store (Upstash in prod, local file in
 * dev), FIFO-capped so it can't grow unbounded. Everything is best-effort and
 * non-throwing: a kv failure must never break a lookup or the cron.
 */

const KEY = "lotline:gov-watchlist";
const MAX_ENTRIES = 50;

function normalize(address: string): string {
  return address.replace(/\s+/g, " ").trim().toUpperCase().slice(0, 200);
}

/** Read the watch list (oldest first). Never throws; [] on any failure. */
export async function getGovWatchlist(): Promise<string[]> {
  try {
    const raw = await kv.get(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
      .slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

/** Enroll an address (deduped, FIFO-capped). Best-effort; never throws. */
export async function addGovWatch(address: string): Promise<void> {
  try {
    const norm = normalize(address);
    if (!norm || norm.length < 4) return;
    const list = await getGovWatchlist();
    if (list.includes(norm)) return;
    const next = [...list, norm].slice(-MAX_ENTRIES);
    await kv.set(KEY, JSON.stringify(next));
  } catch {
    // Watch-list enrollment is a nicety — a kv hiccup must not fail the lookup.
  }
}
