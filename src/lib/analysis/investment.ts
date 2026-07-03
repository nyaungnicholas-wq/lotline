import type { Property } from "@/lib/types";

export interface InvestmentInputs {
  purchasePrice: number;
  downPaymentPct: number; // 0–1
  interestRate: number; // annual fraction, e.g. 0.07
  loanTermYears: number;
  monthlyRent: number;
  /** operating expenses as a fraction of rent — maintenance/mgmt/vacancy ONLY.
   *  Taxes, insurance, and HOA are modeled separately (do not double-count). */
  expenseRatio: number; // 0–1
  annualTaxes: number;
  annualInsurance: number;
  hoaMonthly: number;
  closingCostPct: number; // 0–1 of price
}

export interface InvestmentResult {
  loanAmount: number;
  downPayment: number;
  monthlyPI: number; // principal + interest
  monthlyTaxes: number;
  monthlyInsurance: number;
  monthlyHoa: number;
  monthlyOperatingExpenses: number; // maintenance/mgmt/vacancy (excludes PITI/HOA)
  totalMonthlyOutlay: number; // PITI + HOA + opex
  grossMonthlyIncome: number;
  netOperatingIncomeAnnual: number; // NOI
  capRate: number; // NOI / price
  monthlyCashFlow: number;
  annualCashFlow: number;
  cashInvested: number; // down + closing
  cashOnCashReturn: number; // annual cash flow / cash invested
  grossRentMultiplier: number;
  onePercentRuleRatio: number; // monthlyRent / price
  dscr: number; // NOI / annual debt service
  breakEvenRent: number;
}

/** Standard amortized monthly payment. */
export function monthlyMortgage(principal: number, annualRate: number, years: number): number {
  if (principal <= 0) return 0;
  const r = annualRate / 12;
  const n = years * 12;
  if (r === 0) return principal / n;
  return (principal * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
}

export function computeInvestment(inputs: InvestmentInputs): InvestmentResult {
  const {
    purchasePrice,
    downPaymentPct,
    interestRate,
    loanTermYears,
    monthlyRent,
    expenseRatio,
    annualTaxes,
    annualInsurance,
    hoaMonthly,
    closingCostPct,
  } = inputs;

  const downPayment = purchasePrice * downPaymentPct;
  const loanAmount = purchasePrice - downPayment;
  const monthlyPI = monthlyMortgage(loanAmount, interestRate, loanTermYears);
  const monthlyTaxes = annualTaxes / 12;
  const monthlyInsurance = annualInsurance / 12;
  const monthlyHoa = hoaMonthly;

  // Operating expenses (maintenance, management, vacancy) approximated from rent.
  const monthlyOperatingExpenses = monthlyRent * expenseRatio;

  // NOI excludes financing; includes taxes, insurance, hoa, opex.
  const annualOperatingCosts =
    (monthlyTaxes + monthlyInsurance + monthlyHoa + monthlyOperatingExpenses) * 12;
  const grossAnnualIncome = monthlyRent * 12;
  const netOperatingIncomeAnnual = grossAnnualIncome - annualOperatingCosts;

  const annualDebtService = monthlyPI * 12;
  const totalMonthlyOutlay =
    monthlyPI + monthlyTaxes + monthlyInsurance + monthlyHoa + monthlyOperatingExpenses;
  const monthlyCashFlow = monthlyRent - totalMonthlyOutlay;
  const annualCashFlow = monthlyCashFlow * 12;

  const closingCosts = purchasePrice * closingCostPct;
  const cashInvested = downPayment + closingCosts;

  return {
    loanAmount,
    downPayment,
    monthlyPI,
    monthlyTaxes,
    monthlyInsurance,
    monthlyHoa,
    monthlyOperatingExpenses,
    totalMonthlyOutlay,
    grossMonthlyIncome: monthlyRent,
    netOperatingIncomeAnnual,
    capRate: purchasePrice > 0 ? netOperatingIncomeAnnual / purchasePrice : 0,
    monthlyCashFlow,
    annualCashFlow,
    cashInvested,
    cashOnCashReturn: cashInvested > 0 ? annualCashFlow / cashInvested : 0,
    grossRentMultiplier: grossAnnualIncome > 0 ? purchasePrice / grossAnnualIncome : 0,
    onePercentRuleRatio: purchasePrice > 0 ? monthlyRent / purchasePrice : 0,
    // No debt service (e.g. 100% down) → coverage is undefined/infinite, not 0.
    dscr: annualDebtService > 0 ? netOperatingIncomeAnnual / annualDebtService : Infinity,
    breakEvenRent: totalMonthlyOutlay,
  };
}

/** Reasonable default inputs derived from a property. */
export function defaultInputs(property: Property): InvestmentInputs {
  const latestTax = property.taxHistory[property.taxHistory.length - 1];
  const price = property.listPrice ?? property.estimatedValue;
  return {
    purchasePrice: price,
    downPaymentPct: 0.25,
    interestRate: 0.07,
    loanTermYears: 30,
    monthlyRent: property.rentEstimate,
    expenseRatio: 0.28,
    annualTaxes: latestTax?.taxAmount ?? Math.round(price * 0.012),
    annualInsurance: Math.round(price * 0.004),
    hoaMonthly: property.hoaMonthly,
    closingCostPct: 0.03,
  };
}

/** Qualitative verdict for a deal, used for badges. */
export function dealGrade(result: InvestmentResult): {
  label: string;
  tone: "gain" | "warn" | "risk";
} {
  const coc = result.cashOnCashReturn;
  if (result.monthlyCashFlow >= 0 && coc >= 0.07) return { label: "Strong", tone: "gain" };
  if (result.monthlyCashFlow >= 0 || coc >= 0.04) return { label: "Workable", tone: "warn" };
  return { label: "Thin", tone: "risk" };
}
