import type { Metadata } from "next";
import Link from "next/link";
import { Antenna, BedDouble, Bath, Ruler, TriangleAlert } from "lucide-react";
import { mlsList, isMlsDemoFeed, MLS_SOURCE_LABEL } from "@/lib/providers/simplyrets";
import { repliersConfigured, repliersList, REPLIERS_DEFAULT, REPLIERS_LABEL } from "@/lib/providers/repliers";
import type { Property } from "@/lib/types";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Reveal } from "@/components/motion/Reveal";
import { currency, number, propertyTypeLabel, statusLabel } from "@/lib/format";

/**
 * The MLS feed (DATA_STRATEGY.md §1 / §9b step 1): live listings from the
 * SimplyRETS RESO-shaped API. With the built-in demo credentials this serves
 * SimplyRETS's TEST dataset over a real integration — swap in brokerage
 * credentials and the same page serves the licensed feed. Every card opens the
 * full Lotline workspace (comps, taxes, investment, Inspector) on that listing.
 */

export const metadata: Metadata = {
  title: "MLS feed",
  description: "Active MLS listings via the RESO Web API adapter (SimplyRETS).",
};

export const dynamic = "force-dynamic";

const STATUS_TONE = {
  for_sale: "gain",
  pending: "warn",
  off_market: "neutral",
  sold: "azure",
} as const;

export default async function MlsPage() {
  // Prefer the Repliers feed when its key is present (real listings + photos,
  // ~10 states); otherwise fall back to the SimplyRETS demo integration.
  const useRepliers = repliersConfigured();
  let listings: Property[] = [];
  let feedError = false;
  try {
    listings = useRepliers
      ? await repliersList(REPLIERS_DEFAULT.city, REPLIERS_DEFAULT.state)
      : await mlsList();
  } catch {
    feedError = true;
  }
  const demoFeed = useRepliers ? true : isMlsDemoFeed(); // sandbox in both cases
  const feedLabel = useRepliers ? REPLIERS_LABEL() : MLS_SOURCE_LABEL();

  return (
    <div className="mx-auto w-full max-w-7xl px-5 pb-24 pt-32 sm:px-8 sm:pt-36">
      <Reveal>
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-azure-500/12 text-azure-300">
            <Antenna className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h1 className="font-display text-3xl font-semibold text-paper sm:text-4xl">MLS feed</h1>
            <p className="mt-1 text-muted">
              Live listings · {feedLabel}
            </p>
          </div>
        </div>
      </Reveal>

      {demoFeed && (
        <Reveal delay={0.05}>
          <div className="mt-6 flex items-start gap-3 rounded-xl border border-warn/40 bg-warn/[0.10] px-4 py-3 text-sm text-warn" role="note">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <p className="leading-relaxed">
              <span className="font-semibold uppercase tracking-wide">
                Sample listings — these are fictional {useRepliers ? "Repliers" : "SimplyRETS"}{" "}
                sandbox records, NOT real homes for sale.
              </span>{" "}
              This is a REAL API integration serving the{" "}
              {useRepliers ? "Repliers" : "SimplyRETS"} sample dataset (fictional listings, real
              stock photos) — the exact pipeline a licensed feed uses. Upgrade to a production{" "}
              {useRepliers ? "Repliers" : "MLS"} key in{" "}
              <code className="font-mono text-xs">.env.local</code> and this page serves your live
              MLS with no code changes.
            </p>
          </div>
        </Reveal>
      )}

      {feedError && (
        <Card className="mt-10 p-10 text-center">
          <p className="text-muted">
            Couldn&apos;t reach the MLS feed just now (network or upstream hiccup). Reload to retry —
            the rest of Lotline is unaffected.
          </p>
        </Card>
      )}

      {!feedError && (
        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {listings.map((p, i) => (
            <Reveal key={p.id} delay={Math.min(i * 0.03, 0.3)}>
              <Link
                href={`/property/${p.id}`}
                className="group relative block overflow-hidden rounded-2xl glass transition-all duration-300 hover:-translate-y-1 hover:border-[var(--line-strong)] hover:glow-teal"
              >
                <div className="relative">
                  {p.photos?.[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element -- feed CDN photos; domains vary per MLS
                    <img
                      src={p.photos[0]}
                      alt={`Listing photo of ${p.address.line1}`}
                      className="aspect-[16/10] w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                      loading={i < 6 ? "eager" : "lazy"}
                    />
                  ) : (
                    <div className="grid aspect-[16/10] w-full place-items-center bg-white/[0.03] text-faint">
                      No photo
                    </div>
                  )}
                  <div className="absolute left-3 top-3 flex gap-2">
                    <Badge tone={STATUS_TONE[p.status]}>{statusLabel(p.status)}</Badge>
                    <Badge tone="azure">MLS #{p.mlsNumber}</Badge>
                  </div>
                </div>
                <div className="p-5">
                  <div className="flex items-baseline justify-between gap-3">
                    <div className="font-display text-2xl font-semibold tnum text-paper">
                      {currency(p.listPrice ?? p.estimatedValue)}
                    </div>
                    <span className="text-xs text-faint">{propertyTypeLabel(p.type)}</span>
                  </div>
                  <div className="mt-1 truncate text-sm text-muted">
                    {p.address.line1} · {p.address.city}, {p.address.state}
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
                  {p.listingAgent && (
                    <div className="mt-3 border-t border-white/8 pt-3 text-xs text-faint">
                      Listed by {p.listingAgent.name}
                      {p.listingAgent.office ? ` · ${p.listingAgent.office}` : ""}
                    </div>
                  )}
                </div>
              </Link>
            </Reveal>
          ))}
        </div>
      )}

      {!feedError && listings.length === 0 && (
        <Card className="mt-10 p-10 text-center">
          <p className="text-muted">No active listings returned by the feed.</p>
        </Card>
      )}
    </div>
  );
}
