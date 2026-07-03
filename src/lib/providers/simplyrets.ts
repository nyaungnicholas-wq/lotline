import "server-only";
import type {
  Comp,
  CompAdjustment,
  PlaceSuggestion,
  Property,
  PropertyStatus,
  PropertySummary,
  SaleEvent,
} from "@/lib/types";
import type { PropertyProvider, SearchFilters } from "./types";

/**
 * MLS adapter (DATA_STRATEGY.md §1). Targets the SimplyRETS API — a multi-MLS
 * aggregator whose FREE demo dataset (basic auth simplyrets/simplyrets) lets us
 * build and verify the full RESO-shaped integration before a real MLS/IDX
 * agreement exists. Once the brokerage feed is approved, set
 * SIMPLYRETS_API_KEY / SIMPLYRETS_API_SECRET (or point MLS_RESO_BASE_URL at the
 * vendor endpoint) and the same mapping serves live listings.
 *
 * Honesty: with the public demo credentials the listings are SimplyRETS test
 * fixtures, so `isLive` stays false and the demo banner shows. Real credentials
 * flip it to live.
 */

const DEMO_CRED = "simplyrets";

function baseUrl(): string {
  return (process.env.MLS_RESO_BASE_URL || "https://api.simplyrets.com").replace(/\/$/, "");
}

function credentials(): { key: string; secret: string; isDemoFeed: boolean } {
  const key = process.env.SIMPLYRETS_API_KEY || DEMO_CRED;
  const secret = process.env.SIMPLYRETS_API_SECRET || DEMO_CRED;
  return { key, secret, isDemoFeed: key === DEMO_CRED && secret === DEMO_CRED };
}

export function isMlsDemoFeed(): boolean {
  return credentials().isDemoFeed;
}

export const MLS_SOURCE_LABEL = () =>
  credentials().isDemoFeed ? "MLS (SimplyRETS test feed)" : "MLS (SimplyRETS)";

/* ── SimplyRETS response shapes (only the fields we use; verified live) ── */

interface SrAddress {
  full?: string;
  city?: string;
  state?: string;
  postalCode?: string;
}

interface SrListing {
  mlsId: number;
  listingId?: string;
  listPrice?: number;
  listDate?: string;
  modified?: string;
  remarks?: string;
  photos?: string[];
  address?: SrAddress;
  geo?: { lat?: number; lng?: number; county?: string; marketArea?: string };
  mls?: { status?: string; daysOnMarket?: number; area?: string };
  association?: { fee?: number };
  agent?: { firstName?: string; lastName?: string };
  office?: { name?: string | null };
  sales?: { closeDate?: string; closePrice?: number } | null;
  tax?: { id?: string; taxAnnualAmount?: number; taxYear?: number } | null;
  property?: {
    area?: number;
    bedrooms?: number;
    bathsFull?: number;
    bathsHalf?: number;
    bathrooms?: string | number | null;
    yearBuilt?: number;
    stories?: number;
    lotSizeArea?: number | null;
    acres?: number | null;
    type?: string;
    subType?: string | null;
    style?: string;
    subdivision?: string;
    roof?: string;
    foundation?: string;
    heating?: string;
    pool?: string;
    view?: string;
    fireplaces?: number | string | null;
    exteriorFeatures?: string;
    interiorFeatures?: string;
    parking?: { spaces?: number | null };
  };
}

/* ── state + status + type mapping ── */

const STATE_ABBR: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA",
  colorado: "CO", connecticut: "CT", delaware: "DE", florida: "FL", georgia: "GA",
  hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA",
  kansas: "KS", kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD",
  massachusetts: "MA", michigan: "MI", minnesota: "MN", mississippi: "MS",
  missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV",
  "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM", "new york": "NY",
  "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK",
  oregon: "OR", pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC",
  "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT", vermont: "VT",
  virginia: "VA", washington: "WA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY",
};

function stateAbbr(state?: string): string {
  if (!state) return "";
  if (state.length === 2) return state.toUpperCase();
  return STATE_ABBR[state.toLowerCase()] ?? state;
}

function mapStatus(status?: string): PropertyStatus {
  switch ((status ?? "").toLowerCase()) {
    case "pending":
    case "activeundercontract":
      return "pending";
    case "closed":
    case "sold":
      return "sold";
    case "expired":
    case "withdrawn":
    case "canceled":
      return "off_market";
    default:
      return "for_sale"; // Active / ComingSoon
  }
}

function mapType(l: SrListing): Property["type"] {
  const t = `${l.property?.type ?? ""} ${l.property?.subType ?? ""}`.toLowerCase();
  if (t.includes("condo")) return "condo";
  if (t.includes("town")) return "townhouse";
  if (t.includes("multi") || t.includes("duplex")) return "multi_family";
  if (t.includes("land") || t.includes("lot")) return "land";
  return "single_family";
}

function baths(l: SrListing): number {
  const p = l.property;
  if (!p) return 0;
  const full = p.bathsFull ?? 0;
  const half = p.bathsHalf ?? 0;
  if (full + half > 0) return full + half * 0.5;
  const b = Number(p.bathrooms);
  return Number.isFinite(b) ? b : 0;
}

function splitFeatures(csv?: string): string[] {
  return (csv ?? "")
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function mapFeatures(l: SrListing): string[] {
  const p = l.property;
  const out: string[] = [];
  if (p?.style) out.push(p.style);
  if (p?.pool) out.push("Pool");
  if (Number(p?.fireplaces) > 0) out.push("Fireplace");
  if (p?.view) out.push(`${p.view} view`);
  if (p?.roof) out.push(`${p.roof} roof`);
  if (p?.foundation) out.push(`${p.foundation} foundation`);
  if (p?.heating) out.push(`${p.heating}`);
  out.push(...splitFeatures(p?.exteriorFeatures).slice(0, 3));
  out.push(...splitFeatures(p?.interiorFeatures).slice(0, 3));
  return [...new Set(out)].slice(0, 12);
}

function lotSqft(l: SrListing): number {
  const p = l.property;
  if (p?.lotSizeArea && p.lotSizeArea > 0) return Math.round(p.lotSizeArea);
  if (p?.acres && p.acres > 0) return Math.round(p.acres * 43_560);
  return 0;
}

const mlsPropertyId = (l: SrListing) => `mls-${l.mlsId}`;

/* ── comps: sold listings from the same feed, RentCast-style adjustments ── */

function adjustmentsFor(
  subject: { sqft: number; yearBuilt: number; psf: number },
  comp: { sqft: number; yearBuilt: number; soldPrice: number },
): { adjustments: CompAdjustment[]; adjustedPrice: number } {
  const adjustments: CompAdjustment[] = [];
  if (subject.psf > 0) {
    const marginalPsf = subject.psf * 0.85;
    const sqftDiff = subject.sqft - comp.sqft;
    if (Math.abs(sqftDiff) > 50)
      adjustments.push({
        label: `Size ${sqftDiff > 0 ? "+" : ""}${sqftDiff} sqft`,
        amount: Math.round((sqftDiff * marginalPsf) / 500) * 500,
      });
    const ageDiff = subject.yearBuilt - comp.yearBuilt;
    if (Math.abs(ageDiff) >= 3 && comp.yearBuilt > 0)
      adjustments.push({
        label: `Age ${ageDiff > 0 ? "newer" : "older"} ${Math.abs(ageDiff)}y`,
        amount: Math.round((ageDiff * 900) / 500) * 500,
      });
  }
  const adjustedPrice = comp.soldPrice + adjustments.reduce((s, a) => s + a.amount, 0);
  return { adjustments, adjustedPrice };
}

function distanceMi(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 3958.8;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

function mapComp(subjectProp: Property, l: SrListing): Comp | null {
  const soldPrice = l.sales?.closePrice ?? 0;
  const sqft = l.property?.area ?? 0;
  if (soldPrice <= 0 || sqft <= 0) return null;
  const yearBuilt = l.property?.yearBuilt ?? 0;
  const subject = {
    sqft: subjectProp.sqft,
    yearBuilt: subjectProp.yearBuilt,
    psf: subjectProp.pricePerSqft,
  };
  const { adjustments, adjustedPrice } = adjustmentsFor(subject, { sqft, yearBuilt, soldPrice });
  const geo = { lat: l.geo?.lat ?? 0, lng: l.geo?.lng ?? 0 };
  // Similarity from size/age closeness — the demo feed has no correlation score.
  const sizeCloseness = subject.sqft > 0 ? 1 - Math.min(1, Math.abs(sqft - subject.sqft) / subject.sqft) : 0.5;
  const ageCloseness = 1 - Math.min(1, Math.abs(yearBuilt - subject.yearBuilt) / 60);
  const similarity = Math.round(40 + sizeCloseness * 35 + ageCloseness * 25);
  return {
    id: mlsPropertyId(l),
    address: {
      line1: l.address?.full ?? "Unknown",
      city: l.address?.city ?? "",
      state: stateAbbr(l.address?.state),
      zip: l.address?.postalCode ?? "",
    },
    geo,
    distanceMi: Number(
      (geo.lat && subjectProp.geo.lat ? distanceMi(subjectProp.geo, geo) : 0).toFixed(2),
    ),
    soldDate: (l.sales?.closeDate ?? "").slice(0, 10),
    soldPrice,
    beds: l.property?.bedrooms ?? 0,
    baths: baths(l),
    sqft,
    lotSqft: lotSqft(l),
    yearBuilt,
    pricePerSqft: Math.round(soldPrice / sqft),
    similarity,
    adjustments,
    adjustedPrice,
  };
}

/* ── listing → Property ── */

function mapListing(l: SrListing): Property {
  const sqft = l.property?.area ?? 0;
  const listPrice = l.listPrice ?? 0;
  const status = mapStatus(l.mls?.status);
  const state = stateAbbr(l.address?.state);
  const neighborhood = l.property?.subdivision || l.mls?.area || l.geo?.marketArea || l.address?.city || "";
  const agentName = [l.agent?.firstName, l.agent?.lastName].filter(Boolean).join(" ");

  const saleHistory: SaleEvent[] = [];
  if (l.listDate)
    saleHistory.push({ date: l.listDate.slice(0, 10), price: listPrice, kind: "listed" });
  if (l.sales?.closeDate && l.sales.closePrice)
    saleHistory.push({ date: l.sales.closeDate.slice(0, 10), price: l.sales.closePrice, kind: "sold" });
  saleHistory.sort((a, b) => a.date.localeCompare(b.date));

  // MLS carries the current tax bill, not the assessment history. One honest row.
  const taxHistory =
    l.tax?.taxAnnualAmount && l.tax.taxYear
      ? [
          {
            year: l.tax.taxYear,
            assessedValue: 0, // not in the feed — UI shows "—"
            landValue: 0,
            improvementValue: 0,
            taxAmount: l.tax.taxAnnualAmount,
            effectiveRate: 0,
          },
        ]
      : [];

  return {
    id: mlsPropertyId(l),
    slug: mlsPropertyId(l),
    address: {
      line1: l.address?.full ?? `MLS #${l.listingId ?? l.mlsId}`,
      city: l.address?.city ?? "",
      state,
      zip: l.address?.postalCode ?? "",
    },
    geo: { lat: l.geo?.lat ?? 0, lng: l.geo?.lng ?? 0 },
    type: mapType(l),
    status,
    listPrice: status === "sold" ? undefined : listPrice || undefined,
    // MLS has no AVM — the list price is the only market figure the feed asserts.
    estimatedValue: (status === "sold" ? l.sales?.closePrice : listPrice) || listPrice,
    estimatedValueLow: (status === "sold" ? l.sales?.closePrice : listPrice) || listPrice,
    estimatedValueHigh: (status === "sold" ? l.sales?.closePrice : listPrice) || listPrice,
    rentEstimate: 0, // not an MLS field — UI shows "—"
    beds: l.property?.bedrooms ?? 0,
    baths: baths(l),
    sqft,
    lotSqft: lotSqft(l),
    yearBuilt: l.property?.yearBuilt ?? 0,
    stories: l.property?.stories && l.property.stories > 0 ? Math.round(l.property.stories) : 1,
    parking: Math.round(l.property?.parking?.spaces ?? 0),
    condition: "average", // MLS has no condition signal — the Inspector reads the photos
    hoaMonthly: l.association?.fee ? Math.round(l.association.fee / 12) : 0,
    neighborhood,
    schoolRating: 0, // not in the feed — UI shows "—"
    walkScore: 0,
    description: (l.remarks ?? "").trim() || `MLS listing #${l.listingId ?? l.mlsId} in ${neighborhood}.`,
    features: mapFeatures(l),
    pricePerSqft: sqft > 0 && listPrice > 0 ? Math.round(listPrice / sqft) : 0,
    daysOnMarket: l.mls?.daysOnMarket ?? undefined,
    taxHistory,
    saleHistory,
    comps: [], // filled from sold listings by the provider
    photos: (l.photos ?? []).filter((p) => p.startsWith("https://")),
    mlsNumber: String(l.listingId ?? l.mlsId),
    listingAgent: agentName ? { name: agentName, office: l.office?.name ?? undefined } : undefined,
    source: "mls",
  };
}

/* ── fetch layer: free demo feed, but still cached + failure-tolerant ── */

const TTL_MS = 5 * 60_000;
const cache = new Map<string, { at: number; data: unknown }>();
const inflight = new Map<string, Promise<unknown>>();

async function srGet<T>(pathname: string, params: Record<string, string> = {}): Promise<T> {
  const { key, secret } = credentials();
  const qs = new URLSearchParams(params).toString();
  const url = `${baseUrl()}${pathname}${qs ? `?${qs}` : ""}`;

  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.data as T;
  const existing = inflight.get(url) as Promise<T> | undefined;
  if (existing) return existing;

  const promise = (async () => {
    const res = await fetch(url, {
      headers: { Authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}` },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`SimplyRETS ${pathname} -> HTTP ${res.status}`);
    const data = (await res.json()) as T;
    cache.set(url, { at: Date.now(), data });
    return data;
  })();
  inflight.set(url, promise);
  try {
    return await promise;
  } finally {
    inflight.delete(url);
  }
}

async function activeListings(): Promise<SrListing[]> {
  return srGet<SrListing[]>("/properties", { limit: "40", status: "Active" });
}

async function soldListings(): Promise<SrListing[]> {
  return srGet<SrListing[]>("/properties", { limit: "40", status: "Closed" });
}

/** Fetch one listing by our `mls-<id>` property id. Null when absent/unavailable. */
export async function mlsGetById(id: string): Promise<Property | null> {
  const mlsId = id.replace(/^mls-/, "");
  if (!/^\d+$/.test(mlsId)) return null;
  let listing: SrListing;
  try {
    listing = await srGet<SrListing>(`/properties/${mlsId}`);
  } catch {
    return null;
  }
  if (!listing?.mlsId) return null;
  const property = mapListing(listing);

  // CMA from the feed itself: closed sales, nearest/most similar first.
  try {
    const sold = await soldListings();
    property.comps = sold
      .filter((s) => s.mlsId !== listing.mlsId)
      .map((s) => mapComp(property, s))
      .filter((c): c is Comp => c !== null)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 7);
  } catch {
    // comps are enriching — a hiccup degrades to an empty comp set, not a crash
  }
  return property;
}

/** All active MLS listings, already mapped (for the /mls feed page). */
export async function mlsList(): Promise<Property[]> {
  const listings = await activeListings();
  return listings.map(mapListing);
}

const isMlsId = (idOrSlug: string) => /^mls-\d+$/.test(idOrSlug);
export { isMlsId };

/**
 * Full PropertyProvider over SimplyRETS — activate app-wide with
 * DATA_PROVIDER=mls (DATA_STRATEGY.md §1 "Lotline mapping").
 */
export class SimplyRetsProvider implements PropertyProvider {
  readonly mode = "mls" as const;
  // The public demo credentials serve test fixtures, not real listings — keep
  // the honesty banner up. Real credentials flip this to live.
  readonly isLive = !isMlsDemoFeed();
  readonly canResolveAddress = false;
  readonly label = MLS_SOURCE_LABEL();

  async list(): Promise<PropertySummary[]> {
    return (await mlsList()).map(summarizeMls);
  }

  async get(idOrSlug: string): Promise<Property | null> {
    if (isMlsId(idOrSlug)) return mlsGetById(idOrSlug);
    const all = await mlsList();
    const q = idOrSlug.trim().toLowerCase();
    const hit = all.find(
      (p) => p.slug === idOrSlug || p.address.line1.toLowerCase() === q || p.mlsNumber === idOrSlug,
    );
    return hit ? mlsGetById(hit.id) : null;
  }

  async search(filters: SearchFilters): Promise<PropertySummary[]> {
    const q = (filters.query ?? "").trim().toLowerCase();
    let results = (await mlsList()).filter((p) => {
      if (q) {
        const hay =
          `${p.address.line1} ${p.address.city} ${p.address.state} ${p.address.zip} ${p.neighborhood}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filters.type && p.type !== filters.type) return false;
      if (filters.status && p.status !== filters.status) return false;
      const price = p.listPrice ?? p.estimatedValue;
      if (filters.minPrice && price < filters.minPrice) return false;
      if (filters.maxPrice && price > filters.maxPrice) return false;
      if (filters.minBeds && p.beds < filters.minBeds) return false;
      return true;
    });
    const priceOf = (p: Property) => p.listPrice ?? p.estimatedValue;
    switch (filters.sort) {
      case "price_asc":
        results = results.sort((a, b) => priceOf(a) - priceOf(b));
        break;
      case "price_desc":
        results = results.sort((a, b) => priceOf(b) - priceOf(a));
        break;
      case "psf_asc":
        results = results.sort((a, b) => a.pricePerSqft - b.pricePerSqft);
        break;
      case "ppsf_desc":
        results = results.sort((a, b) => b.pricePerSqft - a.pricePerSqft);
        break;
      case "newest":
        results = results.sort((a, b) => b.yearBuilt - a.yearBuilt);
        break;
    }
    return results.map(summarizeMls);
  }

  async suggest(query: string): Promise<PlaceSuggestion[]> {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const all = await mlsList();
    return all
      .filter((p) =>
        `${p.address.line1} ${p.address.city} ${p.neighborhood}`.toLowerCase().includes(q),
      )
      .slice(0, 6)
      .map((p) => ({
        id: p.id,
        primary: p.address.line1,
        secondary: `${p.address.city}, ${p.address.state} ${p.address.zip}`,
        propertyId: p.id,
      }));
  }
}

function summarizeMls(p: Property): PropertySummary {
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
