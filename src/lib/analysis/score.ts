import type { Property } from "@/lib/types";
import type { CompStats } from "@/lib/analysis/comps";
import {
  type InvestmentResult,
  computeInvestment,
  defaultInputs,
} from "@/lib/analysis/investment";
import { conditionLabel, currency, percent } from "@/lib/format";

/**
 * PROPERTY SCORE — the headline 0–100 composite (LOTLINE_AI_VISION.md App. A).
 *
 * Pure, transparent, deterministic: no randomness, no model calls, no I/O.
 * Every pillar carries a plain-English note explaining exactly what drove it,
 * and missing data scores NEUTRAL with an honest note — never flattering.
 *
 * Weights (sum to 100):
 *   value 30 · condition 20 · deal 20 · risk 15 · location 15
 */

export interface ScoreBreakdown {
  total: number;
  grade: "A" | "B" | "C" | "D" | "F";
  parts: {
    key: "value" | "condition" | "deal" | "risk" | "location";
    label: string;
    /** 0–100 pillar score */
    score: number;
    /** contribution weight out of 100 */
    weight: number;
    /** plain-English explanation of what drove this pillar */
    note: string;
  }[];
}

type Part = ScoreBreakdown["parts"][number];

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/**
 * Piecewise-linear interpolation over sorted [x, y] anchors — the whole
 * formula is a handful of these tables, so it stays auditable.
 */
function interp(x: number, anchors: [number, number][]): number {
  if (x <= anchors[0][0]) return anchors[0][1];
  const last = anchors[anchors.length - 1];
  if (x >= last[0]) return last[1];
  for (let i = 1; i < anchors.length; i++) {
    const [x1, y1] = anchors[i - 1];
    const [x2, y2] = anchors[i];
    if (x <= x2) {
      const t = x2 === x1 ? 0 : (x - x1) / (x2 - x1);
      return y1 + t * (y2 - y1);
    }
  }
  return last[1];
}

/* ────────────────────────── value (30) ────────────────────────── */

function valuePart(property: Property, stats: CompStats): Part {
  const weight = 30;
  const anchor = stats.reconciledValue;

  if (property.listPrice !== undefined && property.listPrice > 0 && anchor > 0) {
    // Premium/discount of the ask vs the comp-reconciled value.
    const premium = (property.listPrice - anchor) / anchor;
    // At/below comps scores high; more than 8% above scores low.
    const score = Math.round(
      interp(premium, [
        [-0.12, 96],
        [-0.05, 88],
        [0, 76],
        [0.04, 60],
        [0.08, 42],
        [0.2, 15],
      ]),
    );
    const pct = percent(Math.abs(premium), 1);
    const note =
      premium <= -0.005
        ? `Asking ${pct} below the comp-reconciled value of ${currency(anchor)}.`
        : premium < 0.005
          ? `Asking right at the comp-reconciled value of ${currency(anchor)}.`
          : premium > 0.08
            ? `Asking ${pct} above the comp-reconciled value of ${currency(anchor)} — a steep premium.`
            : `Asking ${pct} above the comp-reconciled value of ${currency(anchor)}.`;
    return { key: "value", label: "Value vs. comps", score, weight, note };
  }

  // No list price — score AVM band tightness instead (a confidence signal,
  // not a deal signal), and say so.
  if (property.estimatedValue > 0) {
    const bandWidth =
      (property.estimatedValueHigh - property.estimatedValueLow) / property.estimatedValue;
    const score = Math.round(
      interp(bandWidth, [
        [0.06, 72],
        [0.12, 62],
        [0.2, 52],
        [0.35, 40],
      ]),
    );
    return {
      key: "value",
      label: "Value vs. comps",
      score,
      weight,
      note: `No list price — scored on AVM band tightness (±${percent(bandWidth / 2, 1)} around ${currency(property.estimatedValue)}) instead of a price-to-comps spread.`,
    };
  }

  return {
    key: "value",
    label: "Value vs. comps",
    score: 50,
    weight,
    note: "No list price or valuation returned by this source — scored neutral.",
  };
}

/* ──────────────────────── condition (20) ──────────────────────── */

const CONDITION_SCORES: Record<Property["condition"], number> = {
  pristine: 95,
  updated: 80,
  average: 60,
  dated: 40,
  distressed: 18,
};

const CONDITION_NOTES: Record<Property["condition"], string> = {
  pristine: "move-in ready with little deferred maintenance expected.",
  updated: "recently improved; limited near-term repair budget expected.",
  average: "livable but expect routine upkeep and some dated finishes.",
  dated: "original finishes likely; budget for meaningful updates.",
  distressed: "significant repairs needed before it performs.",
};

function conditionPart(property: Property): Part {
  const score = CONDITION_SCORES[property.condition] ?? 50;
  return {
    key: "condition",
    label: "Condition",
    score,
    weight: 20,
    note: `Reported condition “${conditionLabel(property.condition)}” — ${
      CONDITION_NOTES[property.condition] ?? "condition not recognized; scored neutral."
    }`,
  };
}

/* ─────────────────────────── deal (20) ────────────────────────── */

function dealPart(property: Property, investment?: InvestmentResult | null): Part {
  const weight = 20;

  if (property.rentEstimate <= 0) {
    return {
      key: "deal",
      label: "Deal math",
      score: 50,
      weight,
      note: "No rent data for this source — rental deal math scored neutral.",
    };
  }

  // Use the caller's result when given; otherwise run the same default
  // financing model the Investment tab starts from (25% down, 7%, 30yr).
  const inv = investment ?? computeInvestment(defaultInputs(property));

  const capScore = interp(inv.capRate, [
    [0, 10],
    [0.03, 35],
    [0.05, 60],
    [0.065, 80],
    [0.08, 95],
  ]);
  const cashScore = interp(inv.monthlyCashFlow, [
    [-1500, 8],
    [-500, 32],
    [0, 50],
    [500, 78],
    [1500, 95],
  ]);
  const score = Math.round((capScore + cashScore) / 2);

  const cf = inv.monthlyCashFlow;
  const cfText =
    cf >= 0
      ? `${currency(cf)}/mo positive cash flow`
      : `${currency(Math.abs(cf))}/mo negative cash flow`;
  return {
    key: "deal",
    label: "Deal math",
    score,
    weight,
    note: `${percent(inv.capRate, 1)} cap rate with ${cfText} at default financing (25% down, 7%, 30yr).`,
  };
}

/* ─────────────────────────── risk (15) ────────────────────────── */

function riskPart(flood?: { zone: string } | null): Part {
  const weight = 15;

  if (!flood || !flood.zone) {
    return {
      key: "risk",
      label: "Risk",
      score: 60,
      weight,
      note: "No flood data — FEMA returned no mapped zone for this point; scored neutral.",
    };
  }

  const zone = flood.zone.trim().toUpperCase();
  if (zone === "X" || zone === "C" || zone.includes("MINIMAL")) {
    return {
      key: "risk",
      label: "Risk",
      score: 90,
      weight,
      note: `FEMA zone ${flood.zone} — minimal flood hazard; flood insurance not federally required.`,
    };
  }
  if (zone.startsWith("A") || zone.startsWith("V")) {
    return {
      key: "risk",
      label: "Risk",
      score: 20,
      weight,
      note: `FEMA zone ${flood.zone} — high-risk Special Flood Hazard Area; flood insurance typically required.`,
    };
  }
  return {
    key: "risk",
    label: "Risk",
    score: 55,
    weight,
    note: `FEMA zone ${flood.zone} — moderate or undetermined flood hazard.`,
  };
}

/* ───────────────────────── location (15) ──────────────────────── */

function locationPart(property: Property): Part {
  const weight = 15;
  const hasSchool = property.schoolRating > 0;
  const hasWalk = property.walkScore > 0;

  if (!hasSchool && !hasWalk) {
    return {
      key: "location",
      label: "Location",
      score: 55,
      weight,
      note: "School rating and Walk Score not reported by this source — scored neutral.",
    };
  }

  const signals: number[] = [];
  const said: string[] = [];
  if (hasSchool) {
    signals.push(clamp(property.schoolRating, 0, 10) * 10);
    said.push(`schools rated ${property.schoolRating}/10`);
  } else {
    said.push("school rating not reported by this source");
  }
  if (hasWalk) {
    signals.push(clamp(property.walkScore, 0, 100));
    said.push(`Walk Score ${property.walkScore}/100`);
  } else {
    said.push("Walk Score not reported by this source");
  }

  const score = Math.round(signals.reduce((s, v) => s + v, 0) / signals.length);
  const sentence = said.join("; ");
  return {
    key: "location",
    label: "Location",
    score,
    weight,
    note: sentence.charAt(0).toUpperCase() + sentence.slice(1) + ".",
  };
}

/* ───────────────────────── composite ──────────────────────────── */

function toGrade(total: number): ScoreBreakdown["grade"] {
  if (total >= 85) return "A";
  if (total >= 70) return "B";
  if (total >= 55) return "C";
  if (total >= 40) return "D";
  return "F";
}

export function propertyScore(input: {
  property: Property;
  stats: CompStats;
  investment?: InvestmentResult | null;
  flood?: { zone: string } | null;
}): ScoreBreakdown {
  const { property, stats, investment, flood } = input;

  const parts: Part[] = [
    valuePart(property, stats),
    conditionPart(property),
    dealPart(property, investment),
    riskPart(flood),
    locationPart(property),
  ];

  const total = Math.round(
    parts.reduce((sum, p) => sum + clamp(p.score, 0, 100) * p.weight, 0) / 100,
  );

  return { total, grade: toGrade(total), parts };
}
