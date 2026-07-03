import { ArrowDownRight, ArrowUpRight, Tag, Home, RefreshCw } from "lucide-react";
import type { SaleEvent } from "@/lib/types";
import { currency, longDate } from "@/lib/format";
import { cn } from "@/lib/cn";

const KIND_META: Record<
  SaleEvent["kind"],
  { label: string; icon: typeof Home; tone: string }
> = {
  sold: { label: "Sold", icon: Home, tone: "text-azure-300 bg-azure-500/12" },
  listed: { label: "Listed", icon: Tag, tone: "text-teal-300 bg-teal-500/12" },
  price_change: { label: "Price change", icon: RefreshCw, tone: "text-warn bg-warn/12" },
};

/** Chronological sale/list timeline, newest first. */
export function SaleHistory({ events }: { events: SaleEvent[] }) {
  if (events.length === 0) {
    return <p className="text-sm text-muted">No recorded sale history for this property.</p>;
  }

  const sorted = [...events].sort((a, b) => (a.date < b.date ? 1 : -1));

  return (
    <ol className="relative space-y-4 border-l border-white/10 pl-5">
      {sorted.map((event, i) => {
        const meta = KIND_META[event.kind];
        const Icon = meta.icon;
        const prior = sorted[i + 1];
        // Delta only makes sense when both events actually have a price.
        const delta = prior && event.price > 0 && prior.price > 0 ? event.price - prior.price : 0;
        return (
          <li key={`${event.date}-${event.kind}-${event.price}`} className="relative">
            <span
              className={cn(
                "absolute -left-[27px] grid h-5 w-5 place-items-center rounded-full ring-4 ring-ink-900",
                meta.tone,
              )}
            >
              <Icon className="h-3 w-3" aria-hidden />
            </span>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <div>
                {event.price > 0 ? (
                  <>
                    <span className="font-display text-lg font-semibold tnum text-paper">
                      {currency(event.price)}
                    </span>
                    <span className="ml-2 text-xs font-medium uppercase tracking-wider text-faint">
                      {meta.label}
                    </span>
                  </>
                ) : (
                  // RentCast often records the event/date without a price — show
                  // the event honestly instead of a fabricated "$0".
                  <span className="font-display text-lg font-semibold text-paper">{meta.label}</span>
                )}
              </div>
              <div className="flex items-center gap-3">
                {delta !== 0 && (
                  <span
                    className={cn(
                      "inline-flex items-center gap-0.5 text-xs font-medium tnum",
                      delta > 0 ? "text-gain" : "text-risk",
                    )}
                  >
                    {delta > 0 ? (
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                    ) : (
                      <ArrowDownRight className="h-3.5 w-3.5" aria-hidden />
                    )}
                    {currency(Math.abs(delta))}
                  </span>
                )}
                <time className="text-sm text-muted" dateTime={event.date}>
                  {longDate(event.date)}
                </time>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
