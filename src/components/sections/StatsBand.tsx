"use client";

import { Building2, Layers, Database, Clock } from "lucide-react";
import { CountUp } from "@/components/motion/CountUp";
import { RevealGroup, RevealItem } from "@/components/motion/Reveal";
import { number } from "@/lib/format";
import type { ComponentType } from "react";

interface Metric {
  icon: ComponentType<{ className?: string }>;
  value: number;
  format: (n: number) => string;
  label: string;
  hint: string;
}

const METRICS: Metric[] = [
  {
    icon: Building2,
    value: 18,
    format: (n) => number(n),
    label: "Sample properties",
    hint: "Across 6 demo metros",
  },
  {
    icon: Layers,
    value: 6,
    format: (n) => number(n),
    label: "Avg comp set size",
    hint: "Adjusted & reconciled",
  },
  {
    icon: Database,
    value: 140,
    format: (n) => `${number(n)}+`,
    label: "Data points per home",
    hint: "Comps · tax · spec · ROI",
  },
  {
    icon: Clock,
    value: 45,
    format: (n) => `${number(n)} min`,
    label: "Saved per analysis",
    hint: "Illustrative, not measured",
  },
];

export function StatsBand() {
  return (
    <section aria-label="Illustrative platform metrics" className="relative border-y border-white/8 bg-ink-900/40">
      <div className="mx-auto w-full max-w-7xl px-5 py-14 sm:px-8 sm:py-16">
        <RevealGroup className="grid grid-cols-2 gap-x-6 gap-y-10 lg:grid-cols-4">
          {METRICS.map((m) => (
            <RevealItem key={m.label} className="text-center sm:text-left">
              <m.icon className="mx-auto mb-3 h-5 w-5 text-teal-300 sm:mx-0" aria-hidden />
              <div className="font-display text-4xl font-semibold tnum text-paper sm:text-5xl">
                <CountUp value={m.value} format={m.format} />
              </div>
              <div className="mt-2 text-sm font-medium text-paper">{m.label}</div>
              <div className="text-xs text-faint">{m.hint}</div>
            </RevealItem>
          ))}
        </RevealGroup>
        <p className="mt-10 text-center text-xs uppercase tracking-[0.18em] text-faint">
          Illustrative figures — Lotline ships on a labeled demo dataset
        </p>
      </div>
    </section>
  );
}
