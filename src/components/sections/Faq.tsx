"use client";

import { useId, useState } from "react";
import { Plus, Minus } from "lucide-react";
import { Section } from "@/components/ui/Section";
import { RevealGroup, RevealItem } from "@/components/motion/Reveal";
import { cn } from "@/lib/cn";

interface QA {
  q: string;
  a: string;
}

const FAQS: QA[] = [
  {
    q: "Where does Lotline's data come from?",
    a: "In production, Lotline pulls from MLS, PropertyRadar, ATTOM, and RentCast for comps, ownership, assessor records, and rent estimates, with Google Places for address search. Each source is wired as a swappable adapter behind a single provider, so you can run one source or all of them.",
  },
  {
    q: "Is the data on this site real?",
    a: "Yes — Lotline runs live. The market search pulls active for-sale listings from RentCast; property pages add county assessor records, FEMA flood zones, and U.S. Census data; and photos come from Google Street View. Values and scores are automated estimates — not appraisals. The separate MLS feed is a clearly-labelled sample, and the guided walk-through uses one example home.",
  },
  {
    q: "How accurate are the estimates?",
    a: "The valuation, tax, investment, and remodel models use transparent, industry-standard formulas — similarity-weighted comp reconciliation, amortized mortgage math, cap rate and cash-on-cash, and national renovation cost bands scaled by region. On live data they produce a defensible starting point; they are planning tools, not appraisals or contractor bids.",
  },
  {
    q: "Can I connect my own MLS or data sources?",
    a: "Yes. Lotline already runs live on RentCast plus public records; to add or swap a source — a production MLS, ATTOM ownership, PropertyRadar — set its API key and the DATA_PROVIDER variable. Every page reads through one provider seam, so there's no code rewrite. The README documents each variable.",
  },
  {
    q: "Who is Lotline built for?",
    a: "Real estate agents preparing a CMA or a listing pitch, plus investors and developers sizing up a flip or a rental. If you need to answer “what is it worth, what does it cost to own, and what would it cost to fix” for any property, Lotline is the workspace.",
  },
  {
    q: "What would it cost to use?",
    a: "Pricing isn't set yet. Lotline is built for a usage-based model keyed to lookups and connected data sources, so a solo agent and a brokerage can each pay for what they pull.",
  },
];

function FaqItem({ qa }: { qa: QA }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className="glass overflow-hidden rounded-2xl transition-colors hover:border-[var(--line-strong)]">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-[44px] w-full items-center justify-between gap-4 px-5 py-5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 sm:px-6"
        >
          <span className="text-base font-medium text-paper sm:text-lg">{qa.q}</span>
          <span
            className={cn(
              "grid h-8 w-8 shrink-0 place-items-center rounded-full border border-white/12 text-teal-300 transition-colors",
              open && "bg-teal-500/12",
            )}
            aria-hidden
          >
            {open ? <Minus className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          </span>
        </button>
      </h3>
      <div
        id={panelId}
        className={cn(
          "grid transition-all duration-300 ease-out",
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="overflow-hidden">
          <p className="px-5 pb-6 text-[0.95rem] leading-relaxed text-muted sm:px-6">{qa.a}</p>
        </div>
      </div>
    </div>
  );
}

export function Faq() {
  return (
    <Section
      id="faq"
      eyebrow="FAQ"
      title="Honest answers, up front."
      intro="What Lotline does, where the live data comes from, and how to connect your own sources."
    >
      <RevealGroup className="mx-auto grid max-w-3xl gap-3">
        {FAQS.map((qa) => (
          <RevealItem key={qa.q}>
            <FaqItem qa={qa} />
          </RevealItem>
        ))}
      </RevealGroup>
    </Section>
  );
}
