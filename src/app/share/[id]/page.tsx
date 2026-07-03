import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  Bath,
  BedDouble,
  CalendarDays,
  FileText,
  MapPin,
  Receipt,
  Ruler,
  ScanSearch,
  Sparkles,
  Trees,
} from "lucide-react";
import type { Property } from "@/lib/types";
import { getProvider } from "@/lib/providers";
import { RentCastCapError } from "@/lib/providers/rentcast-guard";
import {
  RentCastCapNotice,
  RentCastUnavailableNotice,
} from "@/components/ui/DataSource";
import { compStats } from "@/lib/analysis/comps";
import {
  compactCurrency,
  currency,
  number,
  percent,
  perSqft,
  propertyTypeLabel,
  statusLabel,
} from "@/lib/format";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { Stat } from "@/components/ui/Stat";
import { PropertyImage } from "@/components/ui/PropertyImage";
import { DemoBadge } from "@/components/ui/DemoBadge";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { decodeBrand } from "@/lib/brand";
import { Reveal } from "@/components/motion/Reveal";

/**
 * Shareable client report — the read-only link an agent texts a client.
 *
 * CLIENT-FACING, so this page renders only public-safe facts: value, comps
 * summary, taxes, photos, and listing details. It deliberately never shows
 * owner name / mailing address, APN, zoning, deed records, provenance
 * internals, or any workspace controls.
 */

// Share targets can be live records — resolve fresh on every request.
export const dynamic = "force-dynamic";

const STATUS_TONE = {
  for_sale: "gain",
  pending: "warn",
  off_market: "neutral",
  sold: "azure",
} as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  let property: Property | null = null;
  try {
    property = await getProvider().get(id);
  } catch {
    return { title: "Property report", robots: { index: false, follow: false } };
  }
  if (!property) {
    return { title: "Property report", robots: { index: false, follow: false } };
  }
  const price = property.listPrice ?? property.estimatedValue;
  return {
    title: `${property.address.line1} — property report`,
    description: `${propertyTypeLabel(property.type)} in ${property.address.city}, ${
      property.address.state
    } — ${number(property.beds)} bd · ${property.baths} ba · ${number(
      property.sqft,
    )} sqft, valued near ${currency(price)}. Prepared with Lotline.`,
    robots: { index: false, follow: false },
  };
}

export default async function SharePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ b?: string }>;
}) {
  const { id } = await params;
  const brand = decodeBrand((await searchParams).b);
  let property: Property | null = null;
  try {
    property = await getProvider().get(id);
  } catch (e) {
    if (e instanceof RentCastCapError) {
      return <RentCastCapNotice used={e.used} cap={e.cap} />;
    }
    // Transient upstream error — degrade gracefully, never crash the link.
    return <RentCastUnavailableNotice />;
  }
  // Share links are exact ids minted by the app — no typed-address fallback.
  if (!property) notFound();

  const isDemo = (property.source ?? "demo") === "demo";
  const price = property.listPrice ?? property.estimatedValue;
  const stats = compStats(property);
  const latestTax = property.taxHistory.at(-1);
  const lotAcres = property.lotSqft / 43_560;

  return (
    <div className="mx-auto w-full max-w-3xl px-5 pb-24 pt-32 sm:px-8 sm:pt-36">
      {/* ── Header strip ── */}
      <Reveal>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl glass px-4 py-3">
          <span className="inline-flex items-center gap-2 text-sm font-medium text-muted">
            <FileText className="h-4 w-4 text-teal-300" aria-hidden />
            Shared property report · <span className="text-paper">Lotline</span>
          </span>
          {isDemo && <DemoBadge />}
        </div>
      </Reveal>

      {/* ── Agent brand banner (when the share link carries one) ── */}
      {brand && (brand.name || brand.brokerage) && (
        <Reveal delay={0.03}>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-500/25 bg-gradient-to-r from-teal-500/[0.08] to-azure-500/[0.06] px-5 py-4">
            <div className="flex items-center gap-3">
              {brand.name && (
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-gradient-to-r from-teal-500 to-azure-500 text-sm font-bold text-ink-950">
                  {brand.name
                    .split(" ")
                    .map((w) => w[0])
                    .filter(Boolean)
                    .slice(0, 2)
                    .join("")
                    .toUpperCase()}
                </span>
              )}
              <div>
                {brand.name && <div className="font-display text-lg font-semibold text-paper">{brand.name}</div>}
                <div className="text-sm text-muted">
                  {[brand.brokerage, brand.phone].filter(Boolean).join(" · ")}
                </div>
              </div>
            </div>
            {brand.tagline && (
              <p className="max-w-xs text-sm italic text-muted">&ldquo;{brand.tagline}&rdquo;</p>
            )}
          </div>
        </Reveal>
      )}

      {/* ── Hero photo ── */}
      <Reveal delay={0.05}>
        <div className="mt-6 overflow-hidden rounded-2xl">
          {property.photos?.[0] ? (
            // eslint-disable-next-line @next/next/no-img-element -- listing photo from the feed's CDN; domains vary per MLS
            <img
              src={property.photos[0]}
              alt={`Listing photo of ${property.address.line1}, ${property.address.city}`}
              className="h-64 w-full object-cover sm:h-80"
            />
          ) : (
            <PropertyImage
              seed={property.slug}
              alt={`Illustrative architectural rendering of ${property.address.line1}, ${property.address.city}`}
              rounded="rounded-none"
              className="h-64 w-full sm:h-80"
            />
          )}
        </div>
      </Reveal>

      {/* ── Address + badges ── */}
      <Reveal delay={0.1}>
        <div className="mt-7">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={STATUS_TONE[property.status]}>{statusLabel(property.status)}</Badge>
            <Badge tone="neutral">{propertyTypeLabel(property.type)}</Badge>
          </div>
          <h1 className="mt-3 font-display text-3xl font-semibold leading-tight text-paper sm:text-4xl">
            {property.address.line1}
          </h1>
          <p className="mt-2 flex items-center gap-2 text-muted">
            <MapPin className="h-4 w-4 shrink-0 text-teal-300" aria-hidden />
            {property.neighborhood} · {property.address.city}, {property.address.state}{" "}
            {property.address.zip}
          </p>
        </div>
      </Reveal>

      {/* ── Price + AVM band ── */}
      <Reveal delay={0.15}>
        <Card className="mt-6 p-6">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
            <div>
              <div className="text-xs font-medium uppercase tracking-wider text-faint">
                {property.listPrice ? "List price" : "Estimated value"}
              </div>
              <div className="mt-1 font-display text-4xl font-semibold tnum text-paper sm:text-5xl">
                {currency(price)}
              </div>
              <div className="mt-1 text-sm text-muted">{perSqft(property.pricePerSqft)}</div>
            </div>
            <div className="sm:text-right">
              <div className="text-xs font-medium uppercase tracking-wider text-faint">
                Estimated value range
              </div>
              <div className="mt-1 font-mono tnum text-sm text-teal-300/90">
                {compactCurrency(property.estimatedValueLow)} –{" "}
                {compactCurrency(property.estimatedValueHigh)}
              </div>
            </div>
          </div>
        </Card>
      </Reveal>

      {/* ── Key stats ── */}
      <Reveal>
        <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-6 rounded-2xl glass p-6 sm:grid-cols-3 lg:grid-cols-5">
          <Stat
            label="Beds"
            value={number(property.beds)}
            icon={<BedDouble className="h-3.5 w-3.5" aria-hidden />}
          />
          <Stat
            label="Baths"
            value={property.baths}
            icon={<Bath className="h-3.5 w-3.5" aria-hidden />}
          />
          <Stat
            label="Living area"
            value={number(property.sqft)}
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
            value={property.yearBuilt > 0 ? property.yearBuilt : "—"}
            icon={<CalendarDays className="h-3.5 w-3.5" aria-hidden />}
          />
        </div>
      </Reveal>

      {/* ── Comps summary ── */}
      <Reveal>
        <Card className="mt-6 p-6">
          <CardHeader
            title="What comparable sales suggest"
            subtitle={
              stats.count > 0
                ? `Similarity-weighted from ${stats.count} nearby sales`
                : "No comparable sales on file"
            }
            icon={<ScanSearch className="h-4 w-4" aria-hidden />}
          />
          <div className="mt-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
            <div>
              <div className="font-display text-4xl font-semibold tnum text-teal-300">
                {currency(stats.reconciledValue)}
              </div>
              <div className="mt-1 text-sm text-muted">
                Range {currency(stats.low)} – {currency(stats.high)}
              </div>
            </div>
            <div className="sm:text-right">
              <div className="text-xs uppercase tracking-wider text-faint">Comps used</div>
              <div className="mt-0.5 font-mono tnum text-paper">{stats.count}</div>
            </div>
          </div>
          {stats.count === 0 && (
            <p className="mt-4 text-xs leading-relaxed text-faint">
              The connected source returned no comparable sales for this record, so the figures
              above reflect the automated value estimate.
            </p>
          )}
        </Card>
      </Reveal>

      {/* ── Latest property tax ── */}
      <Reveal>
        <Card className="mt-6 p-6">
          <CardHeader
            title="Property tax"
            subtitle="Most recent year on file"
            icon={<Receipt className="h-4 w-4" aria-hidden />}
          />
          {latestTax ? (
            <p className="mt-4 leading-relaxed text-muted">
              <span className="font-display text-2xl font-semibold tnum text-paper">
                {currency(latestTax.taxAmount)}
              </span>{" "}
              in {latestTax.year} — an effective rate of {percent(latestTax.effectiveRate, 2)} on
              a {currency(latestTax.assessedValue)} assessment.
            </p>
          ) : (
            <p className="mt-4 text-sm text-muted">
              — No tax history reported by the connected source.
            </p>
          )}
        </Card>
      </Reveal>

      {/* ── Description + features ── */}
      {(property.description || property.features.length > 0) && (
        <Reveal>
          <Card className="mt-6 p-6">
            <CardHeader title="About this property" />
            {property.description && (
              <p className="mt-4 text-[1.05rem] leading-relaxed text-muted">
                {property.description}
              </p>
            )}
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
        </Reveal>
      )}

      {/* ── Footer ── */}
      <Reveal>
        <footer className="mt-10 border-t border-white/8 pt-6 text-center">
          {property.listingAgent && (
            <p className="text-sm text-muted">
              Listed by {property.listingAgent.name}
              {property.listingAgent.office ? ` · ${property.listingAgent.office}` : ""}
            </p>
          )}
          <p className={property.listingAgent ? "mt-2 text-sm text-faint" : "text-sm text-faint"}>
            Prepared with Lotline · figures are estimates, not appraisals
          </p>
          <Disclaimer className="mt-5 text-left" />
        </footer>
      </Reveal>
    </div>
  );
}
