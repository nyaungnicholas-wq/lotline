"""SQLite storage — WAL mode, idempotent upserts, full provenance.

One file (engine.db) holds raw payloads, canonical records, linked
properties, the event feed, per-source scheduler state, and the fetch log.
SQLite in WAL mode lets the Next.js app read the same file while the engine
writes — the local-first serving path.
"""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from .models import PropertyRecord, RawRecord, SourceConfig, utcnow

SCHEMA = """
CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  url TEXT NOT NULL,
  doc_type TEXT NOT NULL,
  county TEXT, state TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  config_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS raw_records (
  id INTEGER PRIMARY KEY,
  source_id TEXT NOT NULL,
  source_record_id TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  retrieved_at TEXT NOT NULL,
  published_at TEXT,
  payload_json TEXT NOT NULL,
  UNIQUE(source_id, source_record_id, content_hash)
);
CREATE TABLE IF NOT EXISTS records (
  record_id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL,
  source_record_id TEXT NOT NULL,
  doc_type TEXT NOT NULL,
  apn TEXT,
  address_line TEXT, city TEXT, state TEXT, zip TEXT, county TEXT,
  owner TEXT,
  event_date TEXT,
  amount REAL,
  summary TEXT,
  attributes_json TEXT NOT NULL DEFAULT '{}',
  property_key TEXT,
  confidence REAL NOT NULL DEFAULT 0,
  validation_status TEXT NOT NULL DEFAULT 'pending',
  published_at TEXT,
  retrieved_at TEXT NOT NULL,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  processing_json TEXT NOT NULL DEFAULT '[]',
  UNIQUE(source_id, source_record_id)
);
CREATE INDEX IF NOT EXISTS idx_records_property ON records(property_key);
CREATE INDEX IF NOT EXISTS idx_records_zip ON records(zip);
CREATE INDEX IF NOT EXISTS idx_records_apn ON records(apn);
CREATE INDEX IF NOT EXISTS idx_records_doctype ON records(doc_type);
CREATE INDEX IF NOT EXISTS idx_records_seen ON records(last_seen_at);
CREATE TABLE IF NOT EXISTS properties (
  property_key TEXT PRIMARY KEY,
  apn TEXT,
  address_line TEXT, city TEXT, state TEXT, zip TEXT, county TEXT,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  record_count INTEGER NOT NULL DEFAULT 0,
  distress_score REAL NOT NULL DEFAULT 0,
  distress_reasons_json TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  kind TEXT NOT NULL,             -- record_new | record_changed | source_error | source_recovered
  source_id TEXT NOT NULL,
  record_id TEXT,
  detail TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_events_at ON events(at);
CREATE TABLE IF NOT EXISTS scheduler_state (
  source_id TEXT PRIMARY KEY,
  last_checked_at TEXT,
  last_updated_at TEXT,           -- last time NEW/CHANGED data was seen
  next_due_at TEXT,
  interval_s REAL NOT NULL,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  watermark TEXT,
  last_error TEXT
);
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS fetch_log (
  id INTEGER PRIMARY KEY,
  source_id TEXT NOT NULL,
  at TEXT NOT NULL,
  ok INTEGER NOT NULL,
  new_count INTEGER NOT NULL DEFAULT 0,
  changed_count INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  error TEXT
);
"""


def _iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat()


class Store:
    def __init__(self, db_path: str | Path):
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.conn = sqlite3.connect(str(self.db_path))
        self.conn.row_factory = sqlite3.Row
        self.conn.execute("PRAGMA journal_mode=WAL")
        self.conn.execute("PRAGMA synchronous=NORMAL")
        self.conn.executescript(SCHEMA)
        self.conn.commit()

    def close(self) -> None:
        self.conn.close()

    # -- sources -------------------------------------------------------------
    def upsert_source(self, cfg: SourceConfig) -> None:
        self.conn.execute(
            """INSERT INTO sources(id,name,kind,url,doc_type,county,state,enabled,config_json)
               VALUES(?,?,?,?,?,?,?,?,?)
               ON CONFLICT(id) DO UPDATE SET name=excluded.name, kind=excluded.kind,
                 url=excluded.url, doc_type=excluded.doc_type, county=excluded.county,
                 state=excluded.state, enabled=excluded.enabled, config_json=excluded.config_json""",
            (cfg.id, cfg.name, cfg.kind.value, cfg.url, cfg.doc_type.value,
             cfg.county, cfg.state, int(cfg.enabled), cfg.model_dump_json()),
        )
        self.conn.execute(
            """INSERT INTO scheduler_state(source_id, interval_s) VALUES(?,?)
               ON CONFLICT(source_id) DO NOTHING""",
            (cfg.id, float(cfg.min_poll_s)),
        )
        self.conn.commit()

    def load_sources(self, enabled_only: bool = True) -> list[SourceConfig]:
        q = "SELECT config_json FROM sources"
        if enabled_only:
            q += " WHERE enabled=1"
        return [SourceConfig.model_validate_json(r["config_json"]) for r in self.conn.execute(q)]

    # -- raw + canonical records ----------------------------------------------
    def raw_seen(self, raw: RawRecord) -> bool:
        """True if this exact payload version was already ingested (idempotency guard)."""
        row = self.conn.execute(
            "SELECT 1 FROM raw_records WHERE source_id=? AND source_record_id=? AND content_hash=?",
            (raw.source_id, raw.source_record_id, raw.content_hash),
        ).fetchone()
        return row is not None

    def insert_raw(self, raw: RawRecord) -> None:
        self.conn.execute(
            """INSERT OR IGNORE INTO raw_records
               (source_id, source_record_id, content_hash, retrieved_at, published_at, payload_json)
               VALUES(?,?,?,?,?,?)""",
            (raw.source_id, raw.source_record_id, raw.content_hash,
             _iso(raw.retrieved_at), _iso(raw.published_at),
             json.dumps(raw.payload, sort_keys=True, default=str)),
        )

    def upsert_record(self, rec: PropertyRecord) -> str:
        """Insert or update a canonical record. Returns 'new' | 'changed' | 'unchanged'."""
        now = _iso(utcnow())
        existing = self.conn.execute(
            "SELECT content_hash FROM records WHERE record_id=?", (rec.record_id,)
        ).fetchone()
        p = rec.provenance
        if existing is None:
            self.conn.execute(
                """INSERT INTO records(record_id, source_id, source_record_id, doc_type, apn,
                     address_line, city, state, zip, county, owner, event_date, amount, summary,
                     attributes_json, property_key, confidence, validation_status,
                     published_at, retrieved_at, first_seen_at, last_seen_at, content_hash, processing_json)
                   VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (rec.record_id, p.source_id, rec.attributes.get("_source_record_id", ""),
                 rec.doc_type.value, rec.apn,
                 rec.address.line, rec.address.city, rec.address.state, rec.address.zip, rec.county,
                 rec.owner, _iso(rec.event_date), rec.amount, rec.summary,
                 json.dumps(rec.attributes, default=str), rec.property_key,
                 p.confidence, p.validation_status.value,
                 _iso(p.published_at), _iso(p.retrieved_at), now, now, rec.content_hash,
                 json.dumps([s.model_dump(mode="json") for s in p.processing_history])),
            )
            return "new"
        if existing["content_hash"] == rec.content_hash:
            self.conn.execute("UPDATE records SET last_seen_at=? WHERE record_id=?", (now, rec.record_id))
            return "unchanged"
        self.conn.execute(
            """UPDATE records SET doc_type=?, apn=?, address_line=?, city=?, state=?, zip=?, county=?,
                 owner=?, event_date=?, amount=?, summary=?, attributes_json=?, property_key=?,
                 confidence=?, validation_status=?, published_at=?, retrieved_at=?,
                 last_seen_at=?, content_hash=?, processing_json=?
               WHERE record_id=?""",
            (rec.doc_type.value, rec.apn,
             rec.address.line, rec.address.city, rec.address.state, rec.address.zip, rec.county,
             rec.owner, _iso(rec.event_date), rec.amount, rec.summary,
             json.dumps(rec.attributes, default=str), rec.property_key,
             p.confidence, p.validation_status.value,
             _iso(p.published_at), _iso(p.retrieved_at), now, rec.content_hash,
             json.dumps([s.model_dump(mode="json") for s in p.processing_history]),
             rec.record_id),
        )
        return "changed"

    # -- properties (linking) --------------------------------------------------
    def link_property(self, rec: PropertyRecord) -> None:
        if not rec.property_key:
            return
        now = _iso(utcnow())
        self.conn.execute(
            """INSERT INTO properties(property_key, apn, address_line, city, state, zip, county,
                 first_seen_at, last_seen_at, record_count)
               VALUES(?,?,?,?,?,?,?,?,?,0)
               ON CONFLICT(property_key) DO UPDATE SET
                 last_seen_at=excluded.last_seen_at,
                 apn=COALESCE(properties.apn, excluded.apn),
                 address_line=COALESCE(properties.address_line, excluded.address_line),
                 city=COALESCE(properties.city, excluded.city),
                 state=COALESCE(properties.state, excluded.state),
                 zip=COALESCE(properties.zip, excluded.zip),
                 county=COALESCE(properties.county, excluded.county)""",
            (rec.property_key, rec.apn, rec.address.line, rec.address.city,
             rec.address.state, rec.address.zip, rec.county, now, now),
        )
        self.conn.execute(
            """UPDATE properties SET record_count=
                 (SELECT COUNT(*) FROM records WHERE property_key=?)
               WHERE property_key=?""",
            (rec.property_key, rec.property_key),
        )

    def set_distress(self, property_key: str, score: float, reasons: list[str]) -> None:
        self.conn.execute(
            "UPDATE properties SET distress_score=?, distress_reasons_json=? WHERE property_key=?",
            (score, json.dumps(reasons), property_key),
        )

    def property_records(self, property_key: str) -> list[sqlite3.Row]:
        return list(self.conn.execute(
            "SELECT * FROM records WHERE property_key=? ORDER BY COALESCE(event_date, published_at, retrieved_at)",
            (property_key,),
        ))

    # -- events / scheduler / log ----------------------------------------------
    def add_event(self, kind: str, source_id: str, record_id: str | None = None, detail: str = "") -> None:
        self.conn.execute(
            "INSERT INTO events(at, kind, source_id, record_id, detail) VALUES(?,?,?,?,?)",
            (_iso(utcnow()), kind, source_id, record_id, detail),
        )

    def get_scheduler_state(self, source_id: str) -> sqlite3.Row | None:
        return self.conn.execute(
            "SELECT * FROM scheduler_state WHERE source_id=?", (source_id,)
        ).fetchone()

    def save_scheduler_state(
        self, source_id: str, *, last_checked_at: datetime | None, last_updated_at: datetime | None,
        next_due_at: datetime | None, interval_s: float, consecutive_failures: int,
        watermark: str | None, last_error: str | None,
    ) -> None:
        self.conn.execute(
            """INSERT INTO scheduler_state(source_id, last_checked_at, last_updated_at, next_due_at,
                 interval_s, consecutive_failures, watermark, last_error)
               VALUES(?,?,?,?,?,?,?,?)
               ON CONFLICT(source_id) DO UPDATE SET
                 last_checked_at=excluded.last_checked_at,
                 last_updated_at=COALESCE(excluded.last_updated_at, scheduler_state.last_updated_at),
                 next_due_at=excluded.next_due_at, interval_s=excluded.interval_s,
                 consecutive_failures=excluded.consecutive_failures,
                 watermark=COALESCE(excluded.watermark, scheduler_state.watermark),
                 last_error=excluded.last_error""",
            (source_id, _iso(last_checked_at), _iso(last_updated_at), _iso(next_due_at),
             interval_s, consecutive_failures, watermark, last_error),
        )

    def set_meta(self, key: str, value: str) -> None:
        self.conn.execute(
            "INSERT INTO meta(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            (key, value),
        )

    def get_meta(self, key: str) -> str | None:
        row = self.conn.execute("SELECT value FROM meta WHERE key=?", (key,)).fetchone()
        return row["value"] if row else None

    def log_fetch(self, source_id: str, ok: bool, new: int, changed: int,
                  duration_ms: int, error: str | None = None) -> None:
        self.conn.execute(
            "INSERT INTO fetch_log(source_id, at, ok, new_count, changed_count, duration_ms, error) VALUES(?,?,?,?,?,?,?)",
            (source_id, _iso(utcnow()), int(ok), new, changed, duration_ms, error),
        )

    def commit(self) -> None:
        self.conn.commit()

    # -- search ------------------------------------------------------------------
    def search_records(
        self, *, address: str | None = None, apn: str | None = None, zip_code: str | None = None,
        county: str | None = None, state: str | None = None, doc_type: str | None = None,
        owner: str | None = None, since: str | None = None, limit: int = 50,
    ) -> list[sqlite3.Row]:
        clauses, args = [], []
        if address:
            clauses.append("address_line LIKE ?"); args.append(f"%{address.upper()}%")
        if apn:
            clauses.append("apn=?"); args.append(apn)
        if zip_code:
            clauses.append("zip=?"); args.append(zip_code)
        if county:
            clauses.append("county=?"); args.append(county)
        if state:
            clauses.append("state=?"); args.append(state.upper())
        if doc_type:
            clauses.append("doc_type=?"); args.append(doc_type)
        if owner:
            clauses.append("owner LIKE ?"); args.append(f"%{owner.upper()}%")
        if since:
            clauses.append("COALESCE(event_date, published_at, retrieved_at) >= ?"); args.append(since)
        where = ("WHERE " + " AND ".join(clauses)) if clauses else ""
        q = f"""SELECT * FROM records {where}
                ORDER BY COALESCE(event_date, published_at, retrieved_at) DESC LIMIT ?"""
        args.append(limit)
        return list(self.conn.execute(q, args))
