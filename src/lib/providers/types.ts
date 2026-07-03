import type { DataMode, PlaceSuggestion, Property, PropertySummary } from "@/lib/types";

export interface SearchFilters {
  query?: string;
  type?: string;
  status?: string;
  minPrice?: number;
  maxPrice?: number;
  minBeds?: number;
  sort?: "relevance" | "price_asc" | "price_desc" | "psf_asc" | "ppsf_desc" | "newest";
}

/**
 * The single seam between Lotline and a data source. Swap the implementation
 * (MLS / PropertyRadar / ATTOM / RentCast) without touching any page.
 */
export interface PropertyProvider {
  readonly mode: DataMode;
  /** false for the demo provider — drives the honesty badge. */
  readonly isLive: boolean;
  /** true when get() can resolve a real street address (enables address routing). */
  readonly canResolveAddress?: boolean;
  readonly label: string;
  list(): Promise<PropertySummary[]>;
  get(idOrSlug: string): Promise<Property | null>;
  search(filters: SearchFilters): Promise<PropertySummary[]>;
  suggest(query: string): Promise<PlaceSuggestion[]>;
}
