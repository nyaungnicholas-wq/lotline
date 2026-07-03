"use client";

import { useState } from "react";
import { SlidersHorizontal, ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Collapses the refine-filters row into a tappable "Filters" section on phones,
 * where the flex-wrap row otherwise stacks awkwardly. On lg+ the filters are
 * always shown inline (the trigger is hidden).
 *
 * Deliberately an in-place collapse, NOT a portalled bottom sheet: the enclosed
 * fields must stay DOM descendants of the parent <form> so the GET submit still
 * carries them and the server re-fetch works. (A portal would need per-input
 * `form=""` association and risks a transformed-ancestor breaking `position:
 * fixed`.) Collapsed fields keep their current values, so submitting from the
 * always-visible Search button still applies them.
 */
export function MobileFilterToggle({
  activeCount,
  children,
}: {
  activeCount: number;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="w-full">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="mb-3 inline-flex h-11 w-full items-center justify-between rounded-xl glass px-4 text-sm font-medium text-paper transition-colors hover:border-[var(--line-strong)] lg:hidden"
      >
        <span className="inline-flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-teal-300" aria-hidden />
          Filters{activeCount > 0 ? ` · ${activeCount} active` : ""}
        </span>
        <ChevronDown
          className={cn("h-4 w-4 transition-transform duration-200", open && "rotate-180")}
          aria-hidden
        />
      </button>

      <div className={cn("flex-wrap items-end gap-3", open ? "flex" : "hidden", "lg:flex")}>
        {children}
      </div>
    </div>
  );
}
