import "server-only";
import type {
  Comp,
  CompAdjustment,
  Property,
  PropertyType,
  SaleEvent,
  TaxRecord,
} from "@/lib/types";
import { rentcastGet, RentCastCapError, RentCastNotFound } from "./rentcast-guard";

/* ── RentCast response shapes (only the fields we use; verified live) ── */

interface RcFeatures {
  architectureType?: string;
  cooling?: boolean;
  coolingType?: string;
  exteriorType?: string;
  fireplace?: boolean;
  floorCount?: number;
  foundationType?: string;
  garage?: boolean;
  garageSpaces?: number;
  heating?: boolean;
  heatingType?: string;
  pool?: boolean;
  roofType?: string;
}

interface RcProperty {
  id: string;
  formattedAddress: string;
  addressLine1: string;
  city: string;
  state: string;
  zipCode: string;
  county?: string;
  subdivision?: string;
  latitude: number;
  longitude: number;
  propertyType?: string;
  bedrooms?: number;
  bathrooms?: number;
  squareFootage?: number;
  lotSize?: number;
  yearBuilt?: number;
  hoa?: { fee?: number };
  features?: RcFeatures;
  taxAssessments?: Record<string, { year: number; value?: number; land?: number; improvements?: number }>;
  propertyTaxes?: Record<string, { year: number; total?: number }>;
  history?: Record<string, { event?: string; date?: string; price?: number }>;
}

interface RcComp {
  id: string;
  formattedAddress: string;
  addressLine1: string;
  city: string;
  state: string;
  zipCode: string;
  latitude: number;
  longitude: number;
  bedrooms?: number;
  bathrooms?: number;
  squareFootage?: number;
  lotSize?: number;
  yearBuilt?: number;
  price?: number;
  listedDate?: string;
  removedDate?: string;
  lastSeenDate?: string;
  distance?: number;
  correlation?: number;
}

interface RcValue {
  price?: number;
  priceRangeLow?: number;
  priceRangeHigh?: number;
  comparables?: RcComp[];
}

interface RcRent {
  rent?: number;
  rentRangeLow?: number;
  rentRangeHigh?: number;
}

/* ── mapping helpers ── */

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
      return "single_family";
  }
}

function mapFeatures(f?: RcFeatures): string[] {
  if (!f) return [];
  const out: string[] = [];
  if (f.architectureType) out.push(f.architectureType);
  if (f.cooling) out.push(f.coolingType ? `${f.coolingType} cooling` : "Central cooling");
  if (f.heating) out.push(f.heatingType ? `${f.heatingType} heating` : "Central heating");
  if (f.garageSpaces) out.push(`${f.garageSpaces}-car garage`);
  else if (f.garage) out.push("Garage");
  if (f.fireplace) out.push("Fireplace");
  if (f.pool) out.push("Pool");
  if (f.exteriorType) out.push(`${f.exteriorType} exterior`);
  if (f.foundationType) out.push(`${f.foundationType} foundation`);
  if (f.roofType) out.push(`${f.roofType} roof`);
  return out;
}

function mapTaxHistory(rec: RcProperty): TaxRecord[] {
  const assessments = rec.taxAssessments ?? {};
  const taxes = rec.propertyTaxes ?? {};
  const years = Object.keys(assessments).sort();
  const records: TaxRecord[] = [];
  for (const y of years) {
    const a = assessments[y];
    if (!a) continue;
    const assessedValue = a.value ?? 0;
    const taxAmount = taxes[y]?.total ?? 0;
    records.push({
      year: a.year ?? Number(y),
      assessedValue,
      landValue: a.land ?? 0,
      // Do NOT back-calculate the land/improvement split — that fabricates a
      // figure RentCast never returned. 0 means "not reported" (UI shows "—").
      improvementValue: a.improvements ?? 0,
      taxAmount,
      effectiveRate: assessedValue > 0 ? Number((taxAmount / assessedValue).toFixed(5)) : 0,
    });
  }
  return records;
}

function mapSaleHistory(rec: RcProperty): SaleEvent[] {
  const hist = rec.history ?? {};
  const events: SaleEvent[] = [];
  for (const key of Object.keys(hist).sort()) {
    const h = hist[key];
    if (!h) continue;
    const date = (h.date ?? key).slice(0, 10);
    const ev = (h.event ?? "").toLowerCase();
    const kind: SaleEvent["kind"] = ev.includes("list")
      ? "listed"
      : ev.includes("price")
        ? "price_change"
        : "sold";
    events.push({ date, price: h.price ?? 0, kind });
  }
  return events;
}

function adjustmentsFor(
  subject: { sqft: number; yearBuilt: number; psf: number },
  comp: RcComp,
): { adjustments: CompAdjustment[]; adjustedPrice: number } {
  const soldPrice = comp.price ?? 0;
  const adjustments: CompAdjustment[] = [];
  // No valuation basis (value AVM unavailable) → don't invent adjustments.
  if (subject.psf <= 0) return { adjustments, adjustedPrice: soldPrice };
  const marginalPsf = subject.psf * 0.85;
  const sqftDiff = subject.sqft - (comp.squareFootage ?? subject.sqft);
  if (Math.abs(sqftDiff) > 50)
    adjustments.push({
      label: `Size ${sqftDiff > 0 ? "+" : ""}${sqftDiff} sqft`,
      amount: Math.round((sqftDiff * marginalPsf) / 500) * 500,
    });
  const ageDiff = subject.yearBuilt - (comp.yearBuilt ?? subject.yearBuilt);
  if (Math.abs(ageDiff) >= 3)
    adjustments.push({
      label: `Age ${ageDiff > 0 ? "newer" : "older"} ${Math.abs(ageDiff)}y`,
      amount: Math.round((ageDiff * 900) / 500) * 500,
    });
  const adjustedPrice = soldPrice + adjustments.reduce((s, a) => s + a.amount, 0);
  return { adjustments, adjustedPrice };
}

function mapComp(
  comp: RcComp,
  subject: { sqft: number; yearBuilt: number; psf: number },
): Comp {
  const soldPrice = comp.price ?? 0;
  const sqft = comp.squareFootage ?? subject.sqft;
  const { adjustments, adjustedPrice } = adjustmentsFor(subject, comp);
  return {
    id: comp.id,
    address: { line1: comp.addressLine1, city: comp.city, state: comp.state, zip: comp.zipCode },
    geo: { lat: comp.latitude, lng: comp.longitude },
    distanceMi: Number((comp.distance ?? 0).toFixed(2)),
    soldDate: (comp.removedDate ?? comp.lastSeenDate ?? comp.listedDate ?? "").slice(0, 10),
    soldPrice,
    beds: comp.bedrooms ?? 0,
    baths: comp.bathrooms ?? 0,
    sqft,
    lotSqft: comp.lotSize ?? 0,
    yearBuilt: comp.yearBuilt ?? 0,
    pricePerSqft: sqft > 0 ? Math.round(soldPrice / sqft) : 0,
    similarity: Math.round((comp.correlation ?? 0) * 100),
    adjustments,
    adjustedPrice,
  };
}

/** Map a RentCast property + value + rent response into a Lotline Property. */
export function mapRentcastProperty(
  rec: RcProperty,
  value: RcValue | null,
  rent: RcRent | null,
): Property {
  const sqft = rec.squareFootage ?? 0;
  const beds = rec.bedrooms ?? 0;
  const baths = rec.bathrooms ?? 0;
  const estimatedValue = value?.price ?? 0;
  const psf = sqft > 0 ? estimatedValue / sqft : 0;
  const neighborhood = rec.subdivision || rec.county || rec.city;
  const taxHistory = mapTaxHistory(rec);
  const subjectForComps = { sqft, yearBuilt: rec.yearBuilt ?? 0, psf };
  const comps = (value?.comparables ?? [])
    .map((c) => mapComp(c, subjectForComps))
    .sort((a, b) => b.similarity - a.similarity);

  const lotPhrase = rec.lotSize ? ` on a ${(rec.lotSize / 1000).toFixed(1)}k sqft lot` : "";
  const description =
    `${beds} bed / ${baths} bath ${mapType(rec.propertyType).replace("_", "-")} in ${neighborhood}, ` +
    `${rec.city}, ${rec.state}. ${sqft.toLocaleString()} sqft${lotPhrase}` +
    (rec.yearBuilt ? `, built ${rec.yearBuilt}.` : ".");

  return {
    id: rec.formattedAddress,
    slug: rec.formattedAddress,
    address: { line1: rec.addressLine1, city: rec.city, state: rec.state, zip: rec.zipCode },
    geo: { lat: rec.latitude, lng: rec.longitude },
    type: mapType(rec.propertyType),
    status: "off_market",
    listPrice: undefined,
    estimatedValue,
    estimatedValueLow: value?.priceRangeLow ?? estimatedValue,
    estimatedValueHigh: value?.priceRangeHigh ?? estimatedValue,
    rentEstimate: rent?.rent ?? 0,
    beds,
    baths,
    sqft,
    lotSqft: rec.lotSize ?? 0,
    yearBuilt: rec.yearBuilt ?? 0,
    stories: rec.features?.floorCount ?? 1,
    parking: rec.features?.garageSpaces ?? 0,
    condition: "average", // RentCast has no condition signal; neutral default, adjustable in the estimator
    hoaMonthly: rec.hoa?.fee ?? 0,
    neighborhood,
    schoolRating: 0, // not provided by RentCast — UI shows "—"
    walkScore: 0, // not provided by RentCast — UI shows "—"
    description,
    features: mapFeatures(rec.features),
    pricePerSqft: sqft > 0 ? Math.round(estimatedValue / sqft) : 0,
    daysOnMarket: undefined,
    taxHistory,
    saleHistory: mapSaleHistory(rec),
    comps,
  };
}

/**
 * Look up a real property by address via RentCast. Up to 3 cap-guarded calls
 * (details + value/comps + rent), all cached. Returns null if no record.
 * Re-throws RentCastCapError so the UI can show the monthly-limit state.
 */
export async function rentcastGetByAddress(address: string): Promise<Property | null> {
  let list: RcProperty[] | undefined;
  try {
    list = await rentcastGet<RcProperty[]>("/properties", { address });
  } catch (e) {
    if (e instanceof RentCastNotFound) return null; // no record → 404 page
    if (e instanceof RentCastCapError) throw e; // monthly cap → show the cap notice
    return null; // 400 / no key / transient → graceful 404 page, not a 500 crash
  }
  const rec = Array.isArray(list) ? list[0] : (list as RcProperty | undefined);
  if (!rec) return null;

  // Value/comps and rent are enriching: a hiccup or "no comps" degrades to a
  // partial render rather than failing the whole page. Only the cap bubbles up.
  let value: RcValue | null = null;
  let rent: RcRent | null = null;
  try {
    value = await rentcastGet<RcValue>("/avm/value", { address });
  } catch (e) {
    if (e instanceof RentCastCapError) throw e;
  }
  try {
    rent = await rentcastGet<RcRent>("/avm/rent/long-term", { address });
  } catch (e) {
    if (e instanceof RentCastCapError) throw e;
  }
  return mapRentcastProperty(rec, value, rent);
}
