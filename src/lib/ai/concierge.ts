import "server-only";
import type { Property } from "@/lib/types";
import { currency, percent } from "@/lib/format";
import {
  runAppraiser,
  runAnalyst,
  runInspector,
  runRecords,
  runListingSearch,
  runCloser,
  runLender,
  type SpecialistReport,
} from "./specialists";
import {
  claudeMessages,
  hasClaudeKey,
  type ClaudeContentBlock,
  type ClaudeMessage,
  type ClaudeTool,
} from "./claude-guard";

/**
 * The Concierge (LOTLINE_AI_VISION.md): the one agent you talk to. It reads
 * intent, dispatches the specialist sub-agents IN PARALLEL (Promise.all), and
 * merges their results into one answer plus structured cards the UI renders.
 *
 * Two brains, one contract:
 *   - Claude brain (ANTHROPIC_API_KEY set): real tool-use loop, cap-guarded.
 *   - Demo brain (no key): scripted intent routing over the SAME specialist
 *     engines — real math, honest "scripted reasoning" label.
 *
 * Pro vs. Guide mode changes the tone and which numbers lead (broker shorthand
 * vs. plain-language hand-holding).
 */

export type ConciergeMode = "pro" | "guide";

export type ConciergeFocus = "homebuyer" | "investor" | "flipper";

/**
 * Sanitized user profile (mirrors the workspace lib's ConciergePrefs shape).
 * The API route validates the raw client payload into this before it gets
 * anywhere near a prompt. All fields optional — absent prefs change nothing.
 */
export interface ConciergePrefs {
  market?: { city: string; state: string };
  budgetMax?: number;
  focus?: ConciergeFocus;
  notes?: string;
  criteria?: { minCapRatePct?: number; minCashFlow?: number; minScore?: number };
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ConciergeResult {
  reply: string;
  toolResults: SpecialistReport[];
  /** true when the scripted demo brain answered (no ANTHROPIC_API_KEY) */
  demo: boolean;
  /**
   * New durable facts the model asked to remember this turn (via the
   * remember_fact tool). De-duped against the memory passed in; the client
   * appends these to its on-device store. Empty on the demo path (demo brain
   * never remembers). Always present so callers can trust the shape.
   */
  remembered: string[];
}

/* ── specialist dispatch (shared by both brains) ── */

type SpecialistName = "appraiser" | "analyst" | "inspector" | "records" | "closer";

async function dispatch(name: SpecialistName, property: Property): Promise<SpecialistReport> {
  switch (name) {
    case "appraiser":
      return runAppraiser(property);
    case "analyst":
      return runAnalyst(property);
    case "inspector":
      return runInspector(property);
    case "records":
      return runRecords(property);
    case "closer":
      return runCloser(property);
  }
}

/** Run a set of specialists concurrently — the parallel fan-out. */
async function fanOut(names: SpecialistName[], property: Property): Promise<SpecialistReport[]> {
  return Promise.all(names.map((n) => dispatch(n, property)));
}

/* ── demo brain: scripted intent → real specialists → templated reply ── */

/** US state name → 2-letter code, for best-effort parsing of "houses in Austin, Texas". */
const STATE_CODES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA",
  colorado: "CO", connecticut: "CT", delaware: "DE", florida: "FL", georgia: "GA",
  hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA", kansas: "KS",
  kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD", massachusetts: "MA",
  michigan: "MI", minnesota: "MN", mississippi: "MS", missouri: "MO", montana: "MT",
  nebraska: "NE", nevada: "NV", "new hampshire": "NH", "new jersey": "NJ",
  "new mexico": "NM", "new york": "NY", "north carolina": "NC", "north dakota": "ND",
  ohio: "OH", oklahoma: "OK", oregon: "OR", pennsylvania: "PA", "rhode island": "RI",
  "south carolina": "SC", "south dakota": "SD", tennessee: "TN", texas: "TX",
  utah: "UT", vermont: "VT", virginia: "VA", washington: "WA", "west virginia": "WV",
  wisconsin: "WI", wyoming: "WY",
};

/** True when the message is just a greeting or an open "what can you do?". */
function isGreetingIntent(text: string): boolean {
  const t = text.trim().toLowerCase();
  if (/^(hi|hey|hello|yo|sup|howdy|hiya|good (morning|afternoon|evening)|greetings)\b[.! ]*$/.test(t)) return true;
  return /\b(what can you (do|help( me)? with)|who are you|how (do|does) (you|this) work|what (are|is) (you|this)|help me|get started|where do i start)\b/.test(
    t,
  );
}

/** True when the message reads like an affordability / "how much house" question. */
function isAffordabilityIntent(text: string): boolean {
  return /\b(afford|how much (house|home|can i (spend|borrow))|mortgage|pre[- ]?approv|max (home )?price|price range|monthly payment|dti|debt[- ]to[- ]income|qualify for)\b/i.test(
    text,
  );
}

/**
 * Best-effort parse of an affordability question into runLender args. Reads a
 * gross annual income, a down payment, a rate, and a monthly-debts figure when
 * the user stated them; anything absent is left to runLender's labeled defaults.
 */
function parseAffordabilityIntent(text: string): {
  annualIncome?: number;
  downPayment?: number;
  rate?: number;
  monthlyDebts?: number;
} {
  const out: { annualIncome?: number; downPayment?: number; rate?: number; monthlyDebts?: number } = {};
  const money = (raw: string, unit?: string): number => {
    let n = Number(raw.replace(/,/g, ""));
    const u = unit?.toLowerCase();
    if (u === "k") n *= 1_000;
    else if (u === "m") n *= 1_000_000;
    return n;
  };

  // income: "on 120000 income", "make $120k a year", "earn 120,000/yr", "$120k salary"
  const income = text.match(
    /(?:income|make|earn|salary|making|earning|gross)\D{0,12}\$?\s*([\d,]+(?:\.\d+)?)\s*(k|m)?/i,
  ) || text.match(/\$?\s*([\d,]+(?:\.\d+)?)\s*(k|m)?\s*(?:\/?\s*(?:yr|year|annual|a year|per year)|\s+income|\s+salary)/i);
  if (income) {
    const n = money(income[1], income[2]);
    if (Number.isFinite(n) && n > 0) out.annualIncome = n;
  }

  // down payment: "20000 down", "$60k down payment", "put down 50000"
  const down = text.match(/\$?\s*([\d,]+(?:\.\d+)?)\s*(k|m)?\s*down/i) || text.match(/put(?:ting)? down\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(k|m)?/i);
  if (down) {
    const n = money(down[1], down[2]);
    if (Number.isFinite(n) && n > 0) out.downPayment = n;
  }

  // rate: "at 6.5%", "7 percent rate"
  const rate = text.match(/([\d.]+)\s*%|\bat\s*([\d.]+)\s*(?:percent|rate)/i);
  if (rate) {
    const n = Number(rate[1] ?? rate[2]);
    if (Number.isFinite(n) && n > 0) out.rate = n; // runLender normalizes 7 → 0.07
  }

  // monthly debts: "800 in debts", "$500/mo in payments"
  const debts = text.match(/\$?\s*([\d,]+(?:\.\d+)?)\s*(k)?\s*(?:\/?\s*mo(?:nth)?)?\s*(?:in\s*)?(?:debt|debts|payments|obligations)/i);
  if (debts) {
    const n = money(debts[1], debts[2]);
    if (Number.isFinite(n) && n > 0) out.monthlyDebts = n;
  }

  return out;
}

/** True when the message reads like a request to FIND/browse listings. */
function isSearchIntent(text: string): boolean {
  return /\b(find|search|show me|looking for|houses?|homes?|listings?|properties|places?)\b.*\bin\b/i.test(
    text,
  ) || /\b(find|search|browse)\b.*\b(houses?|homes?|listings?|properties)\b/i.test(text);
}

/**
 * Best-effort parse of a demo-brain search request. Pulls a "in <place>" phrase
 * as the city (and a trailing state name/code if present), plus max price and a
 * "N+ beds/baths" minimum. Honest and simple — anything it can't read is left
 * to runListingSearch's env defaults.
 */
function parseSearchIntent(text: string): {
  city?: string;
  state?: string;
  maxPrice?: number;
  minBeds?: number;
  minBaths?: number;
} {
  const out: { city?: string; state?: string; maxPrice?: number; minBeds?: number; minBaths?: number } = {};

  // "in Austin, TX" / "in Austin Texas" / "in Los Angeles"
  const place = text.match(/\bin\s+([A-Za-z][A-Za-z .'-]+?)(?:\s*,\s*|\s+)([A-Za-z]{2}|[A-Za-z][A-Za-z ]+?)?\s*(?:$|[.?!,]|\bunder\b|\bwith\b|\bfor\b|\bthat\b|\bwith\b|\d)/i);
  if (place) {
    const rawCity = place[1]?.trim();
    const rawTail = place[2]?.trim();
    if (rawCity) out.city = rawCity;
    if (rawTail) {
      const tail = rawTail.toLowerCase();
      if (/^[a-z]{2}$/.test(tail)) out.state = tail.toUpperCase();
      else if (STATE_CODES[tail]) out.state = STATE_CODES[tail];
      else if (out.city) out.city = `${out.city} ${rawTail}`.trim(); // tail was really part of the city
    }
  }

  // maxPrice: "under 500k", "below $600,000", "up to 750000"
  const price = text.match(/(?:under|below|less than|up to|max(?:imum)?|<)\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(k|m)?/i);
  if (price) {
    let n = Number(price[1].replace(/,/g, ""));
    const unit = price[2]?.toLowerCase();
    if (unit === "k") n *= 1_000;
    else if (unit === "m") n *= 1_000_000;
    if (Number.isFinite(n) && n > 0) out.maxPrice = n;
  }

  // minBeds / minBaths: "3+ beds", "at least 2 baths", "3 bed"
  const beds = text.match(/(\d+)\s*\+?\s*(?:bed|bd|br)\b/i) || text.match(/at least\s*(\d+)\s*(?:bed|bd|br)/i);
  if (beds) out.minBeds = Number(beds[1]) || undefined;
  const baths = text.match(/(\d+)\s*\+?\s*(?:bath|ba)\b/i) || text.match(/at least\s*(\d+)\s*(?:bath|ba)/i);
  if (baths) out.minBaths = Number(baths[1]) || undefined;

  return out;
}

function detectIntents(text: string): SpecialistName[] {
  const t = text.toLowerCase();
  const wanted = new Set<SpecialistName>();
  if (/every ?thing|full (workup|report|picture)|all about|complete|tell me about|analy[sz]e (this|the) (property|home|house)/.test(t)) {
    return ["appraiser", "analyst", "inspector", "records"];
  }
  if (/worth|value|comp|cma|price[sd]? right|overpriced|underpriced|apprais/.test(t)) wanted.add("appraiser");
  if (/invest|cash ?flow|cap rate|roi|return|rent|deal|number/.test(t)) wanted.add("analyst");
  if (/condition|photo|inspect|remodel|renovat|repair|damage|fix|defect|kitchen|roof|arv/.test(t)) wanted.add("inspector");
  if (/owner|own[s ]|deed|tax|zoning|apn|parcel|record|lien/.test(t)) wanted.add("records");
  if (/negotiat|offer|counter|lowball|low ?ball|talking points?|what should i (offer|bid)|make an offer|bargain|haggle/.test(t)) wanted.add("closer");
  if (wanted.size === 0) return ["appraiser", "analyst"];
  return [...wanted];
}

function summarizeReport(r: SpecialistReport, mode: ConciergeMode): string {
  switch (r.kind) {
    case "appraiser": {
      const band = `${currency(r.low)}–${currency(r.high)}`;
      const listNote = r.listVsValue
        ? ` It's listed at ${currency(r.listVsValue.listPrice)} — ${
            Math.abs(r.listVsValue.deltaPct) < 0.02
              ? "right at the comps"
              : `${percent(Math.abs(r.listVsValue.deltaPct), 1)} ${r.listVsValue.deltaPct > 0 ? "above" : "below"} the comp-supported value`
          }.`
        : "";
      return mode === "pro"
        ? `Appraiser: reconciled ${currency(r.reconciledValue)} (band ${band}) from ${r.compCount} comps, median ${currency(r.medianPricePerSqft)}/sqft.${listNote}`
        : `What it's worth: comparable sales put this home around ${currency(r.reconciledValue)} (realistic range ${band}).${listNote}`;
    }
    case "analyst": {
      const cf = `${r.monthlyCashFlow >= 0 ? "+" : "−"}${currency(Math.abs(r.monthlyCashFlow))}/mo`;
      return mode === "pro"
        ? `Analyst: ${percent(r.capRate, 1)} cap, ${cf} cash flow, ${percent(r.cashOnCashReturn, 1)} CoC, DSCR ${r.dscr.toFixed(2)} → ${r.grade.label} (${r.assumptionsNote}).`
        : `The numbers: all-in monthly cost is about ${currency(r.totalMonthlyOutlay)}. As a rental it would ${r.monthlyCashFlow >= 0 ? "make" : "lose"} roughly ${currency(Math.abs(r.monthlyCashFlow))} a month — a "${r.grade.label}" deal on standard assumptions (${r.assumptionsNote}).`;
    }
    case "inspector": {
      const scopes = r.recommendedScopes.map((s) => s.label).join(", ") || "nothing material";
      return mode === "pro"
        ? `Inspector (${r.source === "vision" ? `${r.photoCount} photos read` : "scripted demo analysis"}): condition ${r.conditionScore}/100 (${r.overallCondition}). Scope: ${scopes} → ${currency(r.remodel.mid)} mid, ARV ${currency(r.remodel.arv)}.`
        : `Condition check${r.source === "vision" ? " (from the listing photos)" : ""}: ${r.summary} Budget about ${currency(r.remodel.mid)} for ${scopes}; after that work it'd be worth around ${currency(r.remodel.arv)}.`;
    }
    case "records": {
      if (!r.owner && !r.latestTax) return "Records: no ownership/tax detail available for this source.";
      const owner = r.owner ? `Owned by ${r.owner.name} (${r.owner.occupancy === "absentee" ? "absentee" : "owner-occupied"})` : "Owner not on file";
      const tax = r.latestTax ? `; ${r.latestTax.year} tax ${currency(r.latestTax.taxAmount)}` : "";
      const deed = r.lastDeed ? `; last deed ${r.lastDeed.date}${r.lastDeed.price ? ` at ${currency(r.lastDeed.price)}` : ""}` : "";
      return `${owner}${tax}${deed}${r.apn ? ` · APN ${r.apn}` : ""}${r.sourceLabel ? ` (${r.sourceLabel})` : ""}.`;
    }
    case "search":
      return r.count === 0
        ? `Scout: no matching homes found in ${r.query} — try a different city or loosen the filters.`
        : `Scout: found ${r.count} home${r.count === 1 ? "" : "s"} in ${r.query}${
            r.results.length < r.count ? ` (showing top ${r.results.length})` : ""
          }.`;
    case "closer": {
      const offer = r.suggestedOffer ? ` Suggested opening offer: ${currency(r.suggestedOffer)}.` : "";
      const lead = mode === "pro" ? "Closer:" : "How to negotiate:";
      const points = r.talkingPoints.map((p) => `  – ${p}`).join("\n");
      return `${lead}${offer}\n${points}`;
    }
    case "lender": {
      if (r.maxHomePrice <= 0) return `Affordability: ${r.assumptions}`;
      return mode === "pro"
        ? `Lender: max home price ≈ ${currency(r.maxHomePrice)} at ${currency(r.monthlyBudget)}/mo housing (${r.assumptions})`
        : `What you can afford: roughly ${currency(r.maxHomePrice)}, on about ${currency(r.monthlyBudget)}/month for housing. ${r.assumptions}`;
    }
  }
}

/**
 * Focus-aware report ordering: investors hear the Analyst first, flippers the
 * Inspector. Stable sort — everything else keeps its dispatch order.
 */
function orderForFocus(reports: SpecialistReport[], focus?: ConciergeFocus): SpecialistReport[] {
  const lead = focus === "investor" ? "analyst" : focus === "flipper" ? "inspector" : null;
  if (!lead) return reports;
  return [...reports].sort((a, b) => Number(b.kind === lead) - Number(a.kind === lead));
}

/**
 * Honest budget check: compares a price the data actually contains (list price,
 * else the model's estimated value) against the saved budget. No price on
 * file → no claim.
 */
function budgetFitLine(property: Property, prefs: ConciergePrefs): string | null {
  if (!prefs.budgetMax || prefs.budgetMax <= 0) return null;
  const price = property.listPrice ?? property.estimatedValue;
  if (!Number.isFinite(price) || price <= 0) return null;
  const basis = property.listPrice ? "List price" : "Estimated value (no list price on file)";
  return price <= prefs.budgetMax
    ? `Budget fit: ${basis} ${currency(price)} is within your ${currency(prefs.budgetMax)} budget.`
    : `Budget fit: ${basis} ${currency(price)} is ${currency(price - prefs.budgetMax)} over your ${currency(prefs.budgetMax)} budget.`;
}

/** Friendly, canned intro for a greeting/"what can you do?" — never says "no function". */
function greetingReply(mode: ConciergeMode, property: Property | null): string {
  if (property) {
    return mode === "pro"
      ? "Hey — I'm your Concierge for this property. Ask and I'll fan out the team: comps & value, deal math, photo condition, records, negotiation strategy. I can also run affordability or search other listings anytime."
      : "Hi! I'm your Concierge. For this home I can tell you what it's worth, what it'd cost monthly, what shape it's in, and how to negotiate. I can also check what you can afford or find other homes — just ask.";
  }
  return mode === "pro"
    ? "Hey — I'm the Lotline Concierge, your front door to a real-estate specialist team. Right now I can: search homes for sale, run an affordability estimate (how much house you can carry), or open any property for the full workup — comps, deal math, condition, records, and negotiation. What do you want to start with?"
    : "Hi there! I'm your Lotline Concierge. I can help you find homes for sale, figure out how much house you can afford, or open any property to explain what it's worth, what it'd cost, and what shape it's in. Want to search homes, check affordability, or look at a specific place?";
}

async function demoBrain(
  question: string,
  property: Property | null,
  mode: ConciergeMode,
  prefs: ConciergePrefs | null,
): Promise<ConciergeResult> {
  // A bare greeting or "what can you do?" gets a warm intro — with or without a
  // property, and never an awkward "I have no function" reply.
  if (isGreetingIntent(question)) {
    return { reply: greetingReply(mode, property), toolResults: [], demo: true, remembered: [] };
  }

  // Affordability works with or without an open property (it's about the BUYER,
  // not a home), so — like search — it comes before the property branches.
  if (isAffordabilityIntent(question)) {
    const args = parseAffordabilityIntent(question);
    // Fall back to a saved budget only as a last resort — it's a target, not income.
    const report = runLender(args);
    const summary = summarizeReport(report, mode);
    const reply =
      args.annualIncome == null
        ? summary
        : mode === "pro"
          ? `${summary} Open a property and I'll check any home against this ceiling.`
          : `${summary} Want me to find homes for sale in that range, or check a specific one?`;
    return { reply, toolResults: [report], demo: true, remembered: [] };
  }

  // Search intent works with or without an open property — the Scout finds
  // homes across a metro, so it comes FIRST (even from the homepage).
  if (isSearchIntent(question)) {
    const parsed = parseSearchIntent(question);
    // Fall back to the saved market when the message didn't name a place.
    if (!parsed.city && prefs?.market) {
      parsed.city = prefs.market.city;
      parsed.state = prefs.market.state;
    }
    // Honor a saved budget cap only when the user didn't state one.
    if (parsed.maxPrice == null && prefs?.budgetMax) parsed.maxPrice = prefs.budgetMax;
    const report = await runListingSearch(parsed);
    const summary = summarizeReport(report, mode);
    const reply =
      report.count === 0
        ? summary
        : mode === "pro"
          ? `${summary} Tap any card to open the full workup.`
          : `${summary} Tap a home to see what it's worth, what it'd cost monthly, and what shape it's in.`;
    return { reply, toolResults: [report], demo: true, remembered: [] };
  }

  if (!property) {
    const reply =
      mode === "pro"
        ? "Open a property (or search an address) and I'll run the full workup — comps, deal math, photo condition, records — in one pass. Or ask me to find homes, e.g. \"find houses in Austin, TX under 600k with 3+ beds\"."
        : "Pick a home first — or just ask me to find some, like \"show me homes in Austin under 600k.\" Then I'll explain what it's worth, what it costs monthly, and what shape it's in, in plain English.";
    return { reply, toolResults: [], demo: true, remembered: [] };
  }
  const intents = detectIntents(question);
  return fanOut(intents, property).then((dispatched) => {
    const reports = orderForFocus(dispatched, prefs?.focus ?? undefined);
    const lines = reports.map((r) => summarizeReport(r, mode));
    const addr = property.address.line1;
    const lens =
      prefs?.focus === "investor" || prefs?.focus === "flipper" ? ` (${prefs.focus} lens)` : "";
    const lead =
      mode === "pro"
        ? `${addr} — ran ${reports.length} specialist${reports.length > 1 ? "s in parallel" : ""}${lens}:`
        : `Here's what my team found on ${addr}${lens}:`;
    const budget = prefs ? budgetFitLine(property, prefs) : null;
    return {
      reply: [lead, ...lines.map((l) => `• ${l}`), ...(budget ? [`• ${budget}`] : [])].join("\n"),
      toolResults: reports,
      demo: true,
      remembered: [],
    };
  });
}

/* ── Claude brain: real tool-use loop over the same specialists ── */

const TOOLS: (ClaudeTool & { specialist: SpecialistName })[] = [
  {
    name: "get_appraisal",
    specialist: "appraiser",
    description:
      "Appraiser: similarity-weighted comp reconciliation for the subject property — reconciled value, band, $/sqft, list-vs-value.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "get_deal_analysis",
    specialist: "analyst",
    description:
      "Analyst: investment math on the subject property — cap rate, cash flow, cash-on-cash, DSCR, monthly outlay, deal grade.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "get_inspection",
    specialist: "inspector",
    description:
      "Inspector: reads the listing photos (vision) — condition score, defects, detected features, recommended remodel scopes with cost and ARV.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "get_records",
    specialist: "records",
    description:
      "Records: ownership, APN, zoning, last deed, and latest tax bill from public records.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "get_negotiation",
    specialist: "closer",
    description:
      "Closer: negotiation strategy for the OPEN property — a suggested opening offer plus concrete " +
      "talking points from the data (comps vs. list price, days on market, condition, the comp band). " +
      "Use when the user wants to negotiate, make/counter an offer, or asks what to bid.",
    input_schema: { type: "object", properties: {} },
  },
];

/**
 * The Scout tool — NOT property-specific. It searches REAL for-sale listings
 * for a metro and returns matching homes, so "find me houses in Austin under
 * 500k with 3+ beds" works even with NO property open (e.g. the homepage).
 * Always offered to the model, unlike the specialist tools which need a subject.
 */
const SEARCH_TOOL: ClaudeTool = {
  name: "search_listings",
  description:
    "Scout: search REAL active for-sale listings in a metro and return matching homes " +
    "(address, price, beds, baths, sqft) that deep-link into the app. " +
    "Use this whenever the user wants to FIND or browse homes/listings for sale in a place — " +
    "it does NOT need an open property. Pass whatever filters the user gave; omit the rest.",
  input_schema: {
    type: "object",
    properties: {
      city: { type: "string", description: "City name, e.g. 'Austin'." },
      state: { type: "string", description: "2-letter US state code, e.g. 'TX'." },
      maxPrice: { type: "number", description: "Maximum price in dollars." },
      minBeds: { type: "number", description: "Minimum bedrooms." },
      minBaths: { type: "number", description: "Minimum bathrooms." },
    },
  },
};

/**
 * The Lender tool — NOT property-specific. It answers "how much house can I
 * afford?" from the buyer's income/down/rate/debts using the 28/36 rule, so it
 * works with NO property open (e.g. the homepage). Always offered to the model.
 */
const AFFORDABILITY_TOOL: ClaudeTool = {
  name: "get_affordability",
  description:
    "Lender: estimate how much house the USER can afford under the standard 28/36 rule — returns a max home " +
    "price, a monthly housing budget, and the assumptions used. It is NOT about any open property; it's about " +
    "the buyer. Use whenever the user asks what they can afford, their price range, or their monthly budget. " +
    "Pass whatever numbers the user gave (income is the key one); omit the rest and sensible defaults apply.",
  input_schema: {
    type: "object",
    properties: {
      annualIncome: { type: "number", description: "Gross annual household income in dollars." },
      downPayment: { type: "number", description: "Cash down payment in dollars." },
      rate: { type: "number", description: "Mortgage interest rate, as a percent (e.g. 7) or fraction (e.g. 0.07)." },
      monthlyDebts: { type: "number", description: "Existing monthly debt payments in dollars (car, student loans, cards)." },
    },
  },
};

/**
 * The memory tool — NOT a specialist. When the model calls it we record the
 * fact locally (dedup + clamp) and feed back a trivial {"saved":true} so the
 * loop continues; no sub-agent is dispatched.
 */
const REMEMBER_TOOL: ClaudeTool = {
  name: "remember_fact",
  description:
    "Save one durable fact or preference about THIS user so future sessions remember it " +
    "(e.g. 'only wants a cap rate of at least 7%', 'avoids flood zones', 'buying in Austin, TX'). " +
    "Use only for standing rules/goals about the user, never for one-off or property-specific questions. " +
    "Write the fact as a short, self-contained third-person statement.",
  input_schema: {
    type: "object",
    properties: {
      fact: { type: "string", description: "The durable fact to remember, as a short standalone statement." },
    },
    required: ["fact"],
  },
};

const MAX_FACT_LEN = 160;

/** Clamp a candidate fact to the stored shape (control-stripped, collapsed, ≤160 chars). */
function cleanFact(raw: unknown): string {
  return String(raw ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_FACT_LEN)
    .trim();
}

/**
 * Coerce the model's (untyped) search_listings input into the runListingSearch
 * arg shape. Strings are trimmed; numbers are parsed defensively (the model may
 * hand back "500000" or 500000, or a bogus value) and only kept when positive
 * and finite — anything else is dropped so it can't corrupt a filter.
 */
function parseSearchArgs(input: unknown): {
  city?: string;
  state?: string;
  maxPrice?: number;
  minBeds?: number;
  minBaths?: number;
} {
  const i = (input ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => {
    const s = typeof v === "string" ? v.trim() : "";
    return s ? s.slice(0, 40) : undefined;
  };
  const num = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  return {
    city: str(i.city),
    state: str(i.state),
    maxPrice: num(i.maxPrice),
    minBeds: num(i.minBeds),
    minBaths: num(i.minBaths),
  };
}

/**
 * Coerce the model's (untyped) get_affordability input into runLender args.
 * Every field is parsed defensively and only kept when positive and finite, so
 * a bogus value is dropped (→ runLender's labeled default) rather than skewing
 * the estimate. runLender itself normalizes a percent rate (7 → 0.07).
 */
function parseAffordabilityArgs(input: unknown): {
  annualIncome?: number;
  downPayment?: number;
  rate?: number;
  monthlyDebts?: number;
} {
  const i = (input ?? {}) as Record<string, unknown>;
  const num = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  return {
    annualIncome: num(i.annualIncome),
    downPayment: num(i.downPayment),
    rate: num(i.rate),
    monthlyDebts: num(i.monthlyDebts),
  };
}

/** Case-insensitive membership test used for memory de-duplication. */
function memoryHas(list: string[], fact: string): boolean {
  const f = fact.toLowerCase();
  return list.some((x) => x.toLowerCase() === f);
}

/** Render the saved profile into a prompt block — only fields that exist. */
function prefsBlock(prefs: ConciergePrefs | null): string {
  if (!prefs) return "";
  const parts: string[] = [];
  if (prefs.market) parts.push(`market ${prefs.market.city}, ${prefs.market.state}`);
  if (prefs.budgetMax) parts.push(`budget up to ${currency(prefs.budgetMax)}`);
  if (prefs.focus) parts.push(`focus ${prefs.focus}`);
  if (prefs.criteria) {
    const c = prefs.criteria;
    const t: string[] = [];
    if (c.minCapRatePct != null) t.push(`cap rate ≥ ${c.minCapRatePct}%`);
    if (c.minCashFlow != null) t.push(`cash flow ≥ $${c.minCashFlow}/mo`);
    if (c.minScore != null) t.push(`Property Score ≥ ${c.minScore}`);
    if (t.length) parts.push(`deal criteria (${t.join(", ")}) — call out whether this property passes each`);
  }
  if (prefs.notes) parts.push(`notes: ${prefs.notes}`);
  if (parts.length === 0) return "";
  return (
    `\nUser profile (persists across sessions; personalize): ${parts.join("; ")}. ` +
    "Tailor emphasis accordingly (investor → cap rate/cash flow lead; flipper → ARV/remodel margin lead; homebuyer → affordability/monthly cost lead)."
  );
}

/** Render the on-device long-term memory into a prompt block — only if non-empty. */
function memoryBlock(memory: string[]): string {
  if (memory.length === 0) return "";
  const facts = memory.map((f) => `- ${f}`).join("\n");
  return (
    "\nKnown about this user (persistent memory across sessions):\n" +
    facts +
    "\nUse it; do not contradict it. If the user states a new durable fact/preference about themselves " +
    "(a rule, constraint, target market, or standing goal — e.g. a minimum cap rate, avoiding a hazard, " +
    "buying in a specific city), call remember_fact to save it. Do NOT re-save anything already listed above, " +
    "and do NOT remember one-off/property-specific questions."
  );
}

function systemPrompt(
  property: Property | null,
  mode: ConciergeMode,
  prefs: ConciergePrefs | null,
  memory: string[],
): string {
  const persona =
    mode === "pro"
      ? "The user is a licensed agent/broker. Be dense and numeric: comps language, basis points, no hand-holding."
      : "The user is a regular person, maybe a first-time buyer. Plain English, define jargon in one clause, be reassuring but honest.";
  const ctx = property
    ? `Subject property workspace:\n${JSON.stringify(
        {
          address: property.address,
          status: property.status,
          listPrice: property.listPrice,
          estimatedValue: property.estimatedValue,
          beds: property.beds,
          baths: property.baths,
          sqft: property.sqft,
          yearBuilt: property.yearBuilt,
          condition: property.condition,
          neighborhood: property.neighborhood,
          source: property.source,
        },
        null,
        0,
      )}`
    : "No property is open. You can still FIND homes (search_listings) and run an AFFORDABILITY estimate (get_affordability) — both work with no open property. " +
      "If the user just greets you or asks what you can do, warmly introduce yourself in 1-2 sentences and offer three things: search homes, run affordability, or open a property for the full analysis. Do NOT say you have no function or no open property to work on — always give a friendly, useful next step.";
  return (
    "You are the Lotline Concierge — the front door to a team of real-estate specialist sub-agents. " +
    "When the user wants to FIND or browse homes for sale in a place, call search_listings (works with or without an open property). " +
    "When the user asks how much house they can afford, their price range, or their monthly budget, call get_affordability (works with or without an open property). " +
    "When a question needs data about the OPEN property, call the specialist tools — including get_negotiation for offer/negotiation strategy — and call MULTIPLE tools in ONE turn whenever more than one is relevant (they run in parallel). " +
    "Ground every number in tool results; never invent figures. Keep replies under 180 words.\n" +
    persona +
    prefsBlock(prefs) +
    memoryBlock(memory) +
    "\n" +
    ctx
  );
}

async function claudeBrain(
  messages: ChatMessage[],
  property: Property | null,
  mode: ConciergeMode,
  prefs: ConciergePrefs | null,
  memory: string[],
): Promise<ConciergeResult> {
  const convo: ClaudeMessage[] = messages.map((m) => ({ role: m.role, content: m.content }));
  const collected: SpecialistReport[] = [];
  const remembered: string[] = [];
  // search_listings and remember_fact are ALWAYS offered (both are useful with
  // or without a subject property — the model must be able to FIND homes from
  // anywhere, e.g. the homepage). The specialist tools that analyze one open
  // property are only offered when a property is actually open.
  const tools: ClaudeTool[] = [
    ...(property
      ? TOOLS.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema }))
      : []),
    SEARCH_TOOL,
    AFFORDABILITY_TOOL,
    REMEMBER_TOOL,
  ];

  for (let turn = 0; turn < 4; turn++) {
    const res = await claudeMessages({
      system: systemPrompt(property, mode, prefs, memory),
      messages: convo,
      tools,
      max_tokens: 1000,
    });

    const toolUses = res.content.filter(
      (b): b is Extract<ClaudeContentBlock, { type: "tool_use" }> => b.type === "tool_use",
    );
    if (toolUses.length === 0) {
      const text = res.content
        .filter((b): b is Extract<ClaudeContentBlock, { type: "text" }> => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      return { reply: text || "(no reply)", toolResults: collected, demo: false, remembered };
    }

    // Handle every tool the model called this turn. remember_fact is recorded
    // locally (no sub-agent); specialists fan out in parallel below.
    const results = await Promise.all(
      toolUses.map(async (tu) => {
        if (tu.name === REMEMBER_TOOL.name) {
          const fact = cleanFact((tu.input as { fact?: unknown })?.fact);
          // Dedup against both the known memory and facts saved earlier this turn.
          if (fact && !memoryHas(memory, fact) && !memoryHas(remembered, fact)) {
            remembered.push(fact);
          }
          return { tu, payload: { saved: true } };
        }
        if (tu.name === SEARCH_TOOL.name) {
          // Property-independent listing search. The full report is BOTH a card
          // for the UI and (JSON-stringified below) the tool_result the model
          // summarizes — so the model's prose and the cards stay in sync.
          const report = await runListingSearch(parseSearchArgs(tu.input));
          collected.push(report);
          return { tu, payload: report };
        }
        if (tu.name === AFFORDABILITY_TOOL.name) {
          // Property-independent affordability estimate (28/36 rule). Like the
          // search report, it's both a UI card and the model's tool_result.
          const report = runLender(parseAffordabilityArgs(tu.input));
          collected.push(report);
          return { tu, payload: report };
        }
        const spec = TOOLS.find((t) => t.name === tu.name)?.specialist;
        if (!spec || !property) return { tu, payload: { error: `unknown tool ${tu.name}` } };
        const report = await dispatch(spec, property);
        collected.push(report);
        return { tu, payload: report };
      }),
    );

    convo.push({ role: "assistant", content: res.content });
    convo.push({
      role: "user",
      content: results.map(({ tu, payload }) => ({
        type: "tool_result" as const,
        tool_use_id: tu.id,
        content: JSON.stringify(payload),
      })),
    });
  }
  return {
    reply: "I ran out of turns coordinating the team — try a more specific question.",
    toolResults: collected,
    demo: false,
    remembered,
  };
}

/* ── entry point ── */

const MAX_MEMORY = 30;

/**
 * Normalize the caller's on-device memory to the stored shape: each fact
 * clean()'d, ≤160 chars, de-duped (case-insensitive), capped at 30 items.
 * Defensive even though the API route already sanitizes — belt and suspenders.
 */
function normalizeMemory(memory: string[] | null | undefined): string[] {
  if (!Array.isArray(memory)) return [];
  const out: string[] = [];
  for (const raw of memory) {
    const fact = cleanFact(raw);
    if (fact && !memoryHas(out, fact)) out.push(fact);
    if (out.length >= MAX_MEMORY) break;
  }
  return out;
}

export async function runConcierge(
  messages: ChatMessage[],
  property: Property | null,
  mode: ConciergeMode,
  prefs: ConciergePrefs | null = null,
  memory?: string[],
): Promise<ConciergeResult> {
  const mem = normalizeMemory(memory);
  const lastUser = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
  if (!hasClaudeKey()) return demoBrain(lastUser, property, mode, prefs);

  // FAST PATH: a clear "find houses in X under Y" is a deterministic lookup —
  // skip the ~14s two-pass LLM loop and return real listings in ~0.1s. Only
  // when NO property is open (on a property page the user usually means "this
  // home") and the request unambiguously reads as a listing search.
  if (!property && isSearchIntent(lastUser)) {
    const parsed = parseSearchIntent(lastUser);
    if (parsed.city == null && prefs?.market) {
      parsed.city = prefs.market.city;
      parsed.state = prefs.market.state;
    }
    if (parsed.maxPrice == null && prefs?.budgetMax) parsed.maxPrice = prefs.budgetMax;
    const report = await runListingSearch(parsed);
    const summary = summarizeReport(report, mode);
    const reply =
      report.count === 0
        ? summary
        : mode === "pro"
          ? `${summary} Tap any card to open the full workup.`
          : `${summary} Tap a home to see what it's worth, what it'd cost monthly, and what shape it's in.`;
    // Real live listings via a deterministic parse — not the demo brain.
    return { reply, toolResults: [report], demo: false, remembered: [] };
  }

  return claudeBrain(messages, property, mode, prefs, mem);
}
