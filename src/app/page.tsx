import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getProvider } from "@/lib/providers";
import { ScrollProgress } from "@/components/motion/ScrollProgress";
import { Section } from "@/components/ui/Section";
import { PropertyCard } from "@/components/ui/PropertyCard";
import { DemoBanner } from "@/components/ui/DemoBadge";
import { RevealGroup, RevealItem } from "@/components/motion/Reveal";
import { Hero } from "@/components/sections/Hero";
import { StatsBand } from "@/components/sections/StatsBand";
import { PillarScrolly } from "@/components/sections/PillarScrolly";
import { HowItWorks } from "@/components/sections/HowItWorks";
import { CTA } from "@/components/sections/CTA";
import { Faq } from "@/components/sections/Faq";

export default async function Home() {
  const provider = getProvider();
  const props = await provider.list();
  const featured = props.slice(0, 6);
  // A full sample property (with comps, tax history, etc.) drives the live previews.
  const sample = await provider.get(props[2].id);

  return (
    <>
      <ScrollProgress />

      <Hero />

      {/* Honesty banner directly under the hero */}
      <div className="mx-auto -mt-2 w-full max-w-7xl px-5 sm:px-8">
        <DemoBanner />
      </div>

      <StatsBand />

      {sample && <PillarScrolly property={sample} />}

      <HowItWorks />

      {/* Featured sample properties */}
      <Section
        id="featured"
        eyebrow="Sample properties"
        title="Explore the demo dataset."
        intro="Eighteen deterministic sample homes across six metros — every one fully analyzed across all five pillars. Open any card to dive in."
      >
        <RevealGroup className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {featured.map((p) => (
            <RevealItem key={p.id}>
              <PropertyCard property={p} />
            </RevealItem>
          ))}
        </RevealGroup>
        <div className="mt-10 flex justify-center">
          <Link
            href="/search"
            className="inline-flex min-h-[44px] items-center gap-1.5 px-4 text-base font-medium text-teal-300 transition-colors hover:text-teal-400 focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Browse all sample properties
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </Section>

      <Faq />

      <CTA />
    </>
  );
}
