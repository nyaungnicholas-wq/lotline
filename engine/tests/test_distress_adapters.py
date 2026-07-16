"""LA/SoCal distress adapters: CNPA notice portal (HTML) + TTC PDF lists.

Fixtures are trimmed copies of the live pages/documents (fetched 2026-07-16):
the CNPA trustee-sale category page, one real LA trustee-sale notice detail
page, the TTC auctions index, and the extracted text of the real 2025C
excess-proceeds listing PDF.
"""

import json
from pathlib import Path

import httpx
import pytest

from lotline_engine.adapters.notice_html import NoticePortalAdapter
from lotline_engine.adapters.pdf_list import PdfListAdapter
from lotline_engine.extract import extract_record
from lotline_engine.models import DocType, ValidationStatus
from lotline_engine.sources import DEFAULT_SOURCES

FIXTURES = Path(__file__).parent / "fixtures"
SRC = {s.id: s for s in DEFAULT_SOURCES}

CATEGORY_HTML = (FIXTURES / "cpn_category.html").read_text()
DETAIL_HTML = (FIXTURES / "cpn_detail.html").read_text()
TTC_INDEX_HTML = (FIXTURES / "ttc_index.html").read_text()
TTC_PDF_TEXT = (FIXTURES / "ttc_ep_text.txt").read_text()


def _cpn_client(hits: list[str]) -> httpx.Client:
    def handler(request: httpx.Request) -> httpx.Response:
        hits.append(str(request.url))
        if "/advert/" in request.url.path:
            return httpx.Response(200, text=DETAIL_HTML)
        return httpx.Response(200, text=CATEGORY_HTML)

    return httpx.Client(transport=httpx.MockTransport(handler))


def _trustee_cfg():
    cfg = SRC["cpn_trustee_sales_socal"].model_copy(deep=True)
    cfg.extra_params["crawl_delay_s"] = 0  # no sleeping in tests
    return cfg


def test_notice_portal_filters_counties_and_fetches_details():
    hits: list[str] = []
    cfg = _trustee_cfg()
    batch = NoticePortalAdapter(client=_cpn_client(hits)).fetch(cfg, watermark=None)

    # fixture holds LA + Riverside + Solano panels; Solano is filtered out
    ids = {r.source_record_id for r in batch.records}
    assert ids == {"Notices_985479", "Notices_987824"}
    assert not any("983168" in h for h in hits)  # no detail fetch for filtered county

    la = next(r for r in batch.records if r.source_record_id == "Notices_985479")
    assert la.payload["county_location"] == "Los Angeles"
    assert la.payload["subcategory"] == "Notice of Trustee Sale"
    # detail text was fetched and fields extracted verbatim from the notice
    assert la.payload["apn"] == "8304015083"
    assert la.payload["street_address"].startswith("3711 TOWNE PARK CIRCLE POMONA")
    assert la.payload["zip"] == "91767"
    assert la.payload["sale_date"] == "8/25/2026"
    assert la.payload["amount"] == "301,171.66"
    assert "NOTICE OF TRUSTEE'S SALE" in la.payload["notice_text"]


def test_notice_portal_watermark_makes_refetch_empty():
    hits: list[str] = []
    cfg = _trustee_cfg()
    adapter = NoticePortalAdapter(client=_cpn_client(hits))
    first = adapter.fetch(cfg, watermark=None)
    assert first.new_watermark and "|" in first.new_watermark

    second = adapter.fetch(cfg, watermark=first.new_watermark)
    assert second.records == []
    assert second.new_watermark == first.new_watermark
    assert second.exhausted


def test_notice_portal_bootstrap_anchors_at_present():
    """Bootstrap with a small detail cap takes the newest and reports exhausted."""
    cfg = _trustee_cfg()
    cfg.extra_params["detail_max"] = 1
    batch = NoticePortalAdapter(client=_cpn_client([])).fetch(cfg, watermark=None)
    assert [r.source_record_id for r in batch.records] == ["Notices_985479"]  # newest
    assert batch.exhausted


def test_notice_portal_incremental_drains_oldest_first_without_skipping():
    """From an old watermark, detail_max=1 drains one notice per cycle, oldest
    first, and the watermark never jumps past an unprocessed notice."""
    cfg = _trustee_cfg()
    cfg.extra_params["detail_max"] = 1
    adapter = NoticePortalAdapter(client=_cpn_client([]))

    first = adapter.fetch(cfg, watermark="2026-07-01|")
    assert [r.source_record_id for r in first.records] == ["Notices_987824"]  # 07-15
    assert not first.exhausted

    second = adapter.fetch(cfg, watermark=first.new_watermark)
    assert [r.source_record_id for r in second.records] == ["Notices_985479"]  # 07-16
    assert second.exhausted

    third = adapter.fetch(cfg, watermark=second.new_watermark)
    assert third.records == [] and third.exhausted


def test_require_text_rejects_misfiled_notices():
    """The portal's categories carry misfiled ads (storage auctions, name
    changes); only notices whose text matches require_text are ingested."""
    cfg = _trustee_cfg()  # require_text matches "TRUSTEE'S SALE" in every fixture panel
    batch = NoticePortalAdapter(client=_cpn_client([])).fetch(cfg, watermark=None)
    assert len(batch.records) == 2

    cfg.extra_params["require_text"] = r"(?i)sheriff'?s\s+sale"  # matches none
    hits: list[str] = []
    empty = NoticePortalAdapter(client=_cpn_client(hits)).fetch(cfg, watermark=None)
    assert empty.records == []
    assert not any("/advert/" in h for h in hits)  # no detail fetch for rejected panels


def test_trustee_notice_extraction_links_by_apn():
    cfg = _trustee_cfg()
    batch = NoticePortalAdapter(client=_cpn_client([])).fetch(cfg, watermark=None)
    la = next(r for r in batch.records if r.source_record_id == "Notices_985479")
    rec = extract_record(la, cfg)

    assert rec.doc_type is DocType.NOTICE_OF_TRUSTEE_SALE
    assert rec.apn == "8304015083"
    assert rec.county == "Los Angeles"  # from the notice, not the config
    assert rec.property_key == "apn:LOS_ANGELES:8304015083"  # links to LA permit sources
    assert rec.address.zip == "91767"
    assert rec.amount == 301171.66
    assert rec.event_date is not None and rec.event_date.year == 2026
    assert rec.provenance.validation_status is ValidationStatus.VALID
    assert rec.provenance.confidence == 1.0
    assert rec.owner is None  # never guessed
    assert rec.attributes["sale_date"] == "8/25/2026"


class _StubPdfAdapter(PdfListAdapter):
    def _pdf_text(self, data: bytes) -> str:  # noqa: ARG002 — fixture text stands in for pypdf
        return TTC_PDF_TEXT


def _ttc_client(hits: list[str]) -> httpx.Client:
    def handler(request: httpx.Request) -> httpx.Response:
        hits.append(str(request.url))
        if str(request.url).endswith(".pdf"):
            return httpx.Response(200, content=b"%PDF-stub")
        return httpx.Response(200, text=TTC_INDEX_HTML)

    return httpx.Client(transport=httpx.MockTransport(handler))


def test_pdf_adapter_parses_rows_and_watermarks_urls():
    hits: list[str] = []
    cfg = SRC["la_ttc_tax_auctions"]
    adapter = _StubPdfAdapter(client=_ttc_client(hits))

    batch = adapter.fetch(cfg, watermark=None)
    # newest matching PDF first (2026/05 EP listing); terms guide + 2014 list excluded
    assert any("EP-Listing-Public-2025C.pdf" in h for h in hits)
    assert not any("Terms-and-Conditions" in h or "2014A" in h for h in hits)
    assert len(batch.records) == 30  # every row of the real 2025C listing
    assert not batch.exhausted  # the 2025B PDF is still unprocessed

    first = batch.records[0]
    assert first.payload["apn"] == "4106-018-016"
    assert first.payload["item"] == "1585"
    assert first.payload["price"] == "20,000.00"
    assert first.payload["doc_date"] == "2025-12-17"
    assert first.source_record_id == "EP-Listing-Public-2025C.pdf:4106-018-016-1585"

    again = adapter.fetch(cfg, watermark=batch.new_watermark)
    assert all("2025B" in r.payload["doc_url"] for r in again.records)
    done = adapter.fetch(cfg, watermark=again.new_watermark)
    assert done.records == [] and done.exhausted


def test_pdf_adapter_rejects_oversized_pdf(monkeypatch):
    """PDF downloads come from scraped hrefs — a multi-GB body must raise via
    the size-capped fetch path, never buffer unbounded into pypdf."""
    import lotline_engine.adapters.base as base
    monkeypatch.setattr(base, "MAX_RESPONSE_BYTES", 1024)

    def handler(request: httpx.Request) -> httpx.Response:
        if str(request.url).endswith(".pdf"):
            return httpx.Response(200, content=b"%" * 2048)
        return httpx.Response(200, text=TTC_INDEX_HTML)

    client = httpx.Client(transport=httpx.MockTransport(handler))
    with pytest.raises(ValueError, match="exceeded"):
        _StubPdfAdapter(client=client).fetch(SRC["la_ttc_tax_auctions"], watermark=None)


def test_ttc_row_extraction_scores_tax_delinquency():
    cfg = SRC["la_ttc_tax_auctions"]
    batch = _StubPdfAdapter(client=_ttc_client([])).fetch(cfg, watermark=None)
    rec = extract_record(batch.records[0], cfg)

    assert rec.doc_type is DocType.TAX_DELINQUENCY
    assert rec.apn == "4106018016"
    assert rec.property_key == "apn:LOS_ANGELES:4106018016"
    assert rec.county == "Los Angeles"
    assert rec.amount == 20000.0
    assert rec.event_date is not None and rec.event_date.month == 12
    assert rec.summary == "2025C Online Auction (December 17-18, 2025)"
    assert rec.provenance.validation_status is ValidationStatus.VALID


def test_notice_field_patterns_cover_both_trustee_dialects():
    """Trustee firms phrase the notice two ways; both must extract (verbatim,
    observed live on capublicnotice.com 2026-07-16)."""
    zbs = ("Estimated amount of unpaid balance and other charges: $301,171.66 "
           "Street Address or other common designation of real property: "
           "3711 TOWNE PARK CIRCLE POMONA, CALIFORNIA 91767 Described as follows: "
           "AS MORE FULLY DESCRIBED ON SAID DEED OF TRUST.A.P.N #.: 8304015083")
    qls = ("Amount of unpaid balance and other charges: $199,508.59 "
           "The purported property address is: 35422 CANTEEN, THOUSAND PALMS, CA 92276 "
           "Assessor's Parcel No. : 694-110-022")

    f1 = NoticePortalAdapter._extract_notice_fields(zbs)
    assert f1["apn"] == "8304015083"
    assert f1["street_address"] == "3711 TOWNE PARK CIRCLE POMONA"
    assert f1["zip"] == "91767"
    assert f1["amount"] == "301,171.66"

    f2 = NoticePortalAdapter._extract_notice_fields(qls)
    assert f2["apn"] == "694-110-022"
    assert f2["street_address"] == "35422 CANTEEN, THOUSAND PALMS"
    assert f2["zip"] == "92276"
    assert f2["amount"] == "199,508.59"


def test_probate_notice_without_address_is_suspect_not_guessed():
    """A notice with no address/APN must be stored as SUSPECT, never filled in."""
    cfg = SRC["cpn_probate_notices_socal"].model_copy(deep=True)
    from lotline_engine.models import RawRecord

    raw = RawRecord(
        source_id=cfg.id,
        source_record_id="Notices_000001",
        payload={
            "advert_id": "Notices_000001",
            "county_location": "Los Angeles",
            "post_date": "2026-07-16",
            "excerpt": "NOTICE OF PETITION TO ADMINISTER ESTATE OF JANE DOE",
            "notice_text": "NOTICE OF PETITION TO ADMINISTER ESTATE OF JANE DOE Case No. 26STPB01234 ...",
            "case_number": "26STPB01234",
        },
    )
    rec = extract_record(raw, cfg)
    assert rec.doc_type is DocType.PROBATE
    assert rec.apn is None and rec.address.line is None
    assert rec.property_key is None
    assert rec.provenance.validation_status is ValidationStatus.SUSPECT
    assert rec.county == "Los Angeles"
    assert rec.attributes["case_number"] == "26STPB01234"
