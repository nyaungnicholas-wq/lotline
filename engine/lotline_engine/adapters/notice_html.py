"""Public-notice portal adapter (HTML category listing + notice detail pages).

California law requires the distress notices this engine cares about to be
*published*: trustee-sale notices (Civil Code §2924f), sheriff's execution
sales, and probate notices (Probate Code §8121) must run in an adjudicated
newspaper, and the newspapers post them to the CNPA statewide portal
(capublicnotice.com) — the public-access channel the Legislature intended.
That makes this the legal, keyless path to foreclosure and probate signals
that no county open-data portal carries.

Politeness / legality contract (verified against the live site 2026-07-16):
- robots.txt allows category and advert pages; its /search/ endpoint is
  disallowed and this adapter never touches it.
- robots.txt asks for a 20-second crawl delay; enforced here per host and
  shared across adapter instances/threads, covering both the category page
  and every detail fetch.
- One poll = one category-page GET + at most `detail_max` detail GETs, and
  detail pages are only fetched for notices in the configured counties.

Extraction is verbatim: fields (APN, street address, sale date, amounts) are
regex spans over the published notice text; anything the notice doesn't
state stays None.
"""

from __future__ import annotations

import html as htmlmod
import re
import threading
import time
from datetime import datetime, timezone
from urllib.parse import urlsplit

import httpx

from ..models import FetchBatch, RawRecord, SourceConfig
from .base import SourceAdapter

_PANEL_SPLIT = re.compile(r'class="panel panel-result"')
_TIME_RE = re.compile(r'<time datetime="([^"]+)"')
_DESC_RE = re.compile(r'class="description media-body linkify">(.*?)</span>', re.S)
_REFCODE_RE = re.compile(r"Refcode:\s*#?\s*([\w./-]+)")
_ID_RE = re.compile(r'value="([^"]+)" id="advertId_')
_SOURCE_RE = re.compile(r'value="([^"]*)" id="advertSource_')
_SUBCAT_RE = re.compile(r'value="([^"]*)" id="advertSubCategory_')
_LOCATION_RE = re.compile(r'value="([^"]*)" id="advertLocation_')

# Full notice text lives in the detail page's JSON-LD block (their JSON has
# unescaped quotes, so this is a tolerant span grab, not a JSON parse).
_LDJSON_RE = re.compile(r'<script type="application/ld\+json">(.*?)</script>', re.S)
_LD_DESC_RE = re.compile(r'"description":\s*"(.*)"\s*[,}]', re.S)
_META_DESC_RE = re.compile(r'<meta name="description" content="([^"]*)"')

MAX_NOTICE_TEXT = 20_000

# Verbatim span extraction from published notice text. Notices that don't
# carry a field (probate notices have no street address) simply yield None.
_NOTICE_FIELD_PATTERNS: dict[str, re.Pattern[str]] = {
    "apn": re.compile(
        r"(?:A\.?\s?P\.?\s?N\.?|Assessor'?s\s+Parcel\s+No\.?)"
        r"\s*(?:#\.?|No\.?|Number)?\s*\.?\s*:?\s*([0-9][0-9\- ]{5,18}[0-9])",
        re.I,
    ),
    "street_address": re.compile(
        r"(?:Street Address or other common designation of (?:the )?real property"
        r"|purported property address is|commonly known as)\s*:?\s*(.{5,140}?)"
        r"(?=\s*(?:Described as|Describing|A\.?\s?P\.?\s?N|Assessor|The undersigned"
        r"|Legal|Directions|$))",
        re.I,
    ),
    "sale_date": re.compile(r"Date of Sale\s*:?\s*(\d{1,2}/\d{1,2}/\d{4})"),
    "amount": re.compile(
        r"(?:unpaid balance and other charges|unpaid balance of the obligation)"
        r"[^$]{0,120}\$\s*([\d,]+(?:\.\d{2})?)",
        re.I,
    ),
    "case_number": re.compile(r"Case (?:No|Number)\.?\s*:?\s*([A-Za-z0-9-]{4,24})", re.I),
}
_ZIP_TAIL_RE = re.compile(r"(\d{5})(?:-\d{4})?\s*\.?\s*$")
_STATE_ZIP_TAIL_RE = re.compile(r"[,\s]+(?:CALIFORNIA|CA)[,\s]*(?:\d{5}(?:-\d{4})?)?\s*\.?\s*$", re.I)

# One request at a time per host, spaced by the host's crawl delay — shared
# across adapter instances and pipeline threads.
_HOST_LOCKS: dict[str, threading.Lock] = {}
_HOST_LAST: dict[str, float] = {}
_REGISTRY_LOCK = threading.Lock()


def _decode_watermark(watermark: str | None) -> tuple[str | None, set[str]]:
    """Watermark = 'YYYY-MM-DD|id1,id2' — the newest fully-processed post date
    plus the ids already processed on that date (post dates are day-granular,
    so a date alone can't mark same-day notices as done)."""
    if not watermark:
        return None, set()
    date, _, ids = watermark.partition("|")
    return date or None, {i for i in ids.split(",") if i}


def _encode_watermark(date: str, ids: set[str]) -> str:
    return f"{date}|{','.join(sorted(ids))}"


def _strip_tags(fragment: str) -> str:
    text = htmlmod.unescape(re.sub(r"<[^>]+>", " ", fragment))
    return re.sub(r"\s+", " ", text).strip()


class NoticePortalAdapter(SourceAdapter):
    kind = "html"

    def _polite_get(self, url: str, delay_s: float) -> httpx.Response:
        host = urlsplit(url).netloc
        with _REGISTRY_LOCK:
            lock = _HOST_LOCKS.setdefault(host, threading.Lock())
        with lock:
            wait = _HOST_LAST.get(host, 0.0) + delay_s - time.monotonic()
            if wait > 0:
                time.sleep(wait)
            try:
                return self.client.get(url)
            finally:
                _HOST_LAST[host] = time.monotonic()

    # -- category page --------------------------------------------------------
    def _parse_panels(self, page_html: str, base_url: str) -> list[dict]:
        parts = urlsplit(base_url)
        origin = f"{parts.scheme}://{parts.netloc}"
        items: list[dict] = []
        for block in _PANEL_SPLIT.split(page_html)[1:]:
            def g(rex: re.Pattern[str]) -> str | None:
                m = rex.search(block)
                v = m.group(1).strip() if m else None
                return v or None

            advert_id = g(_ID_RE)
            if not advert_id:
                continue
            time_attr = g(_TIME_RE) or ""
            desc_m = _DESC_RE.search(block)
            items.append({
                "advert_id": advert_id,
                "newspaper": g(_SOURCE_RE),
                "subcategory": g(_SUBCAT_RE),
                "county_location": g(_LOCATION_RE),
                "post_date": time_attr[:10] or None,  # "2026-07-16 00:00:00.0" → date
                "excerpt": _strip_tags(desc_m.group(1)) if desc_m else None,
                "refcode": g(_REFCODE_RE),
                "detail_url": f"{origin}/advert/-{advert_id}",
            })
        return items

    # -- detail page -----------------------------------------------------------
    def _notice_text(self, detail_html: str) -> str | None:
        ld = _LDJSON_RE.search(detail_html)
        if ld:
            m = _LD_DESC_RE.search(ld.group(1))
            if m:
                return _strip_tags(m.group(1))[:MAX_NOTICE_TEXT]
        m = _META_DESC_RE.search(detail_html)  # truncated but still verbatim
        return _strip_tags(m.group(1))[:MAX_NOTICE_TEXT] if m else None

    @staticmethod
    def _extract_notice_fields(text: str) -> dict:
        out: dict = {}
        for name, rex in _NOTICE_FIELD_PATTERNS.items():
            m = rex.search(text)
            if m:
                out[name] = m.group(1).strip().rstrip(".,;")
        street = out.get("street_address")
        if street:
            z = _ZIP_TAIL_RE.search(street)
            if z:
                out["zip"] = z.group(1)
            # keep the address line free of the state/zip tail the notices append
            out["street_address"] = _STATE_ZIP_TAIL_RE.sub("", street).strip() or street
        return out

    # -- fetch ------------------------------------------------------------------
    def fetch(self, cfg: SourceConfig, watermark: str | None) -> FetchBatch:
        p = cfg.extra_params
        locations = {s.strip() for s in str(p.get("locations", "")).split(",") if s.strip()}
        detail_max = int(p.get("detail_max", 3))
        delay_s = float(p.get("crawl_delay_s", 20))
        # newspapers misfile ads, so a category page can carry storage-unit
        # auctions or name-change petitions; the notice text itself is the only
        # reliable discriminator — require it to match before ingesting
        require_text = re.compile(str(p["require_text"])) if p.get("require_text") else None

        resp = self._polite_get(cfg.url, delay_s)
        resp.raise_for_status()
        items = self._parse_panels(resp.text, cfg.url)
        if locations:
            items = [i for i in items if i["county_location"] in locations]
        if require_text:
            items = [i for i in items if require_text.search(i["excerpt"] or "")]
        items = [i for i in items if i["post_date"]]

        wm_date, wm_ids = _decode_watermark(watermark)
        if wm_date:
            fresh = [
                i for i in items
                if i["post_date"] > wm_date
                or (i["post_date"] == wm_date and i["advert_id"] not in wm_ids)
            ]
        else:
            fresh = list(items)
        fresh.sort(key=lambda i: (i["post_date"], i["advert_id"]))
        if wm_date is None:
            # bootstrap anchors at the present, like the other adapters: take the
            # newest few and don't backfill the rest of page one
            take = fresh[-detail_max:]
            exhausted = True
        else:
            # incremental drains oldest-first so the detail cap never skips a notice
            take = fresh[:detail_max]
            exhausted = len(fresh) <= len(take)

        records: list[RawRecord] = []
        for item in take:
            payload = dict(item)
            try:
                detail = self._polite_get(item["detail_url"], delay_s)
                detail.raise_for_status()
                text = self._notice_text(detail.text)
                if text:
                    payload["notice_text"] = text
                    payload.update(self._extract_notice_fields(text))
            except httpx.HTTPError:
                # keep the listing-level record; the notice text just stays absent
                pass
            published = None
            try:
                published = datetime.strptime(item["post_date"], "%Y-%m-%d").replace(tzinfo=timezone.utc)
            except ValueError:
                pass
            records.append(RawRecord(
                source_id=cfg.id,
                source_record_id=item["advert_id"],
                payload=payload,
                published_at=published,
            ))

        new_watermark = watermark
        if take:
            max_date = max(i["post_date"] for i in take)
            ids = {i["advert_id"] for i in take if i["post_date"] == max_date}
            if wm_date == max_date:
                ids |= wm_ids
            new_watermark = _encode_watermark(max_date, ids)

        return FetchBatch(
            records=records,
            new_watermark=new_watermark,
            exhausted=exhausted,
        )
