import type { Metadata } from "next";
import Link from "next/link";
import { Database, ExternalLink, Lock } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Reveal } from "@/components/motion/Reveal";
import { LiveGovLookup } from "@/components/coverage/LiveGovLookup";
import {
  ACCESS_LABELS,
  GOV_COVERAGE,
  govCoverageSummary,
  KIND_LABELS,
  type GovAccess,
  type StateCoverage,
} from "@/lib/providers/gov-sources";

export const metadata: Metadata = {
  title: "Government data coverage",
  description:
    "Exactly what free government property data Lotline can pull in each state — assessor/parcel open data and tax-sale lists — and which distress data (foreclosure notices, probate) stays per-county or paid.",
};

/** Which access modes are cleanly automatable (documented API / stable bulk). */
const AUTOMATABLE: GovAccess[] = ["api", "socrata", "arcgis", "ckan", "csv"];

function accessTone(access: GovAccess, free: boolean): string {
  if (!free) return "bg-risk/12 text-risk";
  return AUTOMATABLE.includes(access)
    ? "bg-gain/12 text-gain"
    : "bg-warn/12 text-warn";
}

function AccessBadge({ access, free }: { access: GovAccess; free: boolean }) {
  const automatable = free && AUTOMATABLE.includes(access);
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[0.7rem] font-medium ${accessTone(
        access,
        free,
      )}`}
      title={
        automatable
          ? "Free & automatable — documented API or stable bulk file"
          : free
            ? "Free but human-only — search UI, PDF, or ToS-gated"
            : "Not free"
      }
    >
      {ACCESS_LABELS[access]}
      {automatable ? " · auto" : free ? " · manual" : ""}
    </span>
  );
}

function StateSection({ state }: { state: StateCoverage }) {
  const freeAuto = state.sources.filter(
    (s) => s.free && AUTOMATABLE.includes(s.access),
  ).length;
  return (
    <Card className="overflow-hidden p-0">
      <div className="border-b border-white/10 bg-ink-900/40 px-5 py-4 sm:px-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <div className="flex items-baseline gap-3">
            <span className="font-mono text-sm font-semibold uppercase tracking-wider text-teal-300">
              {state.code}
            </span>
            <h2 className="font-display text-xl font-semibold text-paper">
              {state.name}
            </h2>
          </div>
          <span className="text-xs text-faint">{state.cluster}</span>
        </div>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">
          {state.summary}
        </p>
        <p className="mt-2 text-xs text-faint">
          <span className="text-gain">{freeAuto} free &amp; automatable</span>
          {" · "}
          {state.sources.length} government source
          {state.sources.length === 1 ? "" : "s"} mapped
        </p>
      </div>

      {/* Source table — scrolls horizontally on narrow screens, page never does. */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-white/10 text-xs uppercase tracking-wider text-faint">
              <th className="px-5 py-3 font-medium sm:px-6">Source</th>
              <th className="px-3 py-3 font-medium">Type</th>
              <th className="px-3 py-3 font-medium">Data</th>
              <th className="px-3 py-3 font-medium">Access</th>
              <th className="px-3 py-3 font-medium">Coverage</th>
              <th className="px-3 py-3 pr-5 font-medium sm:pr-6">Caveat</th>
            </tr>
          </thead>
          <tbody>
            {state.sources.map((src) => (
              <tr
                key={src.url + src.name}
                className="border-b border-white/5 align-top last:border-0"
              >
                <td className="px-5 py-3 sm:px-6">
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-start gap-1 font-medium text-paper transition-colors hover:text-teal-300"
                  >
                    <span>{src.name}</span>
                    <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 text-faint" aria-hidden />
                  </a>
                  {src.wired && (
                    <span className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-gain/15 px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider text-gain">
                      <span className="inline-block h-1.5 w-1.5 rounded-full bg-gain" aria-hidden />
                      Live — wired
                    </span>
                  )}
                </td>
                <td className="px-3 py-3">
                  <span className="whitespace-nowrap text-xs text-muted">
                    {KIND_LABELS[src.kind]}
                  </span>
                </td>
                <td className="px-3 py-3 text-xs leading-relaxed text-muted">
                  {src.data}
                </td>
                <td className="px-3 py-3">
                  <AccessBadge access={src.access} free={src.free} />
                </td>
                <td className="px-3 py-3 text-xs leading-relaxed text-muted">
                  {src.coverage}
                </td>
                <td className="px-3 py-3 pr-5 text-xs leading-relaxed text-faint sm:pr-6">
                  {src.caveat}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Paid-only — what Lotline honestly cannot get free here. */}
      <div className="border-t border-white/10 bg-ink-950/40 px-5 py-4 sm:px-6">
        <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-risk">
          <Lock className="h-3.5 w-3.5" aria-hidden />
          Needs a paid source in {state.name}
        </h3>
        <ul className="mt-2 space-y-1.5">
          {state.paidOnly.map((item, i) => (
            <li key={i} className="flex gap-2 text-xs leading-relaxed text-muted">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-risk/70" aria-hidden />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

export default function CoveragePage() {
  const summary = govCoverageSummary();
  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-24 pt-32 sm:px-8 sm:pt-36">
      <Reveal>
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-teal-500/12 text-teal-300">
            <Database className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h1 className="font-display text-3xl font-semibold text-paper sm:text-4xl">
              Government data coverage
            </h1>
            <p className="mt-1 text-muted">
              What free public property data Lotline can pull, state by state — and
              what it can&apos;t.
            </p>
          </div>
        </div>
      </Reveal>

      <Reveal delay={0.05}>
        <Card className="mt-8 p-6 sm:p-8">
          <p className="text-[1.05rem] leading-relaxed text-muted">
            Lotline is transparent about where its numbers come from. Across{" "}
            <span className="text-paper">{summary.states} states</span> plus federal
            sources, we mapped{" "}
            <span className="text-paper">{summary.totalSources}</span> real government
            and open-data endpoints. The honest split: assessor / parcel open data
            (ArcGIS REST, Socrata, CKAN, bulk CSV) and some tax-sale lists are{" "}
            <span className="text-gain">free and automatable</span>. The distress data
            investors actually want — foreclosure notices (NOD/NTS/trustee sales) and
            probate — is almost everywhere{" "}
            <span className="text-warn">free but per-county / human-only</span> or{" "}
            <span className="text-risk">paid-only</span>. There is no free statewide
            API for foreclosures or probate in any state we researched. We won&apos;t
            pretend otherwise, and we don&apos;t run per-county scrapers behind your
            back.
          </p>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "States + federal", value: `${summary.states} + US`, tone: "text-teal-300" },
              { label: "Gov sources mapped", value: summary.totalSources, tone: "text-paper" },
              { label: "Free & automatable", value: summary.freeAutomatable, tone: "text-gain" },
              { label: "Free but human-only", value: summary.freeHumanOnly, tone: "text-warn" },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl border border-white/10 bg-ink-900/40 px-4 py-3"
              >
                <div className={`font-display text-2xl font-semibold ${stat.tone}`}>
                  {stat.value}
                </div>
                <div className="mt-0.5 text-xs text-faint">{stat.label}</div>
              </div>
            ))}
          </div>
        </Card>
      </Reveal>

      {/* The LIVE, wired lookup (4 counties) — everything else on this page is a directory. */}
      <Reveal delay={0.07}>
        <div className="mt-6">
          <LiveGovLookup />
        </div>
      </Reveal>

      {/* Legend */}
      <Reveal delay={0.08}>
        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-faint">
          <span className="font-medium uppercase tracking-wider">Access legend:</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-gain" aria-hidden />
            Free &amp; automatable (API / bulk file)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-warn" aria-hidden />
            Free but human-only (search UI / PDF)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-risk" aria-hidden />
            ToS-gated / not free
          </span>
        </div>
      </Reveal>

      <div className="mt-6 space-y-6">
        {GOV_COVERAGE.map((state, i) => (
          <Reveal key={state.code} delay={Math.min(0.05 + i * 0.02, 0.25)}>
            <StateSection state={state} />
          </Reveal>
        ))}
      </div>

      <Reveal delay={0.1}>
        <Card className="mt-8 p-6 sm:p-7">
          <p className="text-sm leading-relaxed text-muted">
            <span className="text-paper">The bottom line.</span> Paid aggregators
            (PropertyRadar, ATTOM, DataTree/First American, Regrid, ReportAllUSA,
            CoreLogic) exist because they normalize this fragmented per-county mess into
            one API — you pay for the normalization, not for otherwise-secret data. The
            raw pieces above are genuinely public. Where Lotline can pull them free and
            cleanly, it does; where the only honest path is a paid feed or a per-county
            human search, we say so on this page rather than fabricating coverage.
          </p>
          <p className="mt-4 text-xs text-faint">
            Sourced from{" "}
            <span className="text-muted">research/US_PROPERTY_DATA_SOURCES.md</span> and{" "}
            <span className="text-muted">research/CA_PROPERTY_DATA_SOURCES.md</span>.
            Every source links to its real government or open-data endpoint.{" "}
            <span className="text-gain">Four county sources are live-wired</span> — Cook
            County IL (Chicago), Los Angeles County CA, Maricopa County AZ (Phoenix), and
            Miami-Dade County FL, all fetched on demand by the lookup above and refreshed
            daily by a polite cron. Every other row is a directory entry (per-county / not
            yet wired), and all
            distress data (foreclosure notices, probate) stays per-county or paid. See our{" "}
            <Link
              href="/terms"
              className="text-teal-300 underline underline-offset-2 hover:no-underline"
            >
              terms &amp; disclaimers
            </Link>
            .
          </p>
        </Card>
      </Reveal>
    </div>
  );
}
