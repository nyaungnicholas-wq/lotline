"use client";

import Link from "next/link";
import { Sparkles } from "lucide-react";
import { useWorkspace } from "@/lib/workspace";
import { CATEGORY_META, focusCategories } from "@/lib/analysis/category";
import { Badge } from "@/components/ui/Badge";

/**
 * "For you" — a one-tap quick-filter row personalized to the user's investor
 * focus (buyer / investor / flipper) from their local Concierge profile.
 *
 * Hydration-safe: `useWorkspace()` returns a null-focus snapshot on the server
 * and on the first client render, so SSR markup matches — the personalized
 * chips only appear after hydration reads localStorage. With no focus set we
 * show a subtle prompt pointing at /dashboard, so the row is never empty.
 */
export function ForYouBar() {
  const { prefs } = useWorkspace();
  const focus = prefs?.focus;

  // No focus yet → gentle nudge to personalize (also the server/first-render state).
  if (!focus) {
    return (
      <div className="mt-6 flex flex-wrap items-center gap-2 rounded-2xl border border-white/8 bg-white/[0.03] px-4 py-3 text-sm text-muted">
        <Sparkles className="h-4 w-4 shrink-0 text-teal-300" aria-hidden />
        <span>
          Set your focus (buyer / investor / flipper) on your{" "}
          <Link
            href="/dashboard"
            className="text-teal-300 underline underline-offset-4 hover:text-teal-200"
          >
            dashboard
          </Link>{" "}
          to personalize what you see.
        </span>
      </div>
    );
  }

  // Top ~4 categories for this focus, in relevance order.
  const ids = focusCategories(focus).slice(0, 4);

  return (
    <div className="mt-6 flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-paper">
        <Sparkles className="h-4 w-4 text-teal-300" aria-hidden />
        For you
      </span>
      {ids.map((id) => {
        const m = CATEGORY_META[id];
        return (
          <Link
            key={id}
            href={`/listings?category=${id}`}
            title={m.why}
            className="rounded-full transition-transform hover:-translate-y-0.5"
          >
            <Badge tone={m.tone} className="border-white/15 hover:border-white/30">
              {m.label}
            </Badge>
          </Link>
        );
      })}
    </div>
  );
}
