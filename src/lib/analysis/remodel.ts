import type { Property } from "@/lib/types";
import {
  REMODEL_SCOPES,
  REGIONAL_COST_FACTOR,
  CONDITION_DEFAULT_SCOPES,
  CONDITION_PROFILE,
  type RemodelScope,
} from "@/lib/data/cost-tables";

export interface RemodelLineItem {
  scope: RemodelScope;
  quantity: number;
  unitLabel: string;
  low: number;
  high: number;
  mid: number;
}

export interface RemodelEstimate {
  lineItems: RemodelLineItem[];
  low: number;
  high: number;
  mid: number;
  /** estimated resale value added (sum of mid * recoup) */
  valueAdded: number;
  /** mid spend as a share of estimated value */
  budgetPctOfValue: number;
  /** after-repair value = current estimate + valueAdded */
  arv: number;
  regionFactor: number;
}

export function regionFactorFor(state: string): number {
  return REGIONAL_COST_FACTOR[state] ?? REGIONAL_COST_FACTOR.default;
}

export function scopeById(id: string): RemodelScope | undefined {
  return REMODEL_SCOPES.find((s) => s.id === id);
}

/** Default quantity for a scope given the subject property. */
export function defaultQuantity(scope: RemodelScope, property: Property): number {
  switch (scope.basis) {
    case "per_sqft":
      return property.sqft;
    case "flat":
      return 1;
    case "per_unit":
      switch (scope.unit) {
        case "baths":
          return Math.max(1, Math.round(property.baths));
        case "beds":
          return property.beds;
        case "stories":
          return property.stories;
        case "one":
        default:
          return 1;
      }
  }
}

function unitLabelFor(scope: RemodelScope, qty: number): string {
  if (scope.basis === "per_sqft") return `${qty.toLocaleString()} sqft`;
  if (scope.basis === "flat") return "project";
  if (scope.unit === "baths") return `${qty} bath${qty === 1 ? "" : "s"}`;
  return qty === 1 ? "whole house" : `${qty} units`;
}

/**
 * Compute a remodel estimate for a property given a set of selected scope ids
 * and an optional quantity override map.
 */
export function estimateRemodel(
  property: Property,
  selectedScopeIds: string[],
  quantityOverrides: Record<string, number> = {},
): RemodelEstimate {
  const region = regionFactorFor(property.address.state);
  const lineItems: RemodelLineItem[] = [];

  for (const id of selectedScopeIds) {
    const scope = scopeById(id);
    if (!scope) continue;
    const qty = quantityOverrides[id] ?? defaultQuantity(scope, property);
    const low = scope.low * qty * region;
    const high = scope.high * qty * region;
    const mid = (low + high) / 2;
    lineItems.push({
      scope,
      quantity: qty,
      unitLabel: unitLabelFor(scope, qty),
      low,
      high,
      mid,
    });
  }

  const low = lineItems.reduce((s, l) => s + l.low, 0);
  const high = lineItems.reduce((s, l) => s + l.high, 0);
  const mid = lineItems.reduce((s, l) => s + l.mid, 0);
  const valueAdded = lineItems.reduce((s, l) => s + l.mid * l.scope.recoup, 0);
  const arv = property.estimatedValue + valueAdded;
  const budgetPctOfValue = property.estimatedValue > 0 ? mid / property.estimatedValue : 0;

  return { lineItems, low, high, mid, valueAdded, budgetPctOfValue, arv, regionFactor: region };
}

/** Default scope ids for a property based on its condition. */
export function defaultScopesFor(property: Property): string[] {
  return CONDITION_DEFAULT_SCOPES[property.condition] ?? [];
}

/** Damage/condition summary for the headline of the estimator. */
export function conditionProfile(property: Property) {
  return CONDITION_PROFILE[property.condition];
}

export { REMODEL_SCOPES };
