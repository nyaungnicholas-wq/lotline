import Link from "next/link";
import { TriangleAlert, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Trust/legal notes surfaced on any page that shows an estimate, an automated
 * score, or owner/records data. Kept deliberately small and text-xs so they
 * read as a footnote, not a banner.
 *
 * Both accept a `variant`:
 *   - "dark"  (default) — for the app's ink-950 glass surfaces.
 *   - "light" — for the light-background CMA/print report; keeps the amber
 *      warn tone readable on white.
 */

type Variant = "dark" | "light";

/**
 * The core estimates-are-not-advice note. Render it near the footer of any
 * report that shows a Property Score, AVM, or comps-derived value.
 */
export function Disclaimer({
  variant = "dark",
  className,
}: {
  variant?: Variant;
  className?: string;
}) {
  const light = variant === "light";
  return (
    <p
      role="note"
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs leading-relaxed",
        light
          ? "border-[#f59e0b]/40 bg-[#fffbeb] text-[#92400e]"
          : "border-warn/30 bg-warn/[0.08] text-warn/90",
        className,
      )}
    >
      <TriangleAlert
        className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", light ? "text-[#b45309]" : "text-warn")}
        aria-hidden
      />
      <span>
        Estimates &amp; automated analysis — not an appraisal, not legal, financial, or
        investment advice. Property Score and AVM are algorithmic estimates and may be
        inaccurate. Verify independently. See{" "}
        <Link
          href="/terms"
          className={cn(
            "underline underline-offset-2 hover:no-underline",
            light ? "text-[#b45309]" : "text-warn",
          )}
        >
          Terms
        </Link>
        .
      </span>
    </p>
  );
}

/**
 * The owner/records provenance + removal note. Render wherever ownership or
 * public-record data is shown.
 */
export function OwnerDataNote({
  variant = "dark",
  className,
}: {
  variant?: Variant;
  className?: string;
}) {
  const light = variant === "light";
  return (
    <p
      role="note"
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs leading-relaxed",
        light
          ? "border-[#cbd5e1] bg-[#f8fafc] text-[#475569]"
          : "border-white/10 bg-white/[0.03] text-faint",
        className,
      )}
    >
      <ShieldAlert
        className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", light ? "text-[#64748b]" : "text-muted")}
        aria-hidden
      />
      <span>
        Ownership/records shown from public sources. To request removal, see our{" "}
        <Link
          href="/takedown"
          className={cn(
            "underline underline-offset-2 hover:no-underline",
            light ? "text-[#334155]" : "text-muted",
          )}
        >
          takedown page
        </Link>
        .
      </span>
    </p>
  );
}
