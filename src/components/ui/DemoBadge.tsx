import { Info } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Honesty surface. Lotline ships on a synthetic demo dataset; these components
 * make that unmistakable so sample numbers are never mistaken for real records.
 */

export function DemoBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-warn/30 bg-warn/10 px-2.5 py-1 text-xs font-medium text-warn",
        className,
      )}
      title="Sample data for demonstration — connect a real source to go live."
    >
      <span className="h-1.5 w-1.5 rounded-full bg-warn" aria-hidden />
      Demo data
    </span>
  );
}

export function DemoBanner({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-xl border border-warn/25 bg-warn/[0.07] px-4 py-3 text-sm text-warn",
        className,
      )}
      role="note"
    >
      <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <p className="leading-relaxed">
        <span className="font-semibold text-warn">Demo data.</span> Every property,
        comp, tax record, and estimate on this page is synthetic and generated for
        demonstration — not a real listing. Connect MLS, PropertyRadar, ATTOM, or
        RentCast (and a Google Places key) to serve live data with no code changes.
      </p>
    </div>
  );
}
