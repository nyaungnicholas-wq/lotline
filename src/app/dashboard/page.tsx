import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowUpRight,
  Building2,
  DollarSign,
  FileText,
  LayoutDashboard,
  Ruler,
  Search,
  Tag,
} from "lucide-react";
import { getProvider } from "@/lib/providers";
import type { PropertySummary } from "@/lib/types";
import { Card, CardHeader } from "@/components/ui/Card";
import { Stat } from "@/components/ui/Stat";
import { Badge } from "@/components/ui/Badge";
import { DemoBanner } from "@/components/ui/DemoBadge";
import { PropertyCard } from "@/components/ui/PropertyCard";
import { Reveal, RevealGroup, RevealItem } from "@/components/motion/Reveal";
import { SentinelFeed } from "@/components/sentinel/SentinelFeed";
import { WorkspacePanel } from "@/components/workspace/WorkspacePanel";
import { CountUp } from "@/components/motion/CountUp";
import { InvestmentDonut } from "@/components/charts/InvestmentDonut";
import { CATEGORICAL } from "@/components/charts/chart-theme";
import { currency, number, perSqft, statusLabel } from "@/lib/format";

export const metadata: Metadata = {
  title: "Dashboard",
  description:
    "Agent workspace — portfolio snapshot, saved properties, and market mix. Demo data.",
};

const STATUS_TONE = {
  for_sale: "gain",
  pending: "warn",
  off_market: "neutral",
  sold: "azure",
} as const;

export default async function DashboardPage() {
  const provider = getProvider();
  const properties = await provider.list();

  // Portfolio snapshot — derived deterministically from the dataset.
  const count = properties.length;
  const totalValue = properties.reduce((s, p) => s + (p.listPrice ?? p.estimatedValue), 0);
  const totalSqft = properties.reduce((s, p) => s + p.sqft, 0);
  const avgPsf = totalSqft > 0 ? totalValue / totalSqft : 0;
  const forSale = properties.filter((p) => p.status === "for_sale").length;

  // Market mix by status (for the donut).
  const statusMix = buildStatusMix(properties);
  // City mix (for the stat list).
  const cityMix = buildCityMix(properties);

  // A representative property to seed the sample deep-links.
  const sample = properties.find((p) => p.status === "for_sale") ?? properties[0];

  return (
    <div className="mx-auto w-full max-w-7xl px-5 pb-24 pt-28 sm:px-8 sm:pt-32">
      {/* Header */}
      <Reveal>
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.2em] text-teal-400">
              <LayoutDashboard className="h-4 w-4" aria-hidden />
              Workspace
            </div>
            <h1 className="text-balance font-display text-4xl font-semibold tracking-tight sm:text-5xl">
              Your portfolio at a glance
            </h1>
            <p className="mt-3 max-w-xl text-lg leading-relaxed text-muted">
              A demo agent workspace — track properties, watch the market mix, and jump straight
              into comps, valuation, and CMA reports.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/listings"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-gradient-to-r from-teal-500 to-azure-500 px-6 text-sm font-semibold text-ink-950 shadow-[0_10px_40px_-12px_rgba(20,184,166,0.6)] transition-all duration-200 hover:from-teal-400 hover:to-azure-400 focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <Search className="h-4 w-4" aria-hidden />
              Find properties
            </Link>
          </div>
        </div>
      </Reveal>

      <Reveal delay={0.05}>
        <p
          role="note"
          className="mt-6 text-sm leading-relaxed text-muted"
        >
          Your workspace — saved homes, profile, brand, and chat — is stored on THIS device only
          (no account yet). Clearing your browser or switching devices starts fresh.
        </p>
      </Reveal>

      <Reveal delay={0.08}>
        <DemoBanner className="mt-6" />
      </Reveal>

      {/* My workspace — saved homes, saved searches, and the Concierge profile
          (on-device personalization; Sentinel below watches these). */}
      <section className="mt-12" aria-labelledby="workspace-heading">
        <Reveal>
          <h2
            id="workspace-heading"
            className="mb-5 font-display text-2xl font-semibold tracking-tight"
          >
            My workspace
          </h2>
        </Reveal>
        <Reveal delay={0.05}>
          <WorkspacePanel />
        </Reveal>
      </section>

      {/* Portfolio snapshot */}
      <Reveal delay={0.1}>
        <Card className="mt-8 p-6 sm:p-8" ring>
          <div className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
            <Stat
              icon={<Building2 className="h-3.5 w-3.5" aria-hidden />}
              label="Tracked properties"
              value={<CountUp value={count} />}
              hint="In this demo workspace"
            />
            <Stat
              icon={<DollarSign className="h-3.5 w-3.5" aria-hidden />}
              label="Total estimated value"
              value={<CountUp value={totalValue} format="compact" />}
              hint={currency(totalValue)}
              tone="teal"
            />
            <Stat
              icon={<Ruler className="h-3.5 w-3.5" aria-hidden />}
              label="Avg. $ / sqft"
              value={<CountUp value={avgPsf} format="currency" />}
              hint={`${number(totalSqft)} sqft tracked`}
            />
            <Stat
              icon={<Tag className="h-3.5 w-3.5" aria-hidden />}
              label="Currently for sale"
              value={<CountUp value={forSale} />}
              hint={`of ${count} properties`}
              tone="gain"
            />
          </div>
        </Card>
      </Reveal>

      {/* Body: recent grid + side panels */}
      <div className="mt-10 grid gap-8 lg:grid-cols-3">
        {/* Recent / saved properties */}
        <section className="lg:col-span-2" aria-labelledby="recent-heading">
          <div className="mb-5 flex items-center justify-between">
            <h2 id="recent-heading" className="font-display text-2xl font-semibold tracking-tight">
              Recent &amp; saved
            </h2>
            <Link
              href="/listings"
              className="inline-flex items-center gap-1 text-sm font-medium text-teal-300 transition-colors hover:text-teal-200"
            >
              View all
              <ArrowUpRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
          <RevealGroup className="grid gap-5 sm:grid-cols-2">
            {properties.slice(0, 6).map((p) => (
              <RevealItem key={p.id}>
                <PropertyCard property={p} />
              </RevealItem>
            ))}
          </RevealGroup>
        </section>

        {/* Side rail */}
        <div className="flex flex-col gap-8">
          {/* Market mix */}
          <Reveal>
            <Card className="p-6">
              <CardHeader
                title="Market mix"
                subtitle="Tracked properties by status"
                icon={<Building2 className="h-4 w-4" aria-hidden />}
              />
              <div className="mt-4">
                <InvestmentDonut
                  segments={statusMix}
                  height={200}
                  centerLabel="Tracked"
                  centerValue={number(count)}
                />
              </div>
              <ul className="mt-4 space-y-2">
                {statusMix.map((s) => (
                  <li key={s.label} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 text-muted">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ background: s.color }}
                        aria-hidden
                      />
                      {s.label}
                    </span>
                    <span className="font-mono tnum text-paper">{number(s.value)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </Reveal>

          {/* City breakdown */}
          <Reveal>
            <Card className="p-6">
              <CardHeader
                title="By market"
                subtitle="Where your tracked inventory sits"
              />
              <ul className="mt-4 space-y-3">
                {cityMix.map((c) => {
                  const pct = count > 0 ? c.value / count : 0;
                  return (
                    <li key={c.label}>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-paper">{c.label}</span>
                        <span className="font-mono tnum text-muted">{number(c.value)}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/8">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-teal-500 to-azure-500"
                          style={{ width: `${Math.max(pct * 100, 4)}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          </Reveal>

          {/* Quick actions */}
          <Reveal>
            <Card className="p-6" glow>
              <CardHeader
                title="Quick actions"
                subtitle="Jump straight into the tools"
                icon={<ArrowUpRight className="h-4 w-4" aria-hidden />}
              />
              <div className="mt-4 flex flex-col gap-2.5">
                <QuickAction
                  href="/listings"
                  icon={<Search className="h-4 w-4" aria-hidden />}
                  title="Search properties"
                  detail="Filters, map & comps"
                />
                <QuickAction
                  href={`/property/${sample.id}`}
                  icon={<Building2 className="h-4 w-4" aria-hidden />}
                  title="Open a property"
                  detail={`${sample.address.line1}`}
                />
                <QuickAction
                  href={`/cma/${sample.id}`}
                  icon={<FileText className="h-4 w-4" aria-hidden />}
                  title="Generate a CMA report"
                  detail="Print-ready valuation"
                />
              </div>
            </Card>
          </Reveal>
        </div>
      </div>

      {/* Sentinel — what's new in the user's markets since their last visit.
          Placed with the personal workspace surfaces (directly below the
          "My workspace" area), above the demo watchlist table. */}
      <section className="mt-12" aria-labelledby="sentinel-heading">
        <Reveal>
          <h2
            id="sentinel-heading"
            className="mb-5 font-display text-2xl font-semibold tracking-tight"
          >
            Sentinel
          </h2>
        </Reveal>
        <Reveal delay={0.05}>
          <SentinelFeed />
        </Reveal>
      </section>

      {/* Watchlist table — compact list view of all tracked properties */}
      <section className="mt-12" aria-labelledby="watchlist-heading">
        <Reveal>
          <div className="mb-5 flex items-center justify-between">
            <h2
              id="watchlist-heading"
              className="font-display text-2xl font-semibold tracking-tight"
            >
              Tracked inventory
            </h2>
            <Badge tone="teal">{number(count)} properties</Badge>
          </div>
        </Reveal>
        <Reveal delay={0.05}>
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-white/8 text-left text-xs uppercase tracking-wider text-faint">
                    <th scope="col" className="px-5 py-3 font-medium">Property</th>
                    <th scope="col" className="px-5 py-3 font-medium">Market</th>
                    <th scope="col" className="px-5 py-3 font-medium">Status</th>
                    <th scope="col" className="px-5 py-3 text-right font-medium">$/sqft</th>
                    <th scope="col" className="px-5 py-3 text-right font-medium">Value</th>
                    <th scope="col" className="px-5 py-3 text-right font-medium">Report</th>
                  </tr>
                </thead>
                <tbody>
                  {properties.map((p) => {
                    const price = p.listPrice ?? p.estimatedValue;
                    return (
                      <tr
                        key={p.id}
                        className="border-b border-white/5 transition-colors last:border-0 hover:bg-white/[0.03]"
                      >
                        <td className="px-5 py-3">
                          <Link
                            href={`/property/${p.id}`}
                            className="font-medium text-paper transition-colors hover:text-teal-300"
                          >
                            {p.address.line1}
                          </Link>
                        </td>
                        <td className="px-5 py-3 text-muted">
                          {p.address.city}, {p.address.state}
                        </td>
                        <td className="px-5 py-3">
                          <Badge tone={STATUS_TONE[p.status]}>{statusLabel(p.status)}</Badge>
                        </td>
                        <td className="px-5 py-3 text-right font-mono tnum text-muted">
                          {perSqft(p.pricePerSqft)}
                        </td>
                        <td className="px-5 py-3 text-right font-mono tnum text-paper">
                          {currency(price)}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <Link
                            href={`/cma/${p.id}`}
                            className="inline-flex items-center gap-1 text-xs font-medium text-azure-300 transition-colors hover:text-azure-200"
                          >
                            CMA
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </Reveal>
      </section>
    </div>
  );
}

function QuickAction({
  href,
  icon,
  title,
  detail,
}: {
  href: string;
  icon: React.ReactNode;
  title: string;
  detail: string;
}) {
  return (
    <Link
      href={href}
      className="group flex min-h-[44px] items-center gap-3 rounded-xl border border-white/8 bg-white/[0.02] px-4 py-3 transition-all duration-200 hover:border-[var(--line-strong)] hover:bg-ink-700/40 focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-teal-500/12 text-teal-300">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-paper">{title}</span>
        <span className="block truncate text-xs text-muted">{detail}</span>
      </span>
      <ArrowUpRight className="h-4 w-4 shrink-0 text-faint transition-colors group-hover:text-teal-300" aria-hidden />
    </Link>
  );
}

function buildStatusMix(properties: PropertySummary[]) {
  const order: PropertySummary["status"][] = ["for_sale", "pending", "off_market", "sold"];
  const colorFor: Record<PropertySummary["status"], string> = {
    for_sale: CATEGORICAL[2],
    pending: CATEGORICAL[3],
    off_market: CATEGORICAL[1],
    sold: CATEGORICAL[0],
  };
  return order
    .map((status) => ({
      label: statusLabel(status),
      value: properties.filter((p) => p.status === status).length,
      color: colorFor[status],
    }))
    .filter((s) => s.value > 0);
}

function buildCityMix(properties: PropertySummary[]) {
  const counts = new Map<string, number>();
  for (const p of properties) {
    const key = `${p.address.city}, ${p.address.state}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);
}
