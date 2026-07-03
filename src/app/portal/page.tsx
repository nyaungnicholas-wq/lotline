import type { Metadata } from "next";
import { UserRoundCheck } from "lucide-react";
import { Reveal } from "@/components/motion/Reveal";
import { SubmitListingForm } from "@/components/portal/SubmitListingForm";

/**
 * Agent Portal (DATA_STRATEGY.md §2 — the moat): verified agents, brokerages,
 * and FSBO sellers submit listings DIRECTLY into Lotline. First-party data —
 * no MLS license needed — moderated in /portal/review, then merged into the
 * property spine as source: "agent_direct".
 */

export const metadata: Metadata = {
  title: "Agent portal",
  description: "Submit a listing directly to Lotline — off-market, coming-soon, or FSBO.",
};

export default function PortalPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-5 pb-24 pt-32 sm:px-8 sm:pt-36">
      <Reveal>
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gold/12 text-gold">
            <UserRoundCheck className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h1 className="font-display text-3xl font-semibold text-paper sm:text-4xl">
              Agent portal
            </h1>
            <p className="mt-1 text-muted">
              Submit a listing directly — off-market, coming-soon, or FSBO. First-party inventory
              the big portals don&apos;t have.
            </p>
          </div>
        </div>
      </Reveal>
      <Reveal delay={0.05}>
        <div className="mt-8">
          <SubmitListingForm />
        </div>
      </Reveal>
    </div>
  );
}
