import "server-only";
import type {
  PlaceSuggestion,
  Property,
  PropertyStatus,
  PropertySummary,
  PropertyType,
  SaleEvent,
} from "@/lib/types";
import type { PropertyProvider, SearchFilters } from "./types";

/**
 * Repliers MLS adapter — a real listings API (42k+ active listings with photos
 * across ~10 US states). Uses the REPLIERS_API_KEY in .env.local.
 *
 * Honesty: the trial key returns Repliers' SANDBOX dataset (image paths under
 * "sample/"), so those listings are fictional — `isLive` stays false and the
 * demo banner shows. A production/licensed Repliers key flips both automatically
 * (real image paths → isLive true), with no code change.
 *
 * NOTE: Repliers' sandbox covers TX/NC/TN/FL/CO/MO/SC/KS/IL/WA — NOT California.
 * California listings come from RentCast (the /listings live-market page) and
 * CA public records (LA/SF assessor); the resolver routes by what covers the
 * address.
 */

const BASE = "https://api.repliers.io";
const CDN = "https://cdn.repliers.io";

export function repliersConfigured(): boolean {
  return Boolean(process.env.REPLIERS_API_KEY);
}

/* ── response shapes (only the fields we use; verified live) ── */

interface RAddress {
  streetNumber?: string;
  streetDirectionPrefix?: string;
  streetName?: string;
  streetSuffix?: string;
  streetDirection?: string;
  unitNumber?: string | null;
  city?: string;
  state?: string;
  zip?: string;
  neighborhood?: string;
  area?: string;
}
interface RDetails {
  numBedrooms?: number | string;
  numBathrooms?: number | string;
  sqft?: number | string;
  yearBuilt?: number | string;
  propertyType?: string;
  style?: string;
  numParkingSpaces?: number | string;
  description?: string;
  numFireplaces?: number | string;
  swimmingPool?: string;
  heating?: string;
  exteriorConstruction1?: string;
  roofMaterial?: string;
}
interface RListing {
  mlsNumber?: string;
  listPrice?: number | string;
  listDate?: string;
  lastStatus?: string;
  type?: string; // "Sale" | "Lease"
  address?: RAddress;
  map?: { latitude?: number; longitude?: number };
  details?: RDetails;
  images?: string[];
  office?: { brokerageName?: string };
  agents?: { name?: string }[];
  daysOnMarket?: number | string;
}
interface RResponse {
  count?: number;
  listings?: RListing[];
}

/* ── mapping ── */

const n = (v: unknown): number => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

function mapType(d?: RDetails): PropertyType {
  const s = `${d?.propertyType ?? ""} ${d?.style ?? ""}`.toLowerCase();
  if (s.includes("condo")) return "condo";
  if (s.includes("town")) return "townhouse";
  if (s.includes("multi") || s.includes("duplex") || s.includes("triplex")) return "multi_family";
  if (s.includes("land") || s.includes("lot") || s.includes("vacant")) return "land";
  return "single_family";
}

function mapStatus(lastStatus?: string): PropertyStatus {
  switch ((lastStatus ?? "").toLowerCase()) {
    case "sld":
    case "sold":
      return "sold";
    case "sc": // sale conditional
    case "pc": // pending
    case "lc":
      return "pending";
    case "ter":
    case "exp":
    case "sus":
    case "cs":
      return "off_market";
    default:
      return "for_sale"; // New, Pc price-change, Ext, Active
  }
}

function line1(a?: RAddress): string {
  const parts = [
    a?.streetNumber,
    a?.streetDirectionPrefix,
    a?.streetName,
    a?.streetSuffix,
    a?.streetDirection,
  ].filter(Boolean);
  const base = parts.join(" ").trim();
  return a?.unitNumber ? `${base} #${a.unitNumber}` : base || "Unknown address";
}

function photos(imgs?: string[]): string[] {
  return (imgs ?? [])
    .filter((i) => typeof i === "string" && i)
    .slice(0, 12)
    .map((i) => {
      if (i.startsWith("https://")) return i;
      if (i.startsWith("http://")) return null; // reject insecure absolute URLs (SSRF/plaintext)
      return `${CDN}/${i}`;
    })
    .filter((i): i is string => Boolean(i));
}

/** True when a listing's photos are the sandbox "sample/" set (⇒ not live). */
function isSandbox(l: RListing): boolean {
  return (l.images ?? []).some((i) => typeof i === "string" && i.startsWith("sample/"));
}

const idOf = (l: RListing) => `repliers-${l.mlsNumber}`;
export const isRepliersId = (idOrSlug: string) => /^repliers-.+/.test(idOrSlug);

function mapListing(l: RListing): Property {
  const d = l.details ?? {};
  const sqft = n(d.sqft);
  const listPrice = n(l.listPrice);
  const status = mapStatus(l.lastStatus);
  const beds = n(d.numBedrooms);
  const baths = n(d.numBathrooms);
  const neighborhood = l.address?.neighborhood || l.address?.area || l.address?.city || "";
  const agent = l.agents?.[0]?.name;

  const saleHistory: SaleEvent[] = l.listDate
    ? [{ date: l.listDate.slice(0, 10), price: listPrice, kind: "listed" }]
    : [];

  const features: string[] = [];
  if (d.style) features.push(d.style);
  if (d.swimmingPool && d.swimmingPool !== "None") features.push("Pool");
  if (n(d.numFireplaces) > 0) features.push("Fireplace");
  if (d.heating) features.push(d.heating);
  if (d.roofMaterial) features.push(`${d.roofMaterial} roof`);

  return {
    id: idOf(l),
    slug: idOf(l),
    address: {
      line1: line1(l.address),
      city: l.address?.city ?? "",
      state: (l.address?.state ?? "").toUpperCase(),
      zip: l.address?.zip ?? "",
    },
    geo: { lat: l.map?.latitude ?? 0, lng: l.map?.longitude ?? 0 },
    type: mapType(d),
    status,
    listPrice: status === "sold" ? undefined : listPrice || undefined,
    estimatedValue: listPrice,
    estimatedValueLow: listPrice,
    estimatedValueHigh: listPrice,
    rentEstimate: 0,
    beds,
    baths,
    sqft,
    lotSqft: 0,
    yearBuilt: n(d.yearBuilt),
    stories: 1,
    parking: n(d.numParkingSpaces),
    condition: "average", // MLS carries no condition — Inspector reads the photos
    hoaMonthly: 0,
    neighborhood,
    schoolRating: 0,
    walkScore: 0,
    description:
      (d.description ?? "").trim() ||
      `${beds} bd / ${baths} ba ${mapType(d).replace("_", "-")} in ${neighborhood}, ${l.address?.city ?? ""}, ${l.address?.state ?? ""}. MLS #${l.mlsNumber}.`,
    features: [...new Set(features)].slice(0, 10),
    pricePerSqft: sqft > 0 && listPrice > 0 ? Math.round(listPrice / sqft) : 0,
    daysOnMarket: l.daysOnMarket !== undefined ? n(l.daysOnMarket) : undefined,
    taxHistory: [],
    saleHistory,
    comps: [],
    photos: photos(l.images),
    mlsNumber: l.mlsNumber,
    listingAgent: agent || l.office?.brokerageName ? { name: agent ?? "Listing office", office: l.office?.brokerageName } : undefined,
    source: "mls",
  };
}

/* ── fetch layer (cached in-process; the trial key is generous but be polite) ── */

const TTL_MS = 5 * 60_000;
const cache = new Map<string, { at: number; data: RResponse }>();

async function rGet(params: Record<string, string>): Promise<RResponse> {
  const key = process.env.REPLIERS_API_KEY ?? "";
  const qs = new URLSearchParams(params).toString();
  const url = `${BASE}/listings?${qs}`;
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.data;
  const res = await fetch(url, {
    headers: { "REPLIERS-API-KEY": key, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Repliers HTTP ${res.status}`);
  const data = (await res.json()) as RResponse;
  cache.set(url, { at: Date.now(), data });
  return data;
}

/** Default metro for the Repliers feed (its sandbox has deep Austin, TX data). */
export const REPLIERS_DEFAULT = { city: "Austin", state: "TX" };

export async function repliersList(city?: string, state?: string): Promise<Property[]> {
  const params: Record<string, string> = {
    status: "A",
    type: "Sale",
    pageSize: "42",
    ...(city ? { city } : {}),
    ...(state ? { state } : {}),
  };
  const data = await rGet(params);
  return (data.listings ?? []).map(mapListing);
}

/** Fetch one listing by our `repliers-<mls>` id. Null when absent. */
export async function repliersGetById(id: string): Promise<Property | null> {
  const mls = id.replace(/^repliers-/, "");
  if (!mls) return null;
  try {
    const res = await fetch(`${BASE}/listings/${encodeURIComponent(mls)}`, {
      headers: { "REPLIERS-API-KEY": process.env.REPLIERS_API_KEY ?? "", Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    const l = (await res.json()) as RListing;
    if (!l?.mlsNumber) return null;
    return mapListing(l);
  } catch {
    return null;
  }
}

export const REPLIERS_LABEL = () => "Repliers MLS (sandbox)";

/** True once a production key serves real (non-"sample/") photos. */
export async function repliersIsLive(): Promise<boolean> {
  try {
    const data = await rGet({ status: "A", pageSize: "1", type: "Sale" });
    const l = data.listings?.[0];
    return l ? !isSandbox(l) : false;
  } catch {
    return false;
  }
}

/** Full provider so Repliers can power the app end-to-end. */
export class RepliersProvider implements PropertyProvider {
  readonly mode = "mls" as const;
  readonly isLive = false; // sandbox by default; production key would flip via repliersIsLive()
  readonly canResolveAddress = false;
  readonly label = REPLIERS_LABEL();

  async list(): Promise<PropertySummary[]> {
    return (await repliersList(REPLIERS_DEFAULT.city, REPLIERS_DEFAULT.state)).map(summarize);
  }
  async get(idOrSlug: string): Promise<Property | null> {
    if (isRepliersId(idOrSlug)) return repliersGetById(idOrSlug);
    return null;
  }
  async search(filters: SearchFilters): Promise<PropertySummary[]> {
    const q = (filters.query ?? "").trim();
    const all = await repliersList(q || REPLIERS_DEFAULT.city, undefined);
    return all
      .filter((p) => {
        if (filters.type && p.type !== filters.type) return false;
        if (filters.status && p.status !== filters.status) return false;
        const price = p.listPrice ?? p.estimatedValue;
        if (filters.minPrice && price < filters.minPrice) return false;
        if (filters.maxPrice && price > filters.maxPrice) return false;
        if (filters.minBeds && p.beds < filters.minBeds) return false;
        return true;
      })
      .map(summarize);
  }
  async suggest(query: string): Promise<PlaceSuggestion[]> {
    const q = query.trim();
    if (q.length < 2) return [];
    const all = await repliersList(q, undefined);
    return all.slice(0, 6).map((p) => ({
      id: p.id,
      primary: p.address.line1,
      secondary: `${p.address.city}, ${p.address.state} ${p.address.zip}`,
      propertyId: p.id,
    }));
  }
}

function summarize(p: Property): PropertySummary {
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
