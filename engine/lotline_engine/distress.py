"""Explainable distress scoring.

No black box: the score is a transparent weighted sum over the record types
observed on a property's timeline, decayed by age, and every point carries a
human-readable reason. Mirrors lotline's score.ts philosophy — the UI can
show exactly why a property scored what it did.
"""

from __future__ import annotations

import sqlite3
from datetime import datetime, timezone

WEIGHTS: dict[str, tuple[float, str]] = {
    "foreclosure": (40, "Active foreclosure on record"),
    "notice_of_default": (35, "Notice of Default filed"),
    "notice_of_trustee_sale": (40, "Notice of Trustee Sale filed"),
    "tax_lien": (30, "Tax lien recorded"),
    "tax_delinquency": (25, "Delinquent property taxes"),
    "bankruptcy": (25, "Owner bankruptcy filing"),
    "probate": (30, "Probate / estate proceeding"),
    "estate_filing": (25, "Estate filing"),
    "eviction": (15, "Eviction filed at property"),
    "code_violation": (12, "Open code violation"),
    "building_permit": (0, ""),  # activity signal, not distress
    "ownership_transfer": (0, ""),
    "deed": (0, ""),
    "mortgage": (0, ""),
    "assessment": (0, ""),
    "parcel": (0, ""),
}

# Age decay: full weight within a year, half up to 3 years, none past 5.
def _decay(event_iso: str | None, now: datetime) -> float:
    if not event_iso:
        return 0.5  # undated record: count it at half weight, honestly uncertain
    try:
        dt = datetime.fromisoformat(event_iso)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return 0.5
    age_days = (now - dt).days
    if age_days <= 365:
        return 1.0
    if age_days <= 3 * 365:
        return 0.5
    if age_days <= 5 * 365:
        return 0.25
    return 0.0


def score_property(records: list[sqlite3.Row], now: datetime | None = None) -> tuple[float, list[str]]:
    now = now or datetime.now(timezone.utc)
    total = 0.0
    reasons: list[str] = []
    counted: set[str] = set()
    for rec in records:
        doc_type = rec["doc_type"]
        weight, reason = WEIGHTS.get(doc_type, (0, ""))
        if weight <= 0:
            continue
        d = _decay(rec["event_date"] or rec["published_at"], now)
        pts = weight * d
        if pts <= 0:
            continue
        total += pts
        if doc_type not in counted:
            reasons.append(f"{reason} (+{pts:.0f})")
            counted.add(doc_type)
        else:
            total += 0  # repeats already added above; reason listed once
    return round(min(total, 100.0), 1), reasons
