/** Core domain types for Lotline. */

export type PropertyType =
  | "single_family"
  | "condo"
  | "townhouse"
  | "multi_family"
  | "land";

export type PropertyStatus = "for_sale" | "pending" | "off_market" | "sold";

/** Physical condition — drives the remodel estimator defaults. */
export type Condition =
  | "pristine"
  | "updated"
  | "average"
  | "dated"
  | "distressed";

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface Address {
  line1: string;
  city: string;
  state: string;
  zip: string;
}

export interface TaxRecord {
  year: number;
  assessedValue: number;
  landValue: number;
  improvementValue: number;
  taxAmount: number;
  /** effective tax rate as a fraction, e.g. 0.0182 = 1.82% */
  effectiveRate: number;
}

export interface SaleEvent {
  date: string; // ISO yyyy-mm-dd
  price: number;
  kind: "sold" | "listed" | "price_change";
}

export interface CompAdjustment {
  label: string;
  /** signed dollars applied to the comp's sale price to make it comparable to the subject */
  amount: number;
}

export interface Comp {
  id: string;
  address: Address;
  geo: GeoPoint;
  distanceMi: number;
  soldDate: string;
  soldPrice: number;
  beds: number;
  baths: number;
  sqft: number;
  lotSqft: number;
  yearBuilt: number;
  pricePerSqft: number;
  /** 0–100 similarity to subject */
  similarity: number;
  adjustments: CompAdjustment[];
  /** soldPrice + sum(adjustments) */
  adjustedPrice: number;
}

/**
 * Where a piece of data came from. Every channel in DATA_STRATEGY.md gets a
 * tag so the resolver can record per-field provenance and the UI can show it.
 */
export type SourceId = "demo" | "mls" | "public_records" | "rentcast" | "agent_direct";

/** Per-field source attribution recorded by the merge/resolver layer. */
export interface FieldSource {
  source: SourceId;
  /** human label, e.g. "MLS (SimplyRETS test feed)" or "County records (demo)" */
  label: string;
  /** ISO timestamp of when this field was fetched/merged */
  at: string;
}

/** field name → where it came from ("provenance"). */
export type Provenance = Record<string, FieldSource>;

/**
 * A widened source reference for the tap-to-source UI. Covers raw fetched
 * fields (the SourceId channels), numbers Lotline DERIVES ("computed"), and
 * anything an AI model produced ("ai_model"). `FieldSource` is assignable to
 * this, so existing provenance entries flow straight through.
 */
export interface SourceRef {
  source: SourceId | "computed" | "ai_model";
  /** human label, e.g. "County records (demo)" or "Computed by Lotline" */
  label: string;
  /** ISO timestamp when known (raw fields carry one; computed ones may not) */
  at?: string;
  /** one-line basis, e.g. "Similarity-weighted from 5 comps" or the model name */
  detail?: string;
}

/** Calibrated confidence bucket for a derived/AI number. */
export type Confidence = "high" | "moderate" | "low";

/**
 * A confidence signal computed from data already present (AVM band width, comp
 * similarity/count/spread, source rank) — never a model call. `reasons` are the
 * honest, human-readable drivers shown in the audit view.
 */
export interface ConfidenceSignal {
  level: Confidence;
  /** 0–100, for optional fine-grained display; the bucket is the headline */
  score: number;
  reasons: string[];
}

/** Ownership record from public county records. */
export interface OwnerInfo {
  name: string;
  occupancy: "owner_occupied" | "absentee";
  mailingAddress?: string;
}

/** Most recent recorded deed transfer. */
export interface DeedRecord {
  date: string; // ISO yyyy-mm-dd
  type: string; // e.g. "Warranty deed"
  price?: number;
}

/**
 * Assessment-roll facts from an official county assessor source. Only fields
 * the county actually published are set — no owner names (California county
 * sources do not return them) and no invented values.
 */
export interface CountyAssessment {
  /** Roll year the assessed values belong to. */
  year?: number;
  /** Assessed land value ($). */
  land?: number;
  /** Assessed improvements value ($). */
  improvements?: number;
  /** e.g. "CURRENT" (LA County). */
  taxStatus?: string;
  /** Assessor use classification, e.g. "Single Family Residence". */
  useType?: string;
  legalDescription?: string;
  sqftMain?: number;
  sqftLot?: number;
}

export interface Property {
  id: string;
  slug: string;
  address: Address;
  geo: GeoPoint;
  type: PropertyType;
  status: PropertyStatus;
  listPrice?: number;
  /** Automated valuation (demo). */
  estimatedValue: number;
  estimatedValueLow: number;
  estimatedValueHigh: number;
  /** Monthly market rent estimate (demo). */
  rentEstimate: number;
  beds: number;
  baths: number;
  sqft: number;
  lotSqft: number;
  yearBuilt: number;
  stories: number;
  parking: number;
  condition: Condition;
  hoaMonthly: number;
  neighborhood: string;
  /** 1–10 */
  schoolRating: number;
  /** 0–100 */
  walkScore: number;
  description: string;
  features: string[];
  pricePerSqft: number;
  daysOnMarket?: number;
  taxHistory: TaxRecord[];
  saleHistory: SaleEvent[];
  comps: Comp[];
  /* ── multi-source fields (optional; filled per source availability) ── */
  /** Listing photo URLs (MLS / agent-direct). Demo homes use generative art instead. */
  photos?: string[];
  /** Ownership from public records. */
  owner?: OwnerInfo;
  /** Assessor parcel number from public records. */
  apn?: string;
  /** Zoning designation from public records. */
  zoning?: string;
  /** Most recent deed transfer from public records. */
  lastDeed?: DeedRecord;
  /** Assessment-roll facts from an official county assessor source. */
  countyAssessment?: CountyAssessment;
  /** MLS listing number when sourced from an MLS feed. */
  mlsNumber?: string;
  /** Listing agent (MLS / agent-direct submissions). */
  listingAgent?: { name: string; office?: string };
  /** Which channel primarily produced this record. */
  source?: SourceId;
  /** Per-field source attribution, recorded by the merge/resolver layer. */
  provenance?: Provenance;
  /**
   * Distress tags from a foreclosure / court-records source (PropertyRadar or
   * ATTOM's foreclosure add-on): e.g. ["pre_foreclosure","probate",
   * "tax_delinquent","auction","vacant"]. NOT in the free RentCast feed — stays
   * undefined until such a source is connected, so the premium categories light
   * up automatically then.
   */
  distress?: string[];
}

/** Lightweight shape for search results / cards. */
export interface PropertySummary {
  id: string;
  slug: string;
  address: Address;
  geo: GeoPoint;
  type: PropertyType;
  status: PropertyStatus;
  estimatedValue: number;
  listPrice?: number;
  beds: number;
  baths: number;
  sqft: number;
  pricePerSqft: number;
  neighborhood: string;
  condition: Condition;
}

export interface PlaceSuggestion {
  id: string;
  /** primary line, e.g. "1428 Cypress Bend Dr" */
  primary: string;
  /** secondary line, e.g. "Austin, TX 78745" */
  secondary: string;
  /** the matching property id if this resolves to a known property */
  propertyId?: string;
}

/** Which backend is serving data — surfaced honestly in the UI. */
export type DataMode = "demo" | "mls" | "propertyradar" | "attom" | "rentcast";
