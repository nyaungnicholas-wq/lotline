"use client";

import { useMemo, useState } from "react";
import { Hammer, Check, TrendingUp, Wallet, Home, RotateCcw } from "lucide-react";
import type { Property } from "@/lib/types";
import {
  estimateRemodel,
  defaultScopesFor,
  conditionProfile,
  REMODEL_SCOPES,
} from "@/lib/analysis/remodel";
import { currency, percent } from "@/lib/format";
import { Card, CardHeader } from "@/components/ui/Card";
import { Stat } from "@/components/ui/Stat";
import { Badge } from "@/components/ui/Badge";
import { RemodelBars } from "@/components/charts/RemodelBars";
import { cn } from "@/lib/cn";

const CATEGORY_LABELS: Record<string, string> = {
  structural: "Structural",
  systems: "Systems",
  interior: "Interior",
  exterior: "Exterior",
  kitchen_bath: "Kitchen & Bath",
};

const CATEGORY_ORDER = ["structural", "systems", "kitchen_bath", "interior", "exterior"] as const;

const SEVERITY_TONE = ["gain", "teal", "warn", "warn", "risk"] as const;

/**
 * Interactive damage / remodel budgeter — pick scopes, get a live costed plan.
 * `inspectorScopes` lets the Inspector agent auto-populate the selection from
 * its photo-condition analysis (a new array reference re-applies it).
 */
export function RemodelEstimator({
  property,
  inspectorScopes,
}: {
  property: Property;
  inspectorScopes?: string[] | null;
}) {
  const defaults = useMemo(() => defaultScopesFor(property), [property]);
  const [selected, setSelected] = useState<string[]>(defaults);

  // Adjust state when the Inspector pushes new scopes (render-time compare —
  // the React-docs pattern for prop-driven state adjustments).
  const [prevScopes, setPrevScopes] = useState(inspectorScopes);
  if (inspectorScopes !== prevScopes) {
    setPrevScopes(inspectorScopes);
    if (inspectorScopes) setSelected(inspectorScopes);
  }

  const estimate = useMemo(
    () => estimateRemodel(property, selected),
    [property, selected],
  );
  const profile = conditionProfile(property);

  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]));

  const grouped = useMemo(() => {
    return CATEGORY_ORDER.map((cat) => ({
      category: cat,
      scopes: REMODEL_SCOPES.filter((s) => s.category === cat),
    })).filter((g) => g.scopes.length > 0);
  }, []);

  const barItems = estimate.lineItems.map((l) => ({
    label: l.scope.label,
    low: l.low,
    high: l.high,
    mid: l.mid,
  }));

  const severityTone = SEVERITY_TONE[profile.severity] ?? "warn";

  return (
    <div className="space-y-6">
      {/* ---- Condition headline + severity meter ---- */}
      <Card className="p-6" ring={profile.severity >= 3}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-teal-500/12 text-teal-300">
              <Hammer className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <h3 className="font-display text-xl font-semibold text-paper">{profile.headline}</h3>
              <p className="mt-1 max-w-xl text-sm text-muted">{profile.blurb}</p>
            </div>
          </div>
          <Badge tone={severityTone}>Severity {profile.severity} / 4</Badge>
        </div>

        <div className="mt-5">
          <div
            className="flex gap-1.5"
            role="meter"
            aria-valuenow={profile.severity}
            aria-valuemin={0}
            aria-valuemax={4}
            aria-label="Condition severity"
          >
            {Array.from({ length: 5 }, (_, i) => (
              <span
                key={i}
                className={cn(
                  "h-2 flex-1 rounded-full transition-colors",
                  i <= profile.severity
                    ? i >= 3
                      ? "bg-risk"
                      : i === 2
                        ? "bg-warn"
                        : "bg-teal-400"
                    : "bg-white/8",
                )}
              />
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] uppercase tracking-wider text-faint">
            <span>Move-in ready</span>
            <span>Gut rehab</span>
          </div>
        </div>
      </Card>

      {/* ---- Scope picker ---- */}
      <Card className="p-6">
        <CardHeader
          title="Scope of work"
          subtitle="Toggle the work this property needs"
          action={
            <button
              type="button"
              onClick={() => setSelected(defaults)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-muted transition-colors hover:bg-white/5 hover:text-paper cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              Reset to condition
            </button>
          }
        />

        <div className="mt-6 space-y-5">
          {grouped.map((group) => (
            <div key={group.category}>
              <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-faint">
                {CATEGORY_LABELS[group.category]}
              </h4>
              <div className="flex flex-wrap gap-2">
                {group.scopes.map((scope) => {
                  const active = selected.includes(scope.id);
                  return (
                    <button
                      key={scope.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggle(scope.id)}
                      title={scope.description}
                      className={cn(
                        "inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition-all cursor-pointer",
                        active
                          ? "border-teal-500/40 bg-teal-500/12 text-teal-200"
                          : "border-white/10 bg-white/[0.02] text-muted hover:border-white/20 hover:text-paper",
                      )}
                    >
                      <span
                        className={cn(
                          "grid h-4 w-4 place-items-center rounded-[5px] border transition-colors",
                          active ? "border-teal-400 bg-teal-400 text-ink-950" : "border-white/25",
                        )}
                        aria-hidden
                      >
                        {active && <Check className="h-3 w-3" strokeWidth={3} />}
                      </span>
                      {scope.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* ---- Totals ---- */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <CardHeader title="Budget" subtitle={`Regional factor ${estimate.regionFactor.toFixed(2)}× · ${property.address.state}`} />
          <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-6">
            <Stat
              label="Estimate range"
              value={
                selected.length === 0
                  ? "—"
                  : `${currency(estimate.low)} – ${currency(estimate.high)}`
              }
              hint={selected.length === 0 ? "Select scopes to estimate" : "Low to high"}
              icon={<Wallet className="h-3.5 w-3.5" aria-hidden />}
            />
            <Stat
              label="Midpoint"
              value={currency(estimate.mid)}
              hint={`${percent(estimate.budgetPctOfValue, 1)} of value`}
              tone="warn"
            />
            <Stat
              label="Value added"
              value={currency(estimate.valueAdded)}
              hint="Estimated resale uplift"
              tone="gain"
              icon={<TrendingUp className="h-3.5 w-3.5" aria-hidden />}
            />
            <Stat
              label="After-repair value"
              value={currency(estimate.arv)}
              hint={`From ${currency(property.estimatedValue)} as-is`}
              tone="teal"
              icon={<Home className="h-3.5 w-3.5" aria-hidden />}
            />
          </div>
        </Card>

        <Card className="p-6">
          <CardHeader title="Cost by scope" subtitle="Midpoint per line item" />
          <div className="mt-4">
            {barItems.length === 0 ? (
              <p className="py-12 text-center text-sm text-muted">
                No scopes selected. Pick the work above to see a cost breakdown.
              </p>
            ) : (
              <RemodelBars items={barItems} />
            )}
          </div>
        </Card>
      </div>

      {/* ---- Line-item table ---- */}
      {estimate.lineItems.length > 0 && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-sm">
              <caption className="sr-only">Itemized remodel cost estimate.</caption>
              <thead>
                <tr className="border-b border-white/10 text-left text-xs uppercase tracking-wider text-faint">
                  <th scope="col" className="px-6 py-3 font-medium">Scope</th>
                  <th scope="col" className="px-6 py-3 font-medium">Quantity</th>
                  <th scope="col" className="px-6 py-3 text-right font-medium">Low</th>
                  <th scope="col" className="px-6 py-3 text-right font-medium">High</th>
                  <th scope="col" className="px-6 py-3 text-right font-medium">Midpoint</th>
                  <th scope="col" className="px-6 py-3 text-right font-medium">Recoup</th>
                </tr>
              </thead>
              <tbody>
                {estimate.lineItems.map((line) => (
                  <tr
                    key={line.scope.id}
                    className="border-b border-white/[0.06] transition-colors hover:bg-white/[0.025]"
                  >
                    <td className="px-6 py-4">
                      <div className="font-medium text-paper">{line.scope.label}</div>
                      <div className="mt-0.5 text-xs text-muted">{line.scope.description}</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-muted">{line.unitLabel}</td>
                    <td className="px-6 py-4 text-right tnum text-muted">{currency(line.low)}</td>
                    <td className="px-6 py-4 text-right tnum text-muted">{currency(line.high)}</td>
                    <td className="px-6 py-4 text-right font-semibold tnum text-paper">
                      {currency(line.mid)}
                    </td>
                    <td className="px-6 py-4 text-right tnum text-teal-300">
                      {percent(line.scope.recoup, 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-white/12 bg-white/[0.02] font-semibold">
                  <td className="px-6 py-4 text-paper" colSpan={2}>
                    Total ({estimate.lineItems.length} scopes)
                  </td>
                  <td className="px-6 py-4 text-right tnum text-muted">{currency(estimate.low)}</td>
                  <td className="px-6 py-4 text-right tnum text-muted">{currency(estimate.high)}</td>
                  <td className="px-6 py-4 text-right tnum text-teal-300">{currency(estimate.mid)}</td>
                  <td className="px-6 py-4 text-right tnum text-gain">
                    {currency(estimate.valueAdded)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}

      <p className="text-xs leading-relaxed text-faint">
        Planning estimates, not contractor bids. Ranges are demo national averages scaled by a
        regional factor and do not reflect a site inspection, permits, finish level, or hidden
        conditions. Confirm scope and pricing with licensed trades before transacting.
      </p>
    </div>
  );
}
