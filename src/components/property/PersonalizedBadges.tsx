"use client";

import type { Property } from "@/lib/types";
import { CategoryBadges } from "@/components/property/CategoryBadges";
import { focusCategories } from "@/lib/analysis/category";
import { useWorkspace } from "@/lib/workspace";

/**
 * Client wrapper around <CategoryBadges> that reads the viewer's investor focus
 * (buyer / investor / flipper) from their local Concierge profile and emphasizes
 * the categories that matter to them (a subtle teal ring).
 *
 * Hydration-safe: `useWorkspace()` returns a null-focus snapshot on the server
 * and on the first client render, so `emphasize` is undefined then — the SSR
 * markup matches. The rings only light up after hydration reads localStorage.
 */
export function PersonalizedBadges({
  property,
  max,
  className,
}: {
  property: Property;
  max?: number;
  className?: string;
}) {
  const { prefs } = useWorkspace();
  const emphasize = prefs?.focus ? focusCategories(prefs.focus) : undefined;
  return (
    <CategoryBadges property={property} max={max} className={className} emphasize={emphasize} />
  );
}
