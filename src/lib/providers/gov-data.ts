import "server-only";
import { promises as fs } from "fs";
import path from "path";

/**
 * Government open-data enrichment (DATA_STRATEGY.md §4 — legitimate public
 * sources, never commercial scraping):
 *
 *  - FEMA NFHL flood zones — free, no key, point-in-polygon query.
 *  - U.S. Census ACS 5-year ZCTA profile — free key required (api.census.gov);
 *    when CENSUS_API_KEY is unset we do not call the API at all.
 *
 * Responses are cached in a local JSON file for 7 days (nulls for 1 day so a
 * transient outage doesn't refetch on every view but recovers quickly). Same
 * serialized write lock as the submissions store.
 */

const CACHE_FILE = path.join(process.cwd(), ".gov-data-cache.json");
const TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days for real data
const NULL_TTL_MS = 24 * 60 * 60 * 1000; // 1 day for cached misses/failures
const FETCH_TIMEOUT_MS = 6000;

export interface FloodZone {
  zone: string;
  subtype?: string;
}

export interface ZctaProfile {
  name: string;
  medianHouseholdIncome: number | null;
  population: number | null;
  medianHomeValue: number | null;
  medianGrossRent: number | null;
}

interface CacheStore {
  entries: Record<string, { at: string; data: unknown }>;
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
    console.error("[gov-data] cache unreadable — starting empty (file preserved).");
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

async function cacheGet(key: string): Promise<{ hit: boolean; data: unknown }> {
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

async function cacheSet(key: string, data: unknown): Promise<void> {
  await withLock(async () => {
    const s = await readStore();
    s.entries[key] = { at: new Date().toISOString(), data };
    await writeStore(s);
  }).catch(() => undefined); // a cache write failure must never break enrichment
}

/**
 * FEMA National Flood Hazard Layer — flood zone at a point.
 * No key needed. Empty features = point not in a mapped zone → null (honest).
 */
export async function femaFloodZone(geo: { lat: number; lng: number }): Promise<FloodZone | null> {
  // (0,0) is our "no geocode" sentinel (e.g. agent-direct submissions) — skip.
  if (geo.lat === 0 && geo.lng === 0) return null;

  const key = `flood:${geo.lat.toFixed(4)},${geo.lng.toFixed(4)}`;
  const cached = await cacheGet(key);
  if (cached.hit) return cached.data as FloodZone | null;

  let result: FloodZone | null = null;
  try {
    const params = new URLSearchParams({
      geometry: `${geo.lng},${geo.lat}`,
      geometryType: "esriGeometryPoint",
      inSR: "4326",
      spatialRel: "esriSpatialRelIntersects",
      outFields: "FLD_ZONE,ZONE_SUBTY",
      returnGeometry: "false",
      f: "json",
    });
    const res = await fetch(
      `https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28/query?${params.toString()}`,
      { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
    );
    if (res.ok) {
      const json = (await res.json()) as {
        features?: Array<{ attributes?: { FLD_ZONE?: string; ZONE_SUBTY?: string } }>;
      };
      const attrs = Array.isArray(json.features) ? json.features[0]?.attributes : undefined;
      if (attrs?.FLD_ZONE && typeof attrs.FLD_ZONE === "string") {
        result = {
          zone: attrs.FLD_ZONE,
          ...(attrs.ZONE_SUBTY && typeof attrs.ZONE_SUBTY === "string"
            ? { subtype: attrs.ZONE_SUBTY }
            : {}),
        };
      }
    }
  } catch {
    result = null;
  }

  await cacheSet(key, result);
  return result;
}

/** ACS sentinel handling: negative values (e.g. -666666666) mean "not available". */
function acsNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

/**
 * U.S. Census ACS 5-year (2023) profile for a ZIP Code Tabulation Area.
 * Requires the free CENSUS_API_KEY — without it the API returns an HTML
 * "Missing Key" page, so we don't call it at all.
 */
export async function censusZctaProfile(zip: string): Promise<ZctaProfile | null> {
  const apiKey = process.env.CENSUS_API_KEY;
  if (!apiKey || !/^\d{5}$/.test(zip)) return null;

  const key = `census:${zip}`;
  const cached = await cacheGet(key);
  if (cached.hit) return cached.data as ZctaProfile | null;

  let result: ZctaProfile | null = null;
  try {
    const url =
      `https://api.census.gov/data/2023/acs/acs5` +
      `?get=NAME,B19013_001E,B01003_001E,B25077_001E,B25064_001E` +
      `&for=zip%20code%20tabulation%20area:${zip}` +
      `&key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (res.ok) {
      // Array-of-arrays: row 0 = header, row 1 = values.
      const rows = (await res.json()) as unknown;
      const data = Array.isArray(rows) && Array.isArray(rows[1]) ? (rows[1] as unknown[]) : null;
      if (data) {
        result = {
          name: typeof data[0] === "string" && data[0] ? data[0] : `ZCTA5 ${zip}`,
          medianHouseholdIncome: acsNumber(data[1]),
          population: acsNumber(data[2]),
          medianHomeValue: acsNumber(data[3]),
          medianGrossRent: acsNumber(data[4]),
        };
      }
    }
  } catch {
    result = null;
  }

  await cacheSet(key, result);
  return result;
}

/**
 * Combined public-data enrichment for a property. Each source is individually
 * guarded — a failure returns null for that source, never throws.
 */
export async function getPublicData(property: {
  geo: { lat: number; lng: number };
  address: { zip: string };
}): Promise<{ flood: FloodZone | null; census: ZctaProfile | null; censusEnabled: boolean }> {
  const [flood, census] = await Promise.all([
    femaFloodZone(property.geo).catch(() => null),
    censusZctaProfile(property.address.zip).catch(() => null),
  ]);
  return { flood, census, censusEnabled: Boolean(process.env.CENSUS_API_KEY) };
}
