"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowUpRight, Bath, BedDouble, Mail, Radar } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  useWorkspace,
  metroKey,
  getSentinelState,
  markMetrosSeen,
  type SavedSearch,
} from "@/lib/workspace";
import type { Address } from "@/lib/types";
import { currency, compactCurrency, number } from "@/lib/format";

/**
 * SENTINEL (phase 1, in-app) — deal-watch briefing. On load it pulls the live
 * feed for the user's market + saved-search metros (max 3, deduped) from
 * /api/listings, diffs listing ids against what the user has already seen
 * (workspace lastSeenListingIds), and surfaces what's NEW — flagging listings
 * that match a saved search's price/beds filters.
 *
 * HONESTY: everything comes from the RentCast-backed /api/listings feed
 * (24h cache — a cached metro costs zero API calls) and is labelled as such.
 * Cap / budget / feed failures degrade to soft notes, never a crash. No
 * market configured → an honest prompt, not a hardcoded default metro.
 */

/* ── API response shape (mirrors /api/listings) ── */

interface FeedListing {
  id: string;
  address: Address;
  listPrice: number;
  beds: number;
  baths: number;
  sqft: number;
  pricePerSqft: number;
  daysOnMarket?: number;
  mlsNumber?: string;
}

interface Metro {
  city: string;
  state: string;
  key: string;
}

type MetroStatus = "ok" | "baseline" | "unavailable" | "error";

interface MetroResult {
  metro: Metro;
  status: MetroStatus;
  /** Listings not present in lastSeenListingIds[key] (empty when baseline). */
  newListings: FeedListing[];
  /** Every id currently in the feed (what "Mark all seen" writes). */
  allIds: string[];
  stale: boolean;
}

interface FeedItem {
  listing: FeedListing;
  metro: Metro;
  /** Labels of saved searches this listing matches (gold badge). */
  matches: string[];
}

const MAX_METROS = 3;
const TOP_N = 6;

/* ── helpers ── */

function searchLabel(s: SavedSearch): string {
  const parts = [`${s.city}, ${s.state}`];
  if (s.maxPrice) parts.push(`under ${compactCurrency(s.maxPrice)}`);
  if (s.minBeds) parts.push(`${s.minBeds}+ bd`);
  return parts.join(" · ");
}

/**
 * Does a listing satisfy a saved search's filters? Missing data (0) never
 * matches a constraint — we don't claim a match we can't verify.
 */
function matchesSearch(l: FeedListing, s: SavedSearch): boolean {
  if (s.maxPrice !== undefined && !(l.listPrice > 0 && l.listPrice <= s.maxPrice)) return false;
  if (s.minBeds !== undefined && !(l.beds > 0 && l.beds >= s.minBeds)) return false;
  return true;
}

function relativeTime(iso: string): string {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "your last visit";
  const mins = Math.max(0, Math.round((Date.now() - then) / 60_000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

/* ── component ── */

interface FetchState {
  /** The metros signature this result set belongs to. */
  sig: string;
  results: MetroResult[];
  /** True when any metro hit the RentCast monthly cap. */
  cap: boolean;
}

const emptySubscribe = () => () => {};

export function SentinelFeed() {
  const { prefs, savedSearches, sentinel } = useWorkspace();
  const [fetchState, setFetchState] = useState<FetchState | null>(null);
  const [markedNow, setMarkedNow] = useState(false);
  // Sentinel email path: null = idle, otherwise a tone + message to show below.
  const [emailState, setEmailState] = useState<{
    tone: "ok" | "info" | "error";
    message: string;
  } | null>(null);
  const [emailBusy, setEmailBusy] = useState(false);
  // False during SSR + first client render, true right after hydration —
  // lets us tell "no market configured" apart from "storage not read yet".
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  // Metros to watch: the user's market first, then saved-search metros —
  // deduped by canonical key, hard-capped so one load stays cheap.
  const metros = useMemo<Metro[]>(() => {
    const out: Metro[] = [];
    const seen = new Set<string>();
    const candidates: { city: string; state: string }[] = [
      ...(prefs?.market ? [prefs.market] : []),
      ...savedSearches,
    ];
    for (const c of candidates) {
      const key = metroKey(c.city, c.state);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ city: c.city, state: c.state, key });
      if (out.length >= MAX_METROS) break;
    }
    return out;
  }, [prefs, savedSearches]);

  const metrosSig = useMemo(() => metros.map((m) => m.key).join(","), [metros]);
  const lastFetchedSig = useRef<string | null>(null);

  useEffect(() => {
    // Runs post-hydration, so prefs/savedSearches reflect real localStorage.
    if (metros.length === 0) return; // derived "no market" state renders instead
    if (lastFetchedSig.current === metrosSig) return; // already fetched this set
    lastFetchedSig.current = metrosSig;

    let cancelled = false;

    (async () => {
      // Baseline snapshot read ONCE at fetch time — our own markMetrosSeen
      // writes below must not re-trigger or skew the diff.
      const seenIds = getSentinelState().lastSeenListingIds;
      let hitCap = false;

      const settled = await Promise.all(
        metros.map(async (metro): Promise<MetroResult> => {
          try {
            const res = await fetch(
              `/api/listings?city=${encodeURIComponent(metro.city)}&state=${encodeURIComponent(metro.state)}`,
            );
            if (res.status === 503) {
              hitCap = true;
              return { metro, status: "error", newListings: [], allIds: [], stale: false };
            }
            if (!res.ok) {
              return { metro, status: "error", newListings: [], allIds: [], stale: false };
            }
            const data = (await res.json()) as {
              listings?: FeedListing[];
              stale?: boolean;
              error?: string;
            };
            if (data.error === "cap") {
              hitCap = true;
              return { metro, status: "error", newListings: [], allIds: [], stale: false };
            }
            if (data.error || !Array.isArray(data.listings)) {
              return {
                metro,
                status: data.error === "metro_unavailable" ? "unavailable" : "error",
                newListings: [],
                allIds: [],
                stale: false,
              };
            }
            const allIds = data.listings.map((l) => l.id);
            const seen = seenIds[metro.key];
            if (!seen) {
              // First-ever visit for this metro: set the baseline quietly
              // instead of flooding the briefing with 60 "new" listings.
              return { metro, status: "baseline", newListings: [], allIds, stale: !!data.stale };
            }
            const seenSet = new Set(seen);
            return {
              metro,
              status: "ok",
              newListings: data.listings.filter((l) => !seenSet.has(l.id)),
              allIds,
              stale: !!data.stale,
            };
          } catch {
            return { metro, status: "error", newListings: [], allIds: [], stale: false };
          }
        }),
      );

      if (cancelled) return;

      // Persist baselines for first-seen metros (ids only — no flood).
      const baselines: Record<string, string[]> = {};
      for (const r of settled) {
        if (r.status === "baseline") baselines[r.metro.key] = r.allIds;
      }
      if (Object.keys(baselines).length > 0) markMetrosSeen(baselines);

      setFetchState({ sig: metrosSig, results: settled, cap: hitCap });
      setMarkedNow(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [metros, metrosSig]);

  /* ── derived phase + view data ── */

  const ready = fetchState !== null && fetchState.sig === metrosSig;
  const results = useMemo<MetroResult[]>(
    () => (fetchState && fetchState.sig === metrosSig ? fetchState.results : []),
    [fetchState, metrosSig],
  );
  const phase: "loading" | "no_market" | "cap" | "ready" = !hydrated
    ? "loading"
    : metros.length === 0
      ? "no_market"
      : !ready
        ? "loading"
        : fetchState.cap
          ? "cap"
          : "ready";

  const okResults = results.filter((r) => r.status === "ok" || r.status === "baseline");
  const anyStale = okResults.some((r) => r.stale);
  const baselineOnly =
    okResults.length > 0 && okResults.every((r) => r.status === "baseline");
  const totalNew = okResults.reduce((s, r) => s + r.newListings.length, 0);

  const items = useMemo<FeedItem[]>(() => {
    const list: FeedItem[] = [];
    for (const r of results) {
      if (r.status !== "ok") continue;
      for (const listing of r.newListings) {
        const matches = savedSearches
          .filter((s) => metroKey(s.city, s.state) === r.metro.key && matchesSearch(listing, s))
          .map(searchLabel);
        list.push({ listing, metro: r.metro, matches });
      }
    }
    // Matched listings first, then freshest (fewest days on market).
    list.sort((a, b) => {
      if (a.matches.length !== b.matches.length) return b.matches.length - a.matches.length;
      return (a.listing.daysOnMarket ?? Infinity) - (b.listing.daysOnMarket ?? Infinity);
    });
    return list.slice(0, TOP_N);
  }, [results, savedSearches]);

  function markAllSeen() {
    const seen: Record<string, string[]> = {};
    for (const r of results) {
      if ((r.status === "ok" || r.status === "baseline") && r.allIds.length > 0) {
        seen[r.metro.key] = r.allIds;
      }
    }
    if (Object.keys(seen).length > 0) markMetrosSeen(seen);
    // Clear the briefing in place — everything shown is now "seen".
    setFetchState((prev) =>
      prev
        ? {
            ...prev,
            results: prev.results.map((r) =>
              r.status === "ok" ? { ...r, newListings: [] } : r,
            ),
          }
        : prev,
    );
    setMarkedNow(true);
  }

  /**
   * Build a plain-text digest of the new listings currently shown. The server
   * caps length, so this stays compact and readable in an email client.
   */
  function buildSummary(): string {
    const lines = [
      `New listings in your markets (top ${items.length} of ${totalNew}):`,
      "",
    ];
    for (const { listing, metro, matches } of items) {
      const price = listing.listPrice > 0 ? currency(listing.listPrice) : "price n/a";
      const beds = listing.beds > 0 ? `${listing.beds} bd` : "";
      const baths = listing.baths > 0 ? `${listing.baths} ba` : "";
      const specs = [beds, baths].filter(Boolean).join(" · ");
      const matchNote = matches.length > 0 ? ` — matches ${matches.join(", ")}` : "";
      lines.push(
        `• ${listing.address.line1}, ${metro.city}, ${metro.state.toUpperCase()} — ${price}${
          specs ? ` · ${specs}` : ""
        }${matchNote}`,
      );
    }
    lines.push("", "— Lotline Sentinel");
    return lines.join("\n");
  }

  async function emailThese() {
    if (emailBusy) return;
    // Guard the browser prompt API — this only runs from a click handler, but be safe.
    if (typeof window === "undefined") return;
    const raw = window.prompt("Email these new listings to:");
    if (raw === null) return; // user cancelled
    const email = raw.trim();
    if (!email) {
      setEmailState({ tone: "error", message: "Enter an email address to send to." });
      return;
    }

    setEmailBusy(true);
    setEmailState(null);
    try {
      const res = await fetch("/api/sentinel/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, summary: buildSummary() }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        reason?: string;
        note?: string;
      };
      if (data.ok) {
        setEmailState({ tone: "ok", message: `Sent — check ${email}.` });
      } else if (data.reason === "email_not_configured") {
        setEmailState({
          tone: "info",
          message: "Email alerts aren't set up yet (add RESEND_API_KEY to enable Sentinel email).",
        });
      } else {
        setEmailState({
          tone: "error",
          message: data.note || "Couldn't send the email — try again.",
        });
      }
    } catch {
      setEmailState({ tone: "error", message: "Couldn't reach the mailer — try again." });
    } finally {
      setEmailBusy(false);
    }
  }

  /* ── render ── */

  return (
    <Card className="p-6 sm:p-8">
      <CardHeader
        icon={<Radar className="h-4 w-4" aria-hidden />}
        title="Sentinel briefing"
        subtitle="What's new in your markets since your last visit · RentCast live feed (cached 24h)"
        action={
          phase === "ready" && totalNew > 0 ? (
            <Button variant="secondary" size="sm" onClick={markAllSeen}>
              Mark all seen
            </Button>
          ) : undefined
        }
      />

      {phase === "loading" && <SkeletonRows />}

      {phase === "no_market" && (
        <p className="mt-5 text-sm leading-relaxed text-muted">
          Sentinel watches your market for new listings — but no market is set yet. Set your
          market (or save a search) in the workspace panel and I&apos;ll flag what&apos;s new
          every time you come back.
        </p>
      )}

      {phase === "cap" && (
        <div
          role="status"
          className="mt-5 rounded-xl border border-warn/25 bg-warn/12 px-4 py-3 text-sm text-warn"
        >
          RentCast cap reached — Sentinel resumes next month.
        </div>
      )}

      {phase === "ready" && (
        <div className="mt-5">
          {/* Per-metro tallies + soft failure notes */}
          <div className="flex flex-wrap items-center gap-2">
            {results.map((r) => {
              const name = `${r.metro.city}, ${r.metro.state.toUpperCase()}`;
              if (r.status === "unavailable") {
                return (
                  <Badge key={r.metro.key} tone="neutral">
                    {name} — feed unavailable today
                  </Badge>
                );
              }
              if (r.status === "error") {
                return (
                  <Badge key={r.metro.key} tone="neutral">
                    {name} — feed unreachable
                  </Badge>
                );
              }
              if (r.status === "baseline") {
                return (
                  <Badge key={r.metro.key} tone="azure">
                    {name} — baseline set
                  </Badge>
                );
              }
              return (
                <Badge key={r.metro.key} tone={r.newListings.length > 0 ? "teal" : "neutral"}>
                  {name} — {number(r.newListings.length)} new
                </Badge>
              );
            })}
            {anyStale && <Badge tone="warn">stale cache</Badge>}
          </div>

          {baselineOnly && (
            <p className="mt-4 text-sm leading-relaxed text-muted">
              Baseline set — I&apos;ll flag what&apos;s new from now on. Come back later and
              anything freshly listed in your markets shows up here.
            </p>
          )}

          {!baselineOnly && totalNew === 0 && okResults.length > 0 && (
            <p className="mt-4 text-sm leading-relaxed text-muted">
              {markedNow
                ? "All caught up — everything on the feed is marked seen."
                : `Nothing new since ${
                    sentinel.lastVisit ? relativeTime(sentinel.lastVisit) : "your last visit"
                  }.`}
            </p>
          )}

          {okResults.length === 0 && (
            <p className="mt-4 text-sm leading-relaxed text-muted">
              The live feed couldn&apos;t be reached for any of your markets right now — nothing
              is lost, Sentinel retries on your next visit.
            </p>
          )}

          {items.length > 0 && (
            <>
              <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                {items.map(({ listing, metro, matches }) => (
                  <li key={listing.id}>
                    {/* prefetch={false} is load-bearing: these ids are street
                        addresses, so a viewport prefetch of /property/<id>
                        would trigger billed RentCast lookups with zero clicks. */}
                    <Link
                      href={`/property/${encodeURIComponent(listing.id)}`}
                      prefetch={false}
                      className="group flex h-full flex-col gap-2 rounded-xl border border-white/8 bg-white/[0.02] px-4 py-3.5 transition-all duration-200 hover:border-[var(--line-strong)] hover:bg-ink-700/40 focus-visible:outline-2 focus-visible:outline-offset-2"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-paper">
                            {listing.address.line1}
                          </span>
                          <span className="block text-xs text-muted">
                            {metro.city}, {metro.state.toUpperCase()}
                          </span>
                        </span>
                        <ArrowUpRight
                          className="h-4 w-4 shrink-0 text-faint transition-colors group-hover:text-teal-300"
                          aria-hidden
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
                        <span className="font-mono tnum font-semibold text-paper">
                          {listing.listPrice > 0 ? currency(listing.listPrice) : "—"}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <BedDouble className="h-3.5 w-3.5 text-teal-300" aria-hidden />
                          {listing.beds > 0 ? listing.beds : "—"}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Bath className="h-3.5 w-3.5 text-teal-300" aria-hidden />
                          {listing.baths > 0 ? listing.baths : "—"}
                        </span>
                      </div>
                      {matches.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {matches.map((label) => (
                            <Badge key={label} tone="gold">
                              matches &lsquo;{label}&rsquo;
                            </Badge>
                          ))}
                        </div>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
              {totalNew > TOP_N && (
                <p className="mt-3 text-xs text-faint">
                  Showing the top {TOP_N} of {number(totalNew)} new listings — mark all seen to
                  reset, or browse the full feed on the Live market page.
                </p>
              )}

              {/* Email me these — env-gated behind RESEND_API_KEY server-side.
                  Only surfaced when there ARE new listings to send. */}
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={emailThese}
                  disabled={emailBusy}
                  aria-busy={emailBusy}
                >
                  <Mail className="h-4 w-4" aria-hidden />
                  {emailBusy ? "Sending…" : "Email me these"}
                </Button>
                {emailState && (
                  <span
                    role="status"
                    className={
                      emailState.tone === "ok"
                        ? "text-sm text-teal-300"
                        : emailState.tone === "error"
                          ? "text-sm text-risk"
                          : "text-sm text-muted"
                    }
                  >
                    {emailState.message}
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </Card>
  );
}

function SkeletonRows() {
  return (
    <div className="mt-5 animate-pulse" aria-hidden>
      <div className="flex gap-2">
        <div className="h-6 w-32 rounded-full bg-white/5" />
        <div className="h-6 w-28 rounded-full bg-white/5" />
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 rounded-xl border border-white/5 bg-white/[0.02]" />
        ))}
      </div>
    </div>
  );
}
