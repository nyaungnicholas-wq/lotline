import { Rng } from "@/lib/prng";
import type {
  Address,
  Comp,
  CompAdjustment,
  Condition,
  Property,
  PropertySummary,
  PropertyStatus,
  PropertyType,
  SaleEvent,
  TaxRecord,
} from "@/lib/types";

/**
 * Synthetic, deterministic demo dataset. Generated once at module load with a
 * seeded PRNG so server and client render identically. These are NOT real
 * listings — addresses, prices, and parcels are fabricated for demonstration.
 */

interface Metro {
  city: string;
  state: string;
  zipPrefix: string;
  lat: number;
  lng: number;
  basePsf: number; // baseline $/sqft
  taxRate: number; // effective property tax rate
  neighborhoods: string[];
  streets: string[];
}

const METROS: Metro[] = [
  {
    city: "Austin",
    state: "TX",
    zipPrefix: "787",
    lat: 30.2672,
    lng: -97.7431,
    basePsf: 332,
    taxRate: 0.0181,
    neighborhoods: ["Travis Heights", "Mueller", "Zilker", "Crestview", "Bouldin Creek"],
    streets: ["Cypress Bend Dr", "Live Oak Ln", "Barton Springs Rd", "Wilshire Blvd", "Pecan Grove Way"],
  },
  {
    city: "Denver",
    state: "CO",
    zipPrefix: "802",
    lat: 39.7392,
    lng: -104.9903,
    basePsf: 372,
    taxRate: 0.0052,
    neighborhoods: ["Wash Park", "Berkeley", "Sloan's Lake", "Cherry Creek", "Highlands"],
    streets: ["Tennyson St", "Gaylord St", "Quitman St", "Vine St", "Stuart St"],
  },
  {
    city: "Phoenix",
    state: "AZ",
    zipPrefix: "850",
    lat: 33.4484,
    lng: -112.074,
    basePsf: 276,
    taxRate: 0.0064,
    neighborhoods: ["Arcadia", "Encanto", "Willo", "Roosevelt", "Coronado"],
    streets: ["E Cambridge Ave", "N 7th St", "W Palm Ln", "E Coronado Rd", "N Central Ave"],
  },
  {
    city: "Tampa",
    state: "FL",
    zipPrefix: "336",
    lat: 27.9506,
    lng: -82.4572,
    basePsf: 294,
    taxRate: 0.009,
    neighborhoods: ["Hyde Park", "Seminole Heights", "Davis Islands", "Palma Ceia", "Riverside Heights"],
    streets: ["Bayshore Blvd", "W Swann Ave", "Florida Ave", "S Willow Ave", "Rome Ave"],
  },
  {
    city: "Nashville",
    state: "TN",
    zipPrefix: "372",
    lat: 36.1627,
    lng: -86.7816,
    basePsf: 304,
    taxRate: 0.0066,
    neighborhoods: ["East Nashville", "12 South", "Germantown", "The Nations", "Sylvan Park",],
    streets: ["Eastland Ave", "Linden Ave", "5th Ave N", "Wedgewood Ave", "Park Ave"],
  },
  {
    city: "Raleigh",
    state: "NC",
    zipPrefix: "276",
    lat: 35.7796,
    lng: -78.6382,
    basePsf: 252,
    taxRate: 0.0078,
    neighborhoods: ["Five Points", "Oakwood", "Boylan Heights", "Mordecai", "Hayes Barton"],
    streets: ["Glenwood Ave", "Oberlin Rd", "Bloodworth St", "Whitaker Mill Rd", "Fairview Rd"],
  },
];

const TYPES: PropertyType[] = ["single_family", "single_family", "single_family", "condo", "townhouse", "multi_family"];
const CONDITIONS: Condition[] = ["pristine", "updated", "average", "dated", "distressed"];
const STATUSES: PropertyStatus[] = ["for_sale", "for_sale", "pending", "off_market"];

const CONDITION_VALUE_FACTOR: Record<Condition, number> = {
  pristine: 1.12,
  updated: 1.05,
  average: 1.0,
  dated: 0.92,
  distressed: 0.8,
};

const FEATURE_POOL = [
  "Quartz countertops",
  "Hardwood floors",
  "Open floor plan",
  "Chef's kitchen",
  "Primary suite on main",
  "Two-car garage",
  "Covered patio",
  "Solar panels",
  "Smart thermostat",
  "Tankless water heater",
  "Fenced backyard",
  "Walk-in closets",
  "Vaulted ceilings",
  "Renovated bathrooms",
  "Mature landscaping",
  "EV charger",
];

function pad(n: number, len: number): string {
  return String(n).padStart(len, "0");
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function buildTaxHistory(
  rng: Rng,
  currentAssessed: number,
  rate: number,
): TaxRecord[] {
  const years = 6;
  const records: TaxRecord[] = [];
  // Work backwards from the latest assessment with 3–9% annual growth.
  const growth = rng.range(0.03, 0.09);
  const thisYear = 2025;
  let assessed = currentAssessed;
  const scratch: { year: number; assessedValue: number }[] = [];
  for (let i = 0; i < years; i++) {
    scratch.push({ year: thisYear - i, assessedValue: Math.round(assessed) });
    assessed = assessed / (1 + growth);
  }
  scratch.reverse();
  for (const { year, assessedValue } of scratch) {
    const landShare = rng.range(0.25, 0.42);
    const landValue = Math.round(assessedValue * landShare);
    const improvementValue = assessedValue - landValue;
    const effectiveRate = rate * rng.range(0.97, 1.03);
    records.push({
      year,
      assessedValue,
      landValue,
      improvementValue,
      taxAmount: Math.round(assessedValue * effectiveRate),
      effectiveRate: Number(effectiveRate.toFixed(5)),
    });
  }
  return records;
}

function buildSaleHistory(rng: Rng, value: number, status: PropertyStatus): SaleEvent[] {
  const events: SaleEvent[] = [];
  const lastSaleYear = 2025 - rng.int(2, 9);
  const lastSalePrice = Math.round((value / Math.pow(1.06, 2025 - lastSaleYear)) / 1000) * 1000;
  events.push({ date: `${lastSaleYear}-${pad(rng.int(1, 12), 2)}-${pad(rng.int(1, 28), 2)}`, price: lastSalePrice, kind: "sold" });
  const priorYear = lastSaleYear - rng.int(4, 9);
  const priorPrice = Math.round((lastSalePrice / Math.pow(1.05, lastSaleYear - priorYear)) / 1000) * 1000;
  events.unshift({ date: `${priorYear}-${pad(rng.int(1, 12), 2)}-${pad(rng.int(1, 28), 2)}`, price: priorPrice, kind: "sold" });
  if (status === "for_sale" || status === "pending") {
    events.push({ date: "2025-05-" + pad(rng.int(1, 28), 2), price: Math.round(value / 1000) * 1000, kind: "listed" });
  }
  return events;
}

function buildComps(
  rng: Rng,
  subject: {
    geo: { lat: number; lng: number };
    sqft: number;
    beds: number;
    baths: number;
    lotSqft: number;
    yearBuilt: number;
    psf: number;
  },
  metro: Metro,
  count: number,
): Comp[] {
  const comps: Comp[] = [];
  const marginalPsf = subject.psf * 0.85; // marginal value of a sqft
  for (let i = 0; i < count; i++) {
    const street = rng.pick(metro.streets);
    const num = rng.int(100, 9899);
    const sqft = Math.round(subject.sqft * rng.range(0.85, 1.18));
    const beds = Math.max(2, subject.beds + rng.int(-1, 1));
    const baths = Math.max(1, subject.baths + rng.pick([-1, -0.5, 0, 0, 0.5, 1]));
    const lotSqft = Math.round(subject.lotSqft * rng.range(0.8, 1.25));
    const yearBuilt = subject.yearBuilt + rng.int(-12, 12);
    const compPsf = subject.psf * rng.range(0.9, 1.12);
    const soldPrice = Math.round((sqft * compPsf) / 1000) * 1000;
    const pricePerSqft = Math.round(soldPrice / sqft);
    const distanceMi = Number(rng.range(0.2, 1.8).toFixed(2));
    const monthsAgo = rng.int(1, 11);
    const soldDate = `2025-${pad(12 - monthsAgo > 0 ? 12 - monthsAgo : 1, 2)}-${pad(rng.int(1, 28), 2)}`;

    // Adjustments make the comp comparable to the SUBJECT.
    const adjustments: CompAdjustment[] = [];
    const sqftDiff = subject.sqft - sqft;
    if (Math.abs(sqftDiff) > 30)
      adjustments.push({ label: `Size ${sqftDiff > 0 ? "+" : ""}${sqftDiff} sqft`, amount: Math.round((sqftDiff * marginalPsf) / 500) * 500 });
    const ageDiff = subject.yearBuilt - yearBuilt;
    if (Math.abs(ageDiff) >= 2)
      adjustments.push({ label: `Age ${ageDiff > 0 ? "newer" : "older"} ${Math.abs(ageDiff)}y`, amount: Math.round((ageDiff * 900) / 500) * 500 });
    const bathDiff = subject.baths - baths;
    if (Math.abs(bathDiff) >= 0.5)
      adjustments.push({ label: `Baths ${bathDiff > 0 ? "+" : ""}${bathDiff}`, amount: Math.round(bathDiff * 12000) });
    const lotDiff = subject.lotSqft - lotSqft;
    if (Math.abs(lotDiff) > 1200)
      adjustments.push({ label: `Lot ${lotDiff > 0 ? "+" : ""}${(lotDiff / 1000).toFixed(1)}k sqft`, amount: Math.round((lotDiff * 6) / 500) * 500 });

    const totalAdj = adjustments.reduce((s, a) => s + a.amount, 0);
    const adjustedPrice = soldPrice + totalAdj;

    // Similarity falls with relative adjustment size and distance.
    const adjRatio = Math.abs(totalAdj) / soldPrice;
    const similarity = Math.round(Math.max(58, Math.min(98, 98 - adjRatio * 140 - distanceMi * 6)));

    comps.push({
      id: `comp-${i}-${num}`,
      address: { line1: `${num} ${street}`, city: metro.city, state: metro.state, zip: `${metro.zipPrefix}${pad(rng.int(1, 49), 2)}` },
      geo: { lat: subject.geo.lat + rng.range(-0.02, 0.02), lng: subject.geo.lng + rng.range(-0.02, 0.02) },
      distanceMi,
      soldDate,
      soldPrice,
      beds,
      baths,
      sqft,
      lotSqft,
      yearBuilt,
      pricePerSqft,
      similarity,
      adjustments,
      adjustedPrice,
    });
  }
  return comps.sort((a, b) => b.similarity - a.similarity);
}

function buildProperty(index: number): Property {
  const rng = new Rng(`lotline-prop-${index}`);
  const metro = METROS[index % METROS.length]!; // modulo guarantees in-range
  const type = rng.pick(TYPES);
  const condition = rng.pick(CONDITIONS);
  const status = rng.pick(STATUSES);

  const street = rng.pick(metro.streets);
  const houseNum = rng.int(100, 9899);
  const neighborhood = rng.pick(metro.neighborhoods);
  const zip = `${metro.zipPrefix}${pad(rng.int(1, 49), 2)}`;
  const address: Address = { line1: `${houseNum} ${street}`, city: metro.city, state: metro.state, zip };

  const isCondo = type === "condo";
  const isMulti = type === "multi_family";
  const beds = isCondo ? rng.int(1, 3) : rng.int(2, 5);
  const baths = isCondo ? rng.pick([1, 1.5, 2]) : rng.pick([2, 2.5, 3, 3.5, 4]);
  const sqft = isCondo ? rng.step(720, 1500, 10) : isMulti ? rng.step(2200, 4200, 10) : rng.step(1300, 3600, 10);
  const lotSqft = isCondo ? 0 : rng.step(4000, 14000, 100);
  const yearBuilt = rng.int(1948, 2021);
  const stories = isCondo ? 1 : rng.pick([1, 1, 2, 2, 3]);
  const parking = isCondo ? rng.int(0, 1) : rng.int(1, 3);

  const psf = metro.basePsf * CONDITION_VALUE_FACTOR[condition] * rng.range(0.92, 1.12);
  const estimatedValue = Math.round((sqft * psf) / 1000) * 1000;
  const spread = rng.range(0.04, 0.08);
  const estimatedValueLow = Math.round((estimatedValue * (1 - spread)) / 1000) * 1000;
  const estimatedValueHigh = Math.round((estimatedValue * (1 + spread)) / 1000) * 1000;
  const listPrice = status === "for_sale" || status === "pending" ? Math.round((estimatedValue * rng.range(0.98, 1.05)) / 1000) * 1000 : undefined;
  const rentEstimate = Math.round((estimatedValue * rng.range(0.004, 0.0065)) / 25) * 25;
  const hoaMonthly = isCondo ? rng.step(180, 520, 10) : isMulti ? 0 : rng.chance(0.25) ? rng.step(40, 180, 10) : 0;
  const pricePerSqft = Math.round(estimatedValue / sqft);

  const assessedLatest = Math.round(estimatedValue * rng.range(0.82, 0.95));
  const taxHistory = buildTaxHistory(rng, assessedLatest, metro.taxRate);
  const saleHistory = buildSaleHistory(rng, estimatedValue, status);
  const comps = buildComps(rng, { geo: { lat: metro.lat, lng: metro.lng }, sqft, beds, baths, lotSqft, yearBuilt, psf }, metro, rng.int(5, 7));

  const features = rng.shuffle(FEATURE_POOL).slice(0, rng.int(5, 8));
  const schoolRating = rng.int(4, 10);
  const walkScore = rng.int(28, 96);
  const daysOnMarket = status === "for_sale" ? rng.int(2, 64) : undefined;

  const description = `${conditionPhrase(condition)} ${typePhrase(type)} in ${neighborhood}, ${metro.city}. ` +
    `${beds} bed / ${baths} bath across ${sqft.toLocaleString()} sqft${lotSqft ? ` on a ${(lotSqft / 1000).toFixed(1)}k sqft lot` : ""}, built in ${yearBuilt}. ` +
    `${features.slice(0, 3).join(", ")}.`;

  const id = `p-${pad(index + 1, 3)}`;
  const slug = `${slugify(address.line1)}-${slugify(metro.city)}-${metro.state.toLowerCase()}`;

  return {
    id,
    slug,
    address,
    geo: { lat: metro.lat + rng.range(-0.06, 0.06), lng: metro.lng + rng.range(-0.06, 0.06) },
    type,
    status,
    listPrice,
    estimatedValue,
    estimatedValueLow,
    estimatedValueHigh,
    rentEstimate,
    beds,
    baths,
    sqft,
    lotSqft,
    yearBuilt,
    stories,
    parking,
    condition,
    hoaMonthly,
    neighborhood,
    schoolRating,
    walkScore,
    description,
    features,
    pricePerSqft,
    daysOnMarket,
    taxHistory,
    saleHistory,
    comps,
  };
}

function conditionPhrase(c: Condition): string {
  return {
    pristine: "Beautifully maintained",
    updated: "Tastefully updated",
    average: "Solid, well-kept",
    dated: "Original-condition",
    distressed: "Value-add",
  }[c];
}

function typePhrase(t: PropertyType): string {
  return {
    single_family: "single-family home",
    condo: "condo",
    townhouse: "townhouse",
    multi_family: "multi-family property",
    land: "lot",
  }[t];
}

/** Materialized dataset (deterministic). */
export const ALL_PROPERTIES: Property[] = Array.from({ length: 18 }, (_, i) => buildProperty(i));

export function summarize(p: Property): PropertySummary {
  return {
    id: p.id,
    slug: p.slug,
    address: p.address,
    geo: p.geo,
    type: p.type,
    status: p.status,
    estimatedValue: p.estimatedValue,
    listPrice: p.listPrice,
    beds: p.beds,
    baths: p.baths,
    sqft: p.sqft,
    pricePerSqft: p.pricePerSqft,
    neighborhood: p.neighborhood,
    condition: p.condition,
  };
}

export function getById(id: string): Property | undefined {
  return ALL_PROPERTIES.find((p) => p.id === id);
}

export function getBySlug(slug: string): Property | undefined {
  return ALL_PROPERTIES.find((p) => p.slug === slug);
}

/** Resolve either an id (p-001) or a slug. */
export function resolveProperty(idOrSlug: string): Property | undefined {
  return getById(idOrSlug) ?? getBySlug(idOrSlug);
}
