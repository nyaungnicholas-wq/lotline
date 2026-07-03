import type { Metadata } from "next";
import Link from "next/link";
import { MapPinned, SearchX, Radio, ArrowRight } from "lucide-react";
import { getProvider } from "@/lib/providers";
import type { SearchFilters } from "@/lib/providers";
import type { GeoPoint } from "@/lib/types";
import { DemoBanner } from "@/components/ui/DemoBadge";
import { PropertyCard } from "@/components/ui/PropertyCard";
import { MapView } from "@/components/ui/MapView";
import { Button } from "@/components/ui/Button";
import { SearchControls } from "@/components/search/SearchControls";
import type { SearchControlsValues } from "@/components/search/SearchControls";
import { Reveal, RevealGroup, RevealItem } from "@/components/motion/Reveal";
import { number } from "@/lib/format";

export const metadata: Metadata = {
  title: "Demo sandbox",
  description:
    "Explore the Lotline demo dataset — eighteen synthetic homes to filter by type, status, beds, and price, then open any property for comps, taxes, investment math, and remodel estimates. For real active listings, use the live market search.",
};

const SORT_KEYS = new Set([
  "relevance",
  "price_asc",
  "price_desc",
  "psf_asc",
  "ppsf_desc",
  "newest",
]);

function str(v: string | string[] | undefined): string {
  if (Array.isArray(v)) return v[0] ?? "";
  return v ?? "";
}

function num(v: string | string[] | undefined): number | undefined {
  const s = str(v);
  if (!s) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

type RawParams = Record<string, string | string[] | undefined>;

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<RawParams>;
}) {
  const sp = await searchParams;

  const queryStr = str(sp.query);
  const typeStr = str(sp.type);
  const statusStr = str(sp.status);
  const minBeds = num(sp.minBeds);
  const minPrice = num(sp.minPrice);
  const maxPrice = num(sp.maxPrice);
  const sortStr = str(sp.sort);
  const sort = SORT_KEYS.has(sortStr)
    ? (sortStr as NonNullable<SearchFilters["sort"]>)
    : undefined;

  const filters: SearchFilters = {
    query: queryStr || undefined,
    type: typeStr || undefined,
    status: statusStr || undefined,
    minBeds: minBeds && minBeds > 0 ? minBeds : undefined,
    minPrice: minPrice && minPrice > 0 ? minPrice : undefined,
    maxPrice,
    sort,
  };

  const provider = getProvider();
  const results = await provider.search(filters);

  const initial: SearchControlsValues = {
    query: queryStr,
    type: typeStr,
    status: statusStr,
    minBeds: minBeds ? String(minBeds) : "0",
    minPrice: minPrice ? String(minPrice) : "",
    maxPrice: maxPrice ? String(maxPrice) : "",
    sort: sortStr || "relevance",
  };

  const hasResults = results.length > 0;

  // Center the map on the result set (averaged), or a default metro view.
  const center: GeoPoint = hasResults
    ? {
        lat: results.reduce((s, r) => s + r.geo.lat, 0) / results.length,
        lng: results.reduce((s, r) => s + r.geo.lng, 0) / results.length,
      }
    : { lat: 30.2672, lng: -97.7431 };

  const pins = results.map((r) => ({
    geo: r.geo,
    label: r.address.line1,
  }));

  return (
    <div className="relative">
      <div className="bg-aurora pointer-events-none absolute inset-0 -z-10 opacity-60" aria-hidden />

      <div className="mx-auto w-full max-w-7xl px-5 pb-24 pt-28 sm:px-8 sm:pt-32">
        <DemoBanner className="mb-8" />

        <Reveal>
          <header className="mb-8">
            <div className="mb-3 inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.2em] text-teal-400">
              <MapPinned className="h-4 w-4" />
              Demo dataset · sandbox
            </div>
            <h1 className="text-balance font-display text-4xl font-semibold sm:text-5xl">
              Play with the <span className="text-gradient">demo</span> dataset
            </h1>
            <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted">
              These eighteen homes are <strong className="text-paper">synthetic</strong> — a free
              sandbox to explore comps, property tax, investment math, and remodel estimates without
              spending any live data budget. For real, active for-sale listings, search the live
              market.
            </p>
            <Link
              href="/listings"
              className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-teal-500/30 bg-teal-500/10 px-5 text-sm font-semibold text-teal-200 transition-colors hover:bg-teal-500/20 focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <Radio className="h-4 w-4" aria-hidden />
              Search the live market instead
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </header>
        </Reveal>

        <Reveal delay={0.05}>
          <SearchControls initial={initial} addressLookup={provider.canResolveAddress ?? false} />
          {provider.canResolveAddress && (
            <p className="mt-3 text-center text-xs text-teal-300/80">
              Live lookups on — pick a real address above to pull its real value, comps, tax &amp; rent from RentCast.
              The grid below stays demo so browsing stays free.
            </p>
          )}
        </Reveal>

        <div className="mt-10 grid gap-8 lg:grid-cols-[1fr_22rem] lg:items-start">
          <div>
            <div className="mb-5 flex items-baseline justify-between gap-4">
              <h2 className="font-display text-xl font-semibold text-paper">
                {hasResults ? (
                  <>
                    <span className="tnum">{number(results.length)}</span>{" "}
                    {results.length === 1 ? "property" : "properties"}
                  </>
                ) : (
                  "No matches"
                )}
              </h2>
              <span className="text-sm text-faint">{provider.label}</span>
            </div>

            {hasResults ? (
              <RevealGroup className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                {results.map((p) => (
                  <RevealItem key={p.id}>
                    <PropertyCard property={p} />
                  </RevealItem>
                ))}
              </RevealGroup>
            ) : (
              <EmptyState />
            )}
          </div>

          <aside className="lg:sticky lg:top-28">
            <div className="overflow-hidden rounded-2xl">
              <MapView
                center={center}
                pins={pins}
                seed={`search-${results.length}`}
                neighborhood={
                  hasResults ? `${results.length} pinned` : undefined
                }
                height="h-[28rem] lg:h-[34rem]"
              />
            </div>
            <p className="mt-3 text-xs leading-relaxed text-faint">
              Stylized location graphic. Pins reflect the current results. Add a
              Google Maps key to render live map tiles.
            </p>
          </aside>
        </div>
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-white/12 bg-ink-900/40 px-6 py-20 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-teal-500/10 text-teal-300">
        <SearchX className="h-7 w-7" aria-hidden />
      </span>
      <h3 className="mt-5 font-display text-2xl font-semibold text-paper">
        Nothing matches those filters
      </h3>
      <p className="mt-2 max-w-sm text-muted">
        Try widening the price range, lowering the bed count, or clearing the
        type and status filters to see more of the dataset.
      </p>
      <Button href="/search" variant="secondary" size="md" className="mt-6">
        Clear all filters
      </Button>
    </div>
  );
}
