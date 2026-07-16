"""Queue-based ingestion pipeline.

  discover → (scheduler picks due sources) → fetch → change-detect →
  extract → normalize → validate → dedupe → link → score → store → notify

Fetches fan out on a small thread pool (network-bound); all writes funnel
through the single SQLite writer thread (`process` runs on the main thread),
so the pipeline is safe, idempotent, and restartable at any point.
"""

from __future__ import annotations

import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass, field

from .adapters import adapter_for
from .distress import score_property
from .extract import AIExtractor, NullAIExtractor, extract_record
from .models import FetchBatch, SourceConfig, utcnow
from .scheduler import AdaptiveScheduler
from .storage import Store

MAX_FETCH_WORKERS = 4


@dataclass
class SourceRunResult:
    source_id: str
    ok: bool
    new: int = 0
    changed: int = 0
    unchanged: int = 0
    error: str | None = None
    duration_ms: int = 0
    touched_properties: set[str] = field(default_factory=set)


class Engine:
    def __init__(self, store: Store, ai: AIExtractor | None = None):
        self.store = store
        self.scheduler = AdaptiveScheduler(store)
        self.ai = ai or NullAIExtractor()

    # -- one full cycle ---------------------------------------------------------
    def run_once(self, only: list[str] | None = None, force: bool = False) -> list[SourceRunResult]:
        # heartbeat: recorded every cycle (even idle ones) so the dashboard can
        # honestly distinguish "nothing was due" from "the agent isn't running".
        self.store.set_meta("last_cycle_at", utcnow().isoformat())
        self.store.commit()
        sources = self.store.load_sources(enabled_only=True)
        if only:
            sources = [s for s in sources if s.id in only]
        due = sources if force else self.scheduler.due_sources(sources)
        if not due:
            return []

        # network fan-out — watermarks read up-front so SQLite stays on this thread
        watermarks = {cfg.id: self.scheduler.watermark(cfg.id) for cfg in due}
        batches: dict[str, tuple[SourceConfig, FetchBatch | Exception, int]] = {}
        with ThreadPoolExecutor(max_workers=MAX_FETCH_WORKERS) as pool:
            futs = {
                pool.submit(self._fetch, cfg, watermarks[cfg.id]): cfg
                for cfg in due
            }
            for fut in as_completed(futs):
                cfg = futs[fut]
                batches[cfg.id] = fut.result()

        # single-writer processing
        results = []
        for cfg in due:
            config, batch, duration_ms = batches[cfg.id]
            results.append(self._process(config, batch, duration_ms))
        return results

    def _fetch(self, cfg: SourceConfig, watermark: str | None) -> tuple[SourceConfig, FetchBatch | Exception, int]:
        started = time.monotonic()
        try:
            adapter = adapter_for(cfg)
            try:
                batch = adapter.fetch(cfg, watermark)
            finally:
                adapter.close()  # each fetch owns its client; don't leak pooled sockets to GC
            return cfg, batch, int((time.monotonic() - started) * 1000)
        except Exception as e:  # noqa: BLE001 — a broken source must not kill the cycle
            return cfg, e, int((time.monotonic() - started) * 1000)

    def _process(self, cfg: SourceConfig, batch: FetchBatch | Exception, duration_ms: int) -> SourceRunResult:
        res = SourceRunResult(source_id=cfg.id, ok=True, duration_ms=duration_ms)
        if isinstance(batch, Exception):
            res.ok = False
            res.error = f"{type(batch).__name__}: {batch}"
            self.store.log_fetch(cfg.id, ok=False, new=0, changed=0, duration_ms=duration_ms, error=res.error)
            self.store.add_event("source_error", cfg.id, detail=res.error[:300])
            self.scheduler.record_result(cfg, ok=False, found_changes=False, error=res.error[:500])
            self.store.commit()
            return res

        for raw in batch.records:
            if self.store.raw_seen(raw):
                res.unchanged += 1
                continue
            self.store.insert_raw(raw)
            rec = extract_record(raw, cfg, self.ai)
            outcome = self.store.upsert_record(rec)
            if outcome == "new":
                res.new += 1
                self.store.add_event("record_new", cfg.id, rec.record_id,
                                     detail=rec.summary or rec.address.line or rec.apn or "")
            elif outcome == "changed":
                res.changed += 1
                self.store.add_event("record_changed", cfg.id, rec.record_id,
                                     detail=rec.summary or rec.address.line or rec.apn or "")
            else:
                res.unchanged += 1
            self.store.link_property(rec)
            if rec.property_key:
                res.touched_properties.add(rec.property_key)

        # re-score only the properties this batch touched
        for key in res.touched_properties:
            score, reasons = score_property(self.store.property_records(key))
            self.store.set_distress(key, score, reasons)

        found = (res.new + res.changed) > 0
        self.store.log_fetch(cfg.id, ok=True, new=res.new, changed=res.changed, duration_ms=duration_ms)
        self.scheduler.record_result(cfg, ok=True, found_changes=found, new_watermark=batch.new_watermark)
        self.store.commit()
        return res

    # -- continuous mode ----------------------------------------------------------
    def run_forever(self, tick_s: float = 30.0) -> None:
        print("engine: continuous mode — Ctrl-C to stop")
        try:
            while True:
                results = self.run_once()
                for r in results:
                    status = "ok" if r.ok else f"ERROR {r.error}"
                    print(f"  [{r.source_id}] {status} new={r.new} changed={r.changed} unchanged={r.unchanged} ({r.duration_ms}ms)")
                time.sleep(tick_s)
        except KeyboardInterrupt:
            print("engine: stopped")
