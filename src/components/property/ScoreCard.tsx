import { Gauge } from "lucide-react";
import type { ScoreBreakdown } from "@/lib/analysis/score";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { SourcePopover } from "@/components/ui/SourcePopover";
import { computedSource, scoreInputs } from "@/lib/analysis/provenance";

/**
 * PROPERTY SCORE card — the headline 0–100 composite with its full breakdown.
 * Server component; everything shown here comes straight out of the pure
 * scoring engine (src/lib/analysis/score.ts) — no hidden adjustments.
 */

function gradeTone(total: number): "gain" | "warn" | "risk" {
  if (total >= 70) return "gain";
  if (total >= 55) return "warn";
  return "risk";
}

export function ScoreCard({ breakdown }: { breakdown: ScoreBreakdown }) {
  const { total, grade, parts } = breakdown;

  return (
    <Card className="p-6">
      <CardHeader
        icon={<Gauge className="h-4 w-4" aria-hidden />}
        title="Property score"
        subtitle="Value · condition · deal · risk · location"
      />

      <div className="mt-5 flex items-end justify-between gap-4">
        <div className="flex items-end gap-2">
          <SourcePopover
            label="Property score"
            source={computedSource(
              "Weighted composite of 5 pillars — value 30 · condition 20 · deal 20 · risk 15 · location 15.",
            )}
            inputs={scoreInputs(breakdown)}
          >
            <span className="font-display text-5xl font-semibold tnum text-paper">{total}</span>
          </SourcePopover>
          <span className="text-sm text-faint">/ 100</span>
        </div>
        <Badge tone={gradeTone(total)}>Grade {grade}</Badge>
      </div>

      <ul className="mt-6 space-y-4">
        {parts.map((part) => (
          <li key={part.key}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium text-paper">{part.label}</span>
              <span className="font-mono tnum text-muted">
                {part.score}
                <span className="text-faint"> · weight {part.weight}%</span>
              </span>
            </div>
            <div
              className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/8"
              role="presentation"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-teal-500/70 to-teal-300"
                style={{ width: `${Math.min(100, Math.max(0, part.score))}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-faint">{part.note}</p>
          </li>
        ))}
      </ul>

      <p className="mt-5 border-t border-white/8 pt-4 text-xs leading-relaxed text-faint">
        Transparent formula — every input shown; demo/partial sources score neutral, not
        flattering.
      </p>
    </Card>
  );
}
