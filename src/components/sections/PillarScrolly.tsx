import {
  TrendingUp,
  Landmark,
  Home,
  ShieldCheck,
  Hammer,
  BedDouble,
  Bath,
  Ruler,
  TreePine,
  CalendarDays,
  GraduationCap,
  Footprints,
} from "lucide-react";
import type { ReactNode } from "react";
import type { Property } from "@/lib/types";
import { Reveal } from "@/components/motion/Reveal";
import { Badge } from "@/components/ui/Badge";
import { CompsScatter } from "@/components/charts/CompsScatter";
import { TaxHistoryChart, type TaxPoint } from "@/components/charts/TaxHistoryChart";
import { InvestmentDonut, type DonutSegment } from "@/components/charts/InvestmentDonut";
import { RemodelBars, type RemodelBarItem } from "@/components/charts/RemodelBars";
import { CHART } from "@/components/charts/chart-theme";
import { compScatterData, compStats } from "@/lib/analysis/comps";
import { analyzeTaxes } from "@/lib/analysis/taxes";
import { computeInvestment, defaultInputs, dealGrade } from "@/lib/analysis/investment";
import { estimateRemodel, defaultScopesFor } from "@/lib/analysis/remodel";
import {
  currency,
  compactCurrency,
  percent,
  percentValue,
  number,
  specLine,
} from "@/lib/format";

interface PillarMeta {
  id: string;
  num: string;
  icon: typeof TrendingUp;
  title: string;
  benefit: string;
  preview: ReactNode;
  stats: { label: string; value: string; tone?: string }[];
}

function StatRow({ stats }: { stats: PillarMeta["stats"] }) {
  return (
    <div className="mt-5 grid grid-cols-3 gap-3 border-t border-white/8 pt-5">
      {stats.map((s) => (
        <div key={s.label}>
          <div
            className="font-display text-lg font-semibold tnum"
            style={s.tone ? { color: s.tone } : undefined}
          >
            {s.value}
          </div>
          <div className="text-xs text-faint">{s.label}</div>
        </div>
      ))}
    </div>
  );
}

export function PillarScrolly({ property }: { property: Property }) {
  // ---- Pillar 1: Comps ----
  const scatter = compScatterData(property);
  const stats = compStats(property);

  // ---- Pillar 2: Tax ----
  const tax = analyzeTaxes(property);
  const taxPoints: TaxPoint[] = property.taxHistory.map((t) => ({
    year: t.year,
    tax: t.taxAmount,
    rate: t.effectiveRate,
  }));

  // ---- Pillar 4: Investment ----
  const inv = computeInvestment(defaultInputs(property));
  const grade = dealGrade(inv);
  const donut: DonutSegment[] = [
    { label: "Principal & interest", value: inv.monthlyPI, color: CHART.teal },
    { label: "Property tax", value: inv.monthlyTaxes, color: CHART.azure },
    { label: "Insurance", value: inv.monthlyInsurance, color: CHART.gold },
    { label: "HOA", value: inv.monthlyHoa, color: CHART.gain },
    { label: "Operating expenses", value: inv.monthlyOperatingExpenses, color: CHART.warn },
  ];

  // ---- Pillar 5: Remodel ----
  const remodel = estimateRemodel(property, defaultScopesFor(property));
  const remodelItems: RemodelBarItem[] = remodel.lineItems
    .slice(0, 5)
    .map((l) => ({ label: l.scope.label, low: l.low, high: l.high, mid: l.mid }));

  const pillars: PillarMeta[] = [
    {
      id: "comps",
      num: "01",
      icon: TrendingUp,
      title: "Comparable prices",
      benefit:
        "Pull similar nearby sales, adjust them for size and condition, and reconcile to a defensible value.",
      stats: [
        { label: "Reconciled value", value: compactCurrency(stats.reconciledValue), tone: CHART.teal },
        { label: "Median $/sqft", value: currency(stats.medianPricePerSqft) },
        { label: "Comps used", value: number(stats.count) },
      ],
      preview: (
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs uppercase tracking-wider text-faint">$/sqft × sale price</span>
            <Badge tone="teal">{number(stats.count)} comps</Badge>
          </div>
          <CompsScatter points={scatter} height={240} />
        </div>
      ),
    },
    {
      id: "tax",
      num: "02",
      icon: Landmark,
      title: "Property tax detail",
      benefit:
        "Assessed value, effective rate vs. the state median, full tax history, and a projected next bill.",
      stats: [
        { label: "Effective rate", value: percent(tax.effectiveRate, 2) },
        {
          label: "vs. state median",
          value: `${tax.vsMedian >= 1 ? "+" : ""}${percentValue((tax.vsMedian - 1) * 100, 0)}`,
          tone: tax.vsMedian > 1 ? CHART.warn : CHART.gain,
        },
        { label: "Proj. next bill", value: compactCurrency(tax.projectedNextBill) },
      ],
      preview: (
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs uppercase tracking-wider text-faint">Annual bill &amp; rate</span>
            <Badge tone="azure">{property.taxHistory.length}-yr history</Badge>
          </div>
          <TaxHistoryChart data={taxPoints} height={220} />
        </div>
      ),
    },
    {
      id: "details",
      num: "03",
      icon: Home,
      title: "Full property details",
      benefit:
        "Beds, baths, square footage, lot, year built, features, school rating, walkability, and sale history.",
      stats: [
        { label: "Living area", value: `${number(property.sqft)} sqft` },
        { label: "Lot", value: `${number(property.lotSqft)} sqft` },
        { label: "Year built", value: number(property.yearBuilt) },
      ],
      preview: (
        <div>
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs uppercase tracking-wider text-faint">{property.neighborhood}</span>
            <span className="font-mono text-sm text-teal-300">{specLine(property.beds, property.baths, property.sqft)}</span>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {[
              { icon: BedDouble, label: "Bedrooms", value: number(property.beds) },
              { icon: Bath, label: "Bathrooms", value: number(property.baths) },
              { icon: Ruler, label: "Living area", value: `${number(property.sqft)} sqft` },
              { icon: TreePine, label: "Lot size", value: `${number(property.lotSqft)} sqft` },
              { icon: CalendarDays, label: "Year built", value: number(property.yearBuilt) },
              { icon: GraduationCap, label: "School rating", value: `${property.schoolRating}/10` },
            ].map((row) => (
              <div
                key={row.label}
                className="flex items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2.5"
              >
                <row.icon className="h-4 w-4 shrink-0 text-teal-300" aria-hidden />
                <div className="min-w-0">
                  <dt className="text-xs text-faint">{row.label}</dt>
                  <dd className="font-mono tnum text-paper">{row.value}</dd>
                </div>
              </div>
            ))}
          </dl>
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-white/[0.03] px-3 py-2.5 text-sm">
            <Footprints className="h-4 w-4 shrink-0 text-teal-300" aria-hidden />
            <span className="text-faint">Walk Score</span>
            <span className="ml-auto font-mono tnum text-paper">{property.walkScore}/100</span>
          </div>
        </div>
      ),
    },
    {
      id: "invest",
      num: "04",
      icon: ShieldCheck,
      title: "Investment math",
      benefit:
        "Mortgage, NOI, cap rate, cash-on-cash, the 1% rule, DSCR, and break-even — graded at a glance.",
      stats: [
        { label: "Cap rate", value: percent(inv.capRate, 2) },
        { label: "Cash-on-cash", value: percent(inv.cashOnCashReturn, 1), tone: grade.tone === "gain" ? CHART.gain : grade.tone === "warn" ? CHART.warn : CHART.risk },
        { label: "Monthly cash flow", value: currency(inv.monthlyCashFlow), tone: inv.monthlyCashFlow >= 0 ? CHART.gain : CHART.risk },
      ],
      preview: (
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs uppercase tracking-wider text-faint">Monthly outlay breakdown</span>
            <Badge tone={grade.tone === "gain" ? "gain" : grade.tone === "warn" ? "warn" : "risk"}>
              {grade.label} deal
            </Badge>
          </div>
          <InvestmentDonut
            segments={donut}
            height={220}
            centerLabel="per month"
            centerValue={currency(inv.totalMonthlyOutlay)}
          />
        </div>
      ),
    },
    {
      id: "remodel",
      num: "05",
      icon: Hammer,
      title: "Damage & remodel estimate",
      benefit:
        "Pick the scope — roof, kitchen, baths, systems — for a costed budget with a low/high range and ARV uplift.",
      stats: [
        { label: "Budget (mid)", value: compactCurrency(remodel.mid) },
        { label: "Value added", value: compactCurrency(remodel.valueAdded), tone: CHART.gain },
        { label: "After-repair value", value: compactCurrency(remodel.arv), tone: CHART.teal },
      ],
      preview: (
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs uppercase tracking-wider text-faint">Scope cost range</span>
            <Badge tone="gold">{currency(remodel.low)} – {currency(remodel.high)}</Badge>
          </div>
          <RemodelBars items={remodelItems} height={220} />
        </div>
      ),
    },
  ];

  return (
    <section
      id="pillars"
      className="relative py-20 sm:py-28"
      aria-label="The five pillars of Lotline"
    >
      <div className="mx-auto w-full max-w-7xl px-5 sm:px-8">
        <Reveal>
          <div className="mb-16 max-w-2xl">
            <div className="mb-4 inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.2em] text-teal-400">
              Five pillars, one workspace
            </div>
            <h2 className="text-balance text-4xl font-semibold sm:text-5xl">
              Everything you need to value, finance, and fix a home.
            </h2>
            <p className="mt-5 text-lg leading-relaxed text-muted">
              Scroll through each pillar — every preview below is computed live from
              the same labeled demo property, so you can see the product actually work.
            </p>
          </div>
        </Reveal>

        <div className="flex flex-col gap-24 sm:gap-32">
          {pillars.map((p, i) => {
            const flip = i % 2 === 1;
            return (
              <div
                key={p.id}
                className="grid items-center gap-8 lg:grid-cols-2 lg:gap-16"
              >
                {/* Copy column (sticky on desktop) */}
                <Reveal
                  direction={flip ? "left" : "right"}
                  className={flip ? "lg:order-2" : "lg:order-1"}
                >
                  <div className="lg:sticky lg:top-28">
                    <div className="flex items-center gap-4">
                      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-teal-500/12 text-teal-300 ring-1 ring-teal-500/25">
                        <p.icon className="h-6 w-6" aria-hidden />
                      </span>
                      <span className="font-display text-5xl font-semibold tnum text-ink-600">
                        {p.num}
                      </span>
                    </div>
                    <h3 className="mt-6 text-3xl font-semibold sm:text-4xl">{p.title}</h3>
                    <p className="mt-4 max-w-md text-lg leading-relaxed text-muted">
                      {p.benefit}
                    </p>
                    <StatRow stats={p.stats} />
                  </div>
                </Reveal>

                {/* Preview column */}
                <Reveal
                  direction={flip ? "right" : "left"}
                  delay={0.1}
                  className={flip ? "lg:order-1" : "lg:order-2"}
                >
                  <div className="glass-strong rounded-2xl p-5 shadow-[0_30px_90px_-40px_rgba(14,165,233,0.5)] sm:p-6">
                    {p.preview}
                  </div>
                </Reveal>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
