from __future__ import annotations

import httpx

from ..models import SourceConfig, SourceKind
from .arcgis import ArcGISAdapter
from .base import SourceAdapter
from .notice_html import NoticePortalAdapter
from .pdf_list import PdfListAdapter
from .socrata import SocrataAdapter

_REGISTRY: dict[SourceKind, type[SourceAdapter]] = {
    SourceKind.SOCRATA: SocrataAdapter,
    SourceKind.ARCGIS: ArcGISAdapter,
    SourceKind.HTML: NoticePortalAdapter,
    SourceKind.PDF: PdfListAdapter,
}


def adapter_for(cfg: SourceConfig, client: httpx.Client | None = None) -> SourceAdapter:
    cls = _REGISTRY.get(cfg.kind)
    if cls is None:
        raise ValueError(f"no adapter registered for source kind '{cfg.kind.value}'")
    return cls(client=client)


__all__ = [
    "SourceAdapter",
    "SocrataAdapter",
    "ArcGISAdapter",
    "NoticePortalAdapter",
    "PdfListAdapter",
    "adapter_for",
]
