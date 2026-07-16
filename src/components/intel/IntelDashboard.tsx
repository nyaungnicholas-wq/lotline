"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, AlertTriangle, Database, Flame, RadioTower } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { cn } from "@/lib/cn";

/* Shapes returned by /api/intel/feed (the Python engine's SQLite, read-only). */
interface SourceRow {
  id: string;
  name: string;
  kind: string;
  doc_type: string;
  county: string | null;
  state: string | null;
  last_checked_at: string | null;
  last_updated_at: string | null;
  interval_s: number | null;
  consecutive_failures: number | null;
  last_error: string | null;
  record_count: number;
}
interface RecordRow {
  record_id: string;
  doc_type: string;
  address_line: string | null;
  city: string | null;
  state: string | null;
  apn: string | null;
  owner: string | null;
  event_date: string | null;
  amount: number | null;
  summary: string | null;
  confidence: number;
  source_id: string;
}
interface PropertyRow {
  property_key: string;
  address_line: string | null;
  city: string | null;
  state: string | null;
  apn: string | null;
  record_count: number;
  distress_score: number;
  distress_reasons_json: string;
}
interface Feed {
  available: boolean;
  reason?: string;
  at?: string;
  lastCycleAt?: string | null;
  totals?: { records: number; properties: number; events: number };
  sources?: SourceRow[];
  records?: RecordRow[];
  properties?: PropertyRow[];
}

/** Engine cycles every 10 min; past 25 min something (usually sleep) paused it. */
const STALE_CYCLE_MS = 25 * 60_000;

const POLL_MS = 15_000;

const DOC_LABELS: Record<string, string> = {
  code_violation: "Code violation",
  building_permit: "Permit",
  assessment: "Assessment",
  parcel: "Parcel",
  foreclosure: "Foreclosure",
  notice_of_default: "NOD",
  notice_of_trustee_sale: "NTS",
  tax_delinquency: "Tax delinquent",
  tax_lien: "Tax lien",
  probate: "Probate",
};

function docTone(docType: string): string {
  if (["foreclosure", "notice_of_default", "notice_of_trustee_sale", "tax_lien", "tax_delinquency", "probate", "bankruptcy", "eviction"].includes(docType))
    return "bg-risk/12 text-risk";
  if (docType === "code_violation") return "bg-warn/12 text-warn";
  if (docType === "building_permit") return "bg-azure-500/12 text-azure-300";
  return "bg-teal-500/12 text-teal-300";
}

function rel(iso: string | null): string {
  if (!iso) return "never";
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 0 || Number.isNaN(ms)) return "—";
  const m = Math.floor(ms / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function interval(s: number | null): string {
  if (!s) return "—";
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86_400) return `${Math.round(s / 3600)}h`;
  return `${Math.round(s / 86_400)}d`;
}

export function IntelDashboard() {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/intel/feed", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setFeed((await res.json()) as Feed);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "fetch failed");
    }
  }, []);

  useEffect(() => {
    // first load via timer callback (not inline) — react-hooks/set-state-in-effect
    const first = setTimeout(() => void load(), 0);
    const t = setInterval(() => void load(), POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);

  if (!feed) {
    return (
      <Card className="p-8 text-center text-muted">
        {error ? `Feed unavailable (${error})` : "Connecting to the ingestion engine…"}
      </Card>
    );
  }

  if (!feed.available) {
    return (
      <Card className="p-8">
        <CardHeader
          icon={<Database size={18} />}
          title="Engine not running yet"
          subtitle="The ingestion engine hasn't written its database. Nothing here is faked — start it and this page goes live."
        />
        <pre className="mt-4 overflow-x-auto rounded-xl bg-ink-900 p-4 text-xs text-teal-300">
          {`cd engine
uv run python -m lotline_engine init
uv run python -m lotline_engine run-once --force   # one cycle
uv run python -m lotline_engine run                # continuous`}
        </pre>
      </Card>
    );
  }

  const sources = feed.sources ?? [];
  const records = feed.records ?? [];
  const properties = feed.properties ?? [];
  // server-time vs server-time (feed.at is stamped per response) — pure render
  const cycleAge =
    feed.at && feed.lastCycleAt
      ? new Date(feed.at).getTime() - new Date(feed.lastCycleAt).getTime()
      : null;
  const engineStale = cycleAge !== null && cycleAge > STALE_CYCLE_MS;

  return (
    <div className="space-y-8">
      {engineStale && (
        <div className="flex items-start gap-2 rounded-xl bg-warn/10 px-4 py-3 text-sm text-warn">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <p>
            No engine cycle since {rel(feed.lastCycleAt ?? null)} — the Mac was likely asleep
            (or the agent stopped). Polling resumes automatically on wake; data below is the
            last honest snapshot, not live.
          </p>
        </div>
      )}
      {/* totals strip */}
      <div className="flex flex-wrap items-center gap-x-8 gap-y-2 text-sm text-muted">
        <span className="inline-flex items-center gap-2">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gain opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-gain" />
          </span>
          Live — polls every {POLL_MS / 1000}s
        </span>
        <span>
          <strong className="text-paper">{feed.totals?.records ?? 0}</strong> records
        </span>
        <span>
          <strong className="text-paper">{feed.totals?.properties ?? 0}</strong> linked properties
        </span>
        <span>
          <strong className="text-paper">{feed.totals?.events ?? 0}</strong> pipeline events
        </span>
        <span className="text-faint">refreshed {rel(feed.at ?? null)}</span>
      </div>

      {/* sources */}
      <section>
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-faint">
          <RadioTower size={14} /> Sources — adaptive scheduler
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sources.map((s) => (
            <Card key={s.id} className="p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold leading-snug text-paper">{s.name}</p>
                <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase", docTone(s.doc_type))}>
                  {DOC_LABELS[s.doc_type] ?? s.doc_type}
                </span>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-muted">
                <dt>Last checked</dt>
                <dd className="text-right text-paper">{rel(s.last_checked_at)}</dd>
                <dt>Last updated</dt>
                <dd className="text-right text-paper">{rel(s.last_updated_at)}</dd>
                <dt>Poll interval</dt>
                <dd className="text-right text-paper">{interval(s.interval_s)}</dd>
                <dt>Records</dt>
                <dd className="text-right text-paper">{s.record_count}</dd>
              </dl>
              {(s.consecutive_failures ?? 0) > 0 && (
                <p className="mt-2 flex items-center gap-1 text-xs text-warn">
                  <AlertTriangle size={12} /> {s.consecutive_failures} failures — backing off, will auto-resume
                </p>
              )}
            </Card>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        {/* live record feed */}
        <section>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-faint">
            <Activity size={14} /> Latest public records
          </h2>
          <Card className="divide-y divide-ink-700/60">
            {records.map((r) => (
              <div key={r.record_id} className="flex items-start gap-3 px-4 py-3">
                <span className={cn("mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase", docTone(r.doc_type))}>
                  {DOC_LABELS[r.doc_type] ?? r.doc_type}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-paper">
                    {r.address_line ?? (r.apn ? `APN ${r.apn}` : "—")}
                    {r.city ? <span className="text-muted">, {r.city}</span> : null}
                    {r.state ? <span className="text-muted"> {r.state}</span> : null}
                  </p>
                  {r.summary && <p className="mt-0.5 truncate text-xs text-muted">{r.summary}</p>}
                </div>
                <div className="shrink-0 text-right text-xs text-faint">
                  <p>{r.event_date ? r.event_date.slice(0, 10) : "undated"}</p>
                  <p title="Extraction confidence — observable field coverage, not a model opinion">
                    conf {r.confidence.toFixed(1)}
                  </p>
                </div>
              </div>
            ))}
            {records.length === 0 && <p className="p-6 text-sm text-muted">No records ingested yet.</p>}
          </Card>
        </section>

        {/* distress leaderboard */}
        <section>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-faint">
            <Flame size={14} /> Distress signals — explainable
          </h2>
          <div className="space-y-3">
            {properties.map((p) => {
              let reasons: string[] = [];
              try {
                reasons = JSON.parse(p.distress_reasons_json || "[]") as string[];
              } catch {
                // corrupted row must not take down the whole dashboard
              }
              return (
                <Card key={p.property_key} className="p-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="truncate text-sm font-semibold text-paper">
                      {p.address_line ?? (p.apn ? `APN ${p.apn}` : p.property_key)}
                    </p>
                    <span
                      className={cn(
                        "shrink-0 rounded-lg px-2 py-1 text-sm font-bold",
                        p.distress_score >= 60 ? "bg-risk/15 text-risk" : "bg-warn/15 text-warn",
                      )}
                    >
                      {p.distress_score}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-faint">
                    {p.record_count} linked record{p.record_count === 1 ? "" : "s"}
                    {p.city ? ` · ${p.city}, ${p.state ?? ""}` : ""}
                  </p>
                  <ul className="mt-2 space-y-0.5 text-xs text-muted">
                    {reasons.map((reason) => (
                      <li key={reason}>· {reason}</li>
                    ))}
                  </ul>
                </Card>
              );
            })}
            {properties.length === 0 && (
              <Card className="p-6 text-sm text-muted">No distress signals in the current window.</Card>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
