"use client";

import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { useReducedMotion } from "motion/react";
import { compactCurrency, currency } from "@/lib/format";
import { CHART, ChartTooltip } from "./chart-theme";

export interface ValuePoint {
  year: number;
  value: number;
}

interface TipProps {
  active?: boolean;
  payload?: { payload: ValuePoint }[];
  seriesLabel?: string;
}

/** Module-level component (Recharts merges in active/payload via cloneElement). */
function ValueTooltip({ active, payload, seriesLabel = "Assessed value" }: TipProps) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <ChartTooltip
      title={String(p.year)}
      rows={[{ label: seriesLabel, value: currency(p.value), color: CHART.teal }]}
    />
  );
}

export function ValueTrend({
  data,
  seriesLabel = "Assessed value",
  height = 240,
}: {
  data: ValuePoint[];
  seriesLabel?: string;
  height?: number;
}) {
  const reduced = useReducedMotion();
  return (
    <figure role="img" aria-label={`Area chart of ${seriesLabel.toLowerCase()} over time.`} className="m-0">
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 8 }}>
          <defs>
            <linearGradient id="valueFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={CHART.teal} stopOpacity={0.5} />
              <stop offset="100%" stopColor={CHART.teal} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={CHART.grid} vertical={false} />
          <XAxis dataKey="year" tick={{ fill: CHART.axis, fontSize: 11 }} stroke={CHART.grid} />
          <YAxis
            tick={{ fill: CHART.axis, fontSize: 11 }}
            tickFormatter={(v) => compactCurrency(v)}
            stroke={CHART.grid}
            width={56}
            domain={["dataMin - 30000", "dataMax + 30000"]}
          />
          <Tooltip content={<ValueTooltip seriesLabel={seriesLabel} />} />
          <Area
            type="monotone"
            dataKey="value"
            stroke={CHART.teal}
            strokeWidth={2.5}
            fill="url(#valueFill)"
            dot={{ r: 3, fill: CHART.teal, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: "#fff", stroke: CHART.teal, strokeWidth: 2 }}
            isAnimationActive={!reduced}
          />
        </AreaChart>
      </ResponsiveContainer>
    </figure>
  );
}
