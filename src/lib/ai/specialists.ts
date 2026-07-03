import "server-only";
import type { Property } from "@/lib/types";
import { currency, percent } from "@/lib/format";
import { compStats } from "@/lib/analysis/comps";
import { computeInvestment, dealGrade, defaultInputs } from "@/lib/analysis/investment";
import { estimateRemodel } from "@/lib/analysis/remodel";
import {
  liveSaleListings,
  MetroNotAvailableError,
  DEFAULT_METRO,
} from "@/lib/providers/rentcast-listings";
import { inspectProperty, type InspectionReport } from "./inspector";

/**
 * The specialist sub-agents the Concierge dispatches (LOTLINE_AI_VISION.md).
 * Appraiser / Analyst / Records are deterministic engines over the app's own
 * math — they ARE the tools, whether invoked by Claude tool-use or by the
 * scripted demo brain. Inspector adds the vision path. All run concurrently
 * via Promise.all in the orchestrator (fan-out = parallel = fast).
 */

export interface AppraiserReport {
  kind: "appraiser";
  reconciledValue: number;
  low: number;
  high: number;
  compCount: number;
  medianPricePerSqft: number;
  avgAdjustedPrice: number;
  listVsValue?: { listPrice: number; deltaPct: number };
}

export interface AnalystReport {
  kind: "analyst";
  purchasePrice: number;
  monthlyRent: number;
  capRate: number;
  monthlyCashFlow: number;
  cashOnCashReturn: number;
  totalMonthlyOutlay: number;
  dscr: number;
  grade: { label: string; tone: "gain" | "warn" | "risk" };
  assumptionsNote: string;
}

export interface RecordsReport {
  kind: "records";
  owner?: Property["owner"];
  apn?: string;
  zoning?: string;
  lastDeed?: Property["lastDeed"];
  latestTax?: { year: number; taxAmount: number; assessedValue: number };
  sourceLabel?: string;
}

export interface InspectorResult extends InspectionReport {
  kind: "inspector";
  /** midpoint cost + ARV when the recommended scopes are applied */
  remodel: { mid: number; low: number; high: number; arv: number };
}

export interface SearchReport {
  kind: "search";
  /** Human-readable description of what was searched (metro + active filters). */
  query: string;
  count: number;
  results: {
    id: string;
    line1: string;
    city: string;
    state: string;
    price: number;
    beds: number;
    baths: number;
    sqft: number;
  }[];
}

export interface CloserReport {
  kind: "closer";
  /** Present only when the property actually carries a list price. */
  listVsValue?: { listPrice: number; deltaPct: number };
  /** 3–5 concrete negotiation talking points, grounded in the data present. */
  talkingPoints: string[];
  /** A sensible opening offer below list toward the reconciled value. Present only when a list price exists. */
  suggestedOffer?: number;
}

export interface LenderReport {
  kind: "lender";
  /** Most a buyer can pay for a home under the 28/36 rule with the given inputs. */
  maxHomePrice: number;
  /** The max monthly housing payment (PITI-ish) the rule allows. */
  monthlyBudget: number;
  /** Plain-language statement of every assumption used, so nothing is hidden. */
  assumptions: string;
}

export type SpecialistReport =
  | AppraiserReport
  | AnalystReport
  | RecordsReport
  | InspectorResult
  | SearchReport
  | CloserReport
  | LenderReport;

export function runAppraiser(property: Property): AppraiserReport {
  const stats = compStats(property);
  return {
    kind: "appraiser",
    reconciledValue: Math.round(stats.reconciledValue),
    low: Math.round(stats.low),
    high: Math.round(stats.high),
    compCount: stats.count,
    medianPricePerSqft: Math.round(stats.medianPricePerSqft),
    avgAdjustedPrice: Math.round(stats.avgAdjustedPrice),
    listVsValue:
      property.listPrice && stats.reconciledValue > 0
        ? {
            listPrice: property.listPrice,
            deltaPct: (property.listPrice - stats.reconciledValue) / stats.reconciledValue,
          }
        : undefined,
  };
}

export function runAnalyst(property: Property): AnalystReport {
  const inputs = defaultInputs(property);
  const result = computeInvestment(inputs);
  return {
    kind: "analyst",
    purchasePrice: inputs.purchasePrice,
    monthlyRent: inputs.monthlyRent,
    capRate: result.capRate,
    monthlyCashFlow: Math.round(result.monthlyCashFlow),
    cashOnCashReturn: result.cashOnCashReturn,
    totalMonthlyOutlay: Math.round(result.totalMonthlyOutlay),
    dscr: result.dscr,
    grade: dealGrade(result),
    assumptionsNote: `${Math.round(inputs.downPaymentPct * 100)}% down, ${(inputs.interestRate * 100).toFixed(2)}% / ${inputs.loanTermYears}y${inputs.monthlyRent === 0 ? " — no rent estimate for this source, so income metrics read zero" : ""}`,
  };
}

export function runRecords(property: Property): RecordsReport {
  const latest = property.taxHistory.at(-1);
  return {
    kind: "records",
    owner: property.owner,
    apn: property.apn,
    zoning: property.zoning,
    lastDeed: property.lastDeed,
    latestTax: latest
      ? { year: latest.year, taxAmount: latest.taxAmount, assessedValue: latest.assessedValue }
      : undefined,
    sourceLabel: property.provenance?.owner?.label,
  };
}

/**
 * Closer: the negotiation strategist. Deterministic and honest — it builds a
 * concrete talking-points list and an opening offer STRICTLY from data already
 * on the property (comps, list price, days on market, condition). No list price
 * on file → no offer number and no list-vs-value claim; it says so plainly.
 */
export function runCloser(property: Property): CloserReport {
  const stats = compStats(property);
  const reconciled = Math.round(stats.reconciledValue);
  const list = property.listPrice;
  const points: string[] = [];

  const listVsValue =
    list && stats.reconciledValue > 0
      ? { listPrice: list, deltaPct: (list - stats.reconciledValue) / stats.reconciledValue }
      : undefined;

  // 1) Comp-vs-list framing — the anchor of any negotiation.
  if (listVsValue) {
    const pct = Math.abs(listVsValue.deltaPct);
    if (listVsValue.deltaPct > 0.02) {
      points.push(
        `Comps support about ${currency(reconciled)} (${stats.count} comps), but it's listed at ${currency(list!)} — roughly ${percent(pct, 1)} above value. Lead with the reconciled number.`,
      );
    } else if (listVsValue.deltaPct < -0.02) {
      points.push(
        `It's listed at ${currency(list!)}, about ${percent(pct, 1)} BELOW the ${currency(reconciled)} comps suggest — it may draw competition, so a clean, near-list offer is defensible.`,
      );
    } else {
      points.push(
        `List (${currency(list!)}) sits right on the comp-supported value of ${currency(reconciled)} — the price is fair, so compete on terms (close date, contingencies) rather than a deep price cut.`,
      );
    }
  } else {
    points.push(
      `No list price is on file, so anchor to the comp-reconciled value of ${currency(reconciled)} from ${stats.count} comps when you make an offer.`,
    );
  }

  // 2) Days on market — leverage grows with time.
  if (typeof property.daysOnMarket === "number") {
    const dom = property.daysOnMarket;
    if (dom >= 45) {
      points.push(`It's been on the market ${dom} days — well past the fast-sale window, which is real leverage to negotiate below list.`);
    } else if (dom >= 21) {
      points.push(`At ${dom} days on market it's cooling — enough time to justify an under-list offer without seeming lowball.`);
    } else {
      points.push(`Only ${dom} days on market, so it's still fresh — expect the seller to hold closer to list; keep the offer tight.`);
    }
  }

  // 3) Condition — a lever for a repair credit / price adjustment.
  if (property.condition === "distressed" || property.condition === "dated") {
    points.push(
      `Condition is "${property.condition}" — cite deferred maintenance to ask for a repair credit or a price reduction toward the low end of the comp band (${currency(Math.round(stats.low))}).`,
    );
  } else if (property.condition === "average") {
    points.push(`Condition is average — a home inspection is likely to surface a few items worth a modest credit; keep it in your back pocket.`);
  }

  // 4) The comp band itself — a concrete floor to anchor against.
  points.push(
    `The comp band runs ${currency(Math.round(stats.low))}–${currency(Math.round(stats.high))}; opening at the low end is defensible on the data.`,
  );

  // Keep it to a tight, useful 3–5 points.
  const talkingPoints = points.slice(0, 5);

  // Suggested opening offer: a step below list toward reconciled value, but
  // never below the comp-band floor. Only when a list price actually exists.
  let suggestedOffer: number | undefined;
  if (list && list > 0) {
    const floor = Math.round(stats.low);
    // Aim ~2% under whichever is lower (list or reconciled) to leave room, then
    // clamp to the comp floor so we never suggest an offer under the data.
    const anchor = Math.min(list, reconciled > 0 ? reconciled : list);
    suggestedOffer = Math.max(floor, Math.round((anchor * 0.98) / 1000) * 1000);
    // Never suggest at or above list — that isn't a negotiation.
    if (suggestedOffer >= list) suggestedOffer = Math.round((list * 0.98) / 1000) * 1000;
  }

  return { kind: "closer", listVsValue, talkingPoints, suggestedOffer };
}

/** Standard mortgage rate used when the buyer doesn't state one (see runLender). */
const DEFAULT_MORTGAGE_RATE = 0.07;
const DEFAULT_DOWN_PCT = 0.2;
const DEFAULT_LOAN_TERM_YEARS = 30;

/**
 * Lender: an affordability estimate under the standard 28/36 rule. NOT
 * property-specific — it answers "how much house can I afford?" from income,
 * down payment, rate, and existing debts. Honest by construction: every
 * assumption (rate, term, taxes/insurance load, which DTI bound binds) is spelled
 * out in the `assumptions` string, and missing inputs fall back to labeled
 * defaults rather than silent guesses.
 */
export function runLender(args: {
  annualIncome?: number;
  downPayment?: number;
  rate?: number;
  monthlyDebts?: number;
}): LenderReport {
  const annualIncome = args.annualIncome && args.annualIncome > 0 ? args.annualIncome : 0;
  const downPayment = args.downPayment && args.downPayment > 0 ? args.downPayment : 0;
  const monthlyDebts = args.monthlyDebts && args.monthlyDebts > 0 ? args.monthlyDebts : 0;
  // Accept a rate as a percent (7) or a fraction (0.07); normalize to a fraction.
  let rate = args.rate && args.rate > 0 ? args.rate : DEFAULT_MORTGAGE_RATE;
  if (rate > 1) rate = rate / 100;

  const monthlyIncome = annualIncome / 12;

  // 28/36 rule: housing ≤ 28% of gross monthly income; total debt (housing +
  // other debts) ≤ 36%. Take the binding (lower) housing allowance of the two.
  const housingCap28 = monthlyIncome * 0.28;
  const housingCap36 = monthlyIncome * 0.36 - monthlyDebts;
  const monthlyBudget = Math.max(0, Math.min(housingCap28, housingCap36));
  const bound = housingCap36 < housingCap28 ? "36% total-debt" : "28% housing";

  // The monthly budget covers principal+interest AND a taxes/insurance load.
  // Reserve a share for T&I, then solve the mortgage payment formula for the
  // loan amount the remaining P&I can support.
  const TI_LOAD = 0.25; // ~25% of the housing payment to property tax + insurance
  const piBudget = monthlyBudget * (1 - TI_LOAD);
  const n = DEFAULT_LOAN_TERM_YEARS * 12;
  const r = rate / 12;
  const loanAmount =
    r > 0 ? (piBudget * (1 - Math.pow(1 + r, -n))) / r : piBudget * n;

  const maxHomePrice = Math.max(0, Math.round((loanAmount + downPayment) / 1000) * 1000);

  const downNote =
    downPayment > 0
      ? `${currency(downPayment)} down`
      : `no down payment entered (assuming ${Math.round(DEFAULT_DOWN_PCT * 100)}% is typical — add yours for a sharper number)`;
  const debtsNote = monthlyDebts > 0 ? `, ${currency(monthlyDebts)}/mo existing debts` : ", no other debts entered";
  const assumptions =
    annualIncome > 0
      ? `28/36 rule (${bound} bound), ${(rate * 100).toFixed(2)}% over ${DEFAULT_LOAN_TERM_YEARS}y, ~${Math.round(TI_LOAD * 100)}% of the payment reserved for taxes + insurance. Based on ${currency(annualIncome)}/yr income, ${downNote}${debtsNote}. Estimate only — a lender's pre-approval is the real number.`
      : `No income entered, so I can't run affordability yet — tell me your gross annual income (and optionally down payment, rate, and monthly debts) and I'll size it with the 28/36 rule.`;

  return { kind: "lender", maxHomePrice, monthlyBudget: Math.round(monthlyBudget), assumptions };
}

/** Max listing cards handed back to the model / UI in one search. */
const SEARCH_LIMIT = 8;

/**
 * Scout: search REAL for-sale listings for a metro and filter them. Not
 * property-specific — this is the tool the Concierge uses to FIND homes (vs.
 * the specialists, which analyze one open property). Honest by construction:
 * on any provider error (cap, unavailable metro, network) it returns an empty
 * result set rather than throwing or fabricating listings.
 */
export async function runListingSearch(args: {
  city?: string;
  state?: string;
  maxPrice?: number;
  minBeds?: number;
  minBaths?: number;
}): Promise<SearchReport> {
  const city = args.city?.trim() || DEFAULT_METRO.city;
  const state = args.state?.trim()?.toUpperCase() || DEFAULT_METRO.state;

  const filters: string[] = [];
  if (args.maxPrice && args.maxPrice > 0) filters.push(`under ${Math.round(args.maxPrice).toLocaleString()}`);
  if (args.minBeds && args.minBeds > 0) filters.push(`${args.minBeds}+ beds`);
  if (args.minBaths && args.minBaths > 0) filters.push(`${args.minBaths}+ baths`);
  const query = `${city}, ${state}${filters.length ? ` — ${filters.join(", ")}` : ""}`;

  try {
    const { listings } = await liveSaleListings(city, state);
    const priceOf = (p: Property) => p.listPrice ?? p.estimatedValue;
    const filtered = listings
      .filter((p) => {
        const price = priceOf(p);
        if (args.maxPrice && args.maxPrice > 0 && (!Number.isFinite(price) || price > args.maxPrice)) return false;
        if (args.minBeds && args.minBeds > 0 && p.beds < args.minBeds) return false;
        if (args.minBaths && args.minBaths > 0 && p.baths < args.minBaths) return false;
        return true;
      })
      .sort((a, b) => priceOf(a) - priceOf(b));

    const results = filtered.slice(0, SEARCH_LIMIT).map((p) => ({
      id: p.id,
      line1: p.address.line1,
      city: p.address.city,
      state: p.address.state,
      price: priceOf(p),
      beds: p.beds,
      baths: p.baths,
      sqft: p.sqft,
    }));

    return { kind: "search", query, count: filtered.length, results };
  } catch (e) {
    // RentCastCapError, MetroNotAvailableError, network — never throw, never
    // fabricate. An empty result set is the honest answer.
    if (!(e instanceof MetroNotAvailableError)) {
      console.error("[runListingSearch]", e);
    }
    return { kind: "search", query, count: 0, results: [] };
  }
}

export async function runInspector(property: Property): Promise<InspectorResult> {
  const report = await inspectProperty(property);
  const est = estimateRemodel(
    property,
    report.recommendedScopes.map((s) => s.id),
  );
  return {
    ...report,
    kind: "inspector",
    remodel: {
      mid: Math.round(est.mid),
      low: Math.round(est.low),
      high: Math.round(est.high),
      arv: Math.round(est.arv),
    },
  };
}
