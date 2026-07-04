import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import {
  BedDouble,
  Bath,
  Ruler,
  Trees,
  CalendarDays,
  Banknote,
  MapPin,
  ArrowLeft,
  Layers,
  Receipt,
  Landmark,
  Sparkles,
  TrendingUp,
  Hammer,
  ScrollText,
  ScanSearch,
  Wand2,
  FileText,
} from "lucide-react";
import type { Property, PropertySummary } from "@/lib/types";
import { getProvider } from "@/lib/providers";
import { isLiveProperty } from "@/lib/providers/hybrid";
import { RentCastCapError, getRentcastUsage } from "@/lib/providers/rentcast-guard";
import {
  AddressNoMatchNotice,
  LiveDataBadge,
  RentCastCapNotice,
  RentCastUnavailableNotice,
} from "@/components/ui/DataSource";
import { ALL_PROPERTIES } from "@/lib/data/properties";
import { compStats, compScatterData, rankComps } from "@/lib/analysis/comps";
import { propertyScore } from "@/lib/analysis/score";
import { valueConfidence } from "@/lib/analysis/confidence";
import { computedSource, valueInputs } from "@/lib/analysis/provenance";
import { computeInvestment, defaultInputs } from "@/lib/analysis/investment";
import {
  currency,
  compactCurrency,
  number,
  perSqft,
  propertyTypeLabel,
  statusLabel,
  conditionLabel,
  percent,
} from "@/lib/format";

import { DemoBanner } from "@/components/ui/DemoBadge";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { Stat } from "@/components/ui/Stat";
import { StreetViewImage } from "@/components/ui/StreetViewImage";
import { MapView } from "@/components/ui/MapView";
import { SourcePopover } from "@/components/ui/SourcePopover";

import { CompsScatter } from "@/components/charts/CompsScatter";
import { ValueTrend } from "@/components/charts/ValueTrend";
import { TaxHistoryChart } from "@/components/charts/TaxHistoryChart";

import { Reveal } from "@/components/motion/Reveal";

import { DetailGrid } from "@/components/property/DetailGrid";
import { SaleHistory } from "@/components/property/SaleHistory";
import { CompsTable } from "@/components/property/CompsTable";
import { TaxPanel } from "@/components/property/TaxPanel";
import { InvestmentCalculator } from "@/components/property/InvestmentCalculator";
import { RemodelWorkbench } from "@/components/property/RemodelWorkbench";
import { ProvenancePanel, RecordsCard, SourceNotice } from "@/components/property/ProvenancePanel";
import { PublicDataCard } from "@/components/property/PublicDataCard";
import { EnrichmentPanel } from "@/components/property/EnrichmentPanel";
import { ScoreCard } from "@/components/property/ScoreCard";
import { DealFitBadge } from "@/components/property/DealFitBadge";
import { PersonalizedBadges } from "@/components/property/PersonalizedBadges";
import { StudioPanel } from "@/components/property/StudioPanel";
import { CounselPanel } from "@/components/property/CounselPanel";
import { SavePropertyButton } from "@/components/workspace/SavePropertyButton";
import { ShareButton } from "@/components/share/ShareButton";
import { CmaButton } from "@/components/report/CmaButton";
import { getPublicData } from "@/lib/providers/gov-data";
import { SectionNav, type NavItem } from "@/components/property/SectionNav";

const STATUS_TONE = {
  for_sale: "gain",
  pending: "warn",
  off_market: "neutral",
  sold: "azure",
} as const;

export async function generateStaticParams() {
  return ALL_PROPERTIES.map((p) => ({ id: p.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  let property: Property | null = null;
  try {
    property = await getProvider().get(id);
  } catch (e) {
    if (e instanceof RentCastCapError) return { title: "RentCast limit reached" };
    return { title: "Property" };
  }
  if (!property) {
    return { title: "Property not found" };
  }
  const { address } = property;
  const price = property.listPrice ?? property.estimatedValue;
  const tag = isLiveProperty(property.id) ? "" : " (demo data)";
  return {
    title: `${address.line1}, ${address.city} ${address.state}`,
    description: `${propertyTypeLabel(property.type)} in ${property.neighborhood} — ${number(
      property.beds,
    )} bd · ${property.baths} ba · ${number(property.sqft)} sqft. Comps, taxes, investment math, and a remodel estimate. Valued near ${currency(
      price,
    )}${tag}.`,
  };
}

const NAV_ITEMS: NavItem[] = [
  { id: "overview", label: "Overview", icon: <ScrollText className="h-4 w-4" aria-hidden /> },
  { id: "comps", label: "Comps", icon: <ScanSearch className="h-4 w-4" aria-hidden /> },
  { id: "taxes", label: "Taxes", icon: <Receipt className="h-4 w-4" aria-hidden /> },
  { id: "investment", label: "Investment", icon: <TrendingUp className="h-4 w-4" aria-hidden /> },
  { id: "remodel", label: "Remodel", icon: <Hammer className="h-4 w-4" aria-hidden /> },
  { id: "studio", label: "Studio", icon: <Wand2 className="h-4 w-4" aria-hidden /> },
  { id: "counsel", label: "Counsel", icon: <FileText className="h-4 w-4" aria-hidden /> },
];

/**
 * Free government open-data enrichment (FEMA flood + Census ACS). Isolated in
 * its own async server component so its network fetch (up to ~6s on a cold
 * cache) streams in via <Suspense> instead of blocking the whole property
 * render. Comps, tax, score, and the hero paint immediately; this card fills in
 * when the data lands. A failure never breaks the page.
 */
async function PropertyPublicData({ property }: { property: Property }) {
  const publicData = await getPublicData(property).catch(() => ({
    flood: null,
    census: null,
    censusEnabled: false,
  }));
  return <PublicDataCard {...publicData} />;
}

/** Shimmer placeholder shown while PropertyPublicData streams in. */
function PublicDataSkeleton() {
  return (
    <Card className="p-6">
      <CardHeader
        icon={<Landmark className="h-4 w-4" aria-hidden />}
        title="Public data"
        subtitle="Free government sources — FEMA & U.S. Census"
      />
      <div className="mt-5 space-y-3" aria-hidden>
        <div className="h-4 w-2/3 animate-pulse rounded bg-white/8" />
        <div className="h-4 w-1/2 animate-pulse rounded bg-white/8" />
      </div>
      <p className="mt-4 text-xs text-faint">
        Checking FEMA flood zone &amp; Census ZIP profile…
      </p>
    </Card>
  );
}

export default async function PropertyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let property: Property | null = null;
  try {
    property = await getProvider().get(id);
  } catch (e) {
    if (e instanceof RentCastCapError) {
      return <RentCastCapNotice used={e.used} cap={e.cap} />;
    }
    // Transient RentCast error (e.g. free-tier rate limit) — degrade gracefully.
    return <RentCastUnavailableNotice />;
  }
  if (!property) {
    // A typed address (spaces/commas) that no source resolved gets a helpful
    // explanation instead of a bare 404; unknown internal ids still 404.
    let typed = id;
    try {
      typed = decodeURIComponent(id);
    } catch {
      // malformed percent-sequence in the URL — show it as-is
    }
    if (/[\s,]/.test(typed)) return <AddressNoMatchNotice query={typed} />;
    notFound();
  }

  // "Live RentCast" applies only to records the resolver actually sourced from
  // RentCast — MLS listings and agent-direct submissions have non-demo ids too.
  const live = isLiveProperty(property.id) && property.source === "rentcast";
  const usage = live ? await getRentcastUsage() : null;
  const price = property.listPrice ?? property.estimatedValue;
  const stats = compStats(property);
  // Headline composite — pure & deterministic; missing inputs score neutral.
  // The FEMA flood input is intentionally NOT awaited here: the gov-data fetch
  // can take up to ~6s on a cold cache, and blocking the whole page on it was
  // the real cause of the slow property open. It now streams into the
  // Public-data card via <Suspense> below (where the actual flood zone shows
  // with its own risk badge), so comps/tax/score/hero paint instantly. The risk
  // pillar here honestly reads "No flood data — scored neutral".
  const score = propertyScore({ property, stats, flood: null });
  // Deal metrics for the personal "deal fit" badge (compared client-side to
  // the user's saved criteria).
  const dealInputs = defaultInputs(property);
  const dealResult = computeInvestment(dealInputs);
  // Lightweight shape for the save-to-workspace button.
  const summary: PropertySummary = {
    id: property.id,
    slug: property.slug,
    address: property.address,
    geo: property.geo,
    type: property.type,
    status: property.status,
    estimatedValue: property.estimatedValue,
    listPrice: property.listPrice,
    beds: property.beds,
    baths: property.baths,
    sqft: property.sqft,
    pricePerSqft: property.pricePerSqft,
    neighborhood: property.neighborhood,
    condition: property.condition,
  };
  const scatter = compScatterData(property);
  const rankedComps = rankComps(property.comps);
  const lotAcres = property.lotSqft / 43_560;

  const valueTrendData = property.taxHistory.map((t) => ({
    year: t.year,
    value: t.assessedValue,
  }));
  const taxChartData = property.taxHistory.map((t) => ({
    year: t.year,
    tax: t.taxAmount,
    rate: t.effectiveRate,
  }));

  const mapPins = [
    { geo: property.geo, label: property.address.line1, subject: true },
    ...property.comps.map((c) => ({ geo: c.geo, label: c.address.line1 })),
  ];

  return (
    <div className="pb-24 [&_section]:scroll-mt-40">
      {/* ============ HERO ============ */}
      <header className="relative">
        <div className="absolute inset-0 -z-10">
          {property.photos?.[0] ? (
            // eslint-disable-next-line @next/next/no-img-element -- listing photo from the feed's CDN; domains vary per MLS
            <img
              src={property.photos[0]}
              alt={`Listing photo of ${property.address.line1}, ${property.address.city}`}
              className="h-[clamp(20rem,42vh,30rem)] w-full object-cover"
            />
          ) : (
            // No MLS photo → real Street View of the address (budget-guarded),
            // falling back to the honest art cover when there's none.
            <StreetViewImage
              address={`${property.address.line1}, ${property.address.city}, ${property.address.state} ${property.address.zip}`}
              seed={property.slug}
              alt={`${property.address.line1}, ${property.address.city}, ${property.address.state}`}
              rounded="rounded-none"
              className="h-[clamp(20rem,42vh,30rem)] w-full"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/70 to-ink-950/30" />
        </div>

        <div className="mx-auto w-full max-w-7xl px-5 pt-24 sm:px-8 sm:pt-28">
          <Reveal>
            <div className="flex flex-wrap items-center gap-3 pt-24 sm:pt-32">
              <Link
                href="/listings"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-paper"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden />
                Back to search
              </Link>
              <Badge tone={STATUS_TONE[property.status]}>{statusLabel(property.status)}</Badge>
              <Badge tone="neutral">{propertyTypeLabel(property.type)}</Badge>
              <Badge tone="teal">{conditionLabel(property.condition)}</Badge>
              <Badge tone={score.total >= 70 ? "gain" : score.total >= 55 ? "warn" : "risk"}>
                Score {score.total} · {score.grade}
              </Badge>
              {property.source === "mls" && (
                <Badge tone="azure">MLS{property.mlsNumber ? ` #${property.mlsNumber}` : ""}</Badge>
              )}
              {property.source === "agent_direct" && <Badge tone="gold">Agent direct</Badge>}
              <DealFitBadge
                capRatePct={dealResult.capRate * 100}
                monthlyCashFlow={dealResult.monthlyCashFlow}
                score={score.total}
              />
              {property.daysOnMarket !== undefined && (
                <span className="text-xs text-faint">{property.daysOnMarket} days on market</span>
              )}
              <PersonalizedBadges property={property} />
            </div>
          </Reveal>

          <Reveal delay={0.05}>
            <div className="mt-4 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h1 className="font-display text-4xl font-semibold leading-tight text-paper sm:text-5xl">
                  {property.address.line1}
                </h1>
                <p className="mt-2 flex items-center gap-2 text-lg text-muted">
                  <MapPin className="h-4 w-4 text-teal-300" aria-hidden />
                  {property.neighborhood} · {property.address.city}, {property.address.state}{" "}
                  {property.address.zip}
                </p>
              </div>
              <div className="lg:text-right">
                <div className="font-display text-5xl font-semibold tnum text-paper">
                  {currency(price)}
                </div>
                <div className="mt-1 text-sm text-muted">
                  {property.listPrice ? "List price" : "Estimated value"} · {perSqft(property.pricePerSqft)}
                </div>
                <div className="mt-1.5 text-sm text-teal-300/90">
                  AVM range {compactCurrency(property.estimatedValueLow)} –{" "}
                  {compactCurrency(property.estimatedValueHigh)}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 lg:justify-end">
                  <SavePropertyButton summary={summary} />
                  <CmaButton id={property.id} />
                  <ShareButton propertyId={property.id} />
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </header>

      <div className="mx-auto mt-8 w-full max-w-7xl px-5 sm:px-8">
        <Reveal>
          {live && usage ? (
            <LiveDataBadge used={usage.used} cap={usage.cap} />
          ) : property.source === "mls" || property.source === "agent_direct" ? (
            <SourceNotice source={property.source} label={property.provenance?.listPrice?.label} />
          ) : (
            <DemoBanner />
          )}
        </Reveal>

        {/* ============ KEY STATS ============ */}
        <Reveal delay={0.05}>
          <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-6 rounded-2xl glass p-6 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="Beds" value={number(property.beds)} icon={<BedDouble className="h-3.5 w-3.5" aria-hidden />} />
            <Stat label="Baths" value={property.baths} icon={<Bath className="h-3.5 w-3.5" aria-hidden />} />
            <Stat
              label="Living area"
              value={`${number(property.sqft)}`}
              hint="sqft"
              icon={<Ruler className="h-3.5 w-3.5" aria-hidden />}
            />
            <Stat
              label="Lot"
              value={property.lotSqft > 0 ? `${lotAcres.toFixed(2)} ac` : "—"}
              hint={property.lotSqft > 0 ? `${number(property.lotSqft)} sqft` : "not reported"}
              icon={<Trees className="h-3.5 w-3.5" aria-hidden />}
            />
            <Stat
              label="Year built"
              value={number(property.yearBuilt)}
              icon={<CalendarDays className="h-3.5 w-3.5" aria-hidden />}
            />
            <Stat
              label="Price / sqft"
              value={currency(property.pricePerSqft)}
              tone="teal"
              icon={<Banknote className="h-3.5 w-3.5" aria-hidden />}
            />
          </div>
        </Reveal>

        {/* ============ MAP ============ */}
        <Reveal delay={0.05}>
          <div className="mt-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
            <MapView
              center={property.geo}
              pins={mapPins}
              seed={property.slug}
              neighborhood={property.neighborhood}
              height="h-72 lg:h-full"
            />
            <Card className="flex flex-col justify-between gap-4 p-6">
              <CardHeader
                title="Reconciled value"
                subtitle="Similarity-weighted from comps"
                icon={<ScanSearch className="h-4 w-4" aria-hidden />}
              />
              <div>
                <div className="font-display text-4xl font-semibold tnum text-teal-300">
                  <SourcePopover
                    label="Reconciled value"
                    source={computedSource(
                      "Similarity-weighted mean of the comparable sales' adjusted prices.",
                    )}
                    confidence={valueConfidence(property, stats)}
                    inputs={valueInputs(stats)}
                  >
                    {currency(stats.reconciledValue)}
                  </SourcePopover>
                </div>
                <div className="mt-1 text-sm text-muted">
                  Range {currency(stats.low)} – {currency(stats.high)}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4 border-t border-white/8 pt-4 text-sm">
                <div>
                  <div className="text-xs uppercase tracking-wider text-faint">Comps used</div>
                  <div className="mt-0.5 font-mono tnum text-paper">{stats.count}</div>
                </div>
                <div>
                  <div className="text-xs uppercase tracking-wider text-faint">Median $/sqft</div>
                  <div className="mt-0.5 font-mono tnum text-paper">
                    {currency(stats.medianPricePerSqft)}
                  </div>
                </div>
              </div>
              <Button href="#comps" variant="secondary" size="sm" className="w-full">
                See the comparables
              </Button>
            </Card>
          </div>
        </Reveal>

        {/* ============ STICKY NAV ============ */}
        <div className="mt-12">
          <SectionNav items={NAV_ITEMS} />
        </div>

        {/* ============ 1. OVERVIEW ============ */}
        <section id="overview" aria-labelledby="overview-h">
          <Reveal>
            <div className="mb-6 flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-teal-500/12 text-teal-300">
                <ScrollText className="h-4 w-4" aria-hidden />
              </span>
              <h2 id="overview-h" className="font-display text-2xl font-semibold text-paper">
                Overview
              </h2>
            </div>
          </Reveal>

          <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
            <div className="space-y-6">
              <Card className="p-6">
                <p className="text-[1.05rem] leading-relaxed text-muted">{property.description}</p>
                {property.features.length > 0 && (
                  <div className="mt-5">
                    <h3 className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-faint">
                      <Sparkles className="h-3.5 w-3.5 text-teal-300" aria-hidden />
                      Features
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {property.features.map((feature) => (
                        <span
                          key={feature}
                          className="inline-flex items-center rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-sm text-paper"
                        >
                          {feature}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </Card>

              <DetailGrid property={property} />

              <Card className="p-6">
                <CardHeader
                  title="Assessed value trend"
                  subtitle="County assessment over time"
                  icon={<Landmark className="h-4 w-4" aria-hidden />}
                />
                <div className="mt-4">
                  <ValueTrend data={valueTrendData} seriesLabel="Assessed value" />
                </div>
              </Card>
            </div>

            <div className="space-y-6">
              <ScoreCard breakdown={score} />
              <Card className="h-fit p-6">
                <CardHeader
                  title="Sale history"
                  subtitle="Listing & transaction events"
                  icon={<Layers className="h-4 w-4" aria-hidden />}
                />
                <div className="mt-5">
                  <SaleHistory events={property.saleHistory} />
                </div>
              </Card>
              <RecordsCard property={property} />
              <Suspense fallback={<PublicDataSkeleton />}>
                <PropertyPublicData property={property} />
              </Suspense>
              <EnrichmentPanel propertyId={property.id} />
              <ProvenancePanel property={property} />
            </div>
          </div>
        </section>

        {/* ============ 2. COMPS ============ */}
        <section id="comps" aria-labelledby="comps-h" className="mt-16">
          <Reveal>
            <div className="mb-6 flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-teal-500/12 text-teal-300">
                <ScanSearch className="h-4 w-4" aria-hidden />
              </span>
              <h2 id="comps-h" className="font-display text-2xl font-semibold text-paper">
                Comparable sales
              </h2>
            </div>
          </Reveal>

          <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <Card className="p-6">
              <CardHeader
                title="$/sqft vs. sale price"
                subtitle="Bubble size = similarity to subject"
              />
              <div className="mt-4">
                <CompsScatter points={scatter} />
              </div>
            </Card>

            <Card className="flex flex-col p-6">
              <CardHeader title="Value reconciliation" subtitle="Where the comps land" />
              <div className="mt-5">
                <div className="font-display text-4xl font-semibold tnum text-teal-300">
                  <SourcePopover
                    label="Reconciled value"
                    source={computedSource(
                      "Similarity-weighted mean of the comparable sales' adjusted prices.",
                    )}
                    confidence={valueConfidence(property, stats)}
                    inputs={valueInputs(stats)}
                  >
                    {currency(stats.reconciledValue)}
                  </SourcePopover>
                </div>
                <div className="mt-1 text-sm text-muted">
                  Reconciled estimate · band {currency(stats.low)} – {currency(stats.high)}
                </div>
              </div>
              <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-white/8 pt-5">
                <div>
                  <dt className="text-xs uppercase tracking-wider text-faint">Comps used</dt>
                  <dd className="mt-1 font-display text-xl font-semibold tnum text-paper">
                    {stats.count}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wider text-faint">Avg adjusted</dt>
                  <dd className="mt-1 font-display text-xl font-semibold tnum text-paper">
                    {currency(stats.avgAdjustedPrice)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wider text-faint">Avg $/sqft</dt>
                  <dd className="mt-1 font-display text-xl font-semibold tnum text-paper">
                    {currency(stats.avgPricePerSqft)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wider text-faint">Median $/sqft</dt>
                  <dd className="mt-1 font-display text-xl font-semibold tnum text-paper">
                    {currency(stats.medianPricePerSqft)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wider text-faint">$/sqft range</dt>
                  <dd className="mt-1 font-mono tnum text-sm text-muted">
                    {currency(stats.minPricePerSqft)} – {currency(stats.maxPricePerSqft)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wider text-faint">Implied subject $/sqft</dt>
                  <dd className="mt-1 font-mono tnum text-sm text-teal-300">
                    {currency(stats.subjectPricePerSqft)}
                  </dd>
                </div>
              </dl>
            </Card>
          </div>

          <Card className="mt-6 overflow-hidden p-6">
            <CardHeader
              title={`Comparable detail (${rankedComps.length})`}
              subtitle="Ranked by similarity, with line-item adjustments"
            />
            <div className="mt-5">
              <CompsTable comps={rankedComps} property={property} />
            </div>
          </Card>
        </section>

        {/* ============ 3. TAXES ============ */}
        <section id="taxes" aria-labelledby="taxes-h" className="mt-16">
          <Reveal>
            <div className="mb-6 flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-teal-500/12 text-teal-300">
                <Receipt className="h-4 w-4" aria-hidden />
              </span>
              <h2 id="taxes-h" className="font-display text-2xl font-semibold text-paper">
                Property tax
              </h2>
            </div>
          </Reveal>

          <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
            <Card className="p-6">
              <CardHeader
                title="Tax history"
                subtitle="Annual bill (bars) & effective rate (line)"
              />
              <div className="mt-4">
                <TaxHistoryChart data={taxChartData} />
              </div>
              <p className="mt-4 text-xs leading-relaxed text-faint">
                Latest effective rate {percent(property.taxHistory.at(-1)?.effectiveRate ?? 0, 2)} on
                a {currency(property.taxHistory.at(-1)?.assessedValue ?? 0)} assessment.
              </p>
            </Card>

            <Card className="p-6">
              <CardHeader title="Tax breakdown" subtitle="Latest year & projection" />
              <div className="mt-6">
                <TaxPanel property={property} />
              </div>
            </Card>
          </div>
        </section>

        {/* ============ 4. INVESTMENT ============ */}
        <section id="investment" aria-labelledby="investment-h" className="mt-16">
          <Reveal>
            <div className="mb-6 flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-teal-500/12 text-teal-300">
                <TrendingUp className="h-4 w-4" aria-hidden />
              </span>
              <h2 id="investment-h" className="font-display text-2xl font-semibold text-paper">
                Investment analysis
              </h2>
            </div>
          </Reveal>
          <InvestmentCalculator property={property} />
        </section>

        {/* ============ 5. REMODEL ============ */}
        <section id="remodel" aria-labelledby="remodel-h" className="mt-16">
          <Reveal>
            <div className="mb-6 flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-teal-500/12 text-teal-300">
                <Hammer className="h-4 w-4" aria-hidden />
              </span>
              <h2 id="remodel-h" className="font-display text-2xl font-semibold text-paper">
                Damage &amp; remodel estimate
              </h2>
            </div>
          </Reveal>
          <RemodelWorkbench property={property} />
        </section>

        {/* ============ 6. STUDIO ============ */}
        <section id="studio" aria-labelledby="studio-h" className="mt-16">
          <Reveal>
            <div className="mb-6 flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-teal-500/12 text-teal-300">
                <Wand2 className="h-4 w-4" aria-hidden />
              </span>
              <h2 id="studio-h" className="font-display text-2xl font-semibold text-paper">
                Studio — staging &amp; renovation renders
              </h2>
            </div>
          </Reveal>
          <StudioPanel property={property} />
        </section>

        {/* ============ 7. COUNSEL ============ */}
        <section id="counsel" aria-labelledby="counsel-h" className="mt-16">
          <Reveal>
            <div className="mb-6 flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-teal-500/12 text-teal-300">
                <FileText className="h-4 w-4" aria-hidden />
              </span>
              <h2 id="counsel-h" className="font-display text-2xl font-semibold text-paper">
                Document intelligence
              </h2>
            </div>
          </Reveal>
          <CounselPanel />
        </section>
      </div>
    </div>
  );
}
