import {
  MapPin,
  DatabaseZap,
  Sparkles,
  FileCheck2,
  Building2,
  Radar,
  Network,
  Receipt,
  type LucideIcon,
} from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Reveal, RevealGroup, RevealItem } from "@/components/motion/Reveal";
import { DemoBanner } from "@/components/ui/DemoBadge";
import { Badge } from "@/components/ui/Badge";

interface Step {
  num: string;
  icon: LucideIcon;
  title: string;
  body: string;
}

const STEPS: Step[] = [
  {
    num: "01",
    icon: MapPin,
    title: "Search an address",
    body: "Type any address, city, or ZIP. Google Places autocomplete resolves it to a precise parcel (a deterministic mock stands in until a key is added).",
  },
  {
    num: "02",
    icon: DatabaseZap,
    title: "Pull the records",
    body: "Lotline fans out to MLS, PropertyRadar, ATTOM, and RentCast through swappable adapters — comps, assessments, specs, and rent in one pass.",
  },
  {
    num: "03",
    icon: Sparkles,
    title: "Crunch the analysis",
    body: "Comps are adjusted and reconciled, taxes projected, the mortgage and returns modeled, and a remodel scope costed — instantly and deterministically.",
  },
  {
    num: "04",
    icon: FileCheck2,
    title: "Decide & share",
    body: "Read it in a cinematic workspace, tweak the investment and remodel assumptions live, then export a print-ready CMA to share with a client.",
  },
];

interface SourceChip {
  icon: LucideIcon;
  name: string;
  role: string;
}

const SOURCES: SourceChip[] = [
  { icon: Building2, name: "MLS", role: "Listings & comps" },
  { icon: Radar, name: "PropertyRadar", role: "Owner & equity" },
  { icon: Network, name: "ATTOM", role: "Tax & assessor" },
  { icon: Receipt, name: "RentCast", role: "Rent estimates" },
  { icon: MapPin, name: "Google Places", role: "Address search" },
];

export function HowItWorks() {
  return (
    <Section
      id="how"
      eyebrow="How it works"
      title="A clean pipeline from address to answer."
      intro="One search fans out to the records that matter, then Lotline does the math. Every source is wired as a swappable adapter behind a single provider seam."
    >
      {/* Source chips */}
      <Reveal>
        <div className="mb-12">
          <div className="mb-4 flex items-center gap-3">
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-faint">
              Data sources
            </span>
            <Badge tone="warn">Running on demo data until keys are added</Badge>
          </div>
          <ul className="flex flex-wrap gap-3">
            {SOURCES.map((s) => (
              <li
                key={s.name}
                className="glass inline-flex items-center gap-3 rounded-xl px-4 py-3"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-azure-500/12 text-azure-300">
                  <s.icon className="h-5 w-5" aria-hidden />
                </span>
                <span>
                  <span className="block text-sm font-medium text-paper">{s.name}</span>
                  <span className="block text-xs text-faint">{s.role}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </Reveal>

      {/* Stepper */}
      <RevealGroup className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
        {STEPS.map((step, i) => (
          <RevealItem key={step.num}>
            <div className="group relative h-full overflow-hidden rounded-2xl glass p-6 transition-all duration-300 hover:border-[var(--line-strong)] hover:bg-ink-700/30">
              <div className="flex items-center justify-between">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-teal-500/12 text-teal-300 ring-1 ring-teal-500/20">
                  <step.icon className="h-5 w-5" aria-hidden />
                </span>
                <span className="font-display text-3xl font-semibold tnum text-ink-600 transition-colors group-hover:text-teal-400/40">
                  {step.num}
                </span>
              </div>
              <h3 className="mt-5 text-xl font-semibold text-paper">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{step.body}</p>
              {i < STEPS.length - 1 && (
                <span
                  aria-hidden
                  className="pointer-events-none absolute -right-px top-1/2 hidden h-px w-6 -translate-y-1/2 bg-gradient-to-r from-teal-400/40 to-transparent xl:block"
                />
              )}
            </div>
          </RevealItem>
        ))}
      </RevealGroup>

      <Reveal delay={0.1}>
        <DemoBanner className="mt-12" />
      </Reveal>
    </Section>
  );
}
