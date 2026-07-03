"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";

/**
 * "Refresh now" — forces a fresh RentCast pull for this metro (bypasses the
 * 24h cache) by reloading with ?refresh=1. Still passes the monthly cap +
 * per-day budget guards server-side, so it can spend at most one API call.
 * A cache-buster (`_`) defeats same-URL navigation dedupe on repeat clicks.
 */
export function RefreshButton({ city, state }: { city: string; state: string }) {
  const [spinning, setSpinning] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        setSpinning(true);
        const qs = new URLSearchParams({
          city,
          state,
          refresh: "1",
          _: String(Date.now()),
        });
        window.location.href = `/listings?${qs.toString()}`;
      }}
      className="inline-flex h-11 items-center gap-2 rounded-xl border border-teal-500/30 bg-teal-500/10 px-4 text-sm font-medium text-teal-200 transition-colors hover:bg-teal-500/20 cursor-pointer disabled:opacity-60"
      disabled={spinning}
      title="Fetch the latest listings now (uses 1 API call)"
    >
      <RefreshCw className={spinning ? "h-4 w-4 animate-spin" : "h-4 w-4"} aria-hidden />
      {spinning ? "Refreshing…" : "Refresh now"}
    </button>
  );
}
