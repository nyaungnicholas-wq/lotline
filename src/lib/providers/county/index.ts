import "server-only";
import { promises as fs } from "fs";
import path from "path";
import type { CountyRecord } from "./types";
import { isLaCountyCity, lookupLA } from "./la";
import { lookupSF } from "./sf";
import { isRiversideCity, lookupRiverside } from "./riverside";
import { scraperEnabled } from "./scrape-runtime";

export type { CountyRecord } from "./types";

/**
 * County-records router + persistent cache (DATA_STRATEGY.md §3 — official
 * government data). Routes an address to the right county adapter:
 *
 *   - CA / LA-county metro cities → LA County Assessor portal API (la.ts)
 *   - CA / San Francisco          → DataSF Socrata assessment roll (sf.ts)
 *   - everything else             → null (no county adapter yet — honest miss)
 *
 * Results persist in .county-records-cache.json (gitignored) for 7 days —
 * assessment rolls change yearly, and caching keeps us polite to the county
 * backends. Misses/failures cache for 1 day so a transient outage doesn't
 * refetch on every view but recovers quickly. Same serialized write lock as
 * the other JSON stores.
 */

const CACHE_FILE = path.join(process.cwd(), ".county-records-cache.json");
const TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days for real records
const NULL_TTL_MS = 24 * 60 * 60 * 1000; // 1 day for cached misses/failures

interface CacheStore {
  entries: Record<string, { at: string; data: CountyRecord | null }>;
}

async function readStore(): Promise<CacheStore> {
  let raw: string;
  try {
    raw = await fs.readFile(CACHE_FILE, "utf8");
  } catch {
    return { entries: {} };
  }
  try {
    const s = JSON.parse(raw) as CacheStore;
    if (!s || typeof s.entries !== "object" || s.entries === null) throw new Error("bad shape");
    return s;
  } catch {
    console.error("[county] cache unreadable — starting empty (file preserved).");
    return { entries: {} };
  }
}

async function writeStore(s: CacheStore): Promise<void> {
  await fs.writeFile(CACHE_FILE, JSON.stringify(s, null, 2), "utf8");
}

// Serialize read-modify-write so concurrent page renders can't clobber.
let chain: Promise<unknown> = Promise.resolve();
function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function cacheGet(key: string): Promise<{ hit: boolean; data: CountyRecord | null }> {
  try {
    const s = await readStore();
    const entry = s.entries[key];
    if (!entry) return { hit: false, data: null };
    const age = Date.now() - new Date(entry.at).getTime();
    const ttl = entry.data === null ? NULL_TTL_MS : TTL_MS;
    if (!Number.isFinite(age) || age < 0 || age > ttl) return { hit: false, data: null };
    return { hit: true, data: entry.data };
  } catch {
    return { hit: false, data: null };
  }
}

async function cacheSet(key: string, data: CountyRecord | null): Promise<void> {
  await withLock(async () => {
    const s = await readStore();
    s.entries[key] = { at: new Date().toISOString(), data };
    await writeStore(s);
  }).catch(() => undefined); // a cache write failure must never break enrichment
}

/** Normalized address cache key: "county:555 w 5th st|los angeles|ca". */
function cacheKey(a: { line1: string; city: string; state: string }): string {
  const part = (s: string) =>
    s.trim().toLowerCase().replace(/[.,#]/g, "").replace(/\s+/g, " ");
  return `county:${part(a.line1)}|${part(a.city)}|${part(a.state)}`;
}

/**
 * Official county-records lookup for an address. Every adapter call is
 * individually guarded — this returns a CountyRecord or null, never throws.
 */
export async function lookupCountyRecord(address: {
  line1: string;
  city: string;
  state: string;
}): Promise<CountyRecord | null> {
  if (!address.line1?.trim() || !address.city?.trim()) return null;
  if (address.state?.trim().toUpperCase() !== "CA") return null;

  const isSf = address.city.trim().toLowerCase() === "san francisco";
  const isLa = isLaCountyCity(address.city);
  // Riverside is scrape-only, so it's a candidate ONLY when the scraper is on.
  const isRiverside = scraperEnabled() && isRiversideCity(address.city);
  if (!isSf && !isLa && !isRiverside) return null;

  const key = cacheKey(address);
  const cached = await cacheGet(key);
  if (cached.hit) return cached.data;

  let record: CountyRecord | null = null;
  try {
    if (isSf) record = await lookupSF(address);
    else if (isLa) record = await lookupLA(address);
    else record = await lookupRiverside(address); // Playwright browser scrape
  } catch {
    record = null;
  }

  await cacheSet(key, record);
  return record;
}
