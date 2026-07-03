"use client";

import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from "recharts";
import { useReducedMotion } from "motion/react";
import { currency } from "@/lib/format";
import { ChartTooltip } from "./chart-theme";

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

interface TipProps {
  active?: boolean;
  payload?: { payload: DonutSegment }[];
}

function Tip({ active, payload }: TipProps) {
  if (!active || !payload?.length) return null;
  const entry = payload[0];
  if (!entry) return null;
  const p = entry.payload;
  return <ChartTooltip rows={[{ label: p.label, value: currency(p.value), color: p.color }]} />;
}

export function InvestmentDonut({
  segments,
  height = 240,
  centerLabel,
  centerValue,
}: {
  segments: DonutSegment[];
  height?: number;
  centerLabel?: string;
  centerValue?: string;
}) {
  const data = segments.filter((s) => s.value > 0);
  const reduced = useReducedMotion();
  const label = `Donut chart of ${centerLabel ? centerLabel.toLowerCase() : "the cost breakdown"}: ${data
    .map((s) => `${s.label} ${currency(s.value)}`)
    .join(", ")}.`;
  return (
    <div className="relative" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height={height}>
        <PieChart>
          <Tooltip content={<Tip />} />
          <Pie
            data={data}
            dataKey="value"
            nameKey="label"
            innerRadius="62%"
            outerRadius="92%"
            paddingAngle={2}
            stroke="none"
            startAngle={90}
            endAngle={-270}
            isAnimationActive={!reduced}
          >
            {data.map((s) => (
              <Cell key={s.label} fill={s.color} />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      {(centerLabel || centerValue) && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          {centerValue && (
            <span className="font-display text-2xl font-semibold tnum text-paper">{centerValue}</span>
          )}
          {centerLabel && <span className="text-xs uppercase tracking-wider text-faint">{centerLabel}</span>}
        </div>
      )}
    </div>
  );
}
