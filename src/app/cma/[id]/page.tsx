import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MapPin } from "lucide-react";
import { getProvider } from "@/lib/providers";
import { ALL_PROPERTIES } from "@/lib/data/properties";
import { compStats, rankComps } from "@/lib/analysis/comps";
import { analyzeTaxes } from "@/lib/analysis/taxes";
import { computeInvestment, defaultInputs, dealGrade } from "@/lib/analysis/investment";
import { PrintButton } from "@/components/report/PrintButton";
import { CmaBrandLine } from "@/components/report/CmaBrandLine";
import { Disclaimer } from "@/components/ui/Disclaimer";
import {
  compactCurrency,
  conditionLabel,
  currency,
  longDate,
  number,
  percent,
  perSqft,
  propertyTypeLabel,
  signedCurrency,
  specLine,
} from "@/lib/format";

export function generateStaticParams() {
  return ALL_PROPERTIES.map((p) => ({ id: p.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const property = await getProvider().get(id);
  if (!property) {
    return {
      title: "Comparable Market Analysis",
      robots: { index: false, follow: false },
    };
  }
  return {
    title: `CMA — ${property.address.line1}`,
    description: `Comparable Market Analysis report for ${property.address.line1}, ${property.address.city}, ${property.address.state}. Demo data.`,
    // Client-facing report that can carry records — keep it out of the index.
    robots: { index: false, follow: false },
  };
}

export default async function CmaReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const property = await getProvider().get(id);
  if (!property) notFound();

  const stats = compStats(property);
  const comps = rankComps(property.comps);
  const topComp = comps[0];
  const tax = analyzeTaxes(property);
  const inputs = defaultInputs(property);
  const invest = computeInvestment(inputs);
  const grade = dealGrade(invest);

  const subjectPrice = property.listPrice ?? property.estimatedValue;
  // Latest tax year — used in place of a live render-time clock so the report
  // stays deterministic and SSR-safe.
  const latestYear = tax.latest.year;

  const gradeColor =
    grade.tone === "gain" ? "#047857" : grade.tone === "warn" ? "#b45309" : "#be123c";

  return (
    <div className="min-h-screen bg-ink-950 print:bg-white">
      {/* ---- No-print chrome: back link + actions (dark) ---- */}
      <div className="no-print mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-4 px-5 py-6 sm:px-8">
        <Link
          href={`/property/${property.id}`}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-muted transition-colors hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to property
        </Link>
        <div className="flex items-center gap-3">
          <span className="hidden text-sm text-faint sm:inline">
            Print-ready report — light theme for paper &amp; PDF.
          </span>
          <PrintButton />
        </div>
      </div>

      {/* ---- The paper report (light, overrides dark theme) ---- */}
      <article className="mx-auto mb-16 w-full max-w-5xl rounded-2xl bg-white text-[#0f172a] shadow-2xl print:m-0 print:max-w-none print:rounded-none print:shadow-none">
        <div className="px-7 py-9 sm:px-12 sm:py-12">
          {/* Report header */}
          <header className="flex flex-wrap items-start justify-between gap-6 border-b-2 border-[#0f172a] pb-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.28em] text-[#0d9488]">
                Comparable Market Analysis
              </p>
              <h1 className="mt-2 font-display text-3xl font-semibold leading-tight tracking-tight text-[#0f172a] sm:text-4xl">
                {property.address.line1}
              </h1>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-[#475569]">
                <MapPin className="h-4 w-4 text-[#94a3b8]" aria-hidden />
                {property.neighborhood} · {property.address.city}, {property.address.state}{" "}
                {property.address.zip}
              </p>
            </div>
            <div className="text-right">
              <span className="inline-flex items-center gap-2.5">
                <svg width="24" height="24" viewBox="0 0 26 26" fill="none" aria-hidden className="shrink-0">
                  <rect x="1" y="1" width="24" height="24" rx="7" fill="url(#cma-lg-fill)" />
                  <path
                    d="M6 18.5 L11 8 L14.5 15 L20 6.5"
                    stroke="white"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                  <circle cx="20" cy="6.5" r="2" fill="white" />
                  <defs>
                    <linearGradient id="cma-lg-fill" x1="1" y1="1" x2="25" y2="25" gradientUnits="userSpaceOnUse">
                      <stop stopColor="#14B8A6" />
                      <stop offset="1" stopColor="#0EA5E9" />
                    </linearGradient>
                  </defs>
                </svg>
                <span className="font-display text-[1.35rem] font-semibold tracking-tight text-[#0f172a]">
                  Lotline
                </span>
              </span>
              <CmaBrandLine />
              <p className="mt-2 text-xs uppercase tracking-wider text-[#64748b]">
                Prepared by Lotline
              </p>
              <p className="text-xs text-[#94a3b8]">
                Tax year of record {latestYear} · Report ID {property.id.toUpperCase()}
              </p>
            </div>
          </header>

          {/* DEMO disclaimer */}
          <div className="mt-6 rounded-lg border border-[#f59e0b]/40 bg-[#fffbeb] px-4 py-3 text-sm text-[#92400e]">
            <span className="font-semibold">Demo data —</span> every figure in this report is
            synthetic and generated for demonstration. It is not a real listing, appraisal, MLS
            record, or parcel. Connect a live data source (MLS, PropertyRadar, ATTOM, RentCast) to
            produce a report from real records.
          </div>

          {/* Subject summary */}
          <section className="mt-9">
            <h2 className="text-xs font-semibold uppercase tracking-[0.22em] text-[#0d9488]">
              Subject property
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
              <SummaryCell label="List / est. value" value={currency(subjectPrice)} accent />
              <SummaryCell
                label={property.listPrice ? "List price/sqft" : "Est. price/sqft"}
                value={perSqft(property.pricePerSqft)}
              />
              <SummaryCell label="Configuration" value={specLine(property.beds, property.baths, property.sqft)} />
              <SummaryCell label="Lot size" value={`${number(property.lotSqft)} sqft`} />
              <SummaryCell label="Property type" value={propertyTypeLabel(property.type)} />
              <SummaryCell label="Year built" value={String(property.yearBuilt)} />
              <SummaryCell label="Condition" value={conditionLabel(property.condition)} />
              <SummaryCell label="Stories · parking" value={`${property.stories} · ${property.parking}`} />
            </div>
            <p className="mt-5 text-sm leading-relaxed text-[#475569]">{property.description}</p>
          </section>

          {/* Comparable sales table */}
          <section className="mt-10">
            <h2 className="text-xs font-semibold uppercase tracking-[0.22em] text-[#0d9488]">
              Comparable sales ({stats.count})
            </h2>
            <p className="mt-1 text-sm text-[#64748b]">
              Recent nearby sales, each adjusted to the subject for differences in size,
              condition, and features. Ranked by similarity.
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#cbd5e1] text-left text-xs uppercase tracking-wider text-[#64748b]">
                    <th className="py-2 pr-3 font-semibold">Address</th>
                    <th className="py-2 pr-3 text-right font-semibold">Dist.</th>
                    <th className="py-2 pr-3 text-right font-semibold">Sold</th>
                    <th className="py-2 pr-3 text-right font-semibold">Bd/Ba</th>
                    <th className="py-2 pr-3 text-right font-semibold">Sqft</th>
                    <th className="py-2 pr-3 text-right font-semibold">Sold price</th>
                    <th className="py-2 pr-3 text-right font-semibold">$/sqft</th>
                    <th className="py-2 pr-3 text-right font-semibold">Adj.</th>
                    <th className="py-2 text-right font-semibold">Adj. price</th>
                  </tr>
                </thead>
                <tbody className="tnum">
                  {comps.map((c) => {
                    const adjTotal = c.adjustedPrice - c.soldPrice;
                    return (
                      <tr key={c.id} className="border-b border-[#e2e8f0] align-top">
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-[#0f172a]">{c.address.line1}</div>
                          <div className="text-xs text-[#94a3b8]">
                            {c.address.city}, {c.address.state} · {number(c.similarity)}% match
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-right text-[#475569]">{c.distanceMi.toFixed(1)} mi</td>
                        <td className="py-2.5 pr-3 text-right text-[#475569]">{longDate(c.soldDate)}</td>
                        <td className="py-2.5 pr-3 text-right text-[#475569]">
                          {c.beds}/{c.baths}
                        </td>
                        <td className="py-2.5 pr-3 text-right text-[#475569]">{number(c.sqft)}</td>
                        <td className="py-2.5 pr-3 text-right text-[#0f172a]">{currency(c.soldPrice)}</td>
                        <td className="py-2.5 pr-3 text-right text-[#475569]">{currency(c.pricePerSqft)}</td>
                        <td
                          className="py-2.5 pr-3 text-right font-medium"
                          style={{ color: adjTotal >= 0 ? "#047857" : "#be123c" }}
                        >
                          {signedCurrency(adjTotal)}
                        </td>
                        <td className="py-2.5 text-right font-semibold text-[#0f172a]">
                          {currency(c.adjustedPrice)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-[#0f172a] text-xs uppercase tracking-wider text-[#64748b]">
                    <td className="py-2.5 pr-3 font-semibold text-[#0f172a]">Average</td>
                    <td colSpan={5} />
                    <td className="py-2.5 pr-3 text-right tnum normal-case text-[#0f172a]">
                      {currency(stats.avgPricePerSqft)}
                    </td>
                    <td />
                    <td className="py-2.5 text-right tnum normal-case font-semibold text-[#0f172a]">
                      {currency(stats.avgAdjustedPrice)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            {/* Adjustment detail for top comp, so the methodology is visible */}
            {topComp && topComp.adjustments.length > 0 && (
              <div className="mt-4 rounded-lg bg-[#f8fafc] px-4 py-3 text-xs text-[#475569]">
                <span className="font-semibold text-[#0f172a]">
                  Adjustments — {topComp.address.line1}:
                </span>{" "}
                {topComp.adjustments.map((a, i) => (
                  <span key={a.label}>
                    {i > 0 && " · "}
                    {a.label} {signedCurrency(a.amount)}
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* Reconciled value */}
          <section className="mt-10 rounded-xl border border-[#0d9488]/30 bg-[#f0fdfa] px-6 py-6">
            <h2 className="text-xs font-semibold uppercase tracking-[0.22em] text-[#0d9488]">
              Reconciled opinion of value
            </h2>
            <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="font-display text-4xl font-semibold tnum text-[#0f172a] sm:text-5xl">
                  {currency(stats.reconciledValue)}
                </div>
                <div className="mt-1 text-sm text-[#475569]">
                  Likely range {currency(stats.low)} – {currency(stats.high)}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-x-6 gap-y-2 text-right">
                <ReconCell label="Implied $/sqft" value={currency(stats.subjectPricePerSqft)} />
                <ReconCell label="Avg comp $/sqft" value={currency(stats.avgPricePerSqft)} />
                <ReconCell label="Median $/sqft" value={currency(stats.medianPricePerSqft)} />
              </div>
            </div>
            <p className="mt-4 text-xs leading-relaxed text-[#64748b]">
              Value reconciled from {stats.count} adjusted comparables, weighted by similarity to
              the subject. Range reflects the dispersion of adjusted sale prices
              ({currency(stats.minPricePerSqft)}–{currency(stats.maxPricePerSqft)} per sqft).
            </p>
          </section>

          {/* Tax + investment snapshot */}
          <section className="mt-10 grid gap-6 sm:grid-cols-2">
            <div className="rounded-xl border border-[#e2e8f0] px-5 py-5">
              <h2 className="text-xs font-semibold uppercase tracking-[0.22em] text-[#0d9488]">
                Property tax snapshot
              </h2>
              <dl className="mt-4 space-y-2.5 text-sm">
                <SnapshotRow label={`Assessed value (${latestYear})`} value={currency(tax.latest.assessedValue)} />
                <SnapshotRow label={`Annual tax bill (${latestYear})`} value={currency(tax.latest.taxAmount)} />
                <SnapshotRow label="Effective rate" value={percent(tax.effectiveRate, 2)} />
                <SnapshotRow
                  label="vs. state median"
                  value={`${tax.vsMedian >= 1 ? "+" : "−"}${percent(Math.abs(tax.vsMedian - 1), 0)}`}
                  valueColor={tax.vsMedian > 1 ? "#be123c" : "#047857"}
                />
                <SnapshotRow label="Monthly escrow" value={currency(tax.monthlyEscrow)} />
                <SnapshotRow label="Projected next bill" value={currency(tax.projectedNextBill)} />
              </dl>
            </div>

            <div className="rounded-xl border border-[#e2e8f0] px-5 py-5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-[0.22em] text-[#0d9488]">
                  Investment snapshot
                </h2>
                <span
                  className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white"
                  style={{ backgroundColor: gradeColor }}
                >
                  {grade.label} deal
                </span>
              </div>
              <p className="mt-2 text-xs text-[#94a3b8]">
                {percent(inputs.downPaymentPct, 0)} down · {percent(inputs.interestRate, 2)} ·{" "}
                {inputs.loanTermYears}-yr · rent {currency(inputs.monthlyRent)}/mo
              </p>
              <dl className="mt-3 space-y-2.5 text-sm">
                <SnapshotRow label="Cap rate" value={percent(invest.capRate, 2)} />
                <SnapshotRow
                  label="Monthly cash flow"
                  value={signedCurrency(invest.monthlyCashFlow)}
                  valueColor={invest.monthlyCashFlow >= 0 ? "#047857" : "#be123c"}
                />
                <SnapshotRow
                  label="Cash-on-cash"
                  value={`${invest.cashOnCashReturn >= 0 ? "+" : ""}${percent(invest.cashOnCashReturn, 1)}`}
                  valueColor={invest.cashOnCashReturn >= 0 ? "#047857" : "#be123c"}
                />
                <SnapshotRow label="Net operating income" value={`${currency(invest.netOperatingIncomeAnnual)}/yr`} />
                <SnapshotRow label="1% rule" value={percent(invest.onePercentRuleRatio, 2)} />
                <SnapshotRow
                  label="DSCR"
                  value={Number.isFinite(invest.dscr) ? invest.dscr.toFixed(2) : "N/A"}
                />
              </dl>
            </div>
          </section>

          {/* Footer */}
          <footer className="mt-10 border-t border-[#e2e8f0] pt-5 text-xs leading-relaxed text-[#94a3b8]">
            <p>
              <span className="font-semibold text-[#475569]">Lotline Comparable Market Analysis.</span>{" "}
              This document is a demonstration generated from synthetic data and does not constitute
              an appraisal, a guarantee of value, or a real MLS record. Estimated value{" "}
              {compactCurrency(stats.reconciledValue)} · {stats.count} comparables · prepared by
              Lotline.
            </p>
            <Disclaimer variant="light" className="mt-4" />
          </footer>
        </div>
      </article>
    </div>
  );
}

function SummaryCell({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wider text-[#94a3b8]">{label}</div>
      <div
        className={`mt-1 font-display text-lg font-semibold tnum ${
          accent ? "text-[#0d9488]" : "text-[#0f172a]"
        }`}
      >
        {value}
      </div>
    </div>
  );
}

function ReconCell({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[0.65rem] uppercase tracking-wider text-[#64748b]">{label}</div>
      <div className="font-mono text-sm font-semibold tnum text-[#0f172a]">{value}</div>
    </div>
  );
}

function SnapshotRow({
  label,
  value,
  valueColor,
}: {
  label: string;
  value: string;
  valueColor?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-[#f1f5f9] pb-2 last:border-0 last:pb-0">
      <dt className="text-[#64748b]">{label}</dt>
      <dd className="font-mono tnum font-medium text-[#0f172a]" style={valueColor ? { color: valueColor } : undefined}>
        {value}
      </dd>
    </div>
  );
}
