import random
from datetime import datetime, timedelta, timezone

from lotline_engine.models import DocType, FieldMap, SourceConfig, SourceKind
from lotline_engine.scheduler import AdaptiveScheduler
from lotline_engine.storage import Store


def cfg(min_poll=100, max_poll=10_000) -> SourceConfig:
    return SourceConfig(
        id="s1", name="S", kind=SourceKind.SOCRATA, url="https://x.gov/r.json",
        doc_type=DocType.BUILDING_PERMIT, min_poll_s=min_poll, max_poll_s=max_poll,
        field_map=FieldMap(id_field="id"),
    )


def make(tmp_path):
    store = Store(tmp_path / "t.db")
    c = cfg()
    store.upsert_source(c)
    return store, AdaptiveScheduler(store, rng=random.Random(42)), c


def test_new_source_is_immediately_due(tmp_path):
    store, sched, c = make(tmp_path)
    assert sched.due_sources([c]) == [c]


def test_empty_fetches_back_off_and_changes_speed_up(tmp_path):
    store, sched, c = make(tmp_path)
    now = datetime(2026, 7, 16, tzinfo=timezone.utc)

    sched.record_result(c, ok=True, found_changes=False, now=now)
    i1 = store.get_scheduler_state("s1")["interval_s"]
    sched.record_result(c, ok=True, found_changes=False, now=now)
    i2 = store.get_scheduler_state("s1")["interval_s"]
    assert i2 > i1  # backing off

    sched.record_result(c, ok=True, found_changes=True, now=now)
    i3 = store.get_scheduler_state("s1")["interval_s"]
    assert i3 < i2  # active source polls faster
    assert i3 >= c.min_poll_s


def test_interval_clamped_to_max(tmp_path):
    store, sched, c = make(tmp_path)
    for _ in range(30):
        sched.record_result(c, ok=True, found_changes=False)
    assert store.get_scheduler_state("s1")["interval_s"] <= c.max_poll_s


def test_failures_backoff_and_recovery_resumes(tmp_path):
    store, sched, c = make(tmp_path)
    sched.record_result(c, ok=False, found_changes=False, error="HTTP 503")
    sched.record_result(c, ok=False, found_changes=False, error="HTTP 503")
    st = store.get_scheduler_state("s1")
    assert st["consecutive_failures"] == 2
    assert st["last_error"] == "HTTP 503"

    sched.record_result(c, ok=True, found_changes=True)
    st = store.get_scheduler_state("s1")
    assert st["consecutive_failures"] == 0  # auto-resume
    events = [r["kind"] for r in store.conn.execute("SELECT kind FROM events")]
    assert "source_recovered" in events


def test_not_due_until_next_due_at(tmp_path):
    store, sched, c = make(tmp_path)
    now = datetime(2026, 7, 16, tzinfo=timezone.utc)
    sched.record_result(c, ok=True, found_changes=False, now=now)
    assert sched.due_sources([c], now=now + timedelta(seconds=1)) == []
    assert sched.due_sources([c], now=now + timedelta(days=2)) == [c]


def test_watermark_persists(tmp_path):
    store, sched, c = make(tmp_path)
    sched.record_result(c, ok=True, found_changes=True, new_watermark="2026-07-15T00:00:00")
    assert sched.watermark("s1") == "2026-07-15T00:00:00"
    # a failed fetch must not erase the watermark
    sched.record_result(c, ok=False, found_changes=False, error="boom")
    assert sched.watermark("s1") == "2026-07-15T00:00:00"
