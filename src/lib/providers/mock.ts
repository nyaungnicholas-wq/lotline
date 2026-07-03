import type { PlaceSuggestion, Property, PropertySummary } from "@/lib/types";
import { ALL_PROPERTIES, resolveProperty, summarize } from "@/lib/data/properties";
import type { PropertyProvider, SearchFilters } from "./types";

/** Demo provider backed by the deterministic synthetic dataset. */
export class MockProvider implements PropertyProvider {
  readonly mode = "demo" as const;
  readonly isLive = false;
  readonly label = "Demo dataset";

  async list(): Promise<PropertySummary[]> {
    return ALL_PROPERTIES.map(summarize);
  }

  async get(idOrSlug: string): Promise<Property | null> {
    return resolveProperty(idOrSlug) ?? null;
  }

  async search(filters: SearchFilters): Promise<PropertySummary[]> {
    const q = (filters.query ?? "").trim().toLowerCase();
    let results = ALL_PROPERTIES.filter((p) => {
      if (q) {
        const haystack = `${p.address.line1} ${p.address.city} ${p.address.state} ${p.address.zip} ${p.neighborhood}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      if (filters.type && p.type !== filters.type) return false;
      if (filters.status && p.status !== filters.status) return false;
      const price = p.listPrice ?? p.estimatedValue;
      if (filters.minPrice && price < filters.minPrice) return false;
      if (filters.maxPrice && price > filters.maxPrice) return false;
      if (filters.minBeds && p.beds < filters.minBeds) return false;
      return true;
    });

    const sort = filters.sort ?? "relevance";
    results = sortProperties(results, sort);
    return results.map(summarize);
  }

  async suggest(query: string): Promise<PlaceSuggestion[]> {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const matches: PlaceSuggestion[] = [];
    for (const p of ALL_PROPERTIES) {
      const primary = p.address.line1;
      const secondary = `${p.address.city}, ${p.address.state} ${p.address.zip}`;
      const hay = `${primary} ${secondary} ${p.neighborhood}`.toLowerCase();
      if (hay.includes(q)) {
        matches.push({ id: p.id, primary, secondary, propertyId: p.id });
      }
      if (matches.length >= 6) break;
    }
    return matches;
  }
}

function sortProperties(list: Property[], sort: NonNullable<SearchFilters["sort"]>): Property[] {
  const arr = [...list];
  const priceOf = (p: Property) => p.listPrice ?? p.estimatedValue;
  switch (sort) {
    case "price_asc":
      return arr.sort((a, b) => priceOf(a) - priceOf(b));
    case "price_desc":
      return arr.sort((a, b) => priceOf(b) - priceOf(a));
    case "psf_asc":
      return arr.sort((a, b) => a.pricePerSqft - b.pricePerSqft);
    case "ppsf_desc":
      return arr.sort((a, b) => b.pricePerSqft - a.pricePerSqft);
    case "newest":
      return arr.sort((a, b) => b.yearBuilt - a.yearBuilt);
    case "relevance":
    default:
      return arr;
  }
}
