import type { Metadata } from "next";
import Link from "next/link";
import { Radio, BedDouble, Bath, Ruler, Search } from "lucide-react";
import {
  liveSaleListings,
  DEFAULT_METRO,
  MetroNotAvailableError,
} from "@/lib/providers/rentcast-listings";
import type { LiveListingsResult } from "@/lib/providers/rentcast-listings";
import { RentCastCapError, getRentcastUsage } from "@/lib/providers/rentcast-guard";
import { LiveDataBadge, RentCastCapNotice } from "@/components/ui/DataSource";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { StreetViewImage } from "@/components/ui/StreetViewImage";
import { MapView } from "@/components/ui/MapView";
import { Reveal } from "@/components/motion/Reveal";
import { RefreshButton } from "@/components/listings/RefreshButton";
import { SavePropertyButton } from "@/components/workspace/SavePropertyButton";
import { NotifyMatchesButton } from "@/components/workspace/NotifyMatchesButton";
import { PersistSearch } from "@/components/search/PersistSearch";
import { MobileFilterToggle } from "@/components/listings/MobileFilterToggle";
import { ForYouBar } from "@/components/listings/ForYouBar";
import { PersonalizedBadges } from "@/components/property/PersonalizedBadges";
import {
  CATEGORY_META,
  FREE_CATEGORY_IDS,
  PREMIUM_CATEGORY_IDS,
  matchesCategory,
  type CategoryId,
} from "@/lib/analysis/category";
import { currency, number, propertyTypeLabel } from "@/lib/format";
import type { GeoPoint } from "@/lib/types";

/**
 * Live market — ACTIVE for-sale listings straight from RentCast (a licensed
 * MLS aggregator). One metro = one cap-guarded RentCast call, then a 24h
 * persistent cache serves every view for free. Listings carry no photos, so
 * cards use the generative art cover — nothing is faked.
 */

export const metadata: Metadata = {
  title: "Search homes",
  description:
    "Search real, active for-sale listings on a live map — via RentCast (licensed MLS aggregator data). Filter by type, beds, and price; open any home for comps, tax, and a full workup.",
};

export const dynamic = "force-dynamic";

const inputClass =
  "h-11 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-sm text-paper placeholder:text-faint focus:border-teal-500/50 focus:outline-none";

function asOf(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

const TYPE_OPTIONS = [
  { value: "", label: "Any type" },
  { value: "single_family", label: "House" },
  { value: "condo", label: "Condo" },
  { value: "townhouse", label: "Townhome" },
  { value: "multi_family", label: "Multi" },
  { value: "land", label: "Land" },
] as const;

const BEDS_OPTIONS = [
  { value: "0", label: "Any beds" },
  { value: "2", label: "2+ beds" },
  { value: "3", label: "3+ beds" },
  { value: "4", label: "4+ beds" },
  { value: "5", label: "5+ beds" },
] as const;

const SORT_OPTIONS = [
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price ↑" },
  { value: "price_desc", label: "Price ↓" },
  { value: "ppsf_asc", label: "$/sqft ↑" },
  { value: "beds_desc", label: "Most beds" },
] as const;

/** Filter + sort the already-fetched (cached, FREE) listing array — no extra API calls. */
function applyFilters<T extends { type: string; beds: number; listPrice?: number | null; pricePerSqft: number }>(
  listings: T[],
  f: { type: string; minBeds: number; minPrice: number; maxPrice: number; sort: string },
): T[] {
  const out = listings.filter((p) => {
    if (f.type && p.type !== f.type) return false;
    if (f.minBeds > 0 && p.beds < f.minBeds) return false;
    const price = p.listPrice ?? 0;
    if (f.minPrice > 0 && price < f.minPrice) return false;
    if (f.maxPrice > 0 && price > f.maxPrice) return false;
    return true;
  });
  const price = (p: T) => p.listPrice ?? 0;
  switch (f.sort) {
    case "price_asc":
      out.sort((a, b) => price(a) - price(b));
      break;
    case "price_desc":
      out.sort((a, b) => price(b) - price(a));
      break;
    case "ppsf_asc":
      out.sort((a, b) => (a.pricePerSqft || Infinity) - (b.pricePerSqft || Infinity));
      break;
    case "beds_desc":
      out.sort((a, b) => b.beds - a.beds);
      break;
    // "newest" = provider's default order (already newest-first); no re-sort.
  }
  return out;
}

export default async function ListingsPage({
  searchParams,
}: {
  searchParams: Promise<{
    city?: string;
    state?: string;
    refresh?: string;
    type?: string;
    minBeds?: string;
    minPrice?: string;
    maxPrice?: string;
    sort?: string;
    category?: string;
  }>;
}) {
  const sp = await searchParams;
  const city = (sp.city ?? "").trim() || DEFAULT_METRO.city;
  const state = (sp.state ?? "").trim() || DEFAULT_METRO.state;
  const force = sp.refresh === "1";

  const filters = {
    type: (sp.type ?? "").trim(),
    minBeds: Number(sp.minBeds) || 0,
    minPrice: Number(sp.minPrice) || 0,
    maxPrice: Number(sp.maxPrice) || 0,
    sort: (sp.sort ?? "newest").trim(),
  };
  const rawCat = (sp.category ?? "").trim();
  const category: CategoryId | "" =
    rawCat && rawCat in CATEGORY_META ? (rawCat as CategoryId) : "";

  let result: LiveListingsResult | null = null;
  let capped: { used: number; cap: number } | null = null;
  let unavailable: "invalid" | "budget" | null = null;
  let feedError = false;
  try {
    result = await liveSaleListings(city, state, { force });
  } catch (e) {
    if (e instanceof RentCastCapError) capped = { used: e.used, cap: e.cap };
    else if (e instanceof MetroNotAvailableError) unavailable = e.reason;
    else feedError = true;
  }

  if (capped) return <RentCastCapNotice used={capped.used} cap={capped.cap} />;

  const usage = await getRentcastUsage();
  const allListings = result?.listings ?? [];
  const filtered = applyFilters(allListings, filters);
  const listings = category ? filtered.filter((p) => matchesCategory(p, category)) : filtered;
  const mlsNames = result?.mlsNames ?? [];
  const filtersActive =
    Boolean(filters.type) ||
    filters.minBeds > 0 ||
    filters.minPrice > 0 ||
    filters.maxPrice > 0 ||
    filters.sort !== "newest" ||
    Boolean(category);

  // Map pins from the REAL listings (every RentCast listing carries geo). Drop
  // any with null-island {0,0} coords so the map never centers on the ocean.
  // Zero extra API calls — this is the same array the grid renders.
  const geoListings = listings.filter(
    (p) => p.geo && (p.geo.lat !== 0 || p.geo.lng !== 0),
  );
  const mapCenter: GeoPoint =
    geoListings.length > 0
      ? {
          lat: geoListings.reduce((s, p) => s + p.geo.lat, 0) / geoListings.length,
          lng: geoListings.reduce((s, p) => s + p.geo.lng, 0) / geoListings.length,
        }
      : { lat: 30.2672, lng: -97.7431 }; // Austin default when no coords
  const mapPins = geoListings.map((p) => ({
    geo: p.geo,
    label: p.address.line1,
    price: p.listPrice ?? undefined,
  }));

  return (
    <div className="mx-auto w-full max-w-7xl px-5 pb-24 pt-32 sm:px-8 sm:pt-36">
      {/* Restores a returning visitor's last search on a bare visit (once/session). */}
      <PersistSearch />
      <Reveal>
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-teal-500/12 text-teal-300">
            <Radio className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h1 className="font-display text-3xl font-semibold text-paper sm:text-4xl">
              Live market
            </h1>
            <p className="mt-1 text-muted">
              Active for-sale listings · RentCast (licensed MLS aggregator data)
              {mlsNames.length > 0 ? ` · ${mlsNames.join(", ")}` : ""}
            </p>
          </div>
        </div>
      </Reveal>

      <Reveal delay={0.05}>
        <LiveDataBadge used={usage.used} cap={usage.cap} className="mt-6" />
        {result && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-faint">
            <span>
              As of {asOf(result.fetchedAt)}{" "}
              <span className="text-faint/80">(cached 24h — refreshes cost 1 API call)</span>
            </span>
            {result.stale && <Badge tone="warn">stale cache</Badge>}
          </div>
        )}
      </Reveal>

      <Reveal delay={0.08}>
        <form action="/listings" className="mt-8 space-y-3">
          {/* Primary — city/state + Search stay visible on every screen. */}
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted">City</span>
              <input
                type="text"
                name="city"
                defaultValue={city}
                placeholder="Austin"
                className={`${inputClass} w-full sm:w-56`}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted">State</span>
              <input
                type="text"
                name="state"
                defaultValue={state}
                placeholder="TX"
                maxLength={2}
                className={`${inputClass} w-20 uppercase`}
              />
            </label>
            <Button type="submit" variant="primary" size="md">
              <Search className="h-4 w-4" aria-hidden />
              Search
            </Button>
          </div>

          {/* Refine — collapses into a "Filters" toggle on phones (fields stay
              in the form, so the GET submit still carries them). */}
          <MobileFilterToggle
            activeCount={
              [
                Boolean(filters.type),
                filters.minBeds > 0,
                filters.minPrice > 0,
                filters.maxPrice > 0,
                filters.sort !== "newest",
              ].filter(Boolean).length
            }
          >
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted">Type</span>
              <select name="type" defaultValue={filters.type} className={`${inputClass} w-40`}>
                {TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value} className="bg-ink-900">
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted">Beds</span>
              <select name="minBeds" defaultValue={String(filters.minBeds)} className={`${inputClass} w-32`}>
                {BEDS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value} className="bg-ink-900">
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted">Min price</span>
              <input
                type="number"
                name="minPrice"
                defaultValue={filters.minPrice || ""}
                placeholder="0"
                min={0}
                step={25000}
                className={`${inputClass} w-32`}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted">Max price</span>
              <input
                type="number"
                name="maxPrice"
                defaultValue={filters.maxPrice || ""}
                placeholder="Any"
                min={0}
                step={25000}
                className={`${inputClass} w-32`}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted">Sort</span>
              <select name="sort" defaultValue={filters.sort} className={`${inputClass} w-36`}>
                {SORT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value} className="bg-ink-900">
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted">Category</span>
              <select name="category" defaultValue={category} className={`${inputClass} w-52`}>
                <option value="" className="bg-ink-900">Any category</option>
                <optgroup label="Available now" className="bg-ink-900">
                  {FREE_CATEGORY_IDS.map((id) => (
                    <option key={id} value={id} className="bg-ink-900">
                      {CATEGORY_META[id].label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Needs PropertyRadar" className="bg-ink-900">
                  {PREMIUM_CATEGORY_IDS.map((id) => (
                    <option key={id} value={id} className="bg-ink-900">
                      {CATEGORY_META[id].label}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
            <Button type="submit" variant="primary" size="md" className="lg:hidden">
              <Search className="h-4 w-4" aria-hidden />
              Apply filters
            </Button>
            {filtersActive && (
              <Link
                href={`/listings?city=${encodeURIComponent(city)}&state=${encodeURIComponent(state)}`}
                className="inline-flex h-11 items-center rounded-xl px-3 text-sm text-faint underline-offset-4 hover:text-paper hover:underline"
              >
                Clear filters
              </Link>
            )}
          </MobileFilterToggle>
        </form>
      </Reveal>

      <Reveal delay={0.1}>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <RefreshButton city={city} state={state} />
          <NotifyMatchesButton
            search={{
              city,
              state,
              ...(filters.maxPrice > 0 ? { maxPrice: filters.maxPrice } : {}),
              ...(filters.minBeds > 0 ? { minBeds: filters.minBeds } : {}),
            }}
          />
        </div>
      </Reveal>

      {/* Personalized quick-filters — top categories for the viewer's focus
          (buyer / investor / flipper), or a nudge to set one. Client component;
          hydration-safe (server snapshot = no focus → the "set focus" prompt). */}
      <Reveal delay={0.12}>
        <ForYouBar />
      </Reveal>

      {category && CATEGORY_META[category].premium && (
        <Card className="mt-6 p-5">
          <p className="text-sm leading-relaxed text-muted">
            <span className="font-medium text-paper">{CATEGORY_META[category].label}</span> is a
            distress category. It needs a foreclosure / court-records source (PropertyRadar, or
            ATTOM&apos;s foreclosure add-on) — not connected yet, so nothing is tagged. Add a{" "}
            <code className="rounded bg-white/10 px-1 text-xs">PROPERTYRADAR_API_KEY</code> to
            unlock pre-foreclosure, probate, tax-delinquent, auction &amp; vacant. The free
            categories (absentee owner, price cut, stale, new, fixer) work right now.
          </p>
        </Card>
      )}

      {unavailable && (
        <Card className="mt-10 p-10 text-center">
          <p className="text-muted">
            {unavailable === "invalid" ? (
              <>
                “{city}, {state}” doesn&apos;t look like a US city + 2-letter state, so no API
                call was spent. Try a metro like Austin, TX.
              </>
            ) : (
              <>
                Today&apos;s budget for fetching new metros live is used up — a guard that
                protects the monthly RentCast cap. Already-loaded metros still work (try Austin,
                TX), or come back tomorrow.
              </>
            )}
          </p>
        </Card>
      )}

      {feedError && (
        <Card className="mt-10 p-10 text-center">
          <p className="text-muted">
            The live listings feed is unreachable right now (network or upstream hiccup) and
            nothing is cached yet for {city}, {state}. Reload to retry — the rest of Lotline is
            unaffected.
          </p>
        </Card>
      )}

      {!feedError && !unavailable && listings.length === 0 && allListings.length > 0 && (
        <Card className="mt-10 p-10 text-center">
          <p className="text-muted">
            None of the {number(allListings.length)} active listings in {city}, {state} match those
            filters. Widen the price range, lower the bed count, or{" "}
            <Link
              href={`/listings?city=${encodeURIComponent(city)}&state=${encodeURIComponent(state)}`}
              className="text-teal-300 underline underline-offset-4"
            >
              clear filters
            </Link>
            .
          </p>
        </Card>
      )}

      {!feedError && !unavailable && allListings.length === 0 && (
        <Card className="mt-10 p-10 text-center">
          <p className="text-muted">
            No active listings returned for {city}, {state}. Try another metro — e.g. Austin, TX.
          </p>
        </Card>
      )}

      {!feedError && listings.length > 0 && (
        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_22rem] lg:items-start">
          <div>
            <div className="flex items-baseline gap-2 text-sm text-muted">
              <span className="tnum font-semibold text-paper">{number(listings.length)}</span>
              {listings.length === 1 ? "home" : "homes"}
              {filtersActive && allListings.length !== listings.length && (
                <span className="text-faint">of {number(allListings.length)} active</span>
              )}
            </div>

            <div className="mt-6 grid gap-6 sm:grid-cols-2">
              {listings.map((p, i) => (
            <Reveal key={p.id} delay={Math.min(i * 0.03, 0.3)}>
              {/* Save sits OUTSIDE the anchor — a <button> inside <a> is invalid
                  HTML and would navigate on click. The wrapper carries the hover
                  lift so the Save control moves with the card.
                  prefetch={false} is load-bearing: these ids are street addresses,
                  never in /property's generateStaticParams, so the default viewport
                  prefetch would on-demand render each card's page — up to 3 BILLED
                  RentCast calls per card with zero clicks. Click-through still works. */}
              <div className="group relative transition-all duration-300 hover:-translate-y-1">
                <div className="absolute right-3 top-3 z-10">
                  <SavePropertyButton
                    summary={{
                      id: p.id,
                      slug: p.slug,
                      address: p.address,
                      geo: p.geo,
                      type: p.type,
                      status: p.status,
                      estimatedValue: p.estimatedValue,
                      listPrice: p.listPrice,
                      beds: p.beds,
                      baths: p.baths,
                      sqft: p.sqft,
                      pricePerSqft: p.pricePerSqft,
                      neighborhood: p.neighborhood,
                      condition: p.condition,
                    }}
                  />
                </div>
                <Link
                  href={`/property/${encodeURIComponent(p.id)}`}
                  prefetch={false}
                  className="relative block overflow-hidden rounded-2xl glass transition-all duration-300 group-hover:border-[var(--line-strong)] group-hover:glow-teal"
                >
                <div className="relative">
                  {/* Real Street View photo of the actual address when Google has
                      imagery + budget; otherwise the honest art cover. Never a fake photo. */}
                  <StreetViewImage
                    address={`${p.address.line1}, ${p.address.city}, ${p.address.state} ${p.address.zip}`}
                    seed={p.slug}
                    alt={`${p.address.line1}, ${p.address.city}, ${p.address.state}`}
                    rounded="rounded-none"
                    className="aspect-[16/10] w-full"
                  />
                  <div className="absolute left-3 top-3 flex flex-wrap gap-2">
                    <Badge tone="gain">For Sale</Badge>
                    {p.mlsNumber && <Badge tone="azure">MLS #{p.mlsNumber}</Badge>}
                  </div>
                </div>
                <div className="p-5">
                  <div className="flex items-baseline justify-between gap-3">
                    <div className="font-display text-2xl font-semibold tnum text-paper">
                      {currency(p.listPrice ?? 0)}
                    </div>
                    <span className="text-xs text-faint">{propertyTypeLabel(p.type)}</span>
                  </div>
                  <div className="mt-1 truncate text-sm text-muted">
                    {p.address.line1} · {p.address.city}, {p.address.state} {p.address.zip}
                  </div>
                  <div className="mt-3 flex items-center gap-4 text-sm text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <BedDouble className="h-4 w-4 text-teal-300" aria-hidden />
                      {p.beds}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Bath className="h-4 w-4 text-teal-300" aria-hidden />
                      {p.baths}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Ruler className="h-4 w-4 text-teal-300" aria-hidden />
                      {number(p.sqft)} sqft
                    </span>
                  </div>
                  {typeof p.daysOnMarket === "number" && (
                    <div className="mt-2 text-xs text-faint">
                      {number(p.daysOnMarket)} days on market
                    </div>
                  )}
                  <PersonalizedBadges property={p} max={3} className="mt-3" />
                  {p.listingAgent && (
                    <div className="mt-3 border-t border-white/8 pt-3 text-xs text-faint">
                      Listed by {p.listingAgent.name}
                      {p.listingAgent.office ? ` · ${p.listingAgent.office}` : ""}
                    </div>
                  )}
                </div>
                </Link>
              </div>
            </Reveal>
              ))}
            </div>

            <p className="mt-8 text-xs text-faint">
              Opening a listing runs a full live workup — up to 3 RentCast lookups (details, value +
              comps, rent), all cached. Comps, AVM, and tax history are pulled on open.
            </p>
          </div>

          <aside className="lg:sticky lg:top-28">
            <div className="overflow-hidden rounded-2xl">
              <MapView
                center={mapCenter}
                pins={mapPins}
                seed={`listings-${city}-${state}-${listings.length}`}
                neighborhood={`${city}, ${state}`}
                height="h-[26rem] lg:h-[32rem]"
              />
            </div>
            <p className="mt-3 text-xs leading-relaxed text-faint">
              Stylized location graphic — pins mark the{" "}
              {number(geoListings.length)} mapped listing
              {geoListings.length === 1 ? "" : "s"} on the left. Add a Google Maps key to
              render live tiles.
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}
