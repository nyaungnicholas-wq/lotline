from lotline_engine.extract import extract_record
from lotline_engine.models import DocType, FieldMap, RawRecord, SourceConfig, SourceKind
from lotline_engine.storage import Store


def make_cfg() -> SourceConfig:
    return SourceConfig(
        id="test_src",
        name="Test Source",
        kind=SourceKind.SOCRATA,
        url="https://example.gov/resource/x.json",
        doc_type=DocType.CODE_VIOLATION,
        county="Cook",
        state="IL",
        field_map=FieldMap(
            id_field="id", address="address", city_literal="CHICAGO",
            state_literal="IL", published_at="violation_date", summary="description",
        ),
    )


def make_raw(rid: str = "v1", desc: str = "NO SMOKE DETECTOR") -> RawRecord:
    return RawRecord(
        source_id="test_src",
        source_record_id=rid,
        payload={"id": rid, "address": "123 Main St", "violation_date": "2026-07-10", "description": desc},
    )


def test_upsert_is_idempotent(tmp_path):
    store = Store(tmp_path / "t.db")
    cfg = make_cfg()
    store.upsert_source(cfg)

    raw = make_raw()
    rec = extract_record(raw, cfg)
    assert store.upsert_record(rec) == "new"
    assert store.upsert_record(rec) == "unchanged"

    # same record id, changed payload → changed
    raw2 = make_raw(desc="NO SMOKE DETECTOR - RESOLVED")
    rec2 = extract_record(raw2, cfg)
    assert store.upsert_record(rec2) == "changed"


def test_raw_seen_guard(tmp_path):
    store = Store(tmp_path / "t.db")
    raw = make_raw()
    assert not store.raw_seen(raw)
    store.insert_raw(raw)
    assert store.raw_seen(raw)
    # a changed payload is a new version, not seen
    assert not store.raw_seen(make_raw(desc="different"))


def test_linking_two_sources_one_property(tmp_path):
    store = Store(tmp_path / "t.db")
    cfg1 = make_cfg()
    cfg2 = make_cfg().model_copy(update={"id": "other_src", "doc_type": DocType.BUILDING_PERMIT})
    store.upsert_source(cfg1)
    store.upsert_source(cfg2)

    r1 = extract_record(make_raw(), cfg1)
    raw_b = RawRecord(
        source_id="other_src", source_record_id="p9",
        payload={"id": "p9", "address": "123 MAIN STREET", "violation_date": "2026-07-01", "description": "PERMIT"},
    )
    r2 = extract_record(raw_b, cfg2)
    assert r1.property_key == r2.property_key  # normalization converged

    store.upsert_record(r1); store.link_property(r1)
    store.upsert_record(r2); store.link_property(r2)
    prop = store.conn.execute("SELECT * FROM properties").fetchone()
    assert prop["record_count"] == 2


def test_search_filters(tmp_path):
    store = Store(tmp_path / "t.db")
    cfg = make_cfg()
    store.upsert_source(cfg)
    rec = extract_record(make_raw(), cfg)
    store.upsert_record(rec)
    store.commit()

    assert len(store.search_records(address="MAIN")) == 1
    assert len(store.search_records(zip_code="99999")) == 0
    assert len(store.search_records(doc_type="code_violation")) == 1
    assert len(store.search_records(doc_type="probate")) == 0
