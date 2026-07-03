"use client";

import type { ReactNode } from "react";

/** Palette pulled from the design tokens, as hex for Recharts. */
export const CHART = {
  teal: "#2dd4bf",
  teal600: "#0d9488",
  azure: "#38bdf8",
  azure600: "#0284c7",
  gain: "#34d399",
  warn: "#fbbf24",
  risk: "#fb7185",
  gold: "#e7cfa3",
  grid: "rgba(255,255,255,0.07)",
  axis: "#67788c",
  subject: "#2dd4bf",
};

export const CATEGORICAL = [
  CHART.teal,
  CHART.azure,
  CHART.gain,
  CHART.warn,
  CHART.gold,
  CHART.risk,
  "#a78bfa",
  "#f472b6",
];

interface TooltipRow {
  label: string;
  value: string;
  color?: string;
}

/** Dark, glassy tooltip used by all charts. */
export function ChartTooltip({ title, rows }: { title?: ReactNode; rows: TooltipRow[] }) {
  return (
    <div className="rounded-xl border border-white/12 bg-ink-900/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
      {title && <div className="mb-1 font-semibold text-paper">{title}</div>}
      <div className="space-y-0.5">
        {rows.map((r, i) => (
          <div key={i} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-muted">
              {r.color && (
                <span className="h-2 w-2 rounded-full" style={{ background: r.color }} />
              )}
              {r.label}
            </span>
            <span className="font-mono tnum text-paper">{r.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
