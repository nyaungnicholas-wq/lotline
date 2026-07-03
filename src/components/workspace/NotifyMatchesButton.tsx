"use client";

import { BellPlus, BellRing } from "lucide-react";
import type { SavedSearch } from "@/lib/workspace";
import { addSavedSearch, useHasSavedSearch } from "@/lib/workspace";
import { cn } from "@/lib/cn";

/**
 * "Notify me of new matches" — saves the current metro + filters as a watched
 * search. Sentinel already reads saved-searches, so the moment this is on, the
 * search shows up in the Sentinel briefing and is emailable (the notify path is
 * built + env-gated behind RESEND_API_KEY). Proactive background email — sending
 * without the user revisiting — would need a scheduled job that does not exist
 * yet; this wires the in-app watch, honestly.
 *
 * Saves a METRO + FILTER, not a single property (that's SavePropertyButton).
 * Hydration-safe: server snapshot is `false`; real state appears after mount.
 */
export function NotifyMatchesButton({ search }: { search: SavedSearch }) {
  const watching = useHasSavedSearch(search);

  return (
    <button
      type="button"
      onClick={() => addSavedSearch(search)}
      disabled={watching}
      aria-pressed={watching}
      title={
        watching
          ? "Sentinel is watching this search — new matches show in your briefing"
          : "Get flagged when new homes match this metro + filters"
      }
      className={cn(
        "inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-xl border px-4 text-sm font-medium transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2",
        watching
          ? "cursor-default border-teal-500/30 bg-teal-500/12 text-teal-300"
          : "glass text-paper hover:border-[var(--line-strong)] hover:bg-ink-700/40",
      )}
    >
      {watching ? (
        <>
          <BellRing className="h-4 w-4" aria-hidden />
          Watching — Sentinel will flag new matches
        </>
      ) : (
        <>
          <BellPlus className="h-4 w-4" aria-hidden />
          Notify me of new matches
        </>
      )}
    </button>
  );
}
