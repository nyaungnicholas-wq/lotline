"use client";

import { useState } from "react";
import { Search, Loader2, CheckCircle2, ExternalLink } from "lucide-react";

/**
 * The one LIVE widget on /coverage: type an address in a wired county — Cook
 * County IL (Chicago), LA County CA, Maricopa County AZ (Phoenix), or
 * Miami-Dade County FL — and it hits /api/gov-record, which live-queries that
 * county's free open data and returns the REAL record. Everything else on
 * this page is a directory; this box actually fetches.
 */

interface GovLiveRecord {
  owner: string | null;
  assessedValue: number | null;
  assessedYear: string | null;
  parcel: string | null;
  propertyAddress: string | null;
  mailingAddress: string | null;
  source: string;
  sourceUrl: string;
}

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; record: GovLiveRecord | null }
  | { status: "error"; message: string };

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;

export function LiveGovLookup() {
  const [address, setAddress] = useState("");
  const [state, setState] = useState<State>({ status: "idle" });

  async function lookup(e: React.FormEvent) {
    e.preventDefault();
    const q = address.trim();
    if (!q) return;
    setState({ status: "loading" });
    try {
      const res = await fetch(`/api/gov-record?address=${encodeURIComponent(q)}`);
      if (res.status === 429) {
        setState({ status: "error", message: "Too many lookups — wait a moment and retry." });
        return;
      }
      if (!res.ok) {
        setState({ status: "error", message: "Lookup failed — try again." });
        return;
      }
      const json = (await res.json()) as { record: GovLiveRecord | null };
      setState({ status: "done", record: json.record });
    } catch {
      setState({ status: "error", message: "Network error — try again." });
    }
  }

  const examples = [
    "5533 S Woodlawn Ave, Chicago",
    "1000 Wilshire Blvd, Los Angeles, CA",
    "11170 W Hadley St, Avondale, AZ",
    "8950 SW 74 Ct, Miami, FL",
  ];

  return (
    <div className="rounded-2xl border border-gain/25 bg-gain/[0.04] p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-gain/15 px-2.5 py-1 text-xs font-semibold uppercase tracking-wider text-gain">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gain/70" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-gain" />
          </span>
          Live — wired
        </span>
        <h2 className="font-display text-lg font-semibold text-paper">
          Look up a live government record
        </h2>
      </div>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
        This box actually fetches. Enter a street address in{" "}
        <span className="text-paper">Cook County IL (Chicago)</span>,{" "}
        <span className="text-paper">Los Angeles County CA</span>,{" "}
        <span className="text-paper">Maricopa County AZ (Phoenix)</span>, or{" "}
        <span className="text-paper">Miami-Dade County FL</span> and Lotline queries that
        county&apos;s free open data live — real owner, assessed value, and parcel. No key,
        no scraper. Outside these counties it honestly returns nothing. (California law
        strips owner names from every public endpoint, so LA records show value + parcel
        only; Miami-Dade&apos;s 2026 assessed value is unpublished until the fall roll.)
      </p>

      <form onSubmit={lookup} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <div className="flex flex-1 items-center gap-2 rounded-xl border border-white/10 bg-ink-850 px-3 transition-colors focus-within:border-gain/50">
          <Search className="h-4 w-4 shrink-0 text-faint" aria-hidden />
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="123 N Main St, Chicago (or LA / Phoenix / Miami)"
            aria-label="Property address in a wired county"
            className="w-full bg-transparent py-2.5 text-sm text-paper placeholder:text-faint focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={state.status === "loading" || !address.trim()}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-gain/90 px-5 py-2.5 text-sm font-semibold text-ink-950 transition-colors hover:bg-gain disabled:cursor-not-allowed disabled:opacity-50"
        >
          {state.status === "loading" ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Search className="h-4 w-4" aria-hidden />
          )}
          Look up
        </button>
      </form>

      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-faint">
        <span>Try:</span>
        {examples.map((ex) => (
          <button
            key={ex}
            type="button"
            onClick={() => setAddress(ex)}
            className="rounded-full border border-white/10 px-2 py-0.5 text-muted transition-colors hover:border-gain/40 hover:text-gain"
          >
            {ex}
          </button>
        ))}
      </div>

      {/* Result */}
      {state.status === "error" && (
        <p className="mt-4 rounded-lg border border-risk/25 bg-risk/[0.06] px-3 py-2 text-sm text-risk">
          {state.message}
        </p>
      )}

      {state.status === "done" && state.record === null && (
        <p className="mt-4 rounded-lg border border-white/10 bg-ink-900/50 px-3 py-2 text-sm text-muted">
          No county record found for that address. Live coverage is Cook County IL,
          LA County CA, Maricopa County AZ, and Miami-Dade County FL — an address
          elsewhere, a typo, or an exempt/odd parcel returns nothing rather than a guess.
        </p>
      )}

      {state.status === "done" && state.record && (
        <div className="mt-4 overflow-hidden rounded-xl border border-gain/20 bg-ink-900/50">
          <div className="flex items-center gap-2 border-b border-white/10 px-4 py-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-gain" aria-hidden />
            <span className="text-xs font-semibold uppercase tracking-wider text-gain">
              Live record
            </span>
          </div>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-3 px-4 py-4 sm:grid-cols-2">
            <Row label="Owner (of record)" value={state.record.owner} />
            <Row
              label="Assessed value"
              value={
                state.record.assessedValue != null
                  ? `${usd(state.record.assessedValue)}${
                      state.record.assessedYear ? ` · ${state.record.assessedYear}` : ""
                    }`
                  : null
              }
            />
            <Row label="Parcel (PIN)" value={state.record.parcel} mono />
            <Row label="Property address" value={state.record.propertyAddress} />
            <Row label="Owner mailing address" value={state.record.mailingAddress} />
          </dl>
          <div className="flex flex-col gap-1 border-t border-white/10 px-4 py-3 text-xs text-faint">
            <a
              href={state.record.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-fit items-center gap-1 text-teal-300 transition-colors hover:text-teal-200"
            >
              {state.record.source}
              <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
            <span>
              Assessed value is a county assessment figure (a fraction of market value),
              not a sale price or AVM.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value: string | null; mono?: boolean }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wider text-faint">{label}</dt>
      <dd
        className={`mt-0.5 text-sm ${value ? "text-paper" : "text-faint"} ${
          mono ? "font-mono" : ""
        }`}
      >
        {value ?? "— not published"}
      </dd>
    </div>
  );
}
