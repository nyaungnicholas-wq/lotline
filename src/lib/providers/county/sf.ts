import "server-only";
import type { CountyRecord } from "./types";

/**
 * San Francisco Assessor adapter (DATA_STRATEGY.md §3 — official government
 * data). Queries the "Assessor Historical Secured Property Tax Rolls"
 * dataset (wv5m-vpq2) on DataSF's Socrata API — keyless, official, one
 * request per lookup.
 *
 * Data notes (probed live):
 *   - property_location is messy uppercase with the street number zero-padded
 *     to 4 digits, e.g. "0000 0301 MISSION             ST0003C". We match with
 *     both the padded and space-delimited forms so a bare "%601 LOMBARD%"
 *     can't over-match "2601 LOMBARD".
 *   - All numerics arrive as strings ("461535.0"); "0.0" means not recorded.
 *   - Confirmed field names: assessed_land_value, assessed_improvement_value,
 *     year_property_built, use_definition, zoning_code, lot_area,
 *     property_area, number_of_bedrooms/bathrooms/units.
 *   - NO owner name and NO tax-payment status in this dataset — we return
 *     neither.
 */

const DATASET = "https://data.sfgov.org/resource/wv5m-vpq2.json";
const DATASET_PAGE =
  "https://data.sfgov.org/Housing-and-Buildings/Assessor-Historical-Secured-Property-Tax-Rolls/wv5m-vpq2";
const FETCH_TIMEOUT_MS = 8000;

interface SfRollRow {
  closed_roll_year?: string;
  property_location?: string;
  parcel_number?: string;
  use_definition?: string;
  year_property_built?: string;
  number_of_bathrooms?: string;
  number_of_bedrooms?: string;
  number_of_units?: string;
  zoning_code?: string;
  lot_area?: string;
  property_area?: string;
  assessed_land_value?: string;
  assessed_improvement_value?: string;
}

/** Socrata numerics are strings; 0/blank → undefined (not recorded). */
function num(v: string | undefined): number | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function str(v: string | undefined): string | undefined {
  const s = v?.trim();
  return s ? s : undefined;
}

/** Street-type suffixes stripped from the query (the roll pads them away). */
const SUFFIXES = new Set([
  "ST", "STREET", "AVE", "AVENUE", "BLVD", "BOULEVARD", "DR", "DRIVE",
  "RD", "ROAD", "WAY", "CT", "COURT", "PL", "PLACE", "LN", "LANE",
  "TER", "TERRACE", "HWY", "CIR", "CIRCLE", "ALY", "ALLEY", "SQ", "SQUARE",
]);

/** "601 Lombard St #4" → { num: "601", name: "LOMBARD" }. */
function parseStreet(line1: string): { num: string; name: string } | null {
  const cleaned = line1
    .toUpperCase()
    .replace(/[.,#]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const m = cleaned.match(/^(\d+)\s+(.+)$/);
  if (!m) return null;
  const tokens = m[2]
    .replace(/\b(APT|UNIT|STE|SUITE|FL|FLOOR|NO)\b.*$/, "")
    .trim()
    .split(" ")
    .filter(Boolean);
  if (tokens.length > 1 && SUFFIXES.has(tokens[tokens.length - 1])) tokens.pop();
  const name = tokens.join(" ");
  return name ? { num: m[1], name } : null;
}

/** SoQL string literals escape single quotes by doubling them. */
const soqlEscape = (s: string) => s.replace(/'/g, "''");

/**
 * Look up the newest assessment-roll row for a San Francisco address.
 * Returns null (never throws) when out of scope, no match, or DataSF is down.
 */
export async function lookupSF(address: {
  line1: string;
  city: string;
  state: string;
}): Promise<CountyRecord | null> {
  if (address.state.trim().toUpperCase() !== "CA") return null;
  if (address.city.trim().toLowerCase() !== "san francisco") return null;
  const street = parseStreet(address.line1);
  if (!street) return null;

  const name = soqlEscape(street.name);
  const padded = street.num.padStart(4, "0");
  // Padded form is what the roll actually uses; the space-delimited form is a
  // fallback in case of format drift. Both anchor the full street number.
  const where =
    `upper(property_location) LIKE '%${padded} ${name}%'` +
    ` OR upper(property_location) LIKE '% ${soqlEscape(street.num)} ${name}%'`;
  const params = new URLSearchParams({
    $where: where,
    $order: "closed_roll_year DESC",
    $limit: "1",
  });

  let rows: SfRollRow[];
  try {
    const res = await fetch(`${DATASET}?${params.toString()}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const body = (await res.json()) as unknown;
    rows = Array.isArray(body) ? (body as SfRollRow[]) : [];
  } catch {
    return null;
  }

  const row = rows[0];
  if (!row?.parcel_number) return null;

  return {
    county: "San Francisco",
    apn: row.parcel_number,
    useType: str(row.use_definition),
    yearBuilt: num(row.year_property_built),
    beds: num(row.number_of_bedrooms),
    baths: num(row.number_of_bathrooms),
    units: num(row.number_of_units),
    sqftMain: num(row.property_area),
    sqftLot: num(row.lot_area),
    zoning: str(row.zoning_code),
    // taxStatus: not published in this dataset — stays undefined (honest).
    assessedYear: num(row.closed_roll_year),
    assessedLand: num(row.assessed_land_value),
    assessedImprovements: num(row.assessed_improvement_value),
    sourceLabel: "SF Assessor roll via DataSF (official)",
    sourceUrl: DATASET_PAGE,
  };
}
