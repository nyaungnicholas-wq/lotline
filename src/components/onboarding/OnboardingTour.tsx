"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Search, LayoutGrid, ScanSearch, ShieldCheck, X, ArrowRight } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * First-visit onboarding tour. A dismissible welcome modal shown once per
 * device (localStorage key `lotline:onboarded`). Orients a new agent to the
 * four things that make Lotline click: search or ask the Concierge, open a
 * property for the deep dashboards, the Inspector/Counsel specialists, and the
 * honest "this is a demo, everything is source-labeled" framing.
 *
 * Hydration-safe: renders null on the server and on the first client render,
 * then reveals only if the visitor has not been onboarded. Every browser API
 * is guarded.
 */

const STORAGE_KEY = "lotline:onboarded";

interface Slide {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  body: string;
}

const SLIDES: Slide[] = [
  {
    icon: Search,
    title: "Find any home",
    body: "Search real houses by address or city — or just ask the AI Concierge (bottom-right) to find them for you in plain English.",
  },
  {
    icon: LayoutGrid,
    title: "Open a property, go deep",
    body: "Every listing opens into comps, property tax, investment math, and a Lotline Score — the full underwriting picture on one screen.",
  },
  {
    icon: ScanSearch,
    title: "Specialists on call",
    body: "The Inspector reads listing photos for condition and remodel cost. Counsel reads documents and disclosures. Both hand back plain-English findings.",
  },
  {
    icon: ShieldCheck,
    title: "Demo, and honest about it",
    body: "This is a beta running on demo and public data. Every data surface is labeled by its source — Lotline never invents numbers.",
  },
];

export function OnboardingTour() {
  // Start hidden on server + first paint to stay hydration-safe.
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const headingId = useId();
  const bodyId = useId();

  // After mount, decide whether this device has seen the tour. The reveal is
  // deferred to a timeout tick so it lands as a post-commit update — the first
  // client render still matches SSR (no hydration mismatch, no state-in-effect
  // cascade). A timer (not requestAnimationFrame) is used so it fires even when
  // the document is not visible/painting.
  useEffect(() => {
    if (typeof window === "undefined") return;

    let seen = true;
    try {
      seen = window.localStorage.getItem(STORAGE_KEY) != null;
    } catch {
      // storage blocked (private mode / disabled) — skip the tour, don't crash.
      return;
    }
    if (seen) return;

    const t = window.setTimeout(() => setOpen(true), 0);
    return () => window.clearTimeout(t);
  }, []);

  const dismiss = useCallback(() => {
    setOpen(false);
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // best-effort — if we can't persist, worst case is it shows again.
    }
  }, []);

  // Esc closes; move focus to the modal on open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        dismiss();
      }
    };
    window.addEventListener("keydown", onKey);
    // Focus the close button so keyboard users land inside the dialog.
    const t = window.setTimeout(() => closeBtnRef.current?.focus(), 0);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(t);
    };
  }, [open, dismiss]);

  if (!open) return null;

  const slide = SLIDES[index];
  const isLast = index === SLIDES.length - 1;
  const Icon = slide.icon;

  const next = () => {
    if (isLast) dismiss();
    else setIndex((i) => Math.min(i + 1, SLIDES.length - 1));
  };

  return (
    <div
      className="no-print fixed inset-0 z-[80] flex items-center justify-center p-4"
      // Backdrop click dismisses.
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
    >
      {/* Scrim */}
      <div className="absolute inset-0 bg-ink-950/80 backdrop-blur-sm" aria-hidden="true" />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        aria-describedby={bodyId}
        className="glass-strong glow-teal relative w-full max-w-md overflow-hidden rounded-2xl border border-white/10 shadow-2xl"
      >
        {/* Accent hairline */}
        <div className="h-px w-full bg-gradient-to-r from-transparent via-teal-400/60 to-transparent" />

        <button
          ref={closeBtnRef}
          type="button"
          onClick={dismiss}
          aria-label="Close welcome"
          className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-lg text-faint transition-colors hover:bg-white/5 hover:text-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400/70"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="px-6 pb-6 pt-8">
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-teal-300/90">
            Welcome to Lotline
          </div>

          <div className="mt-5 grid h-12 w-12 place-items-center rounded-xl border border-teal-400/25 bg-teal-400/10 text-teal-300">
            <Icon className="h-6 w-6" />
          </div>

          <h2 id={headingId} className="mt-4 font-display text-2xl leading-tight text-paper">
            {slide.title}
          </h2>
          <p id={bodyId} className="mt-2 text-sm leading-relaxed text-muted">
            {slide.body}
          </p>

          {/* Progress dots */}
          <div className="mt-6 flex items-center gap-1.5" aria-hidden="true">
            {SLIDES.map((s, i) => (
              <span
                key={s.title}
                className={cn(
                  "h-1.5 rounded-full transition-all",
                  i === index ? "w-6 bg-teal-400" : "w-1.5 bg-white/15",
                )}
              />
            ))}
          </div>

          <div className="mt-6 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={dismiss}
              className="rounded-xl px-3 py-2 text-xs font-medium text-faint transition-colors hover:text-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400/70"
            >
              Skip
            </button>

            <button
              type="button"
              onClick={next}
              className="inline-flex items-center gap-1.5 rounded-xl border border-teal-400/30 bg-teal-400/15 px-4 py-2 text-sm font-semibold text-teal-100 transition-colors hover:bg-teal-400/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400/70"
            >
              {isLast ? "Get started" : "Next"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
