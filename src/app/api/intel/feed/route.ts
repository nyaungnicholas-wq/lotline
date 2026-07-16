import { NextResponse } from "next/server";
import path from "node:path";
import fs from "node:fs";

/**
 * GET /api/intel/feed — read-only bridge to the Python ingestion engine
 * (engine/lotline_engine). The engine writes engine/data/engine.db (SQLite,
 * WAL); this route reads it with node:sqlite so the dashboard can show the
 * live public-records feed, per-source Last Checked / Last Updated, and the
 * explainable distress leaderboard. Local file read — no external calls, no
 * keys. Honest empty state when the engine hasn't been initialized.
 */

export const dynamic = "force-dynamic";

const DB_PATH = path.join(process.cwd(), "engine", "data", "engine.db");

// Same per-IP limiter shape as /api/gov-record — the dashboard polls 4×/min,
// so 30/min is generous headroom while keeping a flood off the sync SQLite reads.
const WINDOW_MS = 60_000;
const MAX_REQ_PER_WINDOW = 30;
const hits = new Map<string, number[]>();

function isRateLimited(ip: string, now: number): boolean {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) {
    for (const [k, times] of hits) if (times.every((t) => now - t >= WINDOW_MS)) hits.delete(k);
  }
  return recent.length > MAX_REQ_PER_WINDOW;
}

/** node:sqlite loaded via process.getBuiltinModule — a bundler-transformed
 *  import("node:sqlite") breaks under Turbopack ("require is not defined"). */
interface SqliteStatement {
  all(...args: unknown[]): unknown[];
  get(...args: unknown[]): unknown;
}
interface SqliteModule {
  DatabaseSync: new (
    path: string,
    opts?: { readOnly?: boolean },
  ) => { prepare(sql: string): SqliteStatement; close(): void };
}

function loadSqlite(): SqliteModule | null {
  const proc = process as unknown as { getBuiltinModule?: (id: string) => unknown };
  return (proc.getBuiltinModule?.("node:sqlite") as SqliteModule | undefined) ?? null;
}

export async function GET(request: Request) {
  const ip =
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    "local";
  if (isRateLimited(ip, Date.now())) {
    return NextResponse.json({ available: false, reason: "Rate limited." }, { status: 429 });
  }
  if (!fs.existsSync(DB_PATH)) {
    return NextResponse.json({
      available: false,
      reason:
        "Engine database not found. From engine/: uv run python -m lotline_engine init, then run-once --force (or run for continuous mode).",
    });
  }

  const sqlite = loadSqlite();
  if (!sqlite) {
    return NextResponse.json({
      available: false,
      reason: "node:sqlite is unavailable — Node 22.5+ required to read the engine database.",
    });
  }
  const db = new sqlite.DatabaseSync(DB_PATH, { readOnly: true });
  try {
    // last_error truncated — upstream exception text is diagnostic, not for
    // verbatim relay to any caller
    const sources = db
      .prepare(
        `SELECT s.id, s.name, s.kind, s.doc_type, s.county, s.state,
                st.last_checked_at, st.last_updated_at, st.interval_s,
                st.consecutive_failures, substr(st.last_error, 1, 160) AS last_error,
                (SELECT COUNT(*) FROM records r WHERE r.source_id = s.id) AS record_count
         FROM sources s
         LEFT JOIN scheduler_state st ON st.source_id = s.id
         WHERE s.enabled = 1
         ORDER BY s.id`,
      )
      .all();
    // Per-source cap so one bulk dataset (e.g. undated assessments) can't
    // drown the genuinely fresh records in the feed.
    const records = db
      .prepare(
        `SELECT * FROM (
           SELECT record_id, doc_type, address_line, city, state, zip, county, apn,
                  owner, event_date, amount, summary, confidence, validation_status,
                  source_id, retrieved_at, published_at,
                  ROW_NUMBER() OVER (
                    PARTITION BY source_id
                    ORDER BY COALESCE(event_date, published_at, retrieved_at) DESC
                  ) AS rn
           FROM records
         )
         WHERE rn <= 10
         ORDER BY (COALESCE(event_date, published_at) IS NULL),
                  COALESCE(event_date, published_at, retrieved_at) DESC
         LIMIT 40`,
      )
      .all();
    const properties = db
      .prepare(
        `SELECT property_key, address_line, city, state, zip, county, apn,
                record_count, distress_score, distress_reasons_json
         FROM properties
         WHERE distress_score > 0
         ORDER BY distress_score DESC
         LIMIT 8`,
      )
      .all();
    const totals = db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM records) AS records,
                (SELECT COUNT(*) FROM properties) AS properties,
                (SELECT COUNT(*) FROM events) AS events`,
      )
      .get();
    // engine heartbeat — written every cycle even when nothing is due, so the
    // UI can tell "agent stopped / Mac asleep" apart from "sources not due".
    let lastCycleAt: string | null = null;
    try {
      const row = db.prepare("SELECT value FROM meta WHERE key='last_cycle_at'").get() as
        | { value: string }
        | undefined;
      lastCycleAt = row?.value ?? null;
    } catch {
      // meta table absent on pre-heartbeat DBs — omit rather than guess
    }
    return NextResponse.json({
      available: true,
      at: new Date().toISOString(),
      lastCycleAt,
      totals,
      sources,
      records,
      properties,
    });
  } finally {
    db.close();
  }
}
