import type { Property } from "@/lib/types";
import { Badge } from "@/components/ui/Badge";
import { deriveCategories, CATEGORY_META, type CategoryId } from "@/lib/analysis/category";
import { cn } from "@/lib/cn";

/**
 * Deal-category pills (Absentee owner, Price cut, Pre-foreclosure, Probate, …).
 * Derived free categories always render; premium distress categories only render
 * when a paid source has tagged the property, so a badge is never fabricated.
 *
 * `emphasize` (optional): category ids that match the viewer's investor focus —
 * they get a subtle teal ring so the relevant deals stand out. Emphasis is
 * purely presentational, so passing it stays SSR-safe (see PersonalizedBadges,
 * which supplies it only after hydration).
 */
export function CategoryBadges({
  property,
  max,
  className,
  emphasize,
}: {
  property: Property;
  max?: number;
  className?: string;
  emphasize?: CategoryId[];
}) {
  const ids = deriveCategories(property);
  if (ids.length === 0) return null;
  const shown = typeof max === "number" ? ids.slice(0, max) : ids;
  const extra = ids.length - shown.length;
  const emphasized = emphasize ? new Set(emphasize) : null;

  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      {shown.map((id) => {
        const m = CATEGORY_META[id];
        return (
          <span key={id} title={m.why} className="inline-flex">
            <Badge
              tone={m.tone}
              className={emphasized?.has(id) ? "ring-1 ring-teal-400/40" : undefined}
            >
              {m.label}
            </Badge>
          </span>
        );
      })}
      {extra > 0 && (
        <span title={`${extra} more categor${extra === 1 ? "y" : "ies"}`} className="inline-flex">
          <Badge tone="neutral">+{extra}</Badge>
        </span>
      )}
    </div>
  );
}
