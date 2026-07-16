"""Generic Socrata (SODA) adapter — covers every *.data.gov-style open-data
portal (Chicago, Cook County, DataSF, data.texas.gov, …).

Incremental strategy: filter on the source's declared `updated_field` with a
compound (timestamp, id) watermark, ascending. Timestamps on these datasets
are often day-granular (permit issue dates are midnight-stamped), so far more
rows than one page can share a single value — a strict `>` on the timestamp
alone would silently drop every same-day row beyond the first page. The id
breaks the tie so successive polls drain a shared timestamp completely.
Sources without a usable timestamp get a bounded head page ordered by
`order_field`; content hashing downstream makes re-ingestion a no-op.
"""

from __future__ import annotations

from ..models import FetchBatch, RawRecord, SourceConfig
from .base import SourceAdapter


def _decode_watermark(watermark: str | None) -> tuple[str | None, str | None]:
    """Watermark = 'timestamp|last_id'; plain legacy timestamps decode with no
    id and behave like the old strict-'>' filter until re-encoded. Split at the
    FIRST pipe: the timestamp is an ISO calendar_date that can never contain
    '|', but the id is a remote-controlled row id that might."""
    if not watermark:
        return None, None
    ts, sep, last_id = watermark.partition("|")
    if not sep:
        return watermark, None
    return ts or None, last_id or None


class SocrataAdapter(SourceAdapter):
    kind = "socrata"

    def fetch(self, cfg: SourceConfig, watermark: str | None) -> FetchBatch:
        params: dict[str, str] = {"$limit": str(cfg.page_size)}
        params.update({k: str(v) for k, v in cfg.extra_params.items()})
        id_field = cfg.field_map.id_field
        wm_ts, wm_id = _decode_watermark(watermark)
        if cfg.updated_field:
            if wm_ts:
                # incremental: rows past the (timestamp, id) watermark, oldest
                # first with the id as the deterministic tiebreak (id_field must
                # be a text column — both orderings are then lexicographic).
                # Watermark values originate from remote payloads — escape
                # quotes (SoQL doubles them) so a hostile value can't rewrite
                # the filter.
                safe_ts = wm_ts.replace("'", "''")
                params["$order"] = f"{cfg.updated_field} ASC, {id_field} ASC"
                if wm_id is not None:
                    safe_id = wm_id.replace("'", "''")
                    params["$where"] = (
                        f"{cfg.updated_field} > '{safe_ts}'"
                        f" OR ({cfg.updated_field} = '{safe_ts}' AND {id_field} > '{safe_id}')"
                    )
                else:
                    params["$where"] = f"{cfg.updated_field} > '{safe_ts}'"
            else:
                # bootstrap: anchor at the present — newest page, watermark = max seen.
                # Without this, a fresh source would crawl forward from the
                # dataset's epoch instead of feeling live. The id tiebreak makes
                # the anchor page the deterministic top-N by the same compound
                # key the incremental filter uses — otherwise same-timestamp
                # rows left off an arbitrary page would be excluded forever.
                params["$order"] = f"{cfg.updated_field} DESC, {id_field} DESC"
        elif cfg.order_field:
            params["$order"] = f"{cfg.order_field} DESC"

        resp = self.get(cfg.url, params=params)
        resp.raise_for_status()
        rows = resp.json()
        if not isinstance(rows, list):
            raise ValueError(f"unexpected Socrata response shape: {type(rows).__name__}")

        records: list[RawRecord] = []
        for row in rows:
            rid = str(row.get(id_field) or "").strip()
            if not rid:
                continue  # a row we cannot identify is a row we cannot dedupe — skip, never guess
            records.append(RawRecord(source_id=cfg.id, source_record_id=rid, payload=row))

        new_watermark = watermark
        if cfg.updated_field:
            # The watermark comes from the server-ordered page — SODA's own text
            # collation decides what the next page contains, so it must also pick
            # the watermark row (a Python byte-wise max can disagree on mixed-case
            # or unicode ids and skip rows the server considers not-yet-fetched).
            # Ascending incremental pages carry their compound max last; the DESC
            # bootstrap page carries it first.
            for row in (reversed(rows) if wm_ts else rows):
                rid = str(row.get(id_field) or "").strip()
                v = str(row.get(cfg.updated_field) or "")
                if rid and v:
                    new_watermark = f"{v}|{rid}"
                    break

        return FetchBatch(
            records=records,
            new_watermark=new_watermark,
            exhausted=len(rows) < cfg.page_size,
        )
