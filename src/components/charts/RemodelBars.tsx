"use client";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from "recharts";
import { useReducedMotion } from "motion/react";
import { compactCurrency, currency } from "@/lib/format";
import { CATEGORICAL, CHART, ChartTooltip } from "./chart-theme";

export interface RemodelBarItem {
  label: string;
  low: number;
  high: number;
  mid: number;
}

interface TipProps {
  active?: boolean;
  payload?: { payload: RemodelBarItem }[];
}

function Tip({ active, payload }: TipProps) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <ChartTooltip
      title={p.label}
      rows={[
        { label: "Estimate", value: `${currency(p.low)} – ${currency(p.high)}` },
        { label: "Midpoint", value: currency(p.mid), color: CHART.teal },
      ]}
    />
  );
}

export function RemodelBars({ items, height }: { items: RemodelBarItem[]; height?: number }) {
  const reduced = useReducedMotion();
  const h = height ?? Math.max(160, items.length * 44 + 40);
  return (
    <figure role="img" aria-label="Bar chart of estimated remodel cost by scope of work." className="m-0">
      <ResponsiveContainer width="100%" height={h}>
        <BarChart data={items} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 8 }}>
          <CartesianGrid stroke={CHART.grid} horizontal={false} />
          <XAxis
            type="number"
            tick={{ fill: CHART.axis, fontSize: 11 }}
            tickFormatter={(v) => compactCurrency(v)}
            stroke={CHART.grid}
          />
          <YAxis
            type="category"
            dataKey="label"
            tick={{ fill: CHART.axis, fontSize: 11 }}
            width={128}
            stroke={CHART.grid}
          />
          <Tooltip content={<Tip />} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
          <Bar dataKey="mid" radius={[0, 5, 5, 0]} maxBarSize={26} isAnimationActive={!reduced}>
            {items.map((item, i) => (
              <Cell key={item.label} fill={CATEGORICAL[i % CATEGORICAL.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </figure>
  );
}
