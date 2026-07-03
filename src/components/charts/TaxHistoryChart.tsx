"use client";

import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { useReducedMotion } from "motion/react";
import { compactCurrency, currency, percent } from "@/lib/format";
import { CHART, ChartTooltip } from "./chart-theme";

export interface TaxPoint {
  year: number;
  tax: number;
  rate: number; // fraction
}

interface TipProps {
  active?: boolean;
  payload?: { payload: TaxPoint }[];
}

function Tip({ active, payload }: TipProps) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <ChartTooltip
      title={String(p.year)}
      rows={[
        { label: "Tax bill", value: currency(p.tax), color: CHART.azure },
        { label: "Effective rate", value: percent(p.rate, 2), color: CHART.gold },
      ]}
    />
  );
}

export function TaxHistoryChart({ data, height = 240 }: { data: TaxPoint[]; height?: number }) {
  const reduced = useReducedMotion();
  return (
    <figure
      role="img"
      aria-label="Combined bar and line chart of annual property tax bills and the effective tax rate by year."
      className="m-0"
    >
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 8 }}>
          <defs>
            <linearGradient id="taxBar" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={CHART.azure} stopOpacity={0.9} />
              <stop offset="100%" stopColor={CHART.azure600} stopOpacity={0.5} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={CHART.grid} vertical={false} />
          <XAxis dataKey="year" tick={{ fill: CHART.axis, fontSize: 11 }} stroke={CHART.grid} />
          <YAxis
            yAxisId="left"
            tick={{ fill: CHART.axis, fontSize: 11 }}
            tickFormatter={(v) => compactCurrency(v)}
            stroke={CHART.grid}
            width={52}
          />
          <YAxis
            yAxisId="right"
            orientation="right"
            tick={{ fill: CHART.axis, fontSize: 11 }}
            tickFormatter={(v) => `${(v * 100).toFixed(1)}%`}
            stroke={CHART.grid}
            width={44}
          />
          <Tooltip content={<Tip />} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
          <Bar yAxisId="left" dataKey="tax" fill="url(#taxBar)" radius={[5, 5, 0, 0]} maxBarSize={42} isAnimationActive={!reduced} />
          <Line
            yAxisId="right"
            type="monotone"
            dataKey="rate"
            stroke={CHART.gold}
            strokeWidth={2}
            dot={{ r: 3, fill: CHART.gold }}
            activeDot={{ r: 5 }}
            isAnimationActive={!reduced}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </figure>
  );
}
