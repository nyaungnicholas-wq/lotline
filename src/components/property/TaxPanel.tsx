import { Landmark, TrendingUp, Receipt, Wallet, Scale } from "lucide-react";
import type { Property } from "@/lib/types";
import { analyzeTaxes } from "@/lib/analysis/taxes";
import { currency, percent, percentValue } from "@/lib/format";
import { Stat } from "@/components/ui/Stat";
import { Badge } from "@/components/ui/Badge";
import { SourcePopover } from "@/components/ui/SourcePopover";
import { computedSource } from "@/lib/analysis/provenance";

/** Property-tax read-out derived from analyzeTaxes(). */
export function TaxPanel({ property }: { property: Property }) {
  const tax = analyzeTaxes(property);
  // Some providers return assessments without the tax bill. Don't present a $0
  // bill / 0% rate / "−100% below median" as real — show "—" when it's missing.
  const hasTaxData = tax.latest.taxAmount > 0;
  // vsMedian is a ratio (1.12 = 12% above). Convert to a +/- percentage figure.
  const vsPct = (tax.vsMedian - 1) * 100;
  const aboveMedian = vsPct >= 0;
  const vsTone = aboveMedian ? (vsPct >= 8 ? "risk" : "warn") : "gain";

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3">
        <Stat
          label="Latest bill"
          value={hasTaxData ? currency(tax.latest.taxAmount) : "—"}
          hint={`Tax year ${tax.latest.year}`}
          icon={<Receipt className="h-3.5 w-3.5" aria-hidden />}
        />
        <Stat
          label="Assessed value"
          value={currency(tax.latest.assessedValue)}
          hint={`Land ${tax.latest.landValue ? currency(tax.latest.landValue) : "—"} · Imp. ${tax.latest.improvementValue ? currency(tax.latest.improvementValue) : "—"}`}
          icon={<Landmark className="h-3.5 w-3.5" aria-hidden />}
        />
        <Stat
          label="Effective rate"
          value={hasTaxData ? percent(tax.effectiveRate, 2) : "—"}
          hint={`State median ${percent(tax.stateMedian, 2)}`}
          icon={<Scale className="h-3.5 w-3.5" aria-hidden />}
        />
        <Stat
          label="Assessment growth"
          value={percent(tax.assessmentCagr, 1)}
          hint="Annualized, per year"
          tone={tax.assessmentCagr >= 0 ? "gain" : "risk"}
          icon={<TrendingUp className="h-3.5 w-3.5" aria-hidden />}
        />
        <Stat
          label="Projected next bill"
          value={
            hasTaxData ? (
              <SourcePopover
                label="Projected next bill"
                source={computedSource(
                  "Projected assessment × effective tax rate, from the assessment history.",
                )}
                inputs={[
                  { label: "On assessment", value: currency(tax.projectedAssessment) },
                  { label: "Assessment growth", value: percent(tax.assessmentCagr, 1) },
                  { label: "Effective rate", value: percent(tax.effectiveRate, 2) },
                ]}
              >
                {currency(tax.projectedNextBill)}
              </SourcePopover>
            ) : (
              "—"
            )
          }
          hint={`On ${currency(tax.projectedAssessment)} assessment`}
          tone="warn"
          icon={<Receipt className="h-3.5 w-3.5" aria-hidden />}
        />
        <Stat
          label="Monthly escrow"
          value={
            hasTaxData ? (
              <SourcePopover
                label="Monthly escrow"
                source={computedSource("Projected annual bill ÷ 12.")}
                inputs={[
                  { label: "Projected next bill", value: currency(tax.projectedNextBill) },
                  { label: "Monthly (÷ 12)", value: currency(tax.monthlyEscrow) },
                ]}
              >
                {currency(tax.monthlyEscrow)}
              </SourcePopover>
            ) : (
              "—"
            )
          }
          hint="Estimated tax portion"
          icon={<Wallet className="h-3.5 w-3.5" aria-hidden />}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/8 bg-white/[0.02] px-4 py-3">
        <Scale className="h-4 w-4 text-faint" aria-hidden />
        <span className="text-sm text-muted">Tax burden vs. {property.address.state} median</span>
        {hasTaxData ? (
          <Badge tone={vsTone} className="ml-auto">
            {aboveMedian ? "+" : "−"}
            {percentValue(Math.abs(vsPct), 0)} {aboveMedian ? "above" : "below"} median
          </Badge>
        ) : (
          <Badge tone="neutral" className="ml-auto">
            Not reported
          </Badge>
        )}
      </div>
    </div>
  );
}
