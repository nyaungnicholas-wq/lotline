import { Database, SearchX, ShieldAlert } from "lucide-react";
import { Button } from "./Button";
import { cn } from "@/lib/cn";

/** Friendly no-match page for a typed address that no source could resolve. */
export function AddressNoMatchNotice({ query }: { query: string }) {
  return (
    <section className="mx-auto flex max-w-2xl flex-col items-center px-5 py-40 text-center">
      <SearchX className="h-12 w-12 text-muted" aria-hidden />
      <h1 className="mt-6 text-3xl font-semibold sm:text-4xl">No record for that address</h1>
      <p className="mt-4 leading-relaxed text-muted">
        None of the connected sources returned a property for{" "}
        <span className="font-medium text-paper">&ldquo;{query}&rdquo;</span>. Live lookups need a
        full street address (number + street + city) that the data vendor covers — try picking a
        suggestion from the autocomplete instead of free text, or browse the demo inventory and
        MLS feed.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Button href="/listings">Back to search</Button>
        <Button href="/mls" variant="secondary">
          Browse the MLS feed
        </Button>
      </div>
    </section>
  );
}

/** Shown on a real (RentCast-sourced) property page in place of the demo banner. */
export function LiveDataBadge({
  used,
  cap,
  className,
}: {
  used: number;
  cap: number;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-xl border border-teal-500/25 bg-teal-500/[0.07] px-4 py-3 text-sm text-teal-100",
        className,
      )}
      role="note"
    >
      <Database className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" aria-hidden />
      <p className="leading-relaxed">
        <span className="font-semibold text-teal-300">Live data.</span> Value, comps, tax,
        rent, and details for this address are pulled from RentCast.{" "}
        <span className="text-teal-200/70">
          RentCast lookups this month: {used}/{cap}. Repeat views are cached and don&apos;t count.
        </span>
      </p>
    </div>
  );
}

/** Shown when RentCast returns a transient error (often a free-tier rate limit). */
export function RentCastUnavailableNotice() {
  return (
    <section className="mx-auto flex max-w-2xl flex-col items-center px-5 py-40 text-center">
      <ShieldAlert className="h-12 w-12 text-warn" aria-hidden />
      <h1 className="mt-6 text-3xl font-semibold sm:text-4xl">RentCast didn&apos;t respond</h1>
      <p className="mt-4 leading-relaxed text-muted">
        RentCast didn&apos;t return data for this address just now — usually a brief rate-limit on
        the free tier. <strong>Your monthly budget was not charged</strong> for the failed call.
        Wait a few seconds and try again, or open a demo property.
      </p>
      <div className="mt-8 flex gap-3">
        <Button href="/listings">Back to search</Button>
        <Button href="/property/p-001" variant="secondary">
          View a demo property
        </Button>
      </div>
    </section>
  );
}

/** Full-page notice shown when the monthly RentCast cap has been reached. */
export function RentCastCapNotice({ used, cap }: { used: number; cap: number }) {
  return (
    <section className="mx-auto flex max-w-2xl flex-col items-center px-5 py-40 text-center">
      <ShieldAlert className="h-12 w-12 text-warn" aria-hidden />
      <h1 className="mt-6 text-3xl font-semibold sm:text-4xl">Monthly RentCast limit reached</h1>
      <p className="mt-4 leading-relaxed text-muted">
        You&apos;ve used your cap of <span className="font-mono text-paper">{used}/{cap}</span>{" "}
        RentCast lookups this month, so Lotline has <strong>stopped calling RentCast</strong> to
        protect your budget. It resets at the start of next month — or raise{" "}
        <code className="rounded bg-white/10 px-1.5 py-0.5 text-xs">RENTCAST_MONTHLY_CAP</code> /
        upgrade your RentCast plan. The demo properties still work.
      </p>
      <div className="mt-8 flex gap-3">
        <Button href="/listings">Back to search</Button>
        <Button href="/property/p-001" variant="secondary">
          View a demo property
        </Button>
      </div>
    </section>
  );
}
