import "server-only";
import { promises as fs } from "fs";
import path from "path";

/**
 * LIVE government record adapters — the sources in the /coverage directory
 * that are actually WIRED to fetch, not just catalogued. Four counties:
 *
 *   Cook County, IL (Chicago)   — Assessor Socrata open data (two datasets
 *                                 joined on PIN): owner + situs/mailing +
 *                                 assessed value. Keyless.
 *   Los Angeles County, CA      — Assessor Portal API (portal.assessor
 *                                 .lacounty.gov/api): address → AIN via
 *                                 /search, then /parceldetail for current-roll
 *                                 assessed value. Keyless. OWNER NAME IS NOT
 *                                 PUBLISHED — CA Gov Code §7928.205 strips
 *                                 owner name + mailing address from every
 *                                 public CA endpoint, so those come back null.
 *   Maricopa County, AZ (Phoenix) — county GIS ArcGIS MapServer parcel layer
 *                                 (gis.mcassessor.maricopa.gov): owner, APN,
 *                                 situs + owner mailing address, Full Cash
 *                                 Value, by indexed street-number+name query.
 *                                 Keyless (the separate mcassessor JSON API
 *                                 needs an emailed token — NOT used).
 *   Miami-Dade County, FL       — Property Appraiser PaGISView ArcGIS Online
 *                                 FeatureServer: owner, folio, situs + mailing
 *                                 address by TRUE_SITE_ADDR prefix match.
 *                                 Keyless. ASSESSED_VAL_CUR is currently null
 *                                 county-wide (2026 roll uncertified until
 *                                 fall), so assessedValue is honestly null.
 *
 * Routing: the address's trailing state token picks the county (IL → Cook,
 * CA → LA, AZ → Maricopa, FL → Miami-Dade); with no state, well-known city
 * names route, and anything else defaults to Cook (the original wired county).
 * An address outside the wired county returns null — never a guess.
 *
 * Everything here is defensive: hosts are hardcoded, query inputs are escaped,
 * every fetch has a timeout, and a bad response or parse failure returns null.
 * These functions never throw. Results (including nulls) are persisted to a
 * local, gitignored JSON cache with a TTL, mirroring gov-data.ts, so repeat
 * lookups don't re-hit the county portals. The daily cron
 * (/api/cron/gov-refresh) calls with { refresh: true } to bypass the cache
 * read and re-fill it.
 */

const CACHE_FILE = path.join(process.cwd(), ".gov-live-cache.json");
const TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days for real records
const NULL_TTL_MS = 24 * 60 * 60 * 1000; // 1 day for misses/failures
const FETCH_TIMEOUT_MS = 8000;

const SOCRATA_BASE = "https://datacatalog.cookcountyil.gov/resource";
const ADDR_DATASET = "3723-97qp"; // Assessor - Parcel Addresses
const VALUE_DATASET = "uzyt-m557"; // Assessor - Assessed Values

const LA_PORTAL_BASE = "https://portal.assessor.lacounty.gov/api";
const MARICOPA_QUERY_URL =
  "https://gis.mcassessor.maricopa.gov/arcgis/rest/services/MaricopaDynamicQueryService/MapServer/3/query";
const MIAMIDADE_QUERY_URL =
  "https://services.arcgis.com/8Pc9XBTAsYuxx9Ny/arcgis/rest/services/PaGISView_gdb/FeatureServer/0/query";

/** A small, typed public record — the shape the API + UI consume. */
export interface GovLiveRecord {
  /** Owner name as recorded by the county (may be a trust/LLC). null if absent
   *  — ALWAYS null for LA County (CA Gov Code §7928.205). */
  owner: string | null;
  /** County assessed value in USD (NOT market value / not a sale price). */
  assessedValue: number | null;
  /** Tax year the assessed value is for (e.g. "2025"). */
  assessedYear: string | null;
  /** Parcel id — PIN (Cook), AIN/APN (LA), APN (Maricopa), folio (Miami-Dade). */
  parcel: string | null;
  /** Normalized situs (property) address the county has on file. */
  propertyAddress: string | null;
  /** Owner's mailing address (absentee-owner signal when it differs). */
  mailingAddress: string | null;
  /** Human label + the county open-data URL this came from. */
  source: string;
  sourceUrl: string;
}

/** The counties with a live adapter. */
export type GovCounty = "cook" | "la" | "maricopa" | "miamidade";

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
    console.error("[gov-live] cache unreadable — starting empty (file preserved).");
    return { entries: {} };
  }
}

async function writeStore(s: CacheStore): Promise<void> {
  await fs.writeFile(CACHE_FILE, JSON.stringify(s, null, 2), "utf8");
}

// Serialize read-modify-write so concurrent lookups can't clobber the file.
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
  }).catch(() => undefined); // a cache write failure must never break a lookup
}

/** Escape a single-quoted SQL/SoQL string literal (double the quotes) —
 *  used for both Socrata SoQL and ArcGIS `where` clauses. */
function sqlLit(v: string): string {
  return v.replace(/'/g, "''");
}

/** Trim to a plausible number, else null. Accepts "364,800"-style strings. */
function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(typeof v === "string" ? v.replace(/[,$\s]/g, "") : v);
  return Number.isFinite(n) ? n : null;
}

function str(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t.length ? t : null;
}

/** Timeout-bounded JSON GET against a hardcoded county host. Never throws. */
async function fetchJson(url: string): Promise<unknown> {
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    return (await res.json()) as unknown;
  } catch {
    return null;
  }
}

async function socrata<T = Record<string, unknown>>(
  dataset: string,
  query: Record<string, string>,
): Promise<T[] | null> {
  const params = new URLSearchParams(query);
  // Optional throttle-avoidance token — never required, absence is fine.
  const token = process.env.SOCRATA_APP_TOKEN;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) headers["X-App-Token"] = token;
  try {
    const res = await fetch(`${SOCRATA_BASE}/${dataset}.json?${params.toString()}`, {
      headers,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as unknown;
    return Array.isArray(json) ? (json as T[]) : null;
  } catch {
    return null;
  }
}

/* ── address parsing + county routing ── */

interface ParsedAddress {
  /** Street line, uppercased ("1000 WILSHIRE BLVD"). */
  street: string;
  /** City, uppercased, when the caller supplied one. */
  city: string | null;
  /** Normalized USPS state code when detected (only the wired states). */
  state: "IL" | "CA" | "AZ" | "FL" | null;
}

const STATE_TOKENS: Record<string, ParsedAddress["state"]> = {
  IL: "IL",
  ILLINOIS: "IL",
  CA: "CA",
  CALIFORNIA: "CA",
  AZ: "AZ",
  ARIZONA: "AZ",
  FL: "FL",
  FLORIDA: "FL",
};

/**
 * Parse a free-text address into street + city + (wired-)state. Counties store
 * everything uppercase, so we normalize once here. Returns null when there is
 * no usable street token (e.g. a bare ZIP).
 */
function parseAddress(address: string): ParsedAddress | null {
  const cleaned = address.replace(/\s+/g, " ").trim().toUpperCase();
  if (!cleaned) return null;
  // Drop a trailing ZIP ("..., MIAMI, FL 33156" → "..., MIAMI, FL").
  let rest = cleaned
    .replace(/,?\s*\d{5}(-\d{4})?$/, "")
    .trim()
    .replace(/,$/, "");
  // Detect (and drop) a trailing state token — only the wired states matter.
  let state: ParsedAddress["state"] = null;
  const m = rest.match(/[, ]\s*([A-Z]{2,10})\.?$/);
  if (m && STATE_TOKENS[m[1]] !== undefined) {
    state = STATE_TOKENS[m[1]];
    rest = rest
      .slice(0, m.index ?? 0)
      .trim()
      .replace(/,$/, "");
  }
  const parts = rest
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length) return null;
  const street = parts[0];
  // A street line needs at least a number + a word to be worth a query.
  if (!/\d/.test(street) || street.length < 4) return null;
  const city = parts.length > 1 ? parts[parts.length - 1] : null;
  return { street, city, state };
}

/** Well-known city → county hints for addresses typed without a state. */
function countyForCity(city: string): GovCounty | null {
  if (/\bCHICAGO\b/.test(city)) return "cook";
  if (/\b(LOS ANGELES|LONG BEACH|PASADENA|SANTA MONICA|BURBANK|TORRANCE|POMONA)\b/.test(city))
    return "la";
  if (/\b(PHOENIX|MESA|SCOTTSDALE|TEMPE|CHANDLER|GILBERT|AVONDALE|PEORIA|SURPRISE|GOODYEAR)\b/.test(city))
    return "maricopa";
  if (/\b(MIAMI|MIAMI BEACH|HIALEAH|CORAL GABLES|HOMESTEAD|DORAL|AVENTURA|KENDALL)\b/.test(city))
    return "miamidade";
  return null;
}

/** Which live adapter an address routes to (exported for the API label). */
export function govCountyForAddress(address: string): GovCounty | null {
  const parsed = parseAddress(address);
  if (!parsed) return null;
  return routeCounty(parsed);
}

function routeCounty(parsed: ParsedAddress): GovCounty {
  if (parsed.state === "IL") return "cook";
  if (parsed.state === "CA") return "la";
  if (parsed.state === "AZ") return "maricopa";
  if (parsed.state === "FL") return "miamidade";
  const hinted = parsed.city ? countyForCity(parsed.city) : null;
  // No state, no recognized city → Cook, the original wired county (a miss
  // there returns null — never a wrong-county guess).
  return hinted ?? "cook";
}

/** Human labels for the wired counties (used by the API response). */
export const GOV_COUNTY_LABELS: Record<GovCounty, string> = {
  cook: "Cook County, IL (Chicago) Assessor — Socrata open data",
  la: "Los Angeles County, CA Assessor — portal API",
  maricopa: "Maricopa County, AZ (Phoenix) Assessor GIS — ArcGIS REST",
  miamidade: "Miami-Dade County, FL Property Appraiser — ArcGIS REST",
};

/* ── public entry points ── */

/**
 * Look up a live county property record by street address. Routes to the
 * matching wired county adapter (Cook IL / LA CA / Maricopa AZ / Miami-Dade
 * FL). Any failure at any step → null (never throws).
 *
 * `refresh: true` skips the cache READ (still writes), so the daily cron can
 * re-pull records without hammering on every user lookup.
 */
export async function govLiveRecordByAddress(
  address: string,
  opts?: { refresh?: boolean },
): Promise<GovLiveRecord | null> {
  const parsed = parseAddress(address);
  if (!parsed) return null;
  const county = routeCounty(parsed);

  const key = `${county}:addr:${parsed.street}|${parsed.city ?? ""}`;
  if (!opts?.refresh) {
    const cached = await cacheGet(key);
    if (cached.hit) return cached.data as GovLiveRecord | null;
  }

  let result: GovLiveRecord | null = null;
  switch (county) {
    case "cook":
      result = await lookupCook(parsed.street, parsed.city);
      break;
    case "la":
      result = await lookupLA(parsed.street, parsed.city);
      break;
    case "maricopa":
      result = await lookupMaricopa(parsed.street);
      break;
    case "miamidade":
      result = await lookupMiamiDade(parsed.street);
      break;
  }
  await cacheSet(key, result);
  return result;
}

/**
 * Cheapest possible "did the county publish a newer roll?" probe: the most
 * recent Cook County tax year with a certified/mailed assessed total. One
 * indexed Socrata row; used by the daily cron for honest freshness logging.
 */
export async function cookLatestCertifiedYear(): Promise<string | null> {
  const rows = await socrata(VALUE_DATASET, {
    $select: "year",
    $where: "certified_tot IS NOT NULL OR mailed_tot IS NOT NULL",
    $order: "year DESC",
    $limit: "1",
  });
  const raw = rows && rows.length ? str(rows[0].year) : null;
  if (!raw) return null;
  // $select can render the year as "2026.0" — normalize to a plain year.
  const n = Number(raw);
  return Number.isFinite(n) ? String(Math.trunc(n)) : raw;
}

/* ── Cook County, IL (Chicago) — Socrata ── */

async function lookupCook(street: string, city: string | null): Promise<GovLiveRecord | null> {
  const cityClause = city ? ` AND upper(prop_address_city_name)='${sqlLit(city)}'` : "";
  const addrRows = await socrata(ADDR_DATASET, {
    $where: `upper(prop_address_full)='${sqlLit(street)}'${cityClause}`,
    $order: "year DESC",
    $limit: "1",
  });
  if (!addrRows || addrRows.length === 0) return null;

  const a = addrRows[0];
  const pin = str(a.pin);
  const propertyAddress = str(a.prop_address_full)
    ? [str(a.prop_address_full), str(a.prop_address_city_name), str(a.prop_address_zipcode_1)]
        .filter(Boolean)
        .join(", ")
    : null;
  const mailingAddress = str(a.mail_address_full)
    ? [str(a.mail_address_full), str(a.mail_address_city_name), str(a.mail_address_zipcode_1)]
        .filter(Boolean)
        .join(", ")
    : null;

  // Assessed value: most recent year that actually has a certified/mailed total
  // (the newest tax year is often not yet certified → null).
  let assessedValue: number | null = null;
  let assessedYear: string | null = null;
  if (pin) {
    const valRows = await socrata(VALUE_DATASET, {
      $where: `pin='${sqlLit(pin)}' AND (certified_tot IS NOT NULL OR mailed_tot IS NOT NULL)`,
      $order: "year DESC",
      $limit: "1",
    });
    if (valRows && valRows.length) {
      const v = valRows[0];
      assessedValue = num(v.certified_tot) ?? num(v.mailed_tot) ?? num(v.board_tot);
      assessedYear = str(v.year);
    }
  }

  return {
    owner: str(a.owner_address_name),
    assessedValue,
    assessedYear,
    parcel: pin,
    propertyAddress,
    mailingAddress,
    source: "Cook County, IL Assessor (Socrata open data)",
    sourceUrl: "https://datacatalog.cookcountyil.gov/resource/3723-97qp",
  };
}

/* ── Los Angeles County, CA — Assessor Portal API ──
 * Two keyless calls: /search (broad full-text; we post-filter for the exact
 * situs street) → AIN, then /parceldetail → current-roll assessed values.
 * NO owner name / mailing address on any public CA endpoint (Gov Code
 * §7928.205) — those fields are honestly null, not scraped from elsewhere. */

interface LaSearchParcel {
  AIN?: unknown;
  SitusStreet?: unknown;
  SitusCity?: unknown;
  SitusZipCode?: unknown;
}

async function lookupLA(street: string, city: string | null): Promise<GovLiveRecord | null> {
  const search = (await fetchJson(
    `${LA_PORTAL_BASE}/search?search=${encodeURIComponent(street)}`,
  )) as { Parcels?: unknown } | null;
  const parcels = Array.isArray(search?.Parcels) ? (search.Parcels as LaSearchParcel[]) : null;
  if (!parcels || parcels.length === 0) return null;

  // /search is a broad full-text match (hundreds of rows) — keep only the
  // exact situs street, optionally narrowed by city ("LOS ANGELES CA").
  const cityOk = (p: LaSearchParcel) => {
    if (!city) return true;
    const c = str(p.SitusCity);
    return !!c && c.startsWith(city);
  };
  const exact = parcels.filter((p) => str(p.SitusStreet) === street && cityOk(p));
  const prefixed = parcels.filter(
    (p) => str(p.SitusStreet)?.startsWith(`${street},`) === true && cityOk(p),
  );
  // One street can carry several AINs (sliver/remnant lots share the situs);
  // parcels with a blank SitusZipCode are usually the slivers — try them last.
  const hasZip = (p: LaSearchParcel) => (str(p.SitusZipCode) ? 1 : 0);
  const candidates = [
    ...exact.sort((a, b) => hasZip(b) - hasZip(a)),
    ...prefixed.sort((a, b) => hasZip(b) - hasZip(a)),
  ]
    .map((p) => str(p.AIN))
    .filter((ain): ain is string => !!ain && /^\d{10}$/.test(ain))
    .slice(0, 3);

  // Walk candidates until one carries a real (non-zero) current-roll value;
  // fall back to the first parcel that answered at all (a $0 roll can be a
  // legitimately exempt parcel when it's the only one there).
  let fallback: GovLiveRecord | null = null;
  for (const ain of candidates) {
    const detail = (await fetchJson(`${LA_PORTAL_BASE}/parceldetail?ain=${ain}`)) as {
      Parcel?: Record<string, unknown>;
    } | null;
    const p = detail?.Parcel;
    if (!p || typeof p !== "object") continue;

    const land = num(p.CurrentRoll_LandValue);
    const imp = num(p.CurrentRoll_ImpValue);
    const assessedValue = land === null && imp === null ? null : (land ?? 0) + (imp ?? 0);
    const propertyAddress = [str(p.SitusStreet), str(p.SitusCity), str(p.SitusZipCode)]
      .filter(Boolean)
      .join(", ");
    const record: GovLiveRecord = {
      owner: null, // not published anywhere keyless — CA Gov Code §7928.205
      assessedValue,
      assessedYear: str(p.CurrentRoll_BaseYear), // roll year, e.g. "2026"
      parcel: ain,
      propertyAddress: propertyAddress || null,
      mailingAddress: null, // situs only — mailing address also withheld
      source: "Los Angeles County, CA Assessor (portal API)",
      sourceUrl: "https://portal.assessor.lacounty.gov/",
    };
    if (assessedValue !== null && assessedValue > 0) return record;
    fallback = fallback ?? record;
  }
  return fallback;
}

/* ── Maricopa County, AZ (Phoenix) — Assessor GIS ArcGIS layer ──
 * Keyless MapServer query matching the INDEXED street-number + street-name
 * fields (~1.6s). A leading-wildcard LIKE on the combined address full-scans
 * (~6s) — never used here. */

const STREET_TYPES =
  /\s+(ST|STREET|AVE|AVENUE|BLVD|BOULEVARD|DR|DRIVE|RD|ROAD|LN|LANE|CT|COURT|WAY|PL|PLACE|CIR|CIRCLE|TRL|TRAIL|PKWY|PARKWAY|TER|TERRACE|HWY|HIGHWAY|LOOP)\.?$/;

/** "11170 W HADLEY ST" → { num: "11170", name: "HADLEY" } (indexed fields). */
function splitAzStreet(street: string): { num: string; name: string } | null {
  const noUnit = street.split("#")[0].trim();
  const m = noUnit.match(/^(\d+)\s+(.+)$/);
  if (!m) return null;
  let name = m[2]
    .replace(/^(N|S|E|W|NE|NW|SE|SW)\s+/, "")
    .replace(STREET_TYPES, "")
    .trim();
  // Unit tails like "APT 3" / "UNIT B" after the street type.
  name = name.replace(/\s+(APT|UNIT|STE|SUITE)\s+\S+$/, "").trim();
  if (!name) return null;
  return { num: m[1], name };
}

async function lookupMaricopa(street: string): Promise<GovLiveRecord | null> {
  const parts = splitAzStreet(street);
  if (!parts) return null;
  const where = `PHYSICAL_STREET_NUM='${sqlLit(parts.num)}' AND PHYSICAL_STREET_NAME='${sqlLit(parts.name)}'`;
  const params = new URLSearchParams({
    where,
    outFields:
      "APN,APN_DASH,OWNER_NAME,PHYSICAL_ADDRESS,MAIL_ADDR1,MAIL_ADDR2,MAIL_CITY,MAIL_STATE,MAIL_ZIP,FCV_CUR",
    returnGeometry: "false",
    resultRecordCount: "1",
    f: "json",
  });
  const json = (await fetchJson(`${MARICOPA_QUERY_URL}?${params.toString()}`)) as {
    features?: { attributes?: Record<string, unknown> }[];
  } | null;
  const attrs = json?.features?.[0]?.attributes;
  if (!attrs) return null;

  const mailingAddress = [
    str(attrs.MAIL_ADDR1),
    str(attrs.MAIL_ADDR2),
    str(attrs.MAIL_CITY),
    str(attrs.MAIL_STATE),
    str(attrs.MAIL_ZIP),
  ]
    .filter(Boolean)
    .join(", ");

  return {
    owner: str(attrs.OWNER_NAME),
    // FCV_CUR = current-year Full Cash Value, returned as "364,800".
    assessedValue: num(attrs.FCV_CUR),
    assessedYear: null, // the layer exposes no explicit tax-year field
    parcel: str(attrs.APN_DASH) ?? str(attrs.APN),
    propertyAddress: str(attrs.PHYSICAL_ADDRESS)?.replace(/\s{2,}/g, ", ") ?? null,
    mailingAddress: mailingAddress || null,
    source: "Maricopa County, AZ Assessor GIS (ArcGIS REST)",
    sourceUrl:
      "https://gis.mcassessor.maricopa.gov/arcgis/rest/services/MaricopaDynamicQueryService/MapServer/3",
  };
}

/* ── Miami-Dade County, FL — Property Appraiser PaGISView (ArcGIS Online) ──
 * Keyless FeatureServer; addresses are stored uppercase with numeric streets
 * ("8950 SW 74 CT 101"), matched by LIKE prefix. HONEST GAP: ASSESSED_VAL_CUR
 * is null county-wide until the fall roll certification, so assessedValue is
 * usually null here — owner/folio/mailing are the reliable fields. */

async function lookupMiamiDade(street: string): Promise<GovLiveRecord | null> {
  // County stores "74 CT", not "74TH CT" — strip ordinal suffixes + punctuation.
  const normalized = street
    .replace(/\b(\d+)(ST|ND|RD|TH)\b/g, "$1")
    .replace(/[.,#]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized) return null;
  const params = new URLSearchParams({
    where: `TRUE_SITE_ADDR LIKE '${sqlLit(normalized)}%'`,
    outFields:
      "FOLIO,TRUE_OWNER1,TRUE_SITE_ADDR,TRUE_SITE_CITY,TRUE_SITE_ZIP_CODE,TRUE_MAILING_ADDR1,TRUE_MAILING_CITY,TRUE_MAILING_STATE,TRUE_MAILING_ZIP_CODE,ASSESSED_VAL_CUR,ASSESSMENT_YEAR_CUR",
    returnGeometry: "false",
    resultRecordCount: "1",
    f: "json",
  });
  const json = (await fetchJson(`${MIAMIDADE_QUERY_URL}?${params.toString()}`)) as {
    features?: { attributes?: Record<string, unknown> }[];
  } | null;
  const attrs = json?.features?.[0]?.attributes;
  if (!attrs) return null;

  const assessedValue = num(attrs.ASSESSED_VAL_CUR);
  const mailingAddress = [
    str(attrs.TRUE_MAILING_ADDR1),
    str(attrs.TRUE_MAILING_CITY),
    str(attrs.TRUE_MAILING_STATE),
    str(attrs.TRUE_MAILING_ZIP_CODE),
  ]
    .filter(Boolean)
    .join(", ");

  return {
    owner: str(attrs.TRUE_OWNER1),
    assessedValue,
    // Only claim the year when the county actually published a value for it.
    assessedYear:
      assessedValue !== null && num(attrs.ASSESSMENT_YEAR_CUR) !== null
        ? String(num(attrs.ASSESSMENT_YEAR_CUR))
        : null,
    parcel: str(attrs.FOLIO),
    propertyAddress: [str(attrs.TRUE_SITE_ADDR), str(attrs.TRUE_SITE_CITY), str(attrs.TRUE_SITE_ZIP_CODE)]
      .filter(Boolean)
      .join(", "),
    mailingAddress: mailingAddress || null,
    source: "Miami-Dade County, FL Property Appraiser (ArcGIS REST)",
    sourceUrl:
      "https://services.arcgis.com/8Pc9XBTAsYuxx9Ny/arcgis/rest/services/PaGISView_gdb/FeatureServer/0",
  };
}
