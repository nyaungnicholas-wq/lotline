"use client";

import { Check, X, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useWorkspace } from "@/lib/workspace";
import { currency } from "@/lib/format";
import { cn } from "@/lib/cn";

/**
 * "Deal fit" — compares this property against the user's saved deal criteria
 * (min cap rate / min cash flow / min score). Client-side: criteria live in
 * localStorage, so this reacts instantly when the profile changes. Renders
 * nothing until the user sets at least one threshold.
 */
export function DealFitBadge({
  capRatePct,
  monthlyCashFlow,
  score,
}: {
  capRatePct: number;
  monthlyCashFlow: number;
  score: number;
}) {
  const { prefs } = useWorkspace();
  const c = prefs?.criteria;
  if (!c || (c.minCapRatePct == null && c.minCashFlow == null && c.minScore == null)) {
    return (
      <Link
        href="/dashboard#workspace-heading"
        className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.03] px-3 py-1 text-xs font-medium text-muted transition-colors hover:border-teal-500/40 hover:text-paper"
        title="Set your deal criteria in the dashboard workspace"
      >
        <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
        Set deal criteria
      </Link>
    );
  }

  const checks: { label: string; pass: boolean }[] = [];
  if (c.minCapRatePct != null)
    checks.push({ label: `Cap ≥ ${c.minCapRatePct}%`, pass: capRatePct >= c.minCapRatePct });
  if (c.minCashFlow != null)
    checks.push({ label: `CF ≥ ${currency(c.minCashFlow)}`, pass: monthlyCashFlow >= c.minCashFlow });
  if (c.minScore != null) checks.push({ label: `Score ≥ ${c.minScore}`, pass: score >= c.minScore });

  const passed = checks.filter((x) => x.pass).length;
  const allPass = passed === checks.length;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold",
        allPass
          ? "border-gain/30 bg-gain/12 text-gain"
          : passed > 0
            ? "border-warn/30 bg-warn/12 text-warn"
            : "border-risk/30 bg-risk/12 text-risk",
      )}
      title={checks.map((x) => `${x.pass ? "✓" : "✗"} ${x.label}`).join("  ·  ")}
    >
      {allPass ? <Check className="h-3.5 w-3.5" aria-hidden /> : <X className="h-3.5 w-3.5" aria-hidden />}
      {allPass ? "Fits your criteria" : `Fits ${passed}/${checks.length}`}
      <span className="hidden font-normal opacity-80 sm:inline">
        · {checks.map((x) => x.label).join(" · ")}
      </span>
    </span>
  );
}
