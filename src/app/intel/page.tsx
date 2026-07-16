import type { Metadata } from "next";
import { Reveal } from "@/components/motion/Reveal";
import { IntelDashboard } from "@/components/intel/IntelDashboard";

export const metadata: Metadata = {
  title: "Live ingestion intel",
  description:
    "The autonomous public-records ingestion engine, live: per-source adaptive polling with Last Checked / Last Updated, the latest county records as they publish, and explainable distress scores.",
};

export default function IntelPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-24 pt-32 sm:px-8 sm:pt-36">
      <Reveal>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-teal-300">
          Ingestion engine
        </p>
        <h1 className="mt-2 font-display text-4xl tracking-tight text-paper sm:text-5xl">
          Public records, as they publish
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted">
          A continuous engine polls official county open-data endpoints — no keys, no
          scraping, no fabricated fields — normalizes each record, links it to a
          property, and scores distress with reasons you can read. Every record keeps
          its source, retrieval time, and extraction confidence.
        </p>
      </Reveal>
      <div className="mt-10">
        <IntelDashboard />
      </div>
    </div>
  );
}
