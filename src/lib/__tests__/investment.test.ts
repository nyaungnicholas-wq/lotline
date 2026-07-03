import { describe, it, expect } from "vitest";
import {
  computeInvestment,
  defaultInputs,
  monthlyMortgage,
  dealGrade,
  type InvestmentInputs,
} from "@/lib/analysis/investment";
import { makeProperty } from "./fixtures";

/** Fully-specified inputs with a ZERO interest rate so the mortgage is exact. */
function knownInputs(overrides: Partial<InvestmentInputs> = {}): InvestmentInputs {
  return {
    purchasePrice: 500_000,
    downPaymentPct: 0.2, // $100k down
    interestRate: 0, // exact: loan / months
    loanTermYears: 30,
    monthlyRent: 3_000,
    expenseRatio: 0.3,
    annualTaxes: 6_000, // $500/mo
    annualInsurance: 1_200, // $100/mo
    hoaMonthly: 0,
    closingCostPct: 0.03, // $15k
    ...overrides,
  };
}

describe("monthlyMortgage", () => {
  it("returns 0 for a non-positive principal (all-cash purchase)", () => {
    expect(monthlyMortgage(0, 0.07, 30)).toBe(0);
    expect(monthlyMortgage(-100, 0.07, 30)).toBe(0);
  });

  it("with 0% interest is simply principal / number of months", () => {
    // $400,000 over 30yr = 360 months → $1,111.11.../mo
    expect(monthlyMortgage(400_000, 0, 30)).toBeCloseTo(400_000 / 360, 6);
  });

  it("matches the standard amortization formula for a real rate", () => {
    // $400k, 6% annual, 30yr → widely-published ~$2,398.20/mo
    expect(monthlyMortgage(400_000, 0.06, 30)).toBeCloseTo(2398.2, 1);
  });
});

describe("computeInvestment", () => {
  it("computes cap rate and cash flow on a hand-checkable input", () => {
    const r = computeInvestment(knownInputs());

    // Financing
    expect(r.downPayment).toBe(100_000);
    expect(r.loanAmount).toBe(400_000);
    expect(r.monthlyPI).toBeCloseTo(400_000 / 360, 6); // 0% → exact

    // Monthly cost breakdown
    expect(r.monthlyTaxes).toBe(500);
    expect(r.monthlyInsurance).toBe(100);
    expect(r.monthlyOperatingExpenses).toBeCloseTo(3_000 * 0.3, 6); // $900

    // NOI = gross rent - (taxes+ins+hoa+opex), financing EXCLUDED.
    // annual operating costs = (500 + 100 + 0 + 900) * 12 = 18,000
    // NOI = 3,000*12 - 18,000 = 36,000 - 18,000 = 18,000
    expect(r.netOperatingIncomeAnnual).toBeCloseTo(18_000, 6);

    // cap rate = NOI / price = 18,000 / 500,000 = 0.036
    expect(r.capRate).toBeCloseTo(0.036, 6);

    // Cash flow = rent - total outlay. total outlay = PI + 500 + 100 + 0 + 900
    const expectedOutlay = 400_000 / 360 + 500 + 100 + 900;
    expect(r.totalMonthlyOutlay).toBeCloseTo(expectedOutlay, 6);
    expect(r.monthlyCashFlow).toBeCloseTo(3_000 - expectedOutlay, 6);
    expect(r.annualCashFlow).toBeCloseTo((3_000 - expectedOutlay) * 12, 6);

    // Cash invested = down + closing = 100,000 + 15,000 = 115,000
    expect(r.cashInvested).toBe(115_000);
    expect(r.cashOnCashReturn).toBeCloseTo(((3_000 - expectedOutlay) * 12) / 115_000, 6);

    // GRM = price / annual gross = 500,000 / 36,000
    expect(r.grossRentMultiplier).toBeCloseTo(500_000 / 36_000, 6);

    // 1% rule ratio = rent / price = 3,000 / 500,000 = 0.006
    expect(r.onePercentRuleRatio).toBeCloseTo(0.006, 6);

    // break-even rent equals the total outlay
    expect(r.breakEvenRent).toBeCloseTo(expectedOutlay, 6);
  });

  it("treats an all-cash purchase (no debt service) as infinite DSCR, not zero", () => {
    const r = computeInvestment(knownInputs({ downPaymentPct: 1, interestRate: 0 }));
    expect(r.loanAmount).toBe(0);
    expect(r.monthlyPI).toBe(0);
    expect(r.dscr).toBe(Infinity);
  });

  it("guards divide-by-zero when price is 0 (no fabricated ratios)", () => {
    const r = computeInvestment(knownInputs({ purchasePrice: 0, downPaymentPct: 0 }));
    expect(r.capRate).toBe(0);
    expect(r.grossRentMultiplier).toBe(0);
    expect(r.onePercentRuleRatio).toBe(0);
    expect(r.cashOnCashReturn).toBe(0); // cashInvested is 0 → guarded
  });
});

describe("defaultInputs", () => {
  it("derives sane defaults from a property (list price, latest tax, 25/7/30)", () => {
    const inputs = defaultInputs(makeProperty());
    expect(inputs.purchasePrice).toBe(500_000); // listPrice preferred
    expect(inputs.downPaymentPct).toBe(0.25);
    expect(inputs.interestRate).toBe(0.07);
    expect(inputs.loanTermYears).toBe(30);
    expect(inputs.monthlyRent).toBe(2_800);
    expect(inputs.annualTaxes).toBe(8_400); // latest taxHistory entry
    expect(inputs.closingCostPct).toBe(0.03);
  });

  it("falls back to estimatedValue when there is no list price", () => {
    const inputs = defaultInputs(makeProperty({ listPrice: undefined }));
    expect(inputs.purchasePrice).toBe(520_000); // estimatedValue
  });

  it("estimates taxes from price when tax history is empty", () => {
    const inputs = defaultInputs(makeProperty({ taxHistory: [], listPrice: 500_000 }));
    expect(inputs.annualTaxes).toBe(Math.round(500_000 * 0.012)); // 6,000
  });
});

describe("dealGrade", () => {
  it("labels a positive-cash-flow, high-CoC deal Strong/gain", () => {
    const g = dealGrade({
      monthlyCashFlow: 250,
      cashOnCashReturn: 0.08,
    } as never);
    expect(g.label).toBe("Strong");
    expect(g.tone).toBe("gain");
  });

  it("labels a negative-cash-flow, low-return deal Thin/risk", () => {
    const g = dealGrade({
      monthlyCashFlow: -400,
      cashOnCashReturn: 0.01,
    } as never);
    expect(g.label).toBe("Thin");
    expect(g.tone).toBe("risk");
  });
});
