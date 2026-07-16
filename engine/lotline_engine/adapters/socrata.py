"""Generic Socrata (SODA) adapter — covers every *.data.gov-style open-data
portal (Chicago, Cook County, DataSF, data.texas.gov, …).

Incremental strategy: filter on the source's declared `updated_field`
(`$where=field > 'watermark'`, ascending) so each poll only pulls what's new
since the last one. Sources without a usable timestamp get a bounded head
page ordered by `order_field`; content hashing downstream makes re-ingestion
a no-op.
"""

from __future__ import annotations

from ..models import FetchBatch, RawRecord, SourceConfig
from .base import SourceAdapter


class SocrataAdapter(SourceAdapter):
    kind = "socrata"

    def fetch(self, cfg: SourceConfig, watermark: str | None) -> FetchBatch:
        params: dict[str, str] = {"$limit": str(cfg.page_size)}
        params.update({k: str(v) for k, v in cfg.extra_params.items()})
        if cfg.updated_field:
            if watermark:
                # incremental: only rows updated since the last poll, oldest first.
                # Watermarks originate from remote payloads — escape quotes (SoQL
                # doubles them) so a hostile value can't rewrite the filter.
                safe_watermark = watermark.replace("'", "''")
                params["$order"] = f"{cfg.updated_field} ASC"
                params["$where"] = f"{cfg.updated_field} > '{safe_watermark}'"
            else:
                # bootstrap: anchor at the present — newest page, watermark = max seen.
                # Without this, a fresh source would crawl forward from the
                # dataset's epoch instead of feeling live.
                params["$order"] = f"{cfg.updated_field} DESC"
        elif cfg.order_field:
            params["$order"] = f"{cfg.order_field} DESC"

        resp = self.client.get(cfg.url, params=params)
        resp.raise_for_status()
        rows = resp.json()
        if not isinstance(rows, list):
            raise ValueError(f"unexpected Socrata response shape: {type(rows).__name__}")

        records: list[RawRecord] = []
        new_watermark = watermark
        for row in rows:
            rid = str(row.get(cfg.field_map.id_field) or "").strip()
            if not rid:
                continue  # a row we cannot identify is a row we cannot dedupe — skip, never guess
            records.append(RawRecord(source_id=cfg.id, source_record_id=rid, payload=row))
            if cfg.updated_field:
                v = str(row.get(cfg.updated_field) or "")
                if v and (new_watermark is None or v > new_watermark):
                    new_watermark = v

        return FetchBatch(
            records=records,
            new_watermark=new_watermark,
            exhausted=len(rows) < cfg.page_size,
        )
