"""PDF list adapter — official county pages that publish parcel lists as PDFs.

The LA County Treasurer & Tax Collector publishes its tax-defaulted-property
auction lists (property lists, sold-parcel lists, excess-proceeds listings)
as PDFs linked from ttc.lacounty.gov — there is no Socrata/ArcGIS feed for
tax delinquency in LA County (verified against the open-data catalogs
2026-07-16). These are text PDFs; rows extract deterministically with a
per-source regex — no OCR and no AI, so nothing can be invented.

One poll = one GET of the index page plus at most `max_docs` PDF downloads
that the watermark hasn't seen before. Row counts per PDF are not capped:
the document is already downloaded, so parsing every row costs the server
nothing, and skipping rows would silently lose records.

extra_params:
  link_pattern   regex an href must match to count as a list PDF
  row_pattern    regex with named groups, one match per parcel row
                 (group 'apn' and optional 'item' form the record id)
  max_docs       PDFs to download per poll (default 1)

Watermark = '|'-joined URLs already fully processed (newest 40 kept).
"""

from __future__ import annotations

import io
import re
from urllib.parse import urljoin

from ..models import FetchBatch, RawRecord, SourceConfig
from .base import SourceAdapter

_HREF_RE = re.compile(r'href="([^"]+)"')
_MONTHS = {m: i + 1 for i, m in enumerate(
    ["January", "February", "March", "April", "May", "June", "July",
     "August", "September", "October", "November", "December"])}
# "(December 17-18, 2025)" / "October 22, 2018" → first day, ISO
_TITLE_DATE_RE = re.compile(
    r"(January|February|March|April|May|June|July|August|September|October|November|December)"
    r"\s+(\d{1,2})(?:\s*[-–]\s*\d{1,2})?,\s*(\d{4})"
)
_WATERMARK_KEEP = 40


def _parse_title_date(text: str) -> str | None:
    m = _TITLE_DATE_RE.search(text)
    if not m:
        return None
    return f"{int(m.group(3)):04d}-{_MONTHS[m.group(1)]:02d}-{int(m.group(2)):02d}"


class PdfListAdapter(SourceAdapter):
    kind = "pdf"

    def _pdf_text(self, data: bytes) -> str:
        from pypdf import PdfReader  # deferred: only PDF sources pay the import

        reader = PdfReader(io.BytesIO(data))
        return "\n".join((page.extract_text() or "") for page in reader.pages)

    def fetch(self, cfg: SourceConfig, watermark: str | None) -> FetchBatch:
        p = cfg.extra_params
        link_re = re.compile(str(p["link_pattern"]))
        row_re = re.compile(str(p["row_pattern"]))
        max_docs = int(p.get("max_docs", 1))

        resp = self.client.get(cfg.url)
        resp.raise_for_status()
        links = {
            urljoin(cfg.url, href)
            for href in _HREF_RE.findall(resp.text)
            if link_re.search(href)
        }

        seen = set(watermark.split("|")) if watermark else set()
        # uploads paths carry /YYYY/MM/, so lexically-descending ≈ newest first
        candidates = sorted((u for u in links if u not in seen), reverse=True)

        records: list[RawRecord] = []
        processed: list[str] = []
        for url in candidates[:max_docs]:
            pdf = self.client.get(url)
            pdf.raise_for_status()
            text = self._pdf_text(pdf.content)
            doc_title = next((ln.strip() for ln in text.splitlines() if ln.strip()), None)
            doc_date = _parse_title_date(doc_title or text[:300])
            basename = url.rsplit("/", 1)[-1]
            for m in row_re.finditer(text):
                row = {k: v.strip() for k, v in m.groupdict().items() if v}
                rid = "-".join(x for x in (row.get("apn"), row.get("item")) if x)
                if not rid:
                    continue
                payload = {**row, "doc_url": url}
                if doc_title:
                    payload["doc_title"] = doc_title
                if doc_date:
                    payload["doc_date"] = doc_date
                records.append(RawRecord(
                    source_id=cfg.id,
                    source_record_id=f"{basename}:{rid}",
                    payload=payload,
                ))
            processed.append(url)

        new_watermark = watermark
        if processed:
            new_watermark = "|".join(sorted(seen | set(processed), reverse=True)[:_WATERMARK_KEEP])

        return FetchBatch(
            records=records,
            new_watermark=new_watermark,
            exhausted=len(candidates) <= len(processed),
        )
