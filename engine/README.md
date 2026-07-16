# lotline-engine

Autonomous ingestion engine for U.S. public property records — the data spine
behind Lotline's `/intel` page. It continuously discovers new records from
**legally accessible public sources only** (official open-data APIs — Socrata,
ArcGIS — plus official county PDF publications and statutorily published
legal notices), normalizes and validates them, links them into per-property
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
uv sync                                        # Python 3.11+, pydantic, httpx, pypdf
uv run pytest                                  # 32 tests
uv run python -m lotline_engine init           # create DB, seed the source registry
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
sources.py        seed registry — 11 keyless official sources: Chicago permits +
                  violations, Cook assessed values, Maricopa + Miami-Dade
                  parcels, LA City permits + code enforcement, and the LA/SoCal
                  distress sources below. Adding a county = adding a
                  SourceConfig, not code.
adapters/         protocol adapters: socrata.py, arcgis.py, notice_html.py
                  (public-notice portal listing + detail pages), pdf_list.py
                  (official PDF parcel lists) — base.py = ABC. New protocol
                  (RSS, CSV, REST) = one new adapter class.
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

## LA / SoCal distress sources — what's wired and why

No county open-data feed exists for LA foreclosure, tax delinquency, or
probate (Socrata/ArcGIS catalogs checked 2026-07-16); the engine uses the
official/statutory public channels instead:

- **Tax delinquency** (`la_ttc_tax_auctions`, PDF adapter): the LA County
  Treasurer & Tax Collector publishes tax-defaulted-property auction lists as
  text PDFs on ttc.lacounty.gov. The adapter scans the schedule page for list
  PDFs, downloads at most one new document per poll, and regex-extracts parcel
  rows (APN, item, sale amounts) — deterministic, no OCR, no AI.
- **Foreclosure / trustee sales** (`cpn_trustee_sales_socal`,
  `cpn_sheriff_sales_socal`, HTML adapter): California requires these notices
  to be *published* (Civil Code §2924f), and the CNPA statewide portal
  (capublicnotice.com) is the public-access channel. Its robots.txt allows
  category/advert pages (the /search/ endpoint is disallowed and never used)
  and asks for a 20-second crawl delay, which the adapter enforces per host
  across threads. Notice text carries APN, street address, sale date, and
  unpaid balance — extracted verbatim, so records link to LA permit/enforcement
  records by APN. A `require_text` content filter rejects the misfiled ads the
  portal's categories carry (storage-unit auctions, name changes).
- **Probate** (`cpn_probate_notices_socal`): LA Superior Court's case portal is
  terms-walled against automation, so it is deliberately **not** wired. The
  lawful channel is the published probate notices (Probate Code §8121) on the
  same portal; they carry no property address, so those records are honestly
  stored as SUSPECT (county-tagged, unlinked) rather than guessed at.
- The LASD sheriff-sale app (civil.lasd.org) is a Blazor-over-websocket UI with
  no pollable HTTP surface — also deliberately not wired; the published sheriff
  sale notices cover that signal.

## Scaling path

Local-first by design; the seams for cloud are already in place: the Store is
the single writer (swap SQLite → Postgres behind the same interface), fetch
fan-out is stateless (move to a work queue), and `/api/intel/feed` is the only
read surface the app depends on.
