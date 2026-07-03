import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { listSubmissions } from "@/lib/data/submissions";
import { Reveal } from "@/components/motion/Reveal";
import { ReviewQueue } from "@/components/portal/ReviewQueue";

/**
 * Moderation queue for agent-direct submissions (internal/brokerage surface —
 * DATA_STRATEGY.md §9b profile). Approve → the listing joins the property
 * spine as source: "agent_direct". Optionally lock this down with
 * PORTAL_REVIEW_KEY (see /api/portal/review).
 */

export const metadata: Metadata = {
  title: "Portal review",
  description: "Moderate agent-direct listing submissions.",
};

export const dynamic = "force-dynamic";

export default async function PortalReviewPage() {
  const submissions = await listSubmissions();

  return (
    <div className="mx-auto w-full max-w-4xl px-5 pb-24 pt-32 sm:px-8 sm:pt-36">
      <Reveal>
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-teal-500/12 text-teal-300">
            <ShieldCheck className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h1 className="font-display text-3xl font-semibold text-paper sm:text-4xl">
              Submission review
            </h1>
            <p className="mt-1 text-muted">
              Approve to merge into the property spine as first-party agent-direct data.
            </p>
          </div>
        </div>
      </Reveal>
      <div className="mt-8">
        <ReviewQueue initial={submissions} />
      </div>
    </div>
  );
}
