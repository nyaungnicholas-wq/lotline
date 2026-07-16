"""Adapter contract.

An adapter knows how to talk to one *kind* of source (Socrata, ArcGIS, RSS,
CSV, REST) and returns raw records plus a new incremental watermark. Adding a
new county means writing a SourceConfig — a new adapter class is only needed
for a genuinely new protocol.

Adapters must only touch publicly accessible endpoints: no authentication
bypass, no rate-limit evasion (page sizes stay small and polls are scheduled
adaptively), no fabricated data.
"""

from __future__ import annotations

import abc

import httpx

from ..models import FetchBatch, SourceConfig

DEFAULT_TIMEOUT_S = 20.0
USER_AGENT = "lotline-engine/0.1 (public-records research; contact: site operator)"


class SourceAdapter(abc.ABC):
    kind: str = "abstract"

    def __init__(self, client: httpx.Client | None = None):
        self.client = client or httpx.Client(
            timeout=DEFAULT_TIMEOUT_S,
            headers={"User-Agent": USER_AGENT},
            follow_redirects=True,
        )

    @abc.abstractmethod
    def fetch(self, cfg: SourceConfig, watermark: str | None) -> FetchBatch:
        """Fetch records newer than `watermark` (or a bounded head page if None)."""
        raise NotImplementedError
