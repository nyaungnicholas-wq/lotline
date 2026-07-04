import "server-only";
import { promises as fs } from "fs";
import path from "path";

/**
 * LIVE government record adapter — the one source in the /coverage directory
 * that is actually WIRED to fetch, not just catalogued.
 *
 * Source: Cook County (Chicago), IL — the Assessor's open data on the county
 * Socrata portal (datacatalog.cookcountyil.gov). Two datasets, joined on PIN:
 *
 *   3723-97qp  Assessor - Parcel Addresses   → property/situs + mailing +
 *              OWNER name + PIN, keyed by street address (current thru 2026)
 *   uzyt-m557  Assessor - Assessed Values     → per-PIN assessed value history
 *              (mailed/certified/board totals, current thru 2026)
 *
 * Why Cook County and this shape:
 *   - Genuinely FREE and KEYLESS (an optional Socrata app token only raises the
 *     throttle; we never require one).
 *   - Socrata SoQL lets us query DIRECTLY BY ADDRESS (upper(prop_address_full)),
 *     so no geocoder is in the hot path — one indexed string match, ~0.5s.
 *   - Parcel Addresses carries the OWNER name (owner_address_name) plus the
 *     situs address and PIN in one row; Assessed Values gives the dollar figure.
 *
 * Honest caveats surfaced to the UI:
 *   - Cook County assessed value is a fraction of market value (10% residential,
 *     25% commercial) — it is an assessment figure, not a sale price / AVM.
 *   - Coverage is Cook County only. An address outside Cook returns null.
 *   - The very latest tax year may be un-certified (null value); we walk back to
 *     the most recent year that actually has a certified/mailed total.
 *
 * Everything here is defensive: a timeout, a bad response, or a parse failure
 * returns null. This function never throws. Results (including nulls) are
 * persisted to a local, gitignored JSON cache with a TTL, mirroring
 * gov-data.ts, so repeat lookups don't re-hit the county portal.
 */

const CACHE_FILE = path.join(process.cwd(), ".gov-live-cache.json");
const TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days for real records
const NULL_TTL_MS = 24 * 60 * 60 * 1000; // 1 day for misses/failures
const FETCH_TIMEOUT_MS = 8000;

const SOCRATA_BASE = "https://datacatalog.cookcountyil.gov/resource";
const ADDR_DATASET = "3723-97qp"; // Assessor - Parcel Addresses
const VALUE_DATASET = "uzyt-m557"; // Assessor - Assessed Values

/** A small, typed public record — the shape the API + UI consume. */
export interface GovLiveRecord {
  /** Owner name as recorded by the county (may be a trust/LLC). null if absent. */
  owner: string | null;
  /** County assessed value in USD (NOT market value / not a sale price). */
  assessedValue: number | null;
  /** Tax year the assessed value is for (e.g. "2025"). */
  assessedYear: string | null;
  /** Parcel/APN — Cook County calls it a PIN. */
  parcel: string | null;
  /** Normalized situs (property) address the county has on file. */
  propertyAddress: string | null;
  /** Owner's mailing address (absentee-owner signal when it differs). */
  mailingAddress: string | null;
  /** Human label + the county open-data URL this came from. */
  source: string;
  sourceUrl: string;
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

/** Escape a single-quoted SoQL string literal (double the quotes). */
function soqlLit(v: string): string {
  return v.replace(/'/g, "''");
}

/** Trim to a plausible number, else null. */
function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function str(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t.length ? t : null;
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

/**
 * Parse a free-text address into the street line + city Cook County stores.
 * We only need the street portion (matched case-insensitively) and, when the
 * caller supplied a city, that city — the county normalizes both to upper case.
 * Returns null when there is no usable street token (e.g. a bare ZIP).
 */
function splitAddress(address: string): { street: string; city: string | null } | null {
  const cleaned = address.replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  // Drop a trailing state + ZIP ("..., CHICAGO, IL 60642" → "..., CHICAGO").
  const noZip = cleaned.replace(/,?\s*(IL|ILLINOIS)?\s*\d{5}(-\d{4})?$/i, "").trim();
  const parts = noZip
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length) return null;
  const street = parts[0];
  // A street line needs at least a number + a word to be worth a query.
  if (!/\d/.test(street) || street.length < 4) return null;
  const city = parts.length > 1 ? parts[1] : null;
  return { street: street.toUpperCase(), city: city ? city.toUpperCase() : null };
}

const SOURCE_LABEL = "Cook County, IL Assessor (Socrata open data)";
const SOURCE_URL = "https://datacatalog.cookcountyil.gov/resource/3723-97qp";

/**
 * Look up a live Cook County (Chicago) property record by street address.
 *
 * Flow: match the street (and city, when given) in Parcel Addresses to get the
 * PIN + owner + situs/mailing addresses, then pull the most recent certified
 * assessed value for that PIN. Any failure at any step → null (never throws).
 */
export async function govLiveRecordByAddress(address: string): Promise<GovLiveRecord | null> {
  const parsed = splitAddress(address);
  if (!parsed) return null;

  const key = `cook:addr:${parsed.street}|${parsed.city ?? ""}`;
  const cached = await cacheGet(key);
  if (cached.hit) return cached.data as GovLiveRecord | null;

  const result = await lookupCook(parsed.street, parsed.city);
  await cacheSet(key, result);
  return result;
}

async function lookupCook(street: string, city: string | null): Promise<GovLiveRecord | null> {
  const cityClause = city ? ` AND upper(prop_address_city_name)='${soqlLit(city)}'` : "";
  const addrRows = await socrata(ADDR_DATASET, {
    $where: `upper(prop_address_full)='${soqlLit(street)}'${cityClause}`,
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
      $where: `pin='${soqlLit(pin)}' AND (certified_tot IS NOT NULL OR mailed_tot IS NOT NULL)`,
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
    source: SOURCE_LABEL,
    sourceUrl: SOURCE_URL,
  };
}
