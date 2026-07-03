import type { Property, FieldSource, SourceRef, SourceId } from "@/lib/types";
import type { ScoreBreakdown } from "@/lib/analysis/score";
import type { CompStats } from "@/lib/analysis/comps";
import type { Comp } from "@/lib/types";
import { currency, perSqft, signedCurrency, number, longDate } from "@/lib/format";

/**
 * Shared provenance + tap-to-source helpers. Pure and dependency-light so both
 * server components (property page, panels) and the client <SourcePopover> can
 * import it. These make the product's one real edge over a black box — every
 * number can point at where it came from and, for derived figures, exactly
 * which inputs produced it.
 */

export type SourceTone = "neutral" | "teal" | "azure" | "gain" | "warn" | "risk" | "gold";

/** Badge tone per source. Raw channels keep their existing colors; `computed`
 * reads as Lotline-derived (teal) and `ai_model` reads as caution (warn). */
const SOURCE_TONE: Record<SourceRef["source"], SourceTone> = {
  demo: "warn",
  mls: "azure",
  public_records: "teal",
  rentcast: "gain",
  agent_direct: "gold",
  computed: "teal",
  ai_model: "warn",
};

export function toneForSource(source: SourceRef["source"]): SourceTone {
  return SOURCE_TONE[source] ?? "neutral";
}

/** Human labels for the provenance-map fields. */
export const FIELD_LABELS: Record<string, string> = {
  listPrice: "List price",
  estimatedValue: "Value estimate",
  status: "Listing status",
  condition: "Condition",
  beds: "Beds / baths / size",
  taxHistory: "Tax history",
  comps: "Comparable sales",
  description: "Description",
  photos: "Photos",
  owner: "Ownership",
  apn: "Parcel (APN)",
  zoning: "Zoning",
  lastDeed: "Last deed",
  countyAssessment: "County assessment",
};

/** Order + dedupe: `beds` stands in for the physical-facts cluster. */
export const FIELD_ORDER = [
  "listPrice",
  "estimatedValue",
  "status",
  "beds",
  "condition",
  "comps",
  "taxHistory",
  "owner",
  "apn",
  "zoning",
  "lastDeed",
  "countyAssessment",
  "photos",
  "description",
];

/** A single key/value line in a tap-to-source "audit inputs" list. */
export interface AuditInput {
  label: string;
  value: string;
  /** optional plain-English note shown under the value */
  note?: string;
}

/** The recorded source for a raw property field, if the resolver tagged it. */
export function sourceForField(property: Property, field: string): FieldSource | undefined {
  return property.provenance?.[field];
}

/** A synthesized source ref for a number Lotline DERIVES (score, reconciled
 * value, tax projections). Keeps the resolver honest — it only records real
 * fetched fields — while still letting derived numbers carry a receipt. */
export function computedSource(detail: string): SourceRef {
  return { source: "computed", label: "Computed by Lotline", detail };
}

/** A source ref for an AI/model-produced number, labelled with the real
 * provider/model so the user sees exactly what generated it. */
export function aiSource(modelLabel: string, detail?: string): SourceRef {
  return { source: "ai_model", label: modelLabel, detail };
}

/** Turn a Comp into the audit rows shown when you tap its similarity/adjusted
 * price — the honest drivers, straight from the comp record. */
export function compInputs(comp: Comp): AuditInput[] {
  const rows: AuditInput[] = [
    { label: "Sold price", value: currency(comp.soldPrice) },
    { label: "Sold date", value: comp.soldDate ? longDate(comp.soldDate) : "—" },
    { label: "Distance", value: `${comp.distanceMi.toFixed(1)} mi from subject` },
    { label: "Size", value: `${number(comp.sqft)} sqft · ${comp.beds} bd / ${comp.baths} ba` },
    { label: "$/sqft", value: perSqft(comp.pricePerSqft) },
  ];
  for (const adj of comp.adjustments) {
    rows.push({ label: `Adjustment · ${adj.label}`, value: signedCurrency(adj.amount) });
  }
  rows.push({
    label: "Adjusted price",
    value: currency(comp.adjustedPrice),
    note: `${comp.similarity}% similar after ${comp.adjustments.length} adjustment${
      comp.adjustments.length === 1 ? "" : "s"
    }.`,
  });
  return rows;
}

/** Audit rows for the headline Property Score — every pillar's score, weight,
 * and the plain-English note the engine already produced. */
export function scoreInputs(breakdown: ScoreBreakdown): AuditInput[] {
  return breakdown.parts.map((part) => ({
    label: `${part.label} · weight ${part.weight}%`,
    value: `${part.score}/100`,
    note: part.note,
  }));
}

/** Audit rows for the reconciled value (the similarity-weighted comp estimate). */
export function valueInputs(stats: CompStats): AuditInput[] {
  return [
    { label: "Comps used", value: `${stats.count}` },
    {
      label: "Reconciled value",
      value: currency(stats.reconciledValue),
      note: "Similarity-weighted mean of each comp's adjusted price.",
    },
    { label: "Value band", value: `${currency(stats.low)} – ${currency(stats.high)}` },
    { label: "Median $/sqft", value: perSqft(stats.medianPricePerSqft) },
    { label: "Avg adjusted price", value: currency(stats.avgAdjustedPrice) },
  ];
}

/** Unused re-export guard: keep SourceId importable where provenance is used. */
export type { SourceId };
