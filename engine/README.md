# lotline-engine

Autonomous ingestion engine for U.S. public property records — the data spine
behind Lotline's `/intel` page. It continuously discovers new records from
**legally accessible public sources only** (official open-data APIs — Socrata,
ArcGIS), normalizes and validates them, links them into per-property
timelines, scores distress with human-readable reasons, and serves everything
locally through one SQLite file the Next.js app reads directly.

**Honesty rules (inherited from Lotline):** no fabricated values — a field the
source didn't publish stays `null`; every record carries provenance (source,
retrieval time, publication time, extraction confidence, validation status,
processing history); no auth bypass, no ToS violations, no rate-limit evasion
(small pages + adaptive polling).

## Quick start

```bash
cd engine
uv sync                                        # Python 3.11+, pydantic, httpx
uv run pytest                                  # 22 tests
uv run python -m lotline_engine init           # create DB, seed 5 county sources
uv run python -m lotline_engine run-once --force   # one ingest cycle
uv run python -m lotline_engine run            # continuous adaptive mode
uv run python -m lotline_engine status         # per-source state
uv run python -m lotline_engine search --doc-type code_violation --limit 10
uv run python -m lotline_engine timeline --key "addr:5009 S LAFLIN ST|CHICAGO|IL|"
uv run python -m lotline_engine health         # adapter/schema-drift diagnostics
```

The DB lands at `engine/data/engine.db` (gitignored). With the Next dev server
running, open `http://localhost:3000/intel` — the dashboard polls
`/api/intel/feed`, which reads the same SQLite file via `node:sqlite`.

## Architecture

```
sources.py        seed registry — 5 keyless county sources (Chicago permits +
                  violations, Cook assessed values, Maricopa parcels, Miami-Dade
                  parcels). Adding a county = adding a SourceConfig, not code.
adapters/         protocol adapters: socrata.py, arcgis.py (base.py = ABC).
                  New protocol (RSS, CSV, REST) = one new adapter class.
scheduler.py      adaptive cadence per source: changes → poll faster; quiet →
                  back off; failures → exponential backoff + jitter, auto-resume.
                  State persists in scheduler_state (restart-safe).
pipeline.py       fetch (thread-pool fan-out) → change-detect (content hash) →
                  extract (field map) → normalize → validate → dedupe → link →
                  score → store → event feed. Idempotent end to end.
extract.py        declarative FieldMap extraction; confidence = observable field
                  coverage; optional AIExtractor seam (span extraction only —
                  may never invent values; default is a no-op).
normalize.py      deterministic USPS-style address + APN normalization so the
                  same property converges across sources.
distress.py       transparent weighted scoring with age decay; every point has
                  a reason string the UI shows verbatim.
storage.py        SQLite (WAL) — raw_records (immutable versions), records
                  (canonical), properties (linked timelines), events, fetch_log,
                  scheduler_state. WAL lets Next.js read while the engine writes.
health.py         diagnostics: failing adapters, confidence sag (schema drift),
                  identity-less records. Diagnoses; never circumvents.
```

## Incremental semantics

- Sources with an update timestamp (`updated_field`): bootstrap anchors at the
  present (newest page), then every poll fetches strictly `> watermark`.
- Sources without one: bounded head page; the content-hash guard makes
  re-ingestion free.
- Re-running any cycle with unchanged upstream data ingests **zero** records
  (verified in tests and against the live endpoints).

## Runs itself on this Mac

Two user LaunchAgents (in `~/Library/LaunchAgents/`, not in the repo):

- `com.lotline.engine` — `run-once` every 600s; the adaptive scheduler decides
  what's actually due. Log: `engine/data/engine-agent.log`.
- `com.lotline.web` — `next start -p 4600` (production build), KeepAlive, so
  `http://localhost:4600/intel` is always up. Log: `engine/data/web-agent.log`.

Manage with `launchctl bootout gui/501/<label>` / `launchctl bootstrap gui/501
~/Library/LaunchAgents/<label>.plist`. launchd does not wake a sleeping Mac —
the engine writes a `last_cycle_at` heartbeat every cycle, and the dashboard
shows an honest "no engine cycle since …" banner when it goes stale (>25 min)
instead of pretending the data is live.

## Scaling path

Local-first by design; the seams for cloud are already in place: the Store is
the single writer (swap SQLite → Postgres behind the same interface), fetch
fan-out is stateless (move to a work queue), and `/api/intel/feed` is the only
read surface the app depends on.
