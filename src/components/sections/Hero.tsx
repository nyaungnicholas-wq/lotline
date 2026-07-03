"use client";

import { useState, useId } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  TrendingUp,
  Landmark,
  Home,
  Hammer,
  ShieldCheck,
  MapPin,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Magnetic } from "@/components/motion/Magnetic";
import { Parallax } from "@/components/motion/Parallax";
import { Reveal } from "@/components/motion/Reveal";
import { DemoBadge } from "@/components/ui/DemoBadge";
import { cn } from "@/lib/cn";

const PILLARS = [
  { icon: TrendingUp, label: "Comps" },
  { icon: Landmark, label: "Property tax" },
  { icon: Home, label: "Full details" },
  { icon: ShieldCheck, label: "Investment math" },
  { icon: Hammer, label: "Remodel estimate" },
];

const TRUST = [
  "Architectural-grade comps",
  "Tax history & projections",
  "Cap rate · cash-on-cash",
  "Line-item remodel budgets",
];

/** A floating glass stat chip with parallax. */
function FloatChip({
  className,
  value,
  label,
  amount,
}: {
  className?: string;
  value: string;
  label: string;
  amount: number;
}) {
  return (
    <Parallax amount={amount} className={cn("pointer-events-none absolute hidden lg:block", className)}>
      <div
        className="glass-strong rounded-2xl px-4 py-3 shadow-[0_24px_70px_-30px_rgba(14,165,233,0.5)]"
        aria-hidden
      >
        <div className="font-display text-xl font-semibold tnum text-paper">{value}</div>
        <div className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-faint">
          {label}
          <span className="rounded bg-warn/15 px-1 py-px text-[9px] font-semibold tracking-normal text-warn">
            demo
          </span>
        </div>
      </div>
    </Parallax>
  );
}

export function Hero() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const inputId = useId();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) {
      router.push("/listings");
      return;
    }
    // The real market is metro-scoped. Parse a trailing 2-letter state
    // ("Austin, TX" / "Austin TX") so we can land straight on that metro;
    // otherwise pass the text as the city and let /listings prompt for a
    // state. Never sends a real query to the demo dataset, and — because
    // /listings validates before spending — never bills on a typo.
    const m = q.match(/^(.*?)[,\s]+([A-Za-z]{2})$/);
    if (m) {
      const city = m[1].trim();
      const state = m[2].toUpperCase();
      router.push(`/listings?city=${encodeURIComponent(city)}&state=${state}`);
    } else {
      router.push(`/listings?city=${encodeURIComponent(q)}`);
    }
  }

  return (
    <section className="relative isolate overflow-hidden bg-aurora">
      <div className="absolute inset-0 bg-grid" aria-hidden />
      {/* floating data chips */}
      <FloatChip
        className="left-[4%] top-[24%]"
        value="$1.24M"
        label="Reconciled value"
        amount={70}
      />
      <FloatChip
        className="right-[5%] top-[20%]"
        value="6.8% cap"
        label="Investment math"
        amount={-90}
      />
      <FloatChip
        className="left-[7%] bottom-[14%]"
        value="$248/sqft"
        label="Comp median"
        amount={-60}
      />
      <FloatChip
        className="right-[6%] bottom-[16%]"
        value="$84K ARV"
        label="Remodel uplift"
        amount={100}
      />

      <div className="mx-auto flex min-h-[92vh] w-full max-w-7xl flex-col items-center justify-center px-5 py-28 text-center sm:px-8">
        <Reveal direction="none">
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-teal-500/25 bg-teal-500/10 px-4 py-1.5 text-sm font-medium text-teal-300">
            <ShieldCheck className="h-4 w-4" aria-hidden />
            Property intelligence for real estate agents
          </div>
        </Reveal>

        <Reveal direction="up" delay={0.05}>
          <h1 className="mx-auto max-w-4xl text-balance text-5xl font-semibold leading-[1.02] sm:text-7xl">
            <span className="text-gradient">Know every property</span>
            <br />
            before you knock.
          </h1>
        </Reveal>

        <Reveal direction="up" delay={0.12}>
          <p className="mx-auto mt-6 max-w-2xl text-balance text-lg leading-relaxed text-muted sm:text-xl">
            Comps, property tax, full details, investment math, and a damage &amp;
            remodel estimate — for any home, in one cinematic workspace.
          </p>
        </Reveal>

        {/* Search bar */}
        <Reveal direction="up" delay={0.2} className="w-full">
          <form
            onSubmit={submit}
            className="mx-auto mt-10 flex w-full max-w-2xl flex-col gap-3 sm:flex-row"
            role="search"
            aria-label="Search the live market by city"
          >
            <label htmlFor={inputId} className="sr-only">
              City and state — e.g. Austin, TX
            </label>
            <div className="glass-strong flex flex-1 items-center gap-3 rounded-full px-5 py-1 focus-within:border-teal-400/60">
              <MapPin className="h-5 w-5 shrink-0 text-teal-300" aria-hidden />
              <input
                id={inputId}
                type="search"
                inputMode="search"
                autoComplete="off"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search a city — e.g. Austin, TX"
                className="min-h-[44px] w-full bg-transparent py-2 text-base text-paper placeholder:text-faint focus:outline-none"
              />
            </div>
            <Magnetic strength={0.3}>
              <Button type="submit" size="lg" className="w-full sm:w-auto">
                <Search className="h-5 w-5" aria-hidden />
                Analyze
              </Button>
            </Magnetic>
          </form>
        </Reveal>

        {/* pillar row */}
        <Reveal direction="up" delay={0.28}>
          <ul className="mt-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
            {PILLARS.map((p) => (
              <li
                key={p.label}
                className="inline-flex items-center gap-2 text-sm font-medium text-muted"
              >
                <p.icon className="h-4 w-4 text-teal-300" aria-hidden />
                {p.label}
              </li>
            ))}
          </ul>
        </Reveal>

        <Reveal direction="up" delay={0.34}>
          <div className="mt-10 flex flex-col items-center gap-4">
            <Magnetic strength={0.25}>
              <Button href="/search" size="lg">
                Explore sample properties
                <ArrowRight className="h-5 w-5" aria-hidden />
              </Button>
            </Magnetic>
            <DemoBadge />
          </div>
        </Reveal>

        {/* trust row */}
        <Reveal direction="up" delay={0.42}>
          <div className="mt-12 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs uppercase tracking-[0.18em] text-faint">
            {TRUST.map((t, i) => (
              <span key={t} className="inline-flex items-center gap-3">
                {i > 0 && <span aria-hidden className="text-ink-600">/</span>}
                {t}
              </span>
            ))}
          </div>
        </Reveal>
      </div>

      {/* fade to page */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-b from-transparent to-ink-950"
      />
    </section>
  );
}
