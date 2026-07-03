import "server-only";
import { promises as fs } from "fs";
import path from "path";
import type { GeoPoint } from "@/lib/types";

/**
 * Live location & environment enrichment (DATA_STRATEGY.md §4 — legitimate
 * public/government + open data, never commercial scraping). Every source here
 * is FREE and KEYLESS and was verified returning real data:
 *
 *   - USGS EPQS            → ground elevation
 *   - USGS earthquakes     → seismic activity (count + largest, 100km / 1yr)
 *   - Open-Meteo AQ        → current US AQI + PM2.5
 *   - OpenStreetMap Overpass → nearby amenities (grocery, parks, schools,
 *                             restaurants, transit) within walking radius
 *   - FCC block API        → census block / county FIPS
 *   - OSM Nominatim        → neighborhood label
 *
 * All sources run concurrently (Promise.allSettled) and each is individually
 * guarded — one slow/broken source degrades to null, never breaks the bundle.
 * Results persist 12h in .enrichment-cache.json (gitignored) to stay polite to
 * the free endpoints; each field is honestly labeled with its source + as-of.
 */

const CACHE_FILE = path.join(process.cwd(), ".enrichment-cache.json");
const TTL_MS = 12 * 60 * 60 * 1000; // 12h — location facts barely change; polite to free APIs
const UA = "Lotline/1.0 (property research; contact: admin@lotline.local)";

export interface AmenityCounts {
  supermarkets: number;
  parks: number;
  schools: number;
  restaurants: number;
  busStops: number;
}

export interface Enrichment {
  elevationFt?: number;
  seismic?: { quakes1yr: number; largestMag: number | null };
  airQuality?: { usAqi: number | null; pm25: number | null };
  amenities?: AmenityCounts;
  /**
   * Walkability 0–100, COMPUTED (not fetched) from the amenity counts above via
   * a transparent weighted formula — see computeWalkability(). No external API,
   * no Walk Score® data; purely a local proxy from nearby OSM amenities.
   */
  walkability?: number;
  block?: { countyName: string; stateCode: string; fips: string };
  neighborhood?: string;
  fetchedAt: string;
  /** which sources returned data this run (for the honesty footer) */
  sources: string[];
}

/**
 * Transparent walkability proxy, 0–100, derived ONLY from the amenity counts we
 * already fetched from OpenStreetMap (no new request, no proprietary index).
 * Weights reward the things that most reduce car dependence within a short walk:
 * a nearby supermarket matters most, then transit, parks, and dining density.
 * Capped at 100. This is a heuristic, honestly labeled as "computed" in the UI.
 */
export function computeWalkability(a: AmenityCounts): number {
  const raw =
    a.supermarkets * 15 + a.busStops * 3 + a.restaurants * 2 + a.parks * 8;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

/* ── persistent cache ── */

interface CacheStore {
  entries: Record<string, { at: string; data: Enrichment }>;
}

async function readStore(): Promise<CacheStore> {
  try {
    const raw = await fs.readFile(CACHE_FILE, "utf8");
    const s = JSON.parse(raw) as CacheStore;
    if (!s || typeof s.entries !== "object" || s.entries === null) throw new Error("bad");
    return s;
  } catch {
    return { entries: {} };
  }
}

let chain: Promise<unknown> = Promise.resolve();
function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.then(() => undefined, () => undefined);
  return run;
}

async function cacheSet(key: string, data: Enrichment): Promise<void> {
  await withLock(async () => {
    const s = await readStore();
    s.entries[key] = { at: new Date().toISOString(), data };
    await fs.writeFile(CACHE_FILE, JSON.stringify(s), "utf8");
  }).catch(() => undefined);
}

const keyFor = (g: GeoPoint) => `${g.lat.toFixed(4)},${g.lng.toFixed(4)}`;

/* ── individual fetchers (each returns partial or nothing; never throws) ── */

async function getJson<T>(url: string, ms: number, init?: RequestInit): Promise<T | null> {
  try {
    const res = await fetch(url, {
      ...init,
      headers: { "User-Agent": UA, ...(init?.headers ?? {}) },
      signal: AbortSignal.timeout(ms),
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function fetchElevation(g: GeoPoint): Promise<number | undefined> {
  const d = await getJson<{ value?: number | string }>(
    `https://epqs.nationalmap.gov/v1/json?x=${g.lng}&y=${g.lat}&units=Feet&wkid=4326`,
    8000,
  );
  const v = Number(d?.value);
  return Number.isFinite(v) && v !== 0 ? Math.round(v) : undefined;
}

async function fetchSeismic(g: GeoPoint): Promise<Enrichment["seismic"]> {
  const since = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const base = `https://earthquake.usgs.gov/fdsnws/event/1`;
  const params = `latitude=${g.lat}&longitude=${g.lng}&maxradiuskm=100&minmagnitude=3&starttime=${since}`;
  try {
    const countRes = await fetch(`${base}/count?${params}`, {
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": UA },
    });
    if (!countRes.ok) return undefined;
    const quakes1yr = Number(await countRes.text());
    if (!Number.isFinite(quakes1yr)) return undefined;
    let largestMag: number | null = null;
    const feed = await getJson<{ features?: { properties?: { mag?: number } }[] }>(
      `${base}/query?${params}&orderby=magnitude&limit=1&format=geojson`,
      8000,
    );
    const m = feed?.features?.[0]?.properties?.mag;
    if (typeof m === "number") largestMag = Math.round(m * 10) / 10;
    return { quakes1yr, largestMag };
  } catch {
    return undefined;
  }
}

async function fetchAir(g: GeoPoint): Promise<Enrichment["airQuality"]> {
  const d = await getJson<{ current?: { us_aqi?: number; pm2_5?: number } }>(
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${g.lat}&longitude=${g.lng}&current=us_aqi,pm2_5`,
    8000,
  );
  if (!d?.current) return undefined;
  return {
    usAqi: typeof d.current.us_aqi === "number" ? Math.round(d.current.us_aqi) : null,
    pm25: typeof d.current.pm2_5 === "number" ? Math.round(d.current.pm2_5 * 10) / 10 : null,
  };
}

async function fetchAmenities(g: GeoPoint): Promise<AmenityCounts | undefined> {
  const q =
    `[out:json][timeout:18];(` +
    `node[shop=supermarket](around:1200,${g.lat},${g.lng});` +
    `node[leisure=park](around:1200,${g.lat},${g.lng});` +
    `way[leisure=park](around:1200,${g.lat},${g.lng});` +
    `node[amenity=school](around:1500,${g.lat},${g.lng});` +
    `node[amenity=restaurant](around:1000,${g.lat},${g.lng});` +
    `node[highway=bus_stop](around:800,${g.lat},${g.lng});` +
    `);out tags;`;
  const d = await getJson<{ elements?: { tags?: Record<string, string> }[] }>(
    `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(q)}`,
    20000,
  );
  if (!d?.elements) return undefined;
  const c: AmenityCounts = { supermarkets: 0, parks: 0, schools: 0, restaurants: 0, busStops: 0 };
  for (const el of d.elements) {
    const t = el.tags ?? {};
    if (t.shop === "supermarket") c.supermarkets++;
    else if (t.leisure === "park") c.parks++;
    else if (t.amenity === "school") c.schools++;
    else if (t.amenity === "restaurant") c.restaurants++;
    else if (t.highway === "bus_stop") c.busStops++;
  }
  return c;
}

async function fetchBlock(g: GeoPoint): Promise<Enrichment["block"]> {
  const d = await getJson<{
    Block?: { FIPS?: string };
    County?: { name?: string };
    State?: { code?: string };
    status?: string;
  }>(`https://geo.fcc.gov/api/census/block/find?latitude=${g.lat}&longitude=${g.lng}&format=json`, 8000);
  if (d?.status !== "OK" || !d.Block?.FIPS) return undefined;
  return {
    countyName: d.County?.name ?? "",
    stateCode: d.State?.code ?? "",
    fips: d.Block.FIPS,
  };
}

async function fetchNeighborhood(g: GeoPoint): Promise<string | undefined> {
  const d = await getJson<{ address?: Record<string, string> }>(
    `https://nominatim.openstreetmap.org/reverse?lat=${g.lat}&lon=${g.lng}&format=json&zoom=16`,
    8000,
  );
  const a = d?.address ?? {};
  return a.neighbourhood || a.suburb || a.quarter || a.city_district || undefined;
}

/**
 * Fetch the full live enrichment bundle for a property location. Cached 12h.
 * Returns null only when the property has no usable coordinates.
 */
export async function getEnrichment(geo: GeoPoint): Promise<Enrichment | null> {
  if (!geo || (geo.lat === 0 && geo.lng === 0)) return null;
  const key = keyFor(geo);

  const store = await readStore();
  const hit = store.entries[key];
  if (hit && Date.now() - new Date(hit.at).getTime() < TTL_MS) return hit.data;

  const [elevationFt, seismic, airQuality, amenities, block, neighborhood] = await Promise.all([
    fetchElevation(geo),
    fetchSeismic(geo),
    fetchAir(geo),
    fetchAmenities(geo),
    fetchBlock(geo),
    fetchNeighborhood(geo),
  ]);

  // Walkability is COMPUTED locally from the amenities we already have — no new
  // API call, no fabricated data. Only present when amenities actually returned.
  const walkability = amenities ? computeWalkability(amenities) : undefined;

  const sources: string[] = [];
  if (elevationFt !== undefined) sources.push("USGS elevation");
  if (seismic) sources.push("USGS seismic");
  if (airQuality) sources.push("Open-Meteo air quality");
  if (amenities) sources.push("OpenStreetMap amenities");
  if (walkability !== undefined) sources.push("Walkability (computed from OSM amenities)");
  if (block) sources.push("FCC census block");
  if (neighborhood) sources.push("OSM Nominatim");

  const data: Enrichment = {
    elevationFt,
    seismic,
    airQuality,
    amenities,
    walkability,
    block,
    neighborhood,
    fetchedAt: new Date().toISOString(),
    sources,
  };
  if (sources.length > 0) await cacheSet(key, data);
  return data;
}
