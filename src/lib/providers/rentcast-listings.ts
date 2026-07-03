import "server-only";
import { promises as fs } from "fs";
import path from "path";
import type { Property, PropertyType, SaleEvent } from "@/lib/types";
import { rentcastGet, RentCastCapError, RentCastNotFound } from "./rentcast-guard";

/**
 * Live for-sale listings via RentCast /listings/sale (DATA_STRATEGY: RentCast
 * is a licensed MLS aggregator — listings carry NO photos and NO AVM).
 *
 * Budget discipline: one metro page = ONE cap-guarded RentCast call, then a
 * PERSISTENT 24h cache (.rentcast-listings-cache.json) serves every subsequent
 * view for free — across dev restarts. The cache is checked BEFORE rentcastGet,
 * so cached metros cost zero calls.
 */

/* ── RentCast /listings/sale response shape (fields we use; verified live) ── */

interface RcSaleListing {
  id: string;
  formattedAddress: string;
  addressLine1: string;
  addressLine2?: string | null;
  city: string;
  state: string;
  zipCode: string;
  county?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  propertyType?: string;
  bedrooms?: number | null;
  bathrooms?: number | null;
  squareFootage?: number | null;
  lotSize?: number | null;
  yearBuilt?: number | null;
  status?: string;
  price?: number | null;
  listingType?: string | null;
  listedDate?: string | null;
  removedDate?: string | null;
  lastSeenDate?: string | null;
  daysOnMarket?: number | null;
  mlsName?: string | null;
  mlsNumber?: string | number | null;
  listingAgent?: { name?: string; phone?: string; email?: string } | null;
  listingOffice?: { name?: string; phone?: string; email?: string } | null;
  history?: Record<
    string,
    { event?: string; price?: number; listedDate?: string; daysOnMarket?: number }
  > | null;
}

/* ── persistent 24h cache (same store pattern as submissions.ts) ── */

const CACHE_FILE = path.join(process.cwd(), ".rentcast-listings-cache.json");
const TTL_MS = 24 * 60 * 60 * 1000;
/** Cap raw stored listings per metro so the cache file stays small. */
const MAX_STORED = 60;

interface CacheEntry {
  at: string; // ISO timestamp of the live fetch
  listings: RcSaleListing[];
}

interface CacheStore {
  entries: Record<string, CacheEntry>; // key: "<city>|<ST>" (city lowercased)
  /** UTC day ("YYYY-MM-DD") the new-metro budget below counts against. */
  newMetroDay?: string;
  /** Live fetches spent today on NEVER-cached metro keys. */
  newMetroCount?: number;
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
    console.error("[rentcast-listings] cache unreadable — starting empty (file preserved).");
    return { entries: {} };
  }
}

async function writeStore(s: CacheStore): Promise<void> {
  await fs.writeFile(CACHE_FILE, JSON.stringify(s, null, 2), "utf8");
}

// Serialize read-modify-write so concurrent fetches can't clobber each other.
let chain: Promise<unknown> = Promise.resolve();
function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/* ── mapping (same style as rentcast.ts mapType) ── */

function mapType(t?: string): PropertyType {
  switch ((t ?? "").toLowerCase()) {
    case "condo":
    case "condominium":
    case "apartment":
      return "condo";
    case "townhouse":
      return "townhouse";
    case "multi-family":
    case "multifamily":
      return "multi_family";
    case "land":
    case "vacant land":
      return "land";
    default:
      return "single_family"; // incl. "Single Family" and "Manufactured"
  }
}

function mapSaleHistory(l: RcSaleListing): SaleEvent[] {
  const hist = l.history ?? {};
  const events: SaleEvent[] = [];
  for (const key of Object.keys(hist).sort()) {
    const h = hist[key];
    if (!h) continue;
    // Listing feed history only carries listing events; skip anything else.
    if (!(h.event ?? "").toLowerCase().includes("listing")) continue;
    events.push({
      date: (h.listedDate ?? key).slice(0, 10),
      price: h.price ?? 0,
      kind: "listed",
    });
  }
  return events;
}

/**
 * Map a raw sale listing onto the Property model. HONESTY: a listing has no
 * AVM, no rent estimate, no school/walk data — the value band is pinned to the
 * asking price (labelled as such by the caller) and unknowns stay 0/empty so
 * the UI renders "—" instead of fabricated numbers.
 */
function mapListing(l: RcSaleListing): Property {
  const price = l.price ?? 0;
  const sqft = l.squareFootage ?? 0;
  const beds = l.bedrooms ?? 0;
  const baths = l.bathrooms ?? 0;
  const mls = l.mlsNumber != null ? String(l.mlsNumber) : "";
  const typeLabel = mapType(l.propertyType).replace("_", "-");

  const description =
    `${beds} bd / ${baths} ba ${typeLabel} in ${l.city}, ${l.state}` +
    (l.listingType ? ` — ${l.listingType}` : "") +
    (l.mlsName ? `, listed via ${l.mlsName}${mls ? ` #${mls}` : ""}` : "") +
    ".";

  return {
    id: l.formattedAddress,
    slug: l.formattedAddress,
    address: {
      line1: l.addressLine1 + (l.addressLine2 ? `, ${l.addressLine2}` : ""),
      city: l.city,
      state: l.state,
      zip: l.zipCode,
    },
    geo: { lat: l.latitude ?? 0, lng: l.longitude ?? 0 },
    type: mapType(l.propertyType),
    status: "for_sale",
    listPrice: price,
    // A listing carries no AVM — the only honest "value" is the asking price.
    estimatedValue: price,
    estimatedValueLow: price,
    estimatedValueHigh: price,
    rentEstimate: 0,
    beds,
    baths,
    sqft,
    lotSqft: l.lotSize ?? 0,
    yearBuilt: l.yearBuilt ?? 0,
    stories: 1,
    parking: 0,
    condition: "average", // no condition signal in the feed; neutral default
    hoaMonthly: 0,
    neighborhood: l.county || l.city,
    schoolRating: 0, // not provided — UI shows "—"
    walkScore: 0, // not provided — UI shows "—"
    description,
    features: l.listingType ? [l.listingType] : [],
    pricePerSqft: sqft > 0 ? Math.round(price / sqft) : 0,
    daysOnMarket: l.daysOnMarket ?? undefined,
    taxHistory: [],
    saleHistory: mapSaleHistory(l),
    comps: [],
    mlsNumber: mls,
    listingAgent: l.listingAgent?.name
      ? { name: l.listingAgent.name, office: l.listingOffice?.name || undefined }
      : undefined,
    source: "rentcast",
  };
}

/* ── public API ── */

/** Default metro for the live market page (env-overridable). */
/**
 * Zero-cost lookup of a single cached listing by its street address. Used by
 * the resolver as a fallback when RentCast's PROPERTY-records endpoint has no
 * parcel for an address that its LISTINGS feed does carry (real coverage gap:
 * e.g. some new/luxury LA listings). Scans the persistent metro caches only —
 * NEVER triggers an API call.
 */
export async function findCachedListingProperty(address: string): Promise<Property | null> {
  const wanted = address.trim().toLowerCase().replace(/\s+/g, " ");
  if (!wanted) return null;
  const store = await readStore();
  for (const entry of Object.values(store.entries)) {
    for (const l of entry.listings) {
      if ((l.formattedAddress ?? "").trim().toLowerCase().replace(/\s+/g, " ") === wanted) {
        return mapListing(l);
      }
    }
  }
  return null;
}

export const DEFAULT_METRO = {
  city: process.env.LIVE_LISTINGS_CITY || "Austin",
  state: process.env.LIVE_LISTINGS_STATE || "TX",
};

export interface LiveListingsResult {
  listings: Property[];
  /** ISO timestamp of the underlying RentCast fetch ("as of"). */
  fetchedAt: string;
  /** True when a live refresh failed and an EXPIRED cache entry is served. */
  stale: boolean;
  /** Distinct MLS names present in the results (for honest source labelling). */
  mlsNames: string[];
}

function normalizeCity(city: string): string {
  return city.trim().replace(/\s+/g, " ");
}

function normalizeState(state: string): string {
  return state.trim().toUpperCase().slice(0, 2);
}

/* ── pre-spend gate: unauthenticated ?city=/?state= params mint cache keys ──
 * Every DISTINCT key that misses the cache costs ONE billed RentCast call
 * (RentCast bills 400s/404s too), so junk query permutations could drain the
 * whole monthly cap. Two cheap gates run BEFORE any API spend:
 *   1. shape validation — strings that can't be a US city/state are rejected;
 *   2. a persistent per-UTC-day budget of live fetches for NEVER-cached metros
 *      (known metros, even expired ones, always refresh freely).
 */

const CITY_RE = /^[a-zA-Z .'’-]{2,40}$/;
const STATE_RE = /^[A-Z]{2}$/;

/** Max never-cached metros allowed one live fetch per UTC day (env-tunable). */
const NEW_METRO_DAILY_MAX = Math.max(
  0,
  Number(process.env.LIVE_LISTINGS_NEW_METROS_PER_DAY ?? "3") || 0,
);

/** Thrown INSTEAD of spending a RentCast call — no API request was made. */
export class MetroNotAvailableError extends Error {
  constructor(public readonly reason: "invalid" | "budget") {
    super(
      reason === "invalid"
        ? "City/state doesn't look like a valid US metro — rejected before any API spend."
        : "Daily budget for fetching new metros live is exhausted — no API spend.",
    );
    this.name = "MetroNotAvailableError";
  }
}

/**
 * Atomically reserve today's live-fetch slot for a metro key. Keys already in
 * the cache (fresh OR expired) always pass; only NOVEL keys draw the budget.
 * Returns false when the day's new-metro budget is spent.
 */
async function reserveNewMetroBudget(key: string): Promise<boolean> {
  return withLock(async () => {
    const s = await readStore();
    if (s.entries[key]) return true; // refreshing a known metro is always allowed
    const today = new Date().toISOString().slice(0, 10);
    if (s.newMetroDay !== today) {
      s.newMetroDay = today;
      s.newMetroCount = 0;
    }
    if ((s.newMetroCount ?? 0) >= NEW_METRO_DAILY_MAX) return false;
    s.newMetroCount = (s.newMetroCount ?? 0) + 1;
    await writeStore(s);
    return true;
  });
}

function mlsNamesOf(listings: RcSaleListing[]): string[] {
  return [...new Set(listings.map((l) => l.mlsName).filter((n): n is string => !!n))];
}

function toResult(entry: CacheEntry, stale: boolean): LiveListingsResult {
  return {
    listings: entry.listings.map(mapListing),
    fetchedAt: entry.at,
    stale,
    mlsNames: mlsNamesOf(entry.listings),
  };
}

async function storeEntry(key: string, entry: CacheEntry): Promise<void> {
  await withLock(async () => {
    const s = await readStore();
    s.entries[key] = entry;
    await writeStore(s);
  });
}

/**
 * Active for-sale listings for a metro. Cache-first (24h TTL, persistent):
 * a cache hit costs ZERO RentCast calls; a miss costs exactly ONE. On refresh
 * failure a stale cache entry is served with stale=true; RentCastCapError
 * always propagates so callers can show the cap notice.
 */
export async function liveSaleListings(
  city: string,
  state: string,
  opts?: { force?: boolean },
): Promise<LiveListingsResult> {
  const normCity = normalizeCity(city) || DEFAULT_METRO.city;
  const normState = normalizeState(state) || DEFAULT_METRO.state;
  // Gate 1: reject un-metro-like shapes before they can mint a cache key.
  if (!CITY_RE.test(normCity) || !STATE_RE.test(normState)) {
    throw new MetroNotAvailableError("invalid");
  }
  const key = `${normCity.toLowerCase()}|${normState}`;

  const cached = (await readStore()).entries[key];
  const fresh =
    cached && Number.isFinite(Date.parse(cached.at)) && Date.now() - Date.parse(cached.at) < TTL_MS;
  // force skips the fresh-cache short-circuit (the "Refresh now" button). It
  // still passes the new-metro budget + monthly cap below, so it can spend at
  // most one call and can't be spammed past the guards.
  if (cached && fresh && !opts?.force) return toResult(cached, false);

  // Gate 2: a fetch (forced refresh OR novel metro) draws from the per-day
  // budget before spending. Refreshing an already-cached metro is allowed;
  // only NEVER-cached keys are what the budget actually rations.
  if (!(await reserveNewMetroBudget(key))) {
    // Out of new-metro budget: a forced refresh with existing cache just
    // serves the cache (honestly stale) instead of erroring.
    if (opts?.force && cached) return toResult(cached, true);
    throw new MetroNotAvailableError("budget");
  }

  try {
    // fresh: this layer has its own 24h TTL cache — without it, the guard's
    // never-expiring in-process memo would satisfy the "refresh" with day-1
    // data and we'd re-stamp stale listings as current.
    const raw = await rentcastGet<RcSaleListing[]>(
      "/listings/sale",
      { city: normCity, state: normState, status: "Active", limit: "60" },
      { fresh: true },
    );
    const listings = (Array.isArray(raw) ? raw : []).slice(0, MAX_STORED);
    const entry: CacheEntry = { at: new Date().toISOString(), listings };
    await storeEntry(key, entry);
    return toResult(entry, false);
  } catch (e) {
    if (e instanceof RentCastCapError) throw e; // callers render the cap notice
    if (e instanceof RentCastNotFound) {
      // Definitive "no listings for this metro" — cache the empty result so
      // repeat searches for the same place don't spend more budget.
      const entry: CacheEntry = { at: new Date().toISOString(), listings: [] };
      await storeEntry(key, entry);
      return toResult(entry, false);
    }
    // Transient failure: serve the expired cache entry (honestly flagged
    // stale) rather than crashing the page; with no cache at all, rethrow.
    if (cached) return toResult(cached, true);
    throw e;
  }
}
