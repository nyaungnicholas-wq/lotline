import "server-only";
import type { CountyRecord } from "./types";

/**
 * Los Angeles County Assessor adapter (DATA_STRATEGY.md §3 — official
 * government data). Talks to the public, keyless JSON backend of
 * portal.assessor.lacounty.gov — the county's own portal API, not scraping.
 *
 * Two requests per lookup, max:
 *   1. GET /api/search?search=<address>&page=1  → candidate parcels
 *   2. GET /api/parceldetail?ain=<AIN>          → full roll record
 *
 * Honesty notes: this endpoint publishes NO owner name (California privacy)
 * and NO sale-price history — we return neither. Fields the assessor left at
 * 0/blank map to undefined, never invented values.
 */

const BASE = "https://portal.assessor.lacounty.gov";
const FETCH_TIMEOUT_MS = 8000;

/**
 * LA-county metro cities this adapter answers for (routing guard — the portal
 * covers all of LA County, but we only claim cities we can route confidently).
 */
export const LA_COUNTY_CITIES = [
  "Los Angeles",
  "Long Beach",
  "Santa Monica",
  "Pasadena",
  "Glendale",
  "Burbank",
  "Torrance",
  "Pomona",
  "Inglewood",
  "Compton",
  "Downey",
  "West Covina",
  "Norwalk",
  "El Monte",
  "Whittier",
] as const;

export function isLaCountyCity(city: string): boolean {
  const c = city.trim().toLowerCase();
  return LA_COUNTY_CITIES.some((x) => x.toLowerCase() === c);
}

interface SearchParcel {
  AIN?: string;
  SitusStreet?: string;
  SitusCity?: string;
  SitusZipCode?: string;
  LegalDescription?: string;
}

interface SearchResponse {
  TotalCount?: number;
  Parcels?: SearchParcel[];
}

interface DetailParcel {
  AIN?: string;
  ParcelStatus?: string; // "ACTIVE" | "DELETED"
  UseType?: string;
  YearBuilt?: string | number;
  NumOfBeds?: string | number;
  NumOfBaths?: string | number;
  NumOfUnits?: string | number;
  SqftMain?: string | number;
  SqftLot?: string | number;
  ZoningPDB?: string;
  TaxStatus?: string;
  CurrentRoll_BaseYear?: string | number;
  CurrentRoll_LandValue?: string | number;
  CurrentRoll_ImpValue?: string | number;
  LegalDescription?: string;
}

interface DetailResponse {
  Parcel?: DetailParcel;
}

/** Coerce assessor numerics (strings or numbers); 0/blank → undefined (not recorded). */
function num(v: string | number | undefined): number | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function str(v: string | undefined): string | undefined {
  const s = v?.trim();
  return s ? s : undefined;
}

/** "555 W 5th St #12" → { num: "555", name: "W 5TH ST" } (unit designators dropped). */
function parseStreet(line1: string): { num: string; name: string } | null {
  const cleaned = line1
    .toUpperCase()
    .replace(/[.,#]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const m = cleaned.match(/^(\d+)\s+(.+)$/);
  if (!m) return null;
  const name = m[2].replace(/\b(APT|UNIT|STE|SUITE|FL|FLOOR|NO)\b.*$/, "").trim();
  return name ? { num: m[1], name } : null;
}

async function getJson<T>(url: string): Promise<T | null> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/**
 * Look up a parcel with the LA County Assessor portal API.
 * Returns null (never throws) when the address isn't in scope, the search has
 * no confident match, the parcel is DELETED, or the county is unreachable.
 */
export async function lookupLA(address: {
  line1: string;
  city: string;
  state: string;
}): Promise<CountyRecord | null> {
  if (address.state.trim().toUpperCase() !== "CA") return null;
  if (!isLaCountyCity(address.city)) return null;
  const street = parseStreet(address.line1);
  if (!street) return null;

  // Request 1: address search.
  const search = await getJson<SearchResponse>(
    `${BASE}/api/search?search=${encodeURIComponent(address.line1)}&page=1`,
  );
  const parcels = Array.isArray(search?.Parcels) ? search.Parcels : [];
  if (parcels.length === 0) return null;

  // Filter to the requested city, then take the best street-number+name match.
  const cityUpper = address.city.trim().toUpperCase();
  let best: { ain: string; score: number } | null = null;
  for (const p of parcels) {
    if (!p.AIN || !p.SitusStreet) continue;
    if (!(p.SitusCity ?? "").toUpperCase().includes(cityUpper)) continue;
    const situs = p.SitusStreet.toUpperCase().replace(/\s+/g, " ").trim();
    if (!situs.startsWith(`${street.num} `)) continue;
    const situsName = situs.slice(street.num.length + 1);
    // Prefix agreement between the queried street name and the situs street name.
    let score = 0;
    const max = Math.min(street.name.length, situsName.length);
    while (score < max && street.name[score] === situsName[score]) score++;
    if (street.name[0] !== situsName[0]) continue; // require the names to agree at all
    if (!best || score > best.score) best = { ain: p.AIN, score };
  }
  if (!best) return null;

  // Request 2: parcel detail.
  const detail = await getJson<DetailResponse>(
    `${BASE}/api/parceldetail?ain=${encodeURIComponent(best.ain)}`,
  );
  const parcel = detail?.Parcel;
  if (!parcel?.AIN) return null;
  if ((parcel.ParcelStatus ?? "").toUpperCase() === "DELETED") return null;

  return {
    county: "Los Angeles",
    apn: parcel.AIN,
    useType: str(parcel.UseType),
    yearBuilt: num(parcel.YearBuilt),
    beds: num(parcel.NumOfBeds),
    baths: num(parcel.NumOfBaths),
    units: num(parcel.NumOfUnits),
    sqftMain: num(parcel.SqftMain),
    sqftLot: num(parcel.SqftLot),
    zoning: str(parcel.ZoningPDB),
    taxStatus: str(parcel.TaxStatus),
    assessedYear: num(parcel.CurrentRoll_BaseYear),
    assessedLand: num(parcel.CurrentRoll_LandValue),
    assessedImprovements: num(parcel.CurrentRoll_ImpValue),
    legalDescription: str(parcel.LegalDescription),
    sourceLabel: "LA County Assessor (official)",
    sourceUrl: `https://portal.assessor.lacounty.gov/parceldetail/${parcel.AIN}`,
  };
}
