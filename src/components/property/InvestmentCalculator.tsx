"use client";

import { useMemo, useState } from "react";
import {
  TrendingUp,
  PiggyBank,
  Wallet,
  Percent,
  Gauge,
  Receipt,
  RotateCcw,
} from "lucide-react";
import type { Property } from "@/lib/types";
import {
  computeInvestment,
  defaultInputs,
  dealGrade,
  type InvestmentInputs,
} from "@/lib/analysis/investment";
import {
  currency,
  number,
  percent,
  percentValue,
  signedCurrency,
} from "@/lib/format";
import { Card, CardHeader } from "@/components/ui/Card";
import { Stat } from "@/components/ui/Stat";
import { Badge } from "@/components/ui/Badge";
import { Slider, NumberInput, Segmented } from "@/components/ui/Field";
import { InvestmentDonut } from "@/components/charts/InvestmentDonut";
import { CHART } from "@/components/charts/chart-theme";
import { cn } from "@/lib/cn";

/** Interactive deal analyzer — recomputes investment math live from inputs. */
export function InvestmentCalculator({ property }: { property: Property }) {
  const seed = useMemo(() => defaultInputs(property), [property]);
  const [inputs, setInputs] = useState<InvestmentInputs>(seed);

  const result = useMemo(() => computeInvestment(inputs), [inputs]);
  const grade = dealGrade(result);

  const set = <K extends keyof InvestmentInputs>(key: K, value: InvestmentInputs[K]) =>
    setInputs((prev) => ({ ...prev, [key]: value }));

  const cashFlowTone = result.monthlyCashFlow >= 0 ? "gain" : "risk";
  const onePercentPass = result.onePercentRuleRatio >= 0.01;

  const segments = [
    { label: "Principal & interest", value: result.monthlyPI, color: CHART.azure },
    { label: "Property taxes", value: result.monthlyTaxes, color: CHART.warn },
    { label: "Insurance", value: result.monthlyInsurance, color: CHART.gold },
    { label: "HOA", value: result.monthlyHoa, color: CHART.teal600 },
    { label: "Operating expenses", value: result.monthlyOperatingExpenses, color: CHART.teal },
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      {/* ---- Controls ---- */}
      <Card className="p-6">
        <CardHeader
          title="Deal inputs"
          subtitle="Adjust assumptions to model the return"
          icon={<Gauge className="h-4 w-4" aria-hidden />}
          action={
            <button
              type="button"
              onClick={() => setInputs(seed)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-muted transition-colors hover:bg-white/5 hover:text-paper cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              Reset
            </button>
          }
        />

        <div className="mt-6 space-y-5">
          <NumberInput
            label="Purchase price"
            value={Math.round(inputs.purchasePrice)}
            onChange={(v) => set("purchasePrice", Math.max(0, v))}
            prefix="$"
            min={0}
            step={5000}
          />

          <Slider
            label="Down payment"
            value={Math.round(inputs.downPaymentPct * 100)}
            display={`${Math.round(inputs.downPaymentPct * 100)}% · ${currency(result.downPayment)}`}
            min={0}
            max={100}
            step={1}
            onChange={(v) => set("downPaymentPct", v / 100)}
          />

          <Slider
            label="Interest rate"
            value={Number((inputs.interestRate * 100).toFixed(2))}
            display={percent(inputs.interestRate, 2)}
            min={0}
            max={12}
            step={0.05}
            onChange={(v) => set("interestRate", v / 100)}
          />

          <div>
            <span className="mb-2 block text-sm font-medium text-muted">Loan term</span>
            <Segmented
              ariaLabel="Loan term"
              options={[
                { value: "15", label: "15 yr" },
                { value: "20", label: "20 yr" },
                { value: "30", label: "30 yr" },
              ]}
              value={String(inputs.loanTermYears)}
              onChange={(v) => set("loanTermYears", Number(v))}
            />
          </div>

          <NumberInput
            label="Monthly rent"
            value={Math.round(inputs.monthlyRent)}
            onChange={(v) => set("monthlyRent", Math.max(0, v))}
            prefix="$"
            suffix="/mo"
            min={0}
            step={25}
          />

          <Slider
            label="Operating expense ratio"
            value={Math.round(inputs.expenseRatio * 100)}
            display={`${Math.round(inputs.expenseRatio * 100)}% of rent`}
            min={0}
            max={60}
            step={1}
            onChange={(v) => set("expenseRatio", v / 100)}
            hint="maintenance · mgmt · vacancy"
          />
        </div>
      </Card>

      {/* ---- Results ---- */}
      <div className="space-y-6">
        <Card className="p-6">
          <CardHeader
            title="Return summary"
            subtitle="Annualized, at the assumptions on the left"
            icon={<TrendingUp className="h-4 w-4" aria-hidden />}
            action={<Badge tone={grade.tone}>{grade.label} deal</Badge>}
          />

          <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3">
            <Stat
              label="Monthly cash flow"
              value={signedCurrency(result.monthlyCashFlow)}
              tone={cashFlowTone}
              hint={`${signedCurrency(result.annualCashFlow)} / yr`}
              icon={<Wallet className="h-3.5 w-3.5" aria-hidden />}
            />
            <Stat
              label="Cap rate"
              value={percent(result.capRate, 2)}
              hint="NOI ÷ price"
              icon={<Percent className="h-3.5 w-3.5" aria-hidden />}
            />
            <Stat
              label="Cash-on-cash"
              value={percent(result.cashOnCashReturn, 2)}
              tone={result.cashOnCashReturn >= 0 ? "gain" : "risk"}
              hint={`${currency(result.cashInvested)} invested`}
              icon={<PiggyBank className="h-3.5 w-3.5" aria-hidden />}
            />
            <Stat
              label="NOI"
              value={currency(result.netOperatingIncomeAnnual)}
              hint="Net operating income / yr"
              icon={<Receipt className="h-3.5 w-3.5" aria-hidden />}
            />
            <Stat
              label="Total outlay"
              value={currency(result.totalMonthlyOutlay)}
              hint="PITI + HOA + opex / mo"
              icon={<Wallet className="h-3.5 w-3.5" aria-hidden />}
            />
            <Stat
              label="DSCR"
              value={Number.isFinite(result.dscr) ? result.dscr.toFixed(2) : "N/A"}
              tone={
                !Number.isFinite(result.dscr)
                  ? "gain"
                  : result.dscr >= 1.2
                    ? "gain"
                    : result.dscr >= 1
                      ? "warn"
                      : "risk"
              }
              hint={Number.isFinite(result.dscr) ? "NOI ÷ debt service" : "No debt — all cash"}
              icon={<Gauge className="h-3.5 w-3.5" aria-hidden />}
            />
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3 border-t border-white/8 pt-5 text-sm sm:grid-cols-3">
            <div className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.02] px-3 py-2">
              <span className="text-muted">1% rule</span>
              <span
                className={cn(
                  "font-mono text-sm font-semibold tnum",
                  onePercentPass ? "text-gain" : "text-warn",
                )}
              >
                {percentValue(result.onePercentRuleRatio * 100, 2)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.02] px-3 py-2">
              <span className="text-muted">GRM</span>
              <span className="font-mono text-sm font-semibold tnum text-paper">
                {result.grossRentMultiplier.toFixed(1)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.02] px-3 py-2">
              <span className="text-muted">Break-even rent</span>
              <span className="font-mono text-sm font-semibold tnum text-paper">
                {currency(result.breakEvenRent)}
              </span>
            </div>
          </div>
        </Card>

        <Card className="p-6">
          <CardHeader
            title="Monthly outlay breakdown"
            subtitle={`${currency(result.totalMonthlyOutlay)} total per month`}
          />
          <div className="mt-4 grid items-center gap-4 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)]">
            <InvestmentDonut
              segments={segments}
              height={200}
              centerLabel="per month"
              centerValue={currency(result.totalMonthlyOutlay)}
            />
            <ul className="space-y-2">
              {segments.map((s) => (
                <li key={s.label} className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex items-center gap-2 text-muted">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} aria-hidden />
                    {s.label}
                  </span>
                  <span className="font-mono tnum text-paper">{currency(s.value)}</span>
                </li>
              ))}
            </ul>
          </div>
        </Card>

        <p className="text-xs leading-relaxed text-faint">
          Planning estimate only. Figures use demo assumptions ({number(inputs.loanTermYears)}-year
          loan, {percent(inputs.expenseRatio, 0)} expense ratio) and do not account for closing-cost
          variance, capital reserves, appreciation, or tax treatment. Not financial advice.
        </p>
      </div>
    </div>
  );
}
