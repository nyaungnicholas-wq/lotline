import type { Property, Comp, ConfidenceSignal } from "@/lib/types";
import type { CompStats } from "@/lib/analysis/comps";

/**
 * Confidence signals computed from data ALREADY present — AVM band width, comp
 * similarity, comp count/spread, adjustment size, distance. NEVER a model call.
 * The point is to de-risk a labelled-but-wrong number: instead of a bare figure,
 * the UI can show how much to trust it and exactly why (the `reasons`).
 */

function bucket(score: number): ConfidenceSignal["level"] {
  if (score >= 75) return "high";
  if (score >= 50) return "moderate";
  return "low";
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/**
 * Confidence in the reconciled value (the comp-based estimate on the property
 * page). Driven by how many comps backed it and how tight the value band is.
 */
export function valueConfidence(property: Property, stats: CompStats): ConfidenceSignal {
  if (stats.count === 0) {
    return {
      level: "low",
      score: 30,
      reasons: [
        "No comparable sales — value falls back to the provider AVM only.",
        "Open the property in a covered metro to pull real comps.",
      ],
    };
  }

  const base = stats.reconciledValue || property.estimatedValue || 1;
  const bandPct = base > 0 ? (stats.high - stats.low) / base : 1; // full width
  const plusMinus = Math.round((bandPct / 2) * 100);

  // Start high; penalize a wide band and a thin comp set.
  let score = 100;
  if (bandPct > 0.08) score -= (bandPct - 0.08) * 400; // ~-4 pts per extra 1%
  if (stats.count < 5) score -= (5 - stats.count) * 10;
  score = clamp(Math.round(score), 0, 100);

  const reasons = [
    `${stats.count} comparable sale${stats.count === 1 ? "" : "s"} backed this estimate.`,
    `Value band ±${plusMinus}% (${bandPct <= 0.08 ? "tight" : bandPct <= 0.15 ? "moderate" : "wide"}).`,
  ];
  return { level: bucket(score), score, reasons };
}

/**
 * Confidence in a single comp. Driven by its similarity, how much it had to be
 * adjusted (large adjustments = weaker comparable), and distance.
 */
export function compConfidence(comp: Comp): ConfidenceSignal {
  const totalAdj = comp.adjustments.reduce((s, a) => s + Math.abs(a.amount), 0);
  const adjRatio = comp.soldPrice > 0 ? totalAdj / comp.soldPrice : 0;
  const adjPct = Math.round(adjRatio * 100);

  // Similarity dominates; large adjustments and distance pull it down.
  let score = comp.similarity;
  if (adjRatio > 0.08) score -= (adjRatio - 0.08) * 200;
  if (comp.distanceMi > 3) score -= (comp.distanceMi - 3) * 4;
  score = clamp(Math.round(score), 0, 100);

  const reasons = [
    `${comp.similarity}% similar to the subject.`,
    `${adjPct}% total price adjustment (${adjRatio <= 0.08 ? "light" : adjRatio <= 0.15 ? "moderate" : "heavy"}).`,
    `${comp.distanceMi.toFixed(1)} mi from the subject.`,
  ];
  return { level: bucket(score), score, reasons };
}
