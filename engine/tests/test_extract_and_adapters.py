import json
from pathlib import Path

import httpx
import pytest

from lotline_engine.adapters.socrata import SocrataAdapter
from lotline_engine.distress import score_property
from lotline_engine.extract import extract_record
from lotline_engine.models import DocType, RawRecord, ValidationStatus
from lotline_engine.pipeline import Engine
from lotline_engine.sources import DEFAULT_SOURCES
from lotline_engine.storage import Store

FIXTURES = Path(__file__).parent / "fixtures"
SRC = {s.id: s for s in DEFAULT_SOURCES}


def load(name: str) -> list[dict]:
    return json.loads((FIXTURES / name).read_text())


def test_chicago_violation_extraction():
    cfg = SRC["chicago_building_violations"]
    row = load("chicago_violations.json")[0]
    raw = RawRecord(source_id=cfg.id, source_record_id=row["id"], payload=row)
    rec = extract_record(raw, cfg)
    assert rec.doc_type is DocType.CODE_VIOLATION
    assert rec.address.line == "5910 N VIRGINIA AVE"
    assert rec.address.city == "CHICAGO"
    assert rec.address.state == "IL"
    assert rec.provenance.validation_status is ValidationStatus.VALID
    assert rec.provenance.confidence == 1.0
    assert rec.event_date is not None and rec.event_date.year == 2026
    assert rec.owner is None  # source has no owner → stays None, never guessed
    assert rec.property_key and rec.property_key.startswith("addr:")
    stages = [s.stage for s in rec.provenance.processing_history]
    assert stages == ["fetched", "extracted", "validated"]


def test_chicago_permit_template_address():
    cfg = SRC["chicago_building_permits"]
    row = load("chicago_permits.json")[0]
    raw = RawRecord(source_id=cfg.id, source_record_id=row["id"], payload=row)
    rec = extract_record(raw, cfg)
    assert rec.address.line == "2000 W BELMONT AVE"
    assert rec.amount == 100.0
    assert rec.attributes["permit_type"].startswith("PERMIT")


def test_cook_assessment_apn_only_is_valid():
    cfg = SRC["cook_assessed_values"]
    row = load("cook_values.json")[0]
    raw = RawRecord(source_id=cfg.id, source_record_id=row["row_id"], payload=row)
    rec = extract_record(raw, cfg)
    assert rec.apn == "32213210090000"
    assert rec.property_key == "apn:COOK:32213210090000"
    assert rec.provenance.validation_status is ValidationStatus.VALID
    # no date on this dataset → confidence honestly below 1
    assert rec.provenance.confidence < 1.0


def test_socrata_adapter_incremental_params_and_watermark():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["params"] = dict(request.url.params)
        return httpx.Response(200, json=load("chicago_violations.json"))

    client = httpx.Client(transport=httpx.MockTransport(handler))
    cfg = SRC["chicago_building_violations"]
    batch = SocrataAdapter(client=client).fetch(cfg, watermark="2026-07-01T00:00:00.000")

    # legacy plain-timestamp watermark: strict > filter, id tiebreak in $order
    assert seen["params"]["$where"] == "violation_last_modified_date > '2026-07-01T00:00:00.000'"
    assert seen["params"]["$order"] == "violation_last_modified_date ASC, id ASC"
    assert len(batch.records) == 1
    # new watermark is compound: max timestamp seen + id of that row
    assert batch.new_watermark == "2026-07-15T07:32:57.000|7516624"

    # compound watermark: same-timestamp rows past the last id are still fetched
    SocrataAdapter(client=client).fetch(cfg, watermark="2026-07-01T00:00:00.000|7000000")
    assert seen["params"]["$where"] == (
        "violation_last_modified_date > '2026-07-01T00:00:00.000'"
        " OR (violation_last_modified_date = '2026-07-01T00:00:00.000' AND id > '7000000')"
    )
    assert seen["params"]["$order"] == "violation_last_modified_date ASC, id ASC"

    # bootstrap (no watermark): newest page first, anchored at the present,
    # with the id tiebreak so the anchor page is the deterministic top-N by
    # the same compound key the incremental filter uses
    SocrataAdapter(client=client).fetch(cfg, watermark=None)
    assert seen["params"]["$order"] == "violation_last_modified_date DESC, id DESC"
    assert "$where" not in seen["params"]


def test_socrata_watermark_follows_server_order_not_python_max():
    """The watermark row is the last of the server-ordered ascending page:
    SODA's collation decides what the next page contains, so a Python
    byte-wise-larger id earlier in the page must not win ('b100' > 'B900'
    in Python, but ICU case-insensitive collation ordered 'B900' last)."""
    rows = [
        {"id": "b100", "violation_last_modified_date": "2026-07-10T00:00:00.000"},
        {"id": "B900", "violation_last_modified_date": "2026-07-10T00:00:00.000"},
        {"violation_last_modified_date": "2026-07-11T00:00:00.000"},  # unidentifiable — never the watermark
    ]
    client = httpx.Client(transport=httpx.MockTransport(
        lambda request: httpx.Response(200, json=rows)))
    cfg = SRC["chicago_building_violations"]

    batch = SocrataAdapter(client=client).fetch(cfg, watermark="2026-07-01T00:00:00.000|a")
    assert batch.new_watermark == "2026-07-10T00:00:00.000|B900"

    # bootstrap pages are DESC, so the server's max is the FIRST valid row
    rows.reverse()
    boot = SocrataAdapter(client=client).fetch(cfg, watermark=None)
    assert boot.new_watermark == "2026-07-10T00:00:00.000|B900"


def test_socrata_watermark_roundtrip_with_pipe_bearing_id():
    """Remote row ids may contain '|'; the decode split happens at the first
    pipe (after the pipe-free timestamp) so such ids round-trip intact."""
    seen = {}
    rows = [{"id": "CASE|2026-001", "violation_last_modified_date": "2026-07-10T00:00:00.000"}]

    def handler(request: httpx.Request) -> httpx.Response:
        seen["params"] = dict(request.url.params)
        return httpx.Response(200, json=rows)

    client = httpx.Client(transport=httpx.MockTransport(handler))
    cfg = SRC["chicago_building_violations"]

    batch = SocrataAdapter(client=client).fetch(cfg, watermark=None)
    assert batch.new_watermark == "2026-07-10T00:00:00.000|CASE|2026-001"

    SocrataAdapter(client=client).fetch(cfg, watermark=batch.new_watermark)
    assert seen["params"]["$where"] == (
        "violation_last_modified_date > '2026-07-10T00:00:00.000'"
        " OR (violation_last_modified_date = '2026-07-10T00:00:00.000'"
        " AND id > 'CASE|2026-001')"
    )


def test_adapter_get_caps_response_size(monkeypatch):
    """A hostile upstream returning an unbounded body must raise, not OOM."""
    import lotline_engine.adapters.base as base
    monkeypatch.setattr(base, "MAX_RESPONSE_BYTES", 1024)

    client = httpx.Client(transport=httpx.MockTransport(
        lambda request: httpx.Response(200, content=b"x" * 2048)))
    with pytest.raises(ValueError, match="exceeded"):
        SocrataAdapter(client=client).get("https://example.com/data.json")


def test_pipeline_closes_adapter_clients(tmp_path, monkeypatch):
    """Each per-fetch adapter owns its client; the pipeline must close it
    instead of leaking pooled sockets to GC."""
    rows = load("chicago_violations.json")
    created: list[httpx.Client] = []

    import lotline_engine.adapters.base as base
    real_client = httpx.Client

    def make_client(**kw):
        c = real_client(transport=httpx.MockTransport(
            lambda request: httpx.Response(200, json=rows)))
        created.append(c)
        return c

    monkeypatch.setattr(base.httpx, "Client", make_client)

    store = Store(tmp_path / "t.db")
    store.upsert_source(SRC["chicago_building_violations"])
    Engine(store).run_once(force=True)

    assert created and all(c.is_closed for c in created)


def test_pipeline_end_to_end_idempotent(tmp_path, monkeypatch):
    """Full run against a mocked source: second run ingests nothing new."""
    rows = load("chicago_violations.json")

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=rows)

    import lotline_engine.adapters.base as base
    real_client = httpx.Client
    monkeypatch.setattr(
        base.httpx, "Client",
        lambda **kw: real_client(transport=httpx.MockTransport(handler)),
    )

    store = Store(tmp_path / "t.db")
    store.upsert_source(SRC["chicago_building_violations"])
    engine = Engine(store)

    r1 = engine.run_once(force=True)[0]
    assert r1.ok and r1.new == 1 and r1.changed == 0

    r2 = engine.run_once(force=True)[0]
    assert r2.ok and r2.new == 0 and r2.changed == 0 and r2.unchanged == 1

    # heartbeat lands every cycle, even idle ones (dashboard "asleep" detection)
    assert store.get_meta("last_cycle_at") is not None
    engine.run_once()  # nothing due — heartbeat must still update
    assert store.get_meta("last_cycle_at") is not None

    prop = store.conn.execute("SELECT * FROM properties").fetchone()
    assert prop["distress_score"] > 0  # open violation scored, with reasons
    assert "code violation" in json.loads(prop["distress_reasons_json"])[0].lower()


def test_distress_score_is_explainable_and_bounded():
    class Row(dict):
        def __getitem__(self, k):
            return dict.__getitem__(self, k)

    recs = [
        Row(doc_type="foreclosure", event_date="2026-06-01T00:00:00+00:00", published_at=None),
        Row(doc_type="tax_delinquency", event_date="2026-05-01T00:00:00+00:00", published_at=None),
        Row(doc_type="assessment", event_date=None, published_at=None),
    ]
    score, reasons = score_property(recs)
    assert score == 65.0
    assert len(reasons) == 2
    assert all("(+" in r for r in reasons)
