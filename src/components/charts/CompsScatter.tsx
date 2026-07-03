"use client";

import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  ZAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from "recharts";
import { useReducedMotion } from "motion/react";
import type { CompScatterPoint } from "@/lib/analysis/comps";
import { compactCurrency, currency, number } from "@/lib/format";
import { CHART, ChartTooltip } from "./chart-theme";

interface TipProps {
  active?: boolean;
  payload?: { payload: CompScatterPoint }[];
}

function Tip({ active, payload }: TipProps) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <ChartTooltip
      title={p.isSubject ? "Subject property" : p.label}
      rows={[
        { label: "Sale price", value: currency(p.price), color: p.isSubject ? CHART.subject : CHART.azure },
        { label: "Size", value: `${number(p.sqft)} sqft` },
        { label: "$/sqft", value: currency(p.pricePerSqft) },
        ...(p.isSubject ? [] : [{ label: "Similarity", value: `${p.similarity}%` }]),
      ]}
    />
  );
}

export function CompsScatter({
  points,
  height = 320,
}: {
  points: CompScatterPoint[];
  height?: number;
}) {
  const comps = points.filter((p) => !p.isSubject);
  const subject = points.filter((p) => p.isSubject);
  const reduced = useReducedMotion();

  return (
    <figure
      role="img"
      aria-label="Scatter chart comparing comparable home sale prices against home size, with the subject property highlighted."
      className="m-0"
    >
      <ResponsiveContainer width="100%" height={height}>
        <ScatterChart margin={{ top: 12, right: 16, bottom: 8, left: 8 }}>
          <CartesianGrid stroke={CHART.grid} />
          <XAxis
            type="number"
            dataKey="sqft"
            name="Size"
            tick={{ fill: CHART.axis, fontSize: 11 }}
            tickFormatter={(v) => `${(v / 1000).toFixed(1)}k`}
            stroke={CHART.grid}
            domain={["dataMin - 150", "dataMax + 150"]}
            label={{ value: "Size (sqft)", position: "insideBottom", offset: -2, fill: CHART.axis, fontSize: 11 }}
          />
          <YAxis
            type="number"
            dataKey="price"
            name="Price"
            tick={{ fill: CHART.axis, fontSize: 11 }}
            tickFormatter={(v) => compactCurrency(v)}
            stroke={CHART.grid}
            domain={["dataMin - 40000", "dataMax + 40000"]}
            width={60}
          />
          <ZAxis type="number" dataKey="similarity" range={[60, 360]} name="Similarity" />
          <Tooltip content={<Tip />} cursor={{ strokeDasharray: "3 3", stroke: CHART.grid }} />
          <Scatter data={comps} fillOpacity={0.55} isAnimationActive={!reduced}>
            {comps.map((p) => (
              <Cell key={p.id} fill={CHART.azure} />
            ))}
          </Scatter>
          <Scatter data={subject} isAnimationActive={!reduced}>
            {subject.map((p) => (
              <Cell key={p.id} fill={CHART.subject} stroke="#fff" strokeWidth={2} />
            ))}
          </Scatter>
        </ScatterChart>
      </ResponsiveContainer>
    </figure>
  );
}
