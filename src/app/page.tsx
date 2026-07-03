import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getProvider } from "@/lib/providers";
import { ScrollProgress } from "@/components/motion/ScrollProgress";
import { Section } from "@/components/ui/Section";
import { PropertyCard } from "@/components/ui/PropertyCard";
import { liveSaleListings, DEFAULT_METRO } from "@/lib/providers/rentcast-listings";
import { RevealGroup, RevealItem } from "@/components/motion/Reveal";
import { Hero } from "@/components/sections/Hero";
import { StatsBand } from "@/components/sections/StatsBand";
import { PillarScrolly } from "@/components/sections/PillarScrolly";
import { HowItWorks } from "@/components/sections/HowItWorks";
import { CTA } from "@/components/sections/CTA";
import { Faq } from "@/components/sections/Faq";

export default async function Home() {
  const provider = getProvider();
  // Demo homes power ONLY the interactive feature showcase (PillarScrolly) — a
  // free, deterministic example, so the homepage never spends API budget on a
  // full workup per visitor.
  const demoProps = await provider.list();
  const sample = await provider.get(demoProps[2].id);

  // Featured grid = REAL active for-sale listings from the default metro. Cache-
  // first (24h), so the homepage costs ~1 RentCast call/day, not one per visitor.
  // Falls back to the demo homes if the feed is unavailable or the cap is hit.
  let featured = demoProps.slice(0, 6);
  let featuredLive = false;
  try {
    const live = await liveSaleListings(DEFAULT_METRO.city, DEFAULT_METRO.state);
    if (live.listings.length > 0) {
      featured = live.listings.slice(0, 6);
      featuredLive = true;
    }
  } catch {
    // keep the demo fallback — homepage must never fail on a listings hiccup
  }

  return (
    <>
      <ScrollProgress />

      <Hero />

      <StatsBand />

      {sample && <PillarScrolly property={sample} />}

      <HowItWorks />

      {/* Featured — real active listings (cached) when available, else demo */}
      <Section
        id="featured"
        eyebrow={featuredLive ? "Live market" : "Sample properties"}
        title={featuredLive ? "On the market right now." : "Explore the demo dataset."}
        intro={
          featuredLive
            ? `Active for-sale listings in ${DEFAULT_METRO.city}, ${DEFAULT_METRO.state} via RentCast — open any card for comps, tax, and a full workup, or search any metro on the live market.`
            : "Deterministic sample homes — every one fully analyzed across all five pillars. Open any card to dive in."
        }
      >
        <RevealGroup className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {featured.map((p) => (
            <RevealItem key={p.id}>
              {/* prefetch={false} on REAL listings: their /property page bills
                  RentCast, so viewport prefetch would spend with zero clicks. */}
              <PropertyCard property={p} prefetch={!featuredLive} />
            </RevealItem>
          ))}
        </RevealGroup>
        <div className="mt-10 flex justify-center">
          <Link
            href="/listings"
            className="inline-flex min-h-[44px] items-center gap-1.5 px-4 text-base font-medium text-teal-300 transition-colors hover:text-teal-400 focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {featuredLive ? "Browse the live market" : "Browse all sample properties"}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </Section>

      <Faq />

      <CTA />
    </>
  );
}
