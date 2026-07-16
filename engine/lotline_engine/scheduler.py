"""Adaptive per-source scheduler.

Not a fixed poll loop: each source earns its own cadence from observed
behavior, persisted in scheduler_state so restarts resume where they left
off.

- yielded changes      → poll faster (interval shrinks toward min_poll_s)
- came back unchanged  → back off (interval grows toward max_poll_s)
- failed               → exponential backoff with jitter, never disabled;
                         first success resets the failure count (auto-resume)
"""

from __future__ import annotations

import random
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from .models import SourceConfig
from .storage import Store

SPEEDUP = 0.5   # multiply interval on a fetch that found changes
BACKOFF = 1.6   # multiply interval on an empty fetch
FAIL_BASE_S = 60.0


def _parse(dt: str | None) -> datetime | None:
    return datetime.fromisoformat(dt) if dt else None


@dataclass
class Decision:
    source_id: str
    due: bool
    next_due_at: datetime | None


class AdaptiveScheduler:
    def __init__(self, store: Store, rng: random.Random | None = None):
        self.store = store
        self.rng = rng or random.Random()

    def due_sources(self, sources: list[SourceConfig], now: datetime | None = None) -> list[SourceConfig]:
        now = now or datetime.now(timezone.utc)
        due: list[SourceConfig] = []
        for cfg in sources:
            state = self.store.get_scheduler_state(cfg.id)
            if state is None or state["next_due_at"] is None:
                due.append(cfg)
                continue
            if _parse(state["next_due_at"]) <= now:
                due.append(cfg)
        return due

    def watermark(self, source_id: str) -> str | None:
        state = self.store.get_scheduler_state(source_id)
        return state["watermark"] if state else None

    def record_result(
        self,
        cfg: SourceConfig,
        *,
        ok: bool,
        found_changes: bool,
        new_watermark: str | None = None,
        error: str | None = None,
        now: datetime | None = None,
    ) -> Decision:
        now = now or datetime.now(timezone.utc)
        state = self.store.get_scheduler_state(cfg.id)
        interval = float(state["interval_s"]) if state else float(cfg.min_poll_s)
        failures = int(state["consecutive_failures"]) if state else 0

        if not ok:
            failures += 1
            interval = min(FAIL_BASE_S * (2 ** min(failures, 10)), float(cfg.max_poll_s))
            interval *= 1 + self.rng.uniform(0, 0.25)  # jitter so failed sources don't stampede
        else:
            if failures > 0:
                self.store.add_event("source_recovered", cfg.id, detail=f"after {failures} failures")
            failures = 0
            if found_changes:
                interval = max(interval * SPEEDUP, float(cfg.min_poll_s))
            else:
                interval = min(max(interval, float(cfg.min_poll_s)) * BACKOFF, float(cfg.max_poll_s))

        next_due = now + timedelta(seconds=interval)
        self.store.save_scheduler_state(
            cfg.id,
            last_checked_at=now,
            last_updated_at=now if (ok and found_changes) else None,
            next_due_at=next_due,
            interval_s=interval,
            consecutive_failures=failures,
            watermark=new_watermark,
            last_error=error,
        )
        return Decision(source_id=cfg.id, due=False, next_due_at=next_due)
