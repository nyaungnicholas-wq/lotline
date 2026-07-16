"""Core typed models for the ingestion engine.

Every record that leaves this engine carries full provenance: where it came
from, when it was retrieved, when the source published it, how confident we
are in the extraction, and every processing step it went through. Fields the
source did not provide are None — never guessed, never filled in.
"""

from __future__ import annotations

import enum
import hashlib
import json
import uuid
from datetime import datetime, timezone

from pydantic import BaseModel, Field


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class DocType(str, enum.Enum):
    FORECLOSURE = "foreclosure"
    NOTICE_OF_DEFAULT = "notice_of_default"
    NOTICE_OF_TRUSTEE_SALE = "notice_of_trustee_sale"
    PROBATE = "probate"
    ESTATE_FILING = "estate_filing"
    TAX_LIEN = "tax_lien"
    TAX_DELINQUENCY = "tax_delinquency"
    BANKRUPTCY = "bankruptcy"
    CODE_VIOLATION = "code_violation"
    BUILDING_PERMIT = "building_permit"
    OWNERSHIP_TRANSFER = "ownership_transfer"
    DEED = "deed"
    MORTGAGE = "mortgage"
    RENTAL_LISTING = "rental_listing"
    OFF_MARKET_SIGNAL = "off_market_signal"
    ASSESSMENT = "assessment"
    PARCEL = "parcel"
    EVICTION = "eviction"
    UNKNOWN = "unknown"


class ValidationStatus(str, enum.Enum):
    PENDING = "pending"
    VALID = "valid"
    SUSPECT = "suspect"  # stored, but missing identity fields (no APN and no address)
    INVALID = "invalid"


class SourceKind(str, enum.Enum):
    SOCRATA = "socrata"
    ARCGIS = "arcgis"
    RSS = "rss"
    CSV = "csv"
    REST = "rest"
    HTML = "html"
    PDF = "pdf"


class ProcessingStep(BaseModel):
    stage: str
    at: datetime = Field(default_factory=utcnow)
    note: str = ""


class Provenance(BaseModel):
    source_id: str
    source_name: str
    source_url: str
    retrieved_at: datetime
    published_at: datetime | None = None
    confidence: float = 0.0
    validation_status: ValidationStatus = ValidationStatus.PENDING
    processing_history: list[ProcessingStep] = Field(default_factory=list)

    def step(self, stage: str, note: str = "") -> None:
        self.processing_history.append(ProcessingStep(stage=stage, note=note))


class RawRecord(BaseModel):
    """A record exactly as fetched from a source, before any interpretation."""

    source_id: str
    source_record_id: str
    payload: dict
    retrieved_at: datetime = Field(default_factory=utcnow)
    published_at: datetime | None = None

    @property
    def content_hash(self) -> str:
        canon = json.dumps(self.payload, sort_keys=True, default=str)
        return hashlib.sha256(canon.encode()).hexdigest()[:32]


class NormalizedAddress(BaseModel):
    line: str | None = None  # "5910 N VIRGINIA AVE"
    city: str | None = None
    state: str | None = None  # 2-letter
    zip: str | None = None  # 5-digit


class PropertyRecord(BaseModel):
    """A canonical, normalized public record tied (when possible) to a parcel."""

    record_id: str
    doc_type: DocType
    apn: str | None = None  # normalized parcel number
    address: NormalizedAddress = Field(default_factory=NormalizedAddress)
    county: str | None = None
    owner: str | None = None  # only ever a value the source itself published
    event_date: datetime | None = None
    amount: float | None = None
    summary: str | None = None
    attributes: dict = Field(default_factory=dict)
    property_key: str | None = None
    content_hash: str = ""
    provenance: Provenance

    @staticmethod
    def make_record_id(source_id: str, source_record_id: str) -> str:
        return str(uuid.uuid5(uuid.NAMESPACE_URL, f"lotline:{source_id}:{source_record_id}"))


class FieldMap(BaseModel):
    """Declarative payload → canonical mapping for an adapter.

    Values are payload field names; `address_template` may compose several
    fields (e.g. "{street_number} {street_direction} {street_name}").
    Missing payload fields simply yield None — never a fabricated value.
    """

    # For socrata sources id_field must name a *text* column: it is the $order
    # tiebreak and the `id > '...'` half of the incremental filter, and a numeric
    # column would make that comparison a number-vs-text SoQL type error.
    id_field: str
    apn: str | None = None
    address: str | None = None
    address_template: str | None = None
    city: str | None = None
    city_literal: str | None = None
    state_literal: str | None = None
    zip: str | None = None
    # payload field carrying the county (for statewide sources where the
    # county varies per record); cfg.county remains the fallback
    county: str | None = None
    owner: str | None = None
    published_at: str | None = None
    amount: str | None = None
    summary: str | None = None
    # payload fields worth keeping verbatim in attributes
    keep: list[str] = Field(default_factory=list)


class SourceConfig(BaseModel):
    id: str
    name: str
    kind: SourceKind
    url: str  # base resource URL (Socrata .json resource / ArcGIS layer query URL)
    doc_type: DocType
    county: str | None = None
    state: str | None = None
    field_map: FieldMap
    # incremental watermark field on the source (SODA/ArcGIS field name); None → head-page + hash dedup
    updated_field: str | None = None
    order_field: str | None = None  # ordering when updated_field is None
    page_size: int = 50
    enabled: bool = True
    # adaptive scheduler bounds (seconds)
    min_poll_s: int = 300
    max_poll_s: int = 86_400
    extra_params: dict = Field(default_factory=dict)


class FetchBatch(BaseModel):
    """What an adapter returns from one incremental fetch."""

    records: list[RawRecord] = Field(default_factory=list)
    new_watermark: str | None = None
    exhausted: bool = True  # False → more pages were available beyond page_size
