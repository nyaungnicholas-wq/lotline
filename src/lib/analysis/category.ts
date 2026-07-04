import type { Property } from "@/lib/types";
import type { ConciergeFocus } from "@/lib/workspace";

/**
 * Deal categories — the tags an investor/flipper actually filters on. Two kinds:
 *  - FREE: derived from data the app already has (days on market, price history,
 *    owner occupancy, condition, year built, status).
 *  - PREMIUM: distress signals (pre-foreclosure, foreclosure, auction, probate,
 *    tax-delinquent, vacant) that require a paid source — PropertyRadar or
 *    ATTOM's foreclosure add-on. They arrive pre-tagged in `property.distress`,
 *    so they light up automatically once that source is connected.
 */

export type CategoryId =
  | "new_listing"
  | "price_cut"
  | "stale"
  | "absentee"
  | "fixer"
  | "new_build"
  | "off_market"
  | "pre_foreclosure"
  | "foreclosure"
  | "auction"
  | "probate"
  | "tax_delinquent"
  | "vacant";

export type CategoryTone = "gain" | "warn" | "risk" | "azure" | "gold" | "teal" | "neutral";

export interface CategoryMeta {
  id: CategoryId;
  label: string;
  tone: CategoryTone;
  /** true = needs a paid distress source (PropertyRadar / ATTOM foreclosure). */
  premium: boolean;
  /** one line: why an investor cares. */
  why: string;
}

export const CATEGORY_META: Record<CategoryId, CategoryMeta> = {
  new_listing: { id: "new_listing", label: "New listing", tone: "teal", premium: false, why: "On the market 7 days or less." },
  price_cut: { id: "price_cut", label: "Price cut", tone: "gain", premium: false, why: "Seller dropped the price — possible motivation." },
  stale: { id: "stale", label: "Stale (90+ days)", tone: "warn", premium: false, why: "Long days on market — negotiating leverage." },
  absentee: { id: "absentee", label: "Absentee owner", tone: "azure", premium: false, why: "Owner lives elsewhere — a classic off-market target." },
  fixer: { id: "fixer", label: "Fixer / needs work", tone: "gold", premium: false, why: "Dated or distressed condition — value-add potential." },
  new_build: { id: "new_build", label: "New construction", tone: "teal", premium: false, why: "Built in the last ~2 years." },
  off_market: { id: "off_market", label: "Off-market", tone: "neutral", premium: false, why: "Not actively listed." },
  pre_foreclosure: { id: "pre_foreclosure", label: "Pre-foreclosure", tone: "risk", premium: true, why: "Owner is behind on payments — motivated, time-sensitive." },
  foreclosure: { id: "foreclosure", label: "Foreclosure / REO", tone: "risk", premium: true, why: "In the foreclosure process or bank-owned." },
  auction: { id: "auction", label: "Auction", tone: "risk", premium: true, why: "Scheduled for auction." },
  probate: { id: "probate", label: "Probate", tone: "gold", premium: true, why: "Estate sale — often a motivated heir." },
  tax_delinquent: { id: "tax_delinquent", label: "Tax-delinquent", tone: "risk", premium: true, why: "Unpaid property taxes — a distress signal." },
  vacant: { id: "vacant", label: "Vacant", tone: "warn", premium: true, why: "Unoccupied — often quicker to close." },
};

/** All ids, premium last, for building filter menus. */
export const ALL_CATEGORY_IDS = Object.keys(CATEGORY_META) as CategoryId[];
export const FREE_CATEGORY_IDS = ALL_CATEGORY_IDS.filter((id) => !CATEGORY_META[id].premium);
export const PREMIUM_CATEGORY_IDS = ALL_CATEGORY_IDS.filter((id) => CATEGORY_META[id].premium);

const STALE_DAYS = 90;
const NEW_DAYS = 7;
const PREMIUM_SET = new Set<string>(PREMIUM_CATEGORY_IDS);

/**
 * Which categories a property matches. Premium tags come straight from
 * `property.distress` (a paid source); the rest are derived from free fields.
 * Deterministic — no clock/model calls beyond the current year for "new build".
 */
export function deriveCategories(p: Property): CategoryId[] {
  const out: CategoryId[] = [];

  // Premium: whatever a distress source pre-tagged (normalized to our ids).
  for (const raw of p.distress ?? []) {
    const key = String(raw).toLowerCase().replace(/[\s-]+/g, "_");
    if (PREMIUM_SET.has(key)) out.push(key as CategoryId);
  }

  // Free-derivable signals.
  if (p.status === "off_market") out.push("off_market");
  if (typeof p.daysOnMarket === "number") {
    if (p.daysOnMarket <= NEW_DAYS) out.push("new_listing");
    else if (p.daysOnMarket >= STALE_DAYS) out.push("stale");
  }
  // Price cut: current price below the highest historically listed price.
  const listed = (p.saleHistory ?? [])
    .filter((e) => e.kind === "listed" || e.kind === "price_change")
    .map((e) => e.price)
    .filter((n) => n > 0);
  const current = p.listPrice ?? p.estimatedValue;
  if (listed.length > 0 && current > 0 && current < Math.max(...listed)) out.push("price_cut");

  if (p.owner?.occupancy === "absentee") out.push("absentee");
  if (p.condition === "dated" || p.condition === "distressed") out.push("fixer");
  const year = new Date().getFullYear();
  if (p.yearBuilt > 0 && p.yearBuilt >= year - 2) out.push("new_build");

  return [...new Set(out)];
}

/** Does a property match a given category id? (for filtering) */
export function matchesCategory(p: Property, id: CategoryId): boolean {
  return deriveCategories(p).includes(id);
}

/**
 * The categories that matter most for a given investor focus, ORDERED by
 * relevance (most-relevant first). Powers the "For you" quick-filter row and
 * the emphasized badges. A flipper wants condition + distress + motivation; an
 * investor wants absentee/off-market cash-flow plays; a homebuyer wants what's
 * fresh and move-in-able. No focus set → the broadly useful free signals.
 */
export function focusCategories(focus: ConciergeFocus | undefined | null): CategoryId[] {
  switch (focus) {
    case "flipper":
      return ["fixer", "price_cut", "stale", "pre_foreclosure", "tax_delinquent", "probate", "auction", "absentee"];
    case "investor":
      return ["absentee", "price_cut", "off_market", "stale", "tax_delinquent", "new_build"];
    case "homebuyer":
      return ["new_listing", "price_cut", "new_build", "fixer"];
    default:
      return ["price_cut", "stale", "new_listing"];
  }
}
