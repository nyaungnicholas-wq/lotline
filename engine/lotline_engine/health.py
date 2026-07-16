"""Autonomous-maintenance diagnostics.

Reads only what the pipeline already recorded (fetch_log, scheduler_state,
records) and turns it into actionable findings for an engineer: which
adapters are failing, which sources look schema-drifted (extraction
confidence sagging), which have gone quiet. It diagnoses — it never attempts
to circumvent a source that changed.
"""

from __future__ import annotations

from dataclasses import dataclass

from .storage import Store


@dataclass
class Finding:
    severity: str  # info | warn | error
    source_id: str
    message: str


def diagnose(store: Store) -> list[Finding]:
    findings: list[Finding] = []

    for row in store.conn.execute("SELECT * FROM scheduler_state"):
        sid = row["source_id"]
        fails = row["consecutive_failures"]
        if fails >= 5:
            findings.append(Finding("error", sid,
                f"{fails} consecutive failures — endpoint may have moved or changed. Last error: {row['last_error']}"))
        elif fails >= 2:
            findings.append(Finding("warn", sid, f"{fails} consecutive failures (auto-retrying with backoff)"))

    # confidence sag → likely schema drift on the source
    for row in store.conn.execute(
        """SELECT source_id, AVG(confidence) AS avg_conf, COUNT(*) AS n
           FROM records GROUP BY source_id"""
    ):
        if row["n"] >= 10 and row["avg_conf"] < 0.5:
            findings.append(Finding("warn", row["source_id"],
                f"avg extraction confidence {row['avg_conf']:.2f} over {row['n']} records — "
                "field map may no longer match the source schema"))

    # identity-less records piling up
    for row in store.conn.execute(
        """SELECT source_id, COUNT(*) AS n FROM records
           WHERE validation_status='suspect' GROUP BY source_id"""
    ):
        if row["n"] >= 10:
            findings.append(Finding("warn", row["source_id"],
                f"{row['n']} records with no APN and no address — check the field map"))

    if not findings:
        findings.append(Finding("info", "*", "all sources healthy"))
    return findings
