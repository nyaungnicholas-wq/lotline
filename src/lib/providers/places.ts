import "server-only";
import type { PlaceSuggestion } from "@/lib/types";
import { getProvider } from "./index";

/**
 * Address autocomplete. Uses Google Places (New) Autocomplete when
 * GOOGLE_PLACES_API_KEY is set; otherwise falls back to suggestions from the
 * active property provider (the demo dataset). The key is only ever read on the
 * server — the browser calls our /api/places route, never Google directly.
 */

export interface PlacesResult {
  suggestions: PlaceSuggestion[];
  source: "google" | "demo";
}

export async function autocomplete(query: string): Promise<PlacesResult> {
  const q = query.trim();
  if (!q) return { suggestions: [], source: process.env.GOOGLE_PLACES_API_KEY ? "google" : "demo" };

  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) {
    const suggestions = await getProvider().suggest(q);
    return { suggestions, source: "demo" };
  }

  try {
    const res = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": "suggestions.placePrediction.placeId,suggestions.placePrediction.structuredFormat",
      },
      // No type filter: allow cities, neighborhoods, ZIPs AND street addresses
      // so a search like "Austin" or "Los Angeles" returns suggestions too.
      body: JSON.stringify({ input: q }),
      // Avoid caching dynamic autocomplete.
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Places API ${res.status}`);
    const data: GoogleAutocompleteResponse = await res.json();
    const suggestions: PlaceSuggestion[] = (data.suggestions ?? [])
      .map((s) => s.placePrediction)
      .filter((p): p is GooglePlacePrediction => Boolean(p))
      .map((p) => ({
        id: p.placeId,
        primary: p.structuredFormat?.mainText?.text ?? "",
        secondary: p.structuredFormat?.secondaryText?.text ?? "",
      }));
    // Google reachable but empty (API not enabled, restricted key, or no match)
    // → fall back to the local dataset so the search box is never dead-empty.
    if (suggestions.length === 0) {
      const local = await getProvider().suggest(q);
      if (local.length > 0) return { suggestions: local, source: "demo" };
    }
    return { suggestions, source: "google" };
  } catch (err) {
    // Upstream error → fall back to local suggestions so search still works.
    console.error("[places] autocomplete upstream error:", err);
    const local = await getProvider().suggest(q);
    return { suggestions: local, source: "demo" };
  }
}

interface GoogleAutocompleteResponse {
  suggestions?: { placePrediction?: GooglePlacePrediction }[];
}
interface GooglePlacePrediction {
  placeId: string;
  structuredFormat?: {
    mainText?: { text?: string };
    secondaryText?: { text?: string };
  };
}
