"""Deterministic address / APN normalization (stdlib only, no fabrication).

Normalization only reshapes what the source provided — it never invents a
city, state, or ZIP that was absent. USPS-style suffix and directional
abbreviations keep the same address from different sources converging on one
string so records can be linked.
"""

from __future__ import annotations

import re

from .models import NormalizedAddress

# USPS Publication 28 — common street-suffix abbreviations.
SUFFIXES = {
    "AVENUE": "AVE", "AVENU": "AVE", "AVEN": "AVE", "AV": "AVE",
    "BOULEVARD": "BLVD", "BOULV": "BLVD", "BOUL": "BLVD",
    "CIRCLE": "CIR", "CIRCL": "CIR",
    "COURT": "CT",
    "DRIVE": "DR", "DRV": "DR",
    "EXPRESSWAY": "EXPY",
    "HIGHWAY": "HWY", "HIWAY": "HWY",
    "LANE": "LN",
    "PARKWAY": "PKWY", "PARKWY": "PKWY", "PKWAY": "PKWY",
    "PLACE": "PL",
    "ROAD": "RD",
    "SQUARE": "SQ",
    "STREET": "ST", "STR": "ST", "STRT": "ST",
    "TERRACE": "TER", "TERR": "TER",
    "TRAIL": "TRL",
    "WAY": "WAY",
}

DIRECTIONALS = {
    "NORTH": "N", "SOUTH": "S", "EAST": "E", "WEST": "W",
    "NORTHEAST": "NE", "NORTHWEST": "NW", "SOUTHEAST": "SE", "SOUTHWEST": "SW",
    "N.": "N", "S.": "S", "E.": "E", "W.": "W",
}

UNIT_WORDS = {"APT", "UNIT", "STE", "SUITE", "#", "FL", "FLOOR", "BSMT"}

_ZIP_RE = re.compile(r"\b(\d{5})(?:-\d{4})?\b")
_WS_RE = re.compile(r"\s+")
_STATE_RE = re.compile(r"^[A-Z]{2}$")


def normalize_address_line(raw: str | None) -> str | None:
    """Uppercase, collapse whitespace, abbreviate suffixes/directionals."""
    if not raw or not raw.strip():
        return None
    line = _WS_RE.sub(" ", raw.upper().strip())
    line = line.replace(",", " ")
    line = _WS_RE.sub(" ", line).strip()
    out: list[str] = []
    for tok in line.split(" "):
        t = tok.strip(".")
        if t in DIRECTIONALS:
            out.append(DIRECTIONALS[t])
        elif t in SUFFIXES:
            out.append(SUFFIXES[t])
        elif t:
            out.append(t)
    return " ".join(out) or None


def normalize_zip(raw: str | None) -> str | None:
    if not raw:
        return None
    m = _ZIP_RE.search(str(raw))
    return m.group(1) if m else None


def normalize_state(raw: str | None) -> str | None:
    if not raw:
        return None
    s = raw.strip().upper()
    return s if _STATE_RE.match(s) else None


def normalize_city(raw: str | None) -> str | None:
    if not raw or not raw.strip():
        return None
    return _WS_RE.sub(" ", raw.upper().strip())


def normalize_apn(raw: str | None) -> str | None:
    """Strip an APN/PIN/folio down to uppercase alphanumerics."""
    if not raw:
        return None
    apn = re.sub(r"[^A-Za-z0-9]", "", str(raw)).upper()
    return apn or None


def make_address(
    line: str | None,
    city: str | None = None,
    state: str | None = None,
    zip_code: str | None = None,
) -> NormalizedAddress:
    return NormalizedAddress(
        line=normalize_address_line(line),
        city=normalize_city(city),
        state=normalize_state(state),
        zip=normalize_zip(zip_code),
    )


def property_key(
    apn: str | None,
    address: NormalizedAddress,
    county: str | None,
    state: str | None,
) -> str | None:
    """Stable cross-source key for a property.

    Prefer county+APN (the strongest public identifier); fall back to a
    normalized-address key. None when neither identity exists — such records
    are stored but flagged SUSPECT rather than force-linked.
    """
    st = normalize_state(state) or (address.state or "")
    if apn:
        scope = (county or st or "US").upper().replace(" ", "_")
        return f"apn:{scope}:{apn}"
    if address.line:
        parts = [address.line, address.city or "", st, address.zip or ""]
        return "addr:" + "|".join(parts)
    return None
