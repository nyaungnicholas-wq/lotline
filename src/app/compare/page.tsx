"use client";

import { useState } from "react";
import Link from "next/link";
import { GitCompareArrows, X } from "lucide-react";
import { useWorkspace } from "@/lib/workspace";
import type { PropertySummary } from "@/lib/types";
import { currency, number, conditionLabel, propertyTypeLabel } from "@/lib/format";
import { cn } from "@/lib/cn";

/**
 * Side-by-side comparison of saved homes (LOTLINE_AI_VISION.md Appendix B).
 * Client-only: reads the saved-homes list from the on-device workspace, so it
 * compares the PropertySummary facts without any server call. Pick 2–4 and the
 * best value in each row is highlighted.
 */

const MAX = 4;

type Row = {
  label: string;
  get: (p: PropertySummary) => number | null;
  fmt: (p: PropertySummary) => string;
  best: "high" | "low" | "none";
};

const priceOf = (p: PropertySummary) => p.listPrice ?? p.estimatedValue;

const ROWS: Row[] = [
  { label: "Price", get: priceOf, fmt: (p) => currency(priceOf(p)), best: "low" },
  { label: "$/sqft", get: (p) => p.pricePerSqft || null, fmt: (p) => (p.pricePerSqft ? currency(p.pricePerSqft) : "—"), best: "low" },
  { label: "Beds", get: (p) => p.beds, fmt: (p) => number(p.beds), best: "high" },
  { label: "Baths", get: (p) => p.baths, fmt: (p) => String(p.baths), best: "high" },
  { label: "Sqft", get: (p) => p.sqft || null, fmt: (p) => (p.sqft ? number(p.sqft) : "—"), best: "high" },
  { label: "Type", get: () => null, fmt: (p) => propertyTypeLabel(p.type), best: "none" },
  { label: "Condition", get: () => null, fmt: (p) => conditionLabel(p.condition), best: "none" },
  { label: "Neighborhood", get: () => null, fmt: (p) => p.neighborhood || "—", best: "none" },
];

export default function ComparePage() {
  const { saved } = useWorkspace();
  const [picked, setPicked] = useState<string[]>([]);

  const toggle = (id: string) =>
    setPicked((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < MAX ? [...prev, id] : prev,
    );

  const cols = saved.filter((p) => picked.includes(p.id));

  const bestId = (row: Row): string | null => {
    if (row.best === "none") return null;
    const vals = cols.map((p) => ({ id: p.id, v: row.get(p) })).filter((x) => x.v != null) as {
      id: string;
      v: number;
    }[];
    if (vals.length < 2) return null;
    return vals.reduce((a, b) => (row.best === "low" ? (b.v < a.v ? b : a) : b.v > a.v ? b : a)).id;
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-24 pt-32 sm:px-8 sm:pt-36">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-teal-500/12 text-teal-300">
          <GitCompareArrows className="h-5 w-5" aria-hidden />
        </span>
        <div>
          <h1 className="font-display text-3xl font-semibold text-paper sm:text-4xl">Compare homes</h1>
          <p className="mt-1 text-muted">Pick up to {MAX} saved homes to compare side by side.</p>
        </div>
      </div>

      {saved.length === 0 ? (
        <div className="mt-10 rounded-2xl glass p-10 text-center text-muted">
          No saved homes yet. Open any property and hit <span className="text-paper">Save</span> — they
          collect here. <Link href="/listings" className="text-teal-300 underline-offset-2 hover:underline">Find properties →</Link>
        </div>
      ) : (
        <>
          {/* picker */}
          <div className="mt-8 flex flex-wrap gap-2">
            {saved.map((p) => {
              const on = picked.includes(p.id);
              const full = !on && picked.length >= MAX;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => toggle(p.id)}
                  disabled={full}
                  aria-pressed={on}
                  className={cn(
                    "rounded-full border px-3.5 py-2 text-sm transition-colors cursor-pointer disabled:opacity-40",
                    on
                      ? "border-teal-500/40 bg-teal-500/12 text-teal-200"
                      : "border-white/10 text-muted hover:text-paper",
                  )}
                >
                  {p.address.line1}
                </button>
              );
            })}
          </div>

          {/* table */}
          {cols.length >= 2 ? (
            <div className="mt-8 overflow-x-auto rounded-2xl glass">
              <table className="w-full min-w-[640px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-white/10">
                    <th className="p-4 text-left text-xs uppercase tracking-wider text-faint">Metric</th>
                    {cols.map((p) => (
                      <th key={p.id} className="p-4 text-left align-top">
                        <div className="flex items-start justify-between gap-2">
                          <Link href={`/property/${encodeURIComponent(p.id)}`} prefetch={false} className="font-semibold text-paper hover:text-teal-300">
                            {p.address.line1}
                          </Link>
                          <button type="button" onClick={() => toggle(p.id)} aria-label={`Remove ${p.address.line1}`} className="text-faint hover:text-paper">
                            <X className="h-4 w-4" aria-hidden />
                          </button>
                        </div>
                        <div className="mt-0.5 text-xs font-normal text-muted">{p.address.city}, {p.address.state}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ROWS.map((row) => {
                    const winner = bestId(row);
                    return (
                      <tr key={row.label} className="border-b border-white/[0.06]">
                        <td className="p-4 text-muted">{row.label}</td>
                        {cols.map((p) => (
                          <td key={p.id} className={cn("p-4 tnum", winner === p.id ? "font-semibold text-teal-300" : "text-paper")}>
                            {row.fmt(p)}
                            {winner === p.id && <span className="ml-1.5 text-[10px] uppercase text-teal-400/70">best</span>}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-8 text-sm text-muted">Select at least 2 homes above to compare.</p>
          )}
        </>
      )}
    </div>
  );
}
