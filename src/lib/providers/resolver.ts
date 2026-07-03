import "server-only";
import type {
  FieldSource,
  PlaceSuggestion,
  Property,
  PropertySummary,
  Provenance,
  SourceId,
} from "@/lib/types";
import type { PropertyProvider, SearchFilters } from "./types";
import { isMlsId, mlsGetById, MLS_SOURCE_LABEL } from "./simplyrets";
import { isRepliersId, repliersGetById } from "./repliers";
import { findCachedListingProperty } from "./rentcast-listings";
import { fetchPublicRecords } from "./public-records";
import {
  addressKey,
  approvedSubmissions,
  submissionToProperty,
  type AgentSubmission,
} from "@/lib/data/submissions";

/**
 * The multi-source merge/resolver layer (DATA_STRATEGY.md §6 — "the real
 * engineering core"). It wraps whichever base provider DATA_PROVIDER selects
 * and composes the other channels around it, so it sits behind getProvider()
 * and NO page is rewritten:
 *
 *   - records are keyed on a normalized address (addressKey) / MLS id,
 *   - fields merge by a freshness/priority policy:
 *       · agent-direct (first-party, freshest) wins list price/status/condition
 *         when it matches an existing record,
 *       · public records win owner / APN / zoning / deed,
 *       · the base channel (MLS / RentCast / demo) keeps everything else,
 *   - every merged field gets per-field source attribution + timestamp
 *     ("provenance") that the UI shows — where each number came from.
 */

function src(source: SourceId, label: string): FieldSource {
  return { source, label, at: new Date().toISOString() };
}

function baseSourceOf(base: PropertyProvider, property: Property): FieldSource {
  if (property.source === "mls") return src("mls", MLS_SOURCE_LABEL());
  if (base.mode === "rentcast" && !/^p-\d{3}$/.test(property.id))
    return src("rentcast", "RentCast (live)");
  if (base.mode === "mls") return src("mls", MLS_SOURCE_LABEL());
  return src("demo", "Demo dataset");
}

/** Fields we attribute in the provenance panel. */
const HEADLINE_FIELDS = [
  "listPrice",
  "estimatedValue",
  "status",
  "condition",
  "beds",
  "baths",
  "sqft",
  "taxHistory",
  "comps",
  "description",
] as const;

async function mergeIntoProperty(base: PropertyProvider, source: Property): Promise<Property> {
  // NEVER mutate the provider's record — the demo dataset is a module-level
  // singleton, and an in-place merge would permanently rewrite it in memory.
  const property: Property = { ...source };
  const baseline = baseSourceOf(base, property);
  const provenance: Provenance = {};
  for (const f of HEADLINE_FIELDS) provenance[f] = baseline;
  if (property.photos?.length) provenance.photos = baseline;
  property.source ??= baseline.source;

  // ── listings-feed enrichment: when the metro cache carries an ACTIVE sale
  // listing for this exact address, the listing feed wins the listing-facing
  // fields (list price / status / days-on-market / agent) — a property-records
  // lookup alone would show it off-market with no asking price. Zero-cost:
  // reads the persistent cache only.
  if (property.source === "rentcast" || property.source === "demo") {
    try {
      const listed = await findCachedListingProperty(
        `${property.address.line1}, ${property.address.city}, ${property.address.state} ${property.address.zip}`,
      );
      if (listed && listed.listPrice) {
        const tag: FieldSource = {
          source: "rentcast",
          label: "RentCast listings feed (live)",
          at: new Date().toISOString(),
        };
        property.listPrice = listed.listPrice;
        provenance.listPrice = tag;
        property.status = listed.status;
        provenance.status = tag;
        if (listed.daysOnMarket !== undefined) property.daysOnMarket = listed.daysOnMarket;
        property.mlsNumber ??= listed.mlsNumber;
        property.listingAgent ??= listed.listingAgent;
        if (property.sqft > 0 && property.listPrice) {
          property.pricePerSqft = Math.round(property.listPrice / property.sqft);
        }
      }
    } catch {
      // cache scan is best-effort
    }
  }

  // ── agent-direct enrichment: first-party wins the listing-facing fields ──
  try {
    const subs = await approvedSubmissions();
    const key = addressKey(property.address);
    const match = subs.find((s) => addressKey(s.listing) === key);
    if (match) {
      const tag: FieldSource = {
        source: "agent_direct",
        label: `Agent direct (${match.agent.brokerage || match.agent.name})`,
        at: match.submittedAt,
      };
      const l = match.listing;
      if (l.listPrice > 0) {
        property.listPrice = l.listPrice;
        provenance.listPrice = tag;
      }
      property.status = l.offMarket ? "off_market" : l.status;
      provenance.status = tag;
      property.condition = l.condition;
      provenance.condition = tag;
      if (l.description.trim()) {
        property.description = l.description;
        provenance.description = tag;
      }
      property.listingAgent = { name: match.agent.name, office: match.agent.brokerage };
    }
  } catch {
    // the submissions store is enriching — never fail the page over it
  }

  // ── public records enrichment: owner / APN / zoning / deed / assessment ──
  const records = await fetchPublicRecords(property);
  if (records) {
    const tag = src("public_records", records.label);
    // County sources never carry owners (California privacy) — only set when present.
    if (records.owner) {
      property.owner = records.owner;
      provenance.owner = tag;
    }
    property.apn = records.apn;
    provenance.apn = tag;
    if (records.zoning) {
      property.zoning = records.zoning;
      provenance.zoning = tag;
    }
    if (records.lastDeed) {
      property.lastDeed = records.lastDeed;
      provenance.lastDeed = tag;
    }
    if (records.countyAssessment) {
      property.countyAssessment = records.countyAssessment;
      provenance.countyAssessment = tag;
    }
  }

  property.provenance = provenance;
  return property;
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

async function standaloneSubmissions(baseList: PropertySummary[]): Promise<AgentSubmission[]> {
  try {
    const subs = await approvedSubmissions();
    const known = new Set(baseList.map((p) => addressKey(p.address)));
    // Submissions matching an existing record are field enrichments, not new rows.
    return subs.filter((s) => !known.has(addressKey(s.listing)));
  } catch {
    return [];
  }
}

const isSubmissionId = (id: string) => /^sub-/.test(id);

export class ResolverProvider implements PropertyProvider {
  readonly mode;
  readonly isLive;
  readonly canResolveAddress;
  readonly label;

  constructor(private base: PropertyProvider) {
    this.mode = base.mode;
    this.isLive = base.isLive;
    this.canResolveAddress = base.canResolveAddress;
    this.label = base.label;
  }

  async list(): Promise<PropertySummary[]> {
    const baseList = await this.base.list();
    const extra = (await standaloneSubmissions(baseList)).map((s) =>
      summarize(submissionToProperty(s)),
    );
    return [...baseList, ...extra];
  }

  async get(rawIdOrSlug: string): Promise<Property | null> {
    // Route params arrive URL-ENCODED from Next ("11037%20Anzio%20Rd%2C...").
    // Decode ONCE here so every consumer below (RentCast address lookup, the
    // listings-cache fallback, submission slugs) sees the real address —
    // without this, encoded addresses get double-encoded into RentCast and
    // 404 (each one a billed call).
    let idOrSlug = rawIdOrSlug;
    try {
      idOrSlug = decodeURIComponent(rawIdOrSlug);
    } catch {
      // malformed percent-sequence — use the raw value as-is
    }
    // MLS listings are addressable from any base provider (mls-<id> ids), so
    // the /mls feed can open the full workspace without flipping DATA_PROVIDER.
    if (isMlsId(idOrSlug)) {
      const listing = await mlsGetById(idOrSlug);
      return listing ? mergeIntoProperty(this.base, listing) : null;
    }
    // Repliers MLS listings (repliers-<mls>) — same: open the full workspace
    // (comps/taxes/investment/Inspector + county records + enrichment).
    if (isRepliersId(idOrSlug)) {
      const listing = await repliersGetById(idOrSlug);
      return listing ? mergeIntoProperty(this.base, listing) : null;
    }
    if (isSubmissionId(idOrSlug)) {
      const subs = await approvedSubmissions();
      const sub = subs.find((s) => s.id === idOrSlug);
      return sub ? mergeIntoProperty(this.base, submissionToProperty(sub)) : null;
    }
    const property = await this.base.get(idOrSlug);
    if (property) return mergeIntoProperty(this.base, property);
    // Fall through 1: an address RentCast's property DB doesn't cover but its
    // LISTINGS feed does (already in our metro cache — zero-cost lookup). The
    // listing record still gets the full merge: county records, provenance.
    if (/[\s,]/.test(idOrSlug)) {
      try {
        const listed = await findCachedListingProperty(idOrSlug);
        if (listed) return mergeIntoProperty(this.base, listed);
      } catch {
        // cache scan is best-effort
      }
    }
    // Fall through 2: a slug that belongs to a standalone approved submission.
    const subs = await approvedSubmissions();
    const bySlug = subs.map(submissionToProperty).find((p) => p.slug === idOrSlug);
    return bySlug ? mergeIntoProperty(this.base, bySlug) : null;
  }

  async search(filters: SearchFilters): Promise<PropertySummary[]> {
    const baseResults = await this.base.search(filters);
    const extras = (await standaloneSubmissions(baseResults)).map((s) =>
      summarize(submissionToProperty(s)),
    );
    const q = (filters.query ?? "").trim().toLowerCase();
    const matching = extras.filter((p) => {
      if (q) {
        const hay = `${p.address.line1} ${p.address.city} ${p.address.state} ${p.address.zip}`.toLowerCase();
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
    return [...baseResults, ...matching];
  }

  async suggest(query: string): Promise<PlaceSuggestion[]> {
    const base = await this.base.suggest(query);
    const q = query.trim().toLowerCase();
    if (!q) return base;
    const extras = (await standaloneSubmissions([]))
      .map(submissionToProperty)
      .filter((p) => `${p.address.line1} ${p.address.city}`.toLowerCase().includes(q))
      .slice(0, 3)
      .map((p) => ({
        id: p.id,
        primary: p.address.line1,
        secondary: `${p.address.city}, ${p.address.state} ${p.address.zip}`,
        propertyId: p.id,
      }));
    const seen = new Set(base.map((s) => s.id));
    return [...base, ...extras.filter((e) => !seen.has(e.id))].slice(0, 8);
  }
}
