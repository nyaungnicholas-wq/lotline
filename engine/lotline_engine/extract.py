"""Raw payload → canonical PropertyRecord via the source's declarative FieldMap.

Extraction is honest by construction: a value only appears in the canonical
record if the payload contained it. Confidence is an observable measure of
field coverage — not a model opinion — and the validation status is derived
from whether the record carries a usable property identity.

An optional AI extractor seam exists for messy sources (PDF/OCR text, free
text legal notices). Anything it returns must quote the payload; the default
is a no-op so the engine runs fully deterministic out of the box.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Protocol

from .models import (
    DocType,
    NormalizedAddress,
    Provenance,
    PropertyRecord,
    RawRecord,
    SourceConfig,
    ValidationStatus,
)
from .normalize import make_address, normalize_apn, property_key


class AIExtractor(Protocol):
    """Seam for AI-assisted extraction on unstructured payloads.

    Implementations MUST only return values literally present in the payload
    (classification and span extraction, not generation). Missing → None.
    """

    def extract(self, raw: RawRecord, cfg: SourceConfig) -> dict: ...


class NullAIExtractor:
    def extract(self, raw: RawRecord, cfg: SourceConfig) -> dict:  # noqa: ARG002
        return {}


def _get(payload: dict, field: str | None) -> str | None:
    if not field:
        return None
    v = payload.get(field)
    if v is None:
        return None
    s = str(v).strip()
    return s or None


def _parse_dt(v: str | None) -> datetime | None:
    if not v:
        return None
    for fmt in ("%Y-%m-%dT%H:%M:%S.%f", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d", "%m/%d/%Y"):
        try:
            return datetime.strptime(v[: len(datetime.now().strftime(fmt))], fmt).replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    try:  # ArcGIS epoch millis
        n = float(v)
        if n > 1e11:
            return datetime.fromtimestamp(n / 1000, tz=timezone.utc)
    except (ValueError, TypeError):
        pass
    return None


def _parse_amount(v: str | None) -> float | None:
    if not v:
        return None
    try:
        return float(str(v).replace("$", "").replace(",", ""))
    except ValueError:
        return None


def _template_address(payload: dict, template: str) -> str | None:
    out = template
    any_filled = False
    for key in [p.split("}")[0] for p in template.split("{")[1:]]:
        val = _get(payload, key) or ""
        if val:
            any_filled = True
        out = out.replace("{" + key + "}", val)
    out = " ".join(out.split())
    return out if any_filled and out else None


def extract_record(raw: RawRecord, cfg: SourceConfig, ai: AIExtractor | None = None) -> PropertyRecord:
    fm = cfg.field_map
    payload = dict(raw.payload)
    if ai is not None:
        # AI fills only fields the field map couldn't — and only from payload text.
        for k, v in (ai.extract(raw, cfg) or {}).items():
            payload.setdefault(k, v)

    line = _get(payload, fm.address)
    if line is None and fm.address_template:
        line = _template_address(payload, fm.address_template)
    address: NormalizedAddress = make_address(
        line,
        _get(payload, fm.city) or fm.city_literal,
        fm.state_literal or cfg.state,
        _get(payload, fm.zip),
    )
    apn = normalize_apn(_get(payload, fm.apn))
    county = _get(payload, fm.county) or cfg.county
    published = _parse_dt(_get(payload, fm.published_at)) or raw.published_at

    prov = Provenance(
        source_id=cfg.id,
        source_name=cfg.name,
        source_url=cfg.url,
        retrieved_at=raw.retrieved_at,
        published_at=published,
    )
    prov.step("fetched", f"from {cfg.kind.value}")
    prov.step("extracted", "field-map")

    # Observable confidence: coverage of the fields that matter for identity + dating.
    checks = {
        "identity": bool(apn or address.line),
        "locality": bool(address.city or address.zip or county),
        "dated": bool(published),
        "typed": cfg.doc_type is not DocType.UNKNOWN,
    }
    confidence = round(sum(checks.values()) / len(checks), 2)
    if checks["identity"]:
        status = ValidationStatus.VALID
    else:
        status = ValidationStatus.SUSPECT
    prov.confidence = confidence
    prov.validation_status = status
    prov.step("validated", f"coverage={confidence} " + ",".join(k for k, v in checks.items() if not v))

    attributes = {k: payload[k] for k in fm.keep if k in payload}
    attributes["_source_record_id"] = raw.source_record_id

    key = property_key(apn, address, county, cfg.state)
    rec = PropertyRecord(
        record_id=PropertyRecord.make_record_id(cfg.id, raw.source_record_id),
        doc_type=cfg.doc_type,
        apn=apn,
        address=address,
        county=county,
        owner=_get(payload, fm.owner),
        event_date=published,
        amount=_parse_amount(_get(payload, fm.amount)),
        summary=_get(payload, fm.summary),
        attributes=attributes,
        property_key=key,
        content_hash=raw.content_hash,
        provenance=prov,
    )
    return rec
