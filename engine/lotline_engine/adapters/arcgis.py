"""Generic ArcGIS FeatureServer/MapServer query adapter.

Covers the county GIS layers (Maricopa AZ, Miami-Dade FL, most *.opendata.
arcgis.com portals). Incremental strategy: filter on an epoch-millis edit
field when the layer exposes one (EditDate/last_edited_date); otherwise a
bounded head page — downstream hashing keeps re-ingestion idempotent.
"""

from __future__ import annotations

import json

from ..models import FetchBatch, RawRecord, SourceConfig
from .base import SourceAdapter


class ArcGISAdapter(SourceAdapter):
    kind = "arcgis"

    def fetch(self, cfg: SourceConfig, watermark: str | None) -> FetchBatch:
        where = "1=1"
        if cfg.updated_field and watermark:
            # watermark came from remote payloads — only interpolate if numeric
            try:
                where = f"{cfg.updated_field} > {float(watermark)}"
            except ValueError:
                pass  # fall back to head page; hash dedupe keeps it idempotent
        params: dict[str, str] = {
            "f": "json",
            "where": where,
            "outFields": "*",
            "returnGeometry": "false",
            "resultRecordCount": str(cfg.page_size),
        }
        if cfg.updated_field:
            params["orderByFields"] = f"{cfg.updated_field} ASC"
        params.update({k: str(v) for k, v in cfg.extra_params.items()})

        resp = self.client.get(cfg.url, params=params)
        resp.raise_for_status()
        data = resp.json()
        if "error" in data:
            raise ValueError(f"ArcGIS error: {json.dumps(data['error'])[:200]}")
        features = data.get("features", [])

        records: list[RawRecord] = []
        new_watermark = watermark
        for feat in features:
            attrs = feat.get("attributes", {})
            rid = str(attrs.get(cfg.field_map.id_field) or "").strip()
            if not rid:
                continue
            records.append(RawRecord(source_id=cfg.id, source_record_id=rid, payload=attrs))
            if cfg.updated_field:
                v = attrs.get(cfg.updated_field)
                if v is not None and (new_watermark is None or float(v) > float(new_watermark)):
                    new_watermark = str(v)

        return FetchBatch(
            records=records,
            new_watermark=new_watermark,
            exhausted=len(features) < cfg.page_size,
        )
