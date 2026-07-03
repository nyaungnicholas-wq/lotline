"use client";

import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Magnetic } from "@/components/motion/Magnetic";
import { Reveal } from "@/components/motion/Reveal";
import { DemoBadge } from "@/components/ui/DemoBadge";

export function CTA() {
  return (
    <section className="relative py-20 sm:py-28">
      <div className="mx-auto w-full max-w-5xl px-5 sm:px-8">
        <Reveal direction="none">
          <div className="ring-conic relative overflow-hidden rounded-3xl glass-strong px-6 py-16 text-center shadow-[0_40px_120px_-50px_rgba(20,184,166,0.6)] sm:px-12 sm:py-20">
            <div className="absolute inset-0 bg-aurora opacity-80" aria-hidden />
            <div className="relative">
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-teal-500/25 bg-teal-500/10 px-4 py-1.5 text-sm font-medium text-teal-300">
                <Sparkles className="h-4 w-4" aria-hidden />
                Walk in knowing more than the listing agent
              </div>
              <h2 className="mx-auto max-w-2xl text-balance text-4xl font-semibold leading-tight sm:text-5xl">
                <span className="text-gradient">Analyze your next property</span> in seconds.
              </h2>
              <p className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-muted">
                Comps, taxes, full details, investment math, and a remodel budget — all
                in one cinematic workspace. Search the live market, or try the free demo.
              </p>

              <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
                <Magnetic strength={0.3}>
                  <Button href="/listings" size="lg">
                    Search the live market
                    <ArrowRight className="h-5 w-5" aria-hidden />
                  </Button>
                </Magnetic>
                <Link
                  href="/dashboard"
                  className="inline-flex min-h-[44px] items-center gap-1.5 px-4 text-base font-medium text-muted transition-colors hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  Open the agent dashboard
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
              </div>

              <div className="mt-8 flex justify-center">
                <DemoBadge />
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
