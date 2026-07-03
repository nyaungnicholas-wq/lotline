import { describe, it, expect } from "vitest";
import { propertyScore } from "@/lib/analysis/score";
import type { CompStats } from "@/lib/analysis/comps";
import type { InvestmentResult } from "@/lib/analysis/investment";
import { makeProperty } from "./fixtures";

function makeStats(overrides: Partial<CompStats> = {}): CompStats {
  const base: CompStats = {
    count: 4,
    avgPricePerSqft: 250,
    medianPricePerSqft: 250,
    minPricePerSqft: 240,
    maxPricePerSqft: 260,
    avgAdjustedPrice: 500_000,
    reconciledValue: 500_000,
    low: 480_000,
    high: 520_000,
    subjectPricePerSqft: 250,
  };
  return { ...base, ...overrides };
}

/** A strong investment result so the deal pillar doesn't drag a "good" case down. */
const strongInvestment: InvestmentResult = {
  loanAmount: 0,
  downPayment: 0,
  monthlyPI: 0,
  monthlyTaxes: 0,
  monthlyInsurance: 0,
  monthlyHoa: 0,
  monthlyOperatingExpenses: 0,
  totalMonthlyOutlay: 0,
  grossMonthlyIncome: 3_000,
  netOperatingIncomeAnnual: 40_000,
  capRate: 0.08, // top of the deal curve
  monthlyCashFlow: 1_500, // top of the cash curve
  annualCashFlow: 18_000,
  cashInvested: 100_000,
  cashOnCashReturn: 0.18,
  grossRentMultiplier: 12,
  onePercentRuleRatio: 0.006,
  dscr: Infinity,
  breakEvenRent: 0,
};

describe("propertyScore — grade boundaries", () => {
  it("awards an A to a strong, low-risk, well-located deal below comps", () => {
    const property = makeProperty({
      listPrice: 440_000, // ~12% below the $500k reconciled value → value ~96
      condition: "pristine", // 95
      schoolRating: 10,
      walkScore: 95,
    });
    const result = propertyScore({
      property,
      stats: makeStats(),
      investment: strongInvestment,
      flood: { zone: "X" }, // minimal risk → 90
    });
    expect(result.total).toBeGreaterThanOrEqual(85);
    expect(result.grade).toBe("A");
  });

  it("awards an F to a distressed, over-priced, high-flood-risk property", () => {
    const property = makeProperty({
      listPrice: 620_000, // ~24% above the $500k reconciled value → value ~15
      condition: "distressed", // 18
      schoolRating: 1,
      walkScore: 5,
    });
    const badInvestment: InvestmentResult = {
      ...strongInvestment,
      capRate: 0, // bottom of the deal curve
      monthlyCashFlow: -1_500,
    };
    const result = propertyScore({
      property,
      stats: makeStats(),
      investment: badInvestment,
      flood: { zone: "AE" }, // high-risk SFHA → 20
    });
    expect(result.total).toBeLessThan(40);
    expect(result.grade).toBe("F");
  });

  it("maps totals to letter grades at the documented cutoffs", () => {
    // A=85, B=70, C=55, D=40, F<40. We can't set `total` directly, so assert
    // the grade is internally consistent with the returned total.
    const result = propertyScore({
      property: makeProperty(),
      stats: makeStats(),
      investment: strongInvestment,
      flood: { zone: "X" },
    });
    const t = result.total;
    const expected =
      t >= 85 ? "A" : t >= 70 ? "B" : t >= 55 ? "C" : t >= 40 ? "D" : "F";
    expect(result.grade).toBe(expected);
  });
});

describe("propertyScore — weights and structure", () => {
  it("returns five pillars whose weights sum to 100", () => {
    const result = propertyScore({
      property: makeProperty(),
      stats: makeStats(),
    });
    expect(result.parts.length).toBe(5);
    const weightSum = result.parts.reduce((s, p) => s + p.weight, 0);
    expect(weightSum).toBe(100);
    expect(result.parts.map((p) => p.key)).toEqual([
      "value",
      "condition",
      "deal",
      "risk",
      "location",
    ]);
  });
});

describe("propertyScore — missing data scores NEUTRAL and says so", () => {
  it("value: no list price and no valuation → neutral 50 with honest note", () => {
    const property = makeProperty({ listPrice: undefined, estimatedValue: 0 });
    const stats = makeStats({ reconciledValue: 0 });
    const result = propertyScore({ property, stats });
    const value = result.parts.find((p) => p.key === "value")!;
    expect(value.score).toBe(50);
    expect(value.note.toLowerCase()).toContain("neutral");
  });

  it("deal: no rent data → neutral 50 with honest note", () => {
    const property = makeProperty({ rentEstimate: 0 });
    const result = propertyScore({ property, stats: makeStats() });
    const deal = result.parts.find((p) => p.key === "deal")!;
    expect(deal.score).toBe(50);
    expect(deal.note.toLowerCase()).toContain("neutral");
  });

  it("risk: no flood data → neutral 60 with honest note", () => {
    const result = propertyScore({
      property: makeProperty(),
      stats: makeStats(),
      flood: null,
    });
    const risk = result.parts.find((p) => p.key === "risk")!;
    expect(risk.score).toBe(60);
    expect(risk.note.toLowerCase()).toContain("neutral");
  });

  it("location: no school rating and no walk score → neutral 55 with honest note", () => {
    const property = makeProperty({ schoolRating: 0, walkScore: 0 });
    const result = propertyScore({ property, stats: makeStats() });
    const location = result.parts.find((p) => p.key === "location")!;
    expect(location.score).toBe(55);
    expect(location.note.toLowerCase()).toContain("neutral");
  });
});

describe("propertyScore — risk zone classification", () => {
  it("scores an X zone as minimal flood risk (90)", () => {
    const result = propertyScore({
      property: makeProperty(),
      stats: makeStats(),
      flood: { zone: "X" },
    });
    expect(result.parts.find((p) => p.key === "risk")!.score).toBe(90);
  });

  it("scores an AE zone as high flood risk (20)", () => {
    const result = propertyScore({
      property: makeProperty(),
      stats: makeStats(),
      flood: { zone: "AE" },
    });
    expect(result.parts.find((p) => p.key === "risk")!.score).toBe(20);
  });
});
