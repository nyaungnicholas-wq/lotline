"use client";

import { Printer } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Triggers the browser print dialog for the CMA report. Lives in the no-print
 * chrome so it never appears on the printed page itself.
 */
export function PrintButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className={cn(
        "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-gradient-to-r from-teal-500 to-azure-500 px-6 py-2.5 text-sm font-semibold text-ink-950 shadow-[0_10px_40px_-12px_rgba(20,184,166,0.6)] transition-all duration-200 hover:from-teal-400 hover:to-azure-400 focus-visible:outline-2 focus-visible:outline-offset-2",
        className,
      )}
    >
      <Printer className="h-4 w-4" aria-hidden />
      Print / Save PDF
    </button>
  );
}
