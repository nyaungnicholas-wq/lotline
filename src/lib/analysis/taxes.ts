import type { Property, TaxRecord } from "@/lib/types";

/** Median effective property-tax rate by state (demo reference values). */
export const STATE_MEDIAN_TAX_RATE: Record<string, number> = {
  TX: 0.0163,
  CO: 0.0051,
  AZ: 0.0063,
  FL: 0.0089,
  TN: 0.0066,
  NC: 0.0078,
  CA: 0.0071,
  NY: 0.0173,
  WA: 0.0094,
  default: 0.0099,
};

export function stateMedianRate(state: string): number {
  return STATE_MEDIAN_TAX_RATE[state] ?? STATE_MEDIAN_TAX_RATE.default;
}

export interface TaxAnalysis {
  latest: TaxRecord;
  /** effective rate of the latest year */
  effectiveRate: number;
  stateMedian: number;
  /** ratio vs state median, e.g. 1.12 = 12% above median */
  vsMedian: number;
  /** simple year-over-year growth of assessed value (fraction) */
  assessmentCagr: number;
  /** projected next-year bill assuming the same rate and recent assessment growth */
  projectedNextBill: number;
  /** projected next-year assessed value */
  projectedAssessment: number;
  /** monthly tax escrow */
  monthlyEscrow: number;
}

function cagr(first: number, last: number, years: number): number {
  if (first <= 0 || years <= 0) return 0;
  return Math.pow(last / first, 1 / years) - 1;
}

export function analyzeTaxes(property: Property): TaxAnalysis {
  const history = property.taxHistory;
  const stateMedian = stateMedianRate(property.address.state);

  // A real provider may return a property with no tax history (new build,
  // vacant lot). Return a safe, zeroed analysis instead of crashing.
  if (history.length === 0) {
    const stub: TaxRecord = {
      year: 0,
      assessedValue: 0,
      landValue: 0,
      improvementValue: 0,
      taxAmount: 0,
      effectiveRate: 0,
    };
    return {
      latest: stub,
      effectiveRate: 0,
      stateMedian,
      vsMedian: 0,
      assessmentCagr: 0,
      projectedNextBill: 0,
      projectedAssessment: 0,
      monthlyEscrow: 0,
    };
  }

  const latest = history[history.length - 1];
  const first = history[0];
  const years = history.length - 1;

  const assessmentCagr = cagr(first.assessedValue, latest.assessedValue, years);
  const effectiveRate = latest.effectiveRate;
  const vsMedian = stateMedian > 0 ? effectiveRate / stateMedian : 1;

  const projectedAssessment = latest.assessedValue * (1 + assessmentCagr);
  const projectedNextBill = projectedAssessment * effectiveRate;

  return {
    latest,
    effectiveRate,
    stateMedian,
    vsMedian,
    assessmentCagr,
    projectedNextBill,
    projectedAssessment,
    monthlyEscrow: latest.taxAmount / 12,
  };
}
