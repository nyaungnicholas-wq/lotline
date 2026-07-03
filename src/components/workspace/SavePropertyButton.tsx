"use client";

import { Bookmark, BookmarkCheck } from "lucide-react";
import type { PropertySummary } from "@/lib/types";
import { toggleSavedHome, useIsSaved } from "@/lib/workspace";
import { cn } from "@/lib/cn";

/**
 * Save / unsave a property to the local workspace list. State lives in
 * @/lib/workspace (localStorage + shared same-tab store), so the dashboard's
 * WorkspacePanel updates live when this toggles.
 *
 * Hydration-safe: the server snapshot is always `false`; real state appears
 * after hydration.
 */
export function SavePropertyButton({ summary }: { summary: PropertySummary }) {
  const saved = useIsSaved(summary.id);

  return (
    <button
      type="button"
      onClick={() => toggleSavedHome(summary)}
      aria-pressed={saved}
      title={saved ? "Remove from saved properties" : "Save to your workspace"}
      className={cn(
        "inline-flex h-9 cursor-pointer select-none items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2",
        saved
          ? "border-teal-500/30 bg-teal-500/12 text-teal-300"
          : "glass text-paper hover:border-[var(--line-strong)] hover:bg-ink-700/40",
      )}
    >
      {saved ? (
        <BookmarkCheck className="h-4 w-4" aria-hidden />
      ) : (
        <Bookmark className="h-4 w-4" aria-hidden />
      )}
      {saved ? "Saved" : "Save"}
    </button>
  );
}
