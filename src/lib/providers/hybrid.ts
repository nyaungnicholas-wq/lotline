import type { PlaceSuggestion, Property, PropertySummary } from "@/lib/types";
import { MockProvider } from "./mock";
import { rentcastGetByAddress } from "./rentcast";
import type { PropertyProvider, SearchFilters } from "./types";

/** A demo property id like "p-001" (vs. a real street address). */
function isDemoId(idOrSlug: string): boolean {
  return /^p-\d{3}$/.test(idOrSlug);
}

/**
 * Hybrid provider: the demo dataset powers browsing (landing, search grid,
 * dashboard) for free, while a deliberate property lookup by REAL ADDRESS goes
 * to RentCast (cap-guarded). This keeps the showcase free and spends RentCast
 * calls only when the user opens a specific real property.
 */
export class HybridProvider implements PropertyProvider {
  readonly mode = "rentcast" as const;
  readonly isLive = false; // browsing is demo; real lookups are detected per-property
  readonly canResolveAddress = true;
  readonly label = "Demo + RentCast (live address lookups)";
  private mock = new MockProvider();

  list(): Promise<PropertySummary[]> {
    return this.mock.list();
  }

  search(filters: SearchFilters): Promise<PropertySummary[]> {
    return this.mock.search(filters);
  }

  suggest(query: string): Promise<PlaceSuggestion[]> {
    return this.mock.suggest(query);
  }

  get(idOrSlug: string): Promise<Property | null> {
    if (isDemoId(idOrSlug)) return this.mock.get(idOrSlug);
    // Anything that isn't a demo id is treated as a real street address.
    return rentcastGetByAddress(idOrSlug);
  }
}

/** True for real RentCast-sourced properties (their id is a street address). */
export function isLiveProperty(idOrSlug: string): boolean {
  return !isDemoId(idOrSlug);
}
