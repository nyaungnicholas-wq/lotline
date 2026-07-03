/**
 * Remodel / repair cost model.
 *
 * These are transparent, ballpark national averages for renovation scopes,
 * expressed as low/high ranges. They are DEMO estimates for planning only —
 * not contractor bids. Ranges are loosely informed by public renovation cost
 * guides (HomeAdvisor / Remodeling Magazine style bands) and are intentionally
 * conservative. A regional cost factor scales them by metro.
 */

export type CostBasis = "per_sqft" | "per_unit" | "flat";

export interface RemodelScope {
  id: string;
  label: string;
  /** grouping for the UI */
  category: "structural" | "systems" | "interior" | "exterior" | "kitchen_bath";
  description: string;
  basis: CostBasis;
  /** low/high dollars in the chosen basis (national baseline, factor = 1.0) */
  low: number;
  high: number;
  /**
   * For per_unit scopes, how the default quantity is derived from a property.
   * "baths" | "beds" | "one" | "stories"
   */
  unit?: "baths" | "beds" | "one" | "stories";
  /** rough fraction of the spend that comes back as resale value (ARV uplift) */
  recoup: number;
}

/** Master scope catalog. */
export const REMODEL_SCOPES: RemodelScope[] = [
  // ---- structural ----
  {
    id: "foundation",
    label: "Foundation repair",
    category: "structural",
    description: "Stabilize settling, seal cracks, pier/beam or slab fixes.",
    basis: "flat",
    low: 5500,
    high: 22000,
    recoup: 0.95,
  },
  {
    id: "roof",
    label: "Roof replacement",
    category: "exterior",
    description: "Tear-off and re-shingle, including underlayment and flashing.",
    basis: "per_sqft",
    low: 4.5,
    high: 9.5,
    recoup: 0.6,
  },
  {
    id: "framing",
    label: "Framing / wall repair",
    category: "structural",
    description: "Repair damaged framing, load paths, and sheathing.",
    basis: "flat",
    low: 3000,
    high: 14000,
    recoup: 0.7,
  },
  // ---- systems ----
  {
    id: "electrical",
    label: "Electrical rewire / panel",
    category: "systems",
    description: "Panel upgrade and partial/full rewire to code.",
    basis: "per_sqft",
    low: 4,
    high: 9,
    recoup: 0.55,
  },
  {
    id: "plumbing",
    label: "Plumbing repipe",
    category: "systems",
    description: "Replace failing supply/drain lines, fixtures, water heater.",
    basis: "per_sqft",
    low: 3.5,
    high: 8,
    recoup: 0.5,
  },
  {
    id: "hvac",
    label: "HVAC system",
    category: "systems",
    description: "New furnace + AC condenser, ducts as needed.",
    basis: "flat",
    low: 6500,
    high: 14500,
    recoup: 0.6,
  },
  // ---- interior ----
  {
    id: "kitchen",
    label: "Kitchen remodel",
    category: "kitchen_bath",
    description: "Cabinets, counters, appliances, fixtures (mid-grade).",
    basis: "flat",
    low: 18000,
    high: 45000,
    recoup: 0.72,
  },
  {
    id: "bath",
    label: "Bathroom remodel",
    category: "kitchen_bath",
    description: "Per bathroom: tile, vanity, fixtures, surround.",
    basis: "per_unit",
    unit: "baths",
    low: 8000,
    high: 19000,
    recoup: 0.66,
  },
  {
    id: "flooring",
    label: "Flooring",
    category: "interior",
    description: "LVP / engineered wood / tile throughout living areas.",
    basis: "per_sqft",
    low: 5,
    high: 12,
    recoup: 0.7,
  },
  {
    id: "paint_interior",
    label: "Interior paint",
    category: "interior",
    description: "Walls, ceilings, trim — full interior repaint.",
    basis: "per_sqft",
    low: 2,
    high: 4.5,
    recoup: 0.8,
  },
  {
    id: "drywall",
    label: "Drywall / plaster",
    category: "interior",
    description: "Patch or replace damaged drywall, texture, prep.",
    basis: "per_sqft",
    low: 1.8,
    high: 4,
    recoup: 0.6,
  },
  // ---- exterior ----
  {
    id: "windows",
    label: "Window replacement",
    category: "exterior",
    description: "Energy-efficient double-pane units, whole house.",
    basis: "per_unit",
    unit: "one",
    low: 9000,
    high: 21000,
    recoup: 0.68,
  },
  {
    id: "siding",
    label: "Siding / exterior paint",
    category: "exterior",
    description: "Repair, re-side or repaint the exterior envelope.",
    basis: "per_sqft",
    low: 3,
    high: 8,
    recoup: 0.7,
  },
  {
    id: "landscaping",
    label: "Landscape & curb appeal",
    category: "exterior",
    description: "Grading, sod, beds, driveway, exterior lighting.",
    basis: "flat",
    low: 3500,
    high: 15000,
    recoup: 0.5,
  },
];

/** Regional cost multipliers vs. national baseline (demo values by metro/state). */
export const REGIONAL_COST_FACTOR: Record<string, number> = {
  TX: 0.96,
  CO: 1.08,
  AZ: 0.98,
  FL: 1.0,
  TN: 0.94,
  NC: 0.95,
  CA: 1.32,
  NY: 1.28,
  WA: 1.15,
  default: 1.0,
};

/**
 * Default scope selection by physical condition — what a typical property in
 * that state usually needs. Used to pre-populate the estimator.
 */
export const CONDITION_DEFAULT_SCOPES: Record<string, string[]> = {
  pristine: [],
  updated: ["paint_interior", "landscaping"],
  average: ["kitchen", "flooring", "paint_interior", "landscaping"],
  dated: ["kitchen", "bath", "flooring", "paint_interior", "hvac", "windows"],
  distressed: [
    "roof",
    "electrical",
    "plumbing",
    "hvac",
    "kitchen",
    "bath",
    "flooring",
    "drywall",
    "paint_interior",
    "foundation",
  ],
};

/** A human label + severity for each condition, for the damage summary. */
export const CONDITION_PROFILE: Record<
  string,
  { headline: string; severity: number; blurb: string }
> = {
  pristine: {
    headline: "Move-in ready",
    severity: 0,
    blurb: "No material repairs anticipated. Cosmetic-only at most.",
  },
  updated: {
    headline: "Light refresh",
    severity: 1,
    blurb: "Recently updated. Minor cosmetic spend to maximize resale.",
  },
  average: {
    headline: "Cosmetic rehab",
    severity: 2,
    blurb: "Functional but dated finishes. Kitchen/flooring drive the budget.",
  },
  dated: {
    headline: "Full cosmetic + systems",
    severity: 3,
    blurb: "Aging systems and finishes. Expect kitchen, baths, HVAC, windows.",
  },
  distressed: {
    headline: "Heavy / gut rehab",
    severity: 4,
    blurb: "Deferred maintenance and likely structural/system work throughout.",
  },
};
