import "server-only";
import type { PlaceSuggestion, Property, PropertySummary } from "@/lib/types";
import type { DataMode } from "@/lib/types";
import type { PropertyProvider, SearchFilters } from "./types";

/**
 * Real-source adapters. Most are intentionally thin stubs that document the
 * exact integration surface. They activate only when their API key env var is
 * present; otherwise the app uses the demo MockProvider. This is the seam that
 * makes Lotline go live with NO page rewrites.
 *
 * To implement a stub: replace the `notConfigured()` bodies with fetch() calls
 * that map the vendor response onto Lotline's `Property` / `PropertySummary`
 * types — as PropertyRadarProvider below now does.
 */

function notConfigured(vendor: string): never {
  throw new Error(
    `${vendor} provider selected but not implemented. Add the integration in src/lib/providers/stubs.ts and set the API key, or unset DATA_PROVIDER to use the demo dataset.`,
  );
}

abstract class RealProvider implements PropertyProvider {
  abstract readonly mode: DataMode;
  abstract readonly label: string;
  readonly isLive = true;
  protected abstract readonly vendor: string;

  // Vendor docs, kept here so the integration is self-describing.
  // MLS (RESO Web API):     https://www.reso.org/reso-web-api/
  // PropertyRadar API:      https://developers.propertyradar.com/
  // ATTOM Data:             https://api.developer.attomdata.com/
  // RentCast:               https://developers.rentcast.io/

  async list(): Promise<PropertySummary[]> {
    return notConfigured(this.vendor);
  }
  async get(): Promise<Property | null> {
    return notConfigured(this.vendor);
  }
  async search(_filters: SearchFilters): Promise<PropertySummary[]> {
    void _filters;
    return notConfigured(this.vendor);
  }
  async suggest(_query: string): Promise<PlaceSuggestion[]> {
    void _query;
    return notConfigured(this.vendor);
  }
}

export class MlsProvider extends RealProvider {
  readonly mode = "mls" as const;
  readonly label = "MLS (RESO Web API)";
  protected readonly vendor = "MLS";
}

export class AttomProvider extends RealProvider {
  readonly mode = "attom" as const;
  readonly label = "ATTOM Data";
  protected readonly vendor = "ATTOM";
}

export class RentCastProvider extends RealProvider {
  readonly mode = "rentcast" as const;
  readonly label = "RentCast";
  protected readonly vendor = "RentCast";
}

/* ─────────────────────────────────────────────────────────────────────────
 * PropertyRadar — env-gated live adapter.
 *
 * Activates only when PROPERTYRADAR_API_KEY is set; without the key every
 * method throws the same clear notConfigured() error the other stubs do (so
 * DATA_PROVIDER=propertyradar fails loudly instead of silently fabricating).
 *
 * With the key, list/get/search/suggest fetch PropertyRadar's REST API
 * (https://api.propertyradar.com/v1, Bearer auth) and map its property records
 * onto Lotline's Property / PropertySummary shapes on a best-effort basis:
 * only fields PropertyRadar actually returns are populated, everything else
 * stays an honest zero / empty (the UI renders "—", the resolver layers other
 * sources on top). Every method is wrapped in try/catch and NEVER throws once
 * configured — a vendor hiccup degrades to [] / null, never a crash and never
 * invented data.
 *
 * Field names below follow PropertyRadar's documented Property model
 * (developers.propertyradar.com). Because their schema evolves and access tiers
 * expose different fields, mapping is defensive: read a handful of likely names,
 * coalesce, and fall back to safe defaults.
 * ───────────────────────────────────────────────────────────────────────── */

const PR_BASE = "https://api.propertyradar.com/v1";

function prApiKey(): string | undefined {
  return process.env.PROPERTYRADAR_API_KEY?.trim() || undefined;
}

/** Loosely-typed PropertyRadar property record — only the fields we read. */
interface PrProperty {
  RadarID?: string | number;
  APN?: string;
  Address?: string;
  City?: string;
  State?: string;
  ZipCode?: string | number;
  County?: string;
  Latitude?: number;
  Longitude?: number;
  Beds?: number;
  Baths?: number;
  SquareFeet?: number;
  LotSquareFeet?: number;
  LotAcres?: number;
  YearBuilt?: number;
  Stories?: number;
  AVM?: number;
  AVMLow?: number;
  AVMHigh?: number;
  RentAVM?: number;
  ListPrice?: number;
  LastTransferValue?: number;
  AdvancedPropertyType?: string;
  PropertyType?: string;
  isListedForSale?: boolean;
  OwnerOccupied?: boolean;
  OwnerName?: string;
  Zoning?: string;
}

interface PrEnvelope {
  results?: PrProperty[];
  totalCount?: number;
}

async function prFetch(pathname: string, init?: RequestInit): Promise<unknown> {
  const key = prApiKey();
  if (!key) throw new Error("PropertyRadar key absent");
  const res = await fetch(`${PR_BASE}${pathname}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${key}`,
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`PropertyRadar ${pathname} -> HTTP ${res.status}`);
  return res.json();
}

function prResults(payload: unknown): PrProperty[] {
  if (Array.isArray(payload)) return payload as PrProperty[];
  const env = payload as PrEnvelope | null;
  return Array.isArray(env?.results) ? env!.results! : [];
}

function num(v: unknown): number {
  const n = typeof v === "string" ? Number(v) : (v as number);
  return Number.isFinite(n) ? n : 0;
}

function prType(p: PrProperty): Property["type"] {
  const t = `${p.AdvancedPropertyType ?? ""} ${p.PropertyType ?? ""}`.toLowerCase();
  if (t.includes("condo")) return "condo";
  if (t.includes("town")) return "townhouse";
  if (t.includes("multi") || t.includes("duplex") || t.includes("apartment")) return "multi_family";
  if (t.includes("land") || t.includes("lot") || t.includes("vacant")) return "land";
  return "single_family";
}

function prStatus(p: PrProperty): Property["status"] {
  return p.isListedForSale ? "for_sale" : "off_market";
}

function prId(p: PrProperty): string {
  const raw = p.RadarID ?? p.APN ?? "";
  return `pr-${String(raw)}`;
}

function prLotSqft(p: PrProperty): number {
  if (p.LotSquareFeet && p.LotSquareFeet > 0) return Math.round(p.LotSquareFeet);
  if (p.LotAcres && p.LotAcres > 0) return Math.round(p.LotAcres * 43_560);
  return 0;
}

/**
 * Map PropertyRadar's distress signals onto our category ids. PR is queried by
 * criteria (Foreclosures, Probate, Tax Delinquent, …) and returns the matching
 * status fields; we read them loosely (the tier/field set varies) and normalize.
 * These become property.distress[] → the premium deal categories light up.
 */
function prDistressTags(p: PrProperty): string[] {
  const r = p as unknown as Record<string, unknown>;
  const s = (v: unknown) => String(v ?? "").toLowerCase();
  const stage = `${s(r.ForeclosureStage)} ${s(r.Foreclosure)} ${s(r.DefaultStatus)}`;
  const tags: string[] = [];
  if (stage.includes("pre") || stage.includes("default") || stage.includes("nod")) tags.push("pre_foreclosure");
  if (stage.includes("auction") || stage.includes("trustee") || stage.includes("notice of sale")) tags.push("auction");
  if (stage.includes("reo") || stage.includes("bank owned") || stage.includes("foreclosure")) tags.push("foreclosure");
  if (r.inForeclosure === true && tags.length === 0) tags.push("pre_foreclosure");
  if (r.isProbate === true || r.Probate === true || s(r.OwnershipType).includes("estate")) tags.push("probate");
  if (Number(r.DelinquentTaxYears ?? 0) > 0 || Number(r.DelinquentAmount ?? 0) > 0 || r.TaxDelinquent === true) {
    tags.push("tax_delinquent");
  }
  if (r.Vacant === true || r.isVacant === true) tags.push("vacant");
  return [...new Set(tags)];
}

function mapPrProperty(p: PrProperty): Property {
  const sqft = num(p.SquareFeet);
  const avm = num(p.AVM) || num(p.ListPrice) || num(p.LastTransferValue);
  const listPrice = num(p.ListPrice) || undefined;
  const state = String(p.State ?? "").toUpperCase();
  const city = String(p.City ?? "");
  const zip = String(p.ZipCode ?? "");
  const psf = sqft > 0 && avm > 0 ? Math.round(avm / sqft) : 0;

  return {
    id: prId(p),
    slug: prId(p),
    address: {
      line1: String(p.Address ?? "").trim() || `APN ${p.APN ?? p.RadarID ?? "unknown"}`,
      city,
      state,
      zip,
    },
    geo: { lat: num(p.Latitude), lng: num(p.Longitude) },
    type: prType(p),
    status: prStatus(p),
    distress: prDistressTags(p),
    listPrice,
    // PropertyRadar's AVM is the market figure; low/high mirror it unless the
    // tier returns a band. No band invented when absent.
    estimatedValue: avm,
    estimatedValueLow: num(p.AVMLow) || avm,
    estimatedValueHigh: num(p.AVMHigh) || avm,
    rentEstimate: num(p.RentAVM),
    beds: num(p.Beds),
    baths: num(p.Baths),
    sqft,
    lotSqft: prLotSqft(p),
    yearBuilt: num(p.YearBuilt),
    stories: p.Stories && p.Stories > 0 ? Math.round(p.Stories) : 1,
    parking: 0, // not in the base feed — UI shows "—"
    condition: "average", // PropertyRadar has no condition signal — Inspector reads photos
    hoaMonthly: 0,
    neighborhood: city || String(p.County ?? ""),
    schoolRating: 0,
    walkScore: 0,
    description:
      `${prType(p).replace(/_/g, " ")} in ${city || state || "the area"}`.trim() +
      (p.APN ? ` (APN ${p.APN}).` : "."),
    features: [],
    pricePerSqft: psf,
    taxHistory: [],
    saleHistory:
      num(p.LastTransferValue) > 0
        ? [{ date: "", price: num(p.LastTransferValue), kind: "sold" as const }]
        : [],
    comps: [],
    owner: p.OwnerName
      ? {
          name: String(p.OwnerName),
          occupancy: p.OwnerOccupied ? "owner_occupied" : "absentee",
        }
      : undefined,
    apn: p.APN ? String(p.APN) : undefined,
    zoning: p.Zoning ? String(p.Zoning) : undefined,
    source: "public_records",
  };
}

function summarizePr(p: Property): PropertySummary {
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

export class PropertyRadarProvider implements PropertyProvider {
  readonly mode = "propertyradar" as const;
  readonly label = "PropertyRadar";
  readonly isLive = true;
  readonly canResolveAddress = true;
  private readonly vendor = "PropertyRadar";

  async list(): Promise<PropertySummary[]> {
    if (!prApiKey()) return notConfigured(this.vendor);
    try {
      // Documented shape: POST /properties with a Criteria array; an empty
      // Criteria plus a small page returns a sample of the account's list.
      const payload = await prFetch("/properties?Start=0&Limit=40", {
        method: "POST",
        body: JSON.stringify({ Criteria: [] }),
      });
      return prResults(payload).map(mapPrProperty).map(summarizePr);
    } catch {
      return [];
    }
  }

  async get(idOrSlug: string): Promise<Property | null> {
    if (!prApiKey()) return notConfigured(this.vendor);
    try {
      const radarId = idOrSlug.replace(/^pr-/, "").trim();
      if (!radarId) return null;
      const payload = await prFetch(`/properties/${encodeURIComponent(radarId)}`, {
        method: "GET",
      });
      const results = prResults(payload);
      const record = results[0] ?? (payload as PrProperty | null);
      if (!record || (!record.RadarID && !record.APN && !record.Address)) return null;
      return mapPrProperty(record);
    } catch {
      return null;
    }
  }

  async search(filters: SearchFilters): Promise<PropertySummary[]> {
    if (!prApiKey()) return notConfigured(this.vendor);
    try {
      // Best-effort criteria mapping — PropertyRadar uses named Criteria values.
      const criteria: Array<{ name: string; value: unknown[] }> = [];
      if (filters.query) criteria.push({ name: "Address", value: [filters.query] });
      if (filters.minBeds) criteria.push({ name: "Beds", value: [[filters.minBeds, null]] });
      if (filters.minPrice || filters.maxPrice)
        criteria.push({
          name: "AVM",
          value: [[filters.minPrice ?? null, filters.maxPrice ?? null]],
        });
      const payload = await prFetch("/properties?Start=0&Limit=40", {
        method: "POST",
        body: JSON.stringify({ Criteria: criteria }),
      });
      let results = prResults(payload).map(mapPrProperty);
      // Apply the filters PropertyRadar may not have honored, defensively.
      if (filters.type) results = results.filter((p) => p.type === filters.type);
      if (filters.status) results = results.filter((p) => p.status === filters.status);
      const priceOf = (p: Property) => p.listPrice ?? p.estimatedValue;
      switch (filters.sort) {
        case "price_asc":
          results.sort((a, b) => priceOf(a) - priceOf(b));
          break;
        case "price_desc":
          results.sort((a, b) => priceOf(b) - priceOf(a));
          break;
        case "psf_asc":
          results.sort((a, b) => a.pricePerSqft - b.pricePerSqft);
          break;
        case "ppsf_desc":
          results.sort((a, b) => b.pricePerSqft - a.pricePerSqft);
          break;
        case "newest":
          results.sort((a, b) => b.yearBuilt - a.yearBuilt);
          break;
      }
      return results.map(summarizePr);
    } catch {
      return [];
    }
  }

  async suggest(query: string): Promise<PlaceSuggestion[]> {
    if (!prApiKey()) return notConfigured(this.vendor);
    const q = query.trim();
    if (!q) return [];
    try {
      const payload = await prFetch("/properties?Start=0&Limit=6", {
        method: "POST",
        body: JSON.stringify({ Criteria: [{ name: "Address", value: [q] }] }),
      });
      return prResults(payload)
        .map(mapPrProperty)
        .map((p) => ({
          id: p.id,
          primary: p.address.line1,
          secondary: `${p.address.city}, ${p.address.state} ${p.address.zip}`.trim(),
          propertyId: p.id,
        }));
    } catch {
      return [];
    }
  }
}
