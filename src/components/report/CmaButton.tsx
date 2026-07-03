import Link from "next/link";
import { FileBarChart } from "lucide-react";

/**
 * One-tap jump to the branded CMA / client report for this property. Lives in
 * the property action bar (next to Save/Share) — the workup already ran here, so
 * comps exist and the report renders straight away. Server-safe (just a Link).
 * The Council's "tell three colleagues" feature, one tap from any property.
 */
export function CmaButton({ id }: { id: string }) {
  return (
    <Link
      href={`/cma/${encodeURIComponent(id)}`}
      className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/10 glass px-3.5 text-sm font-medium text-paper transition-all duration-200 hover:border-[var(--line-strong)] hover:bg-ink-700/40 focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <FileBarChart className="h-4 w-4" aria-hidden />
      CMA report
    </Link>
  );
}
