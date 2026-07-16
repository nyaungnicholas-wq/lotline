"""CLI — `uv run python -m lotline_engine <command>` from engine/.

Commands:
  init                     create the DB and seed the default source registry
  sources                  list sources with scheduler state
  run-once [--source ID] [--force]
  run [--tick SECONDS]     continuous adaptive mode
  status                   per-source last-checked / last-updated / counts
  search [filters]         query canonical records
  timeline --key KEY       one property's merged record timeline
  health                   adapter/extraction diagnostics
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from .health import diagnose
from .pipeline import Engine
from .sources import DEFAULT_SOURCES
from .storage import Store

DEFAULT_DB = Path(__file__).resolve().parent.parent / "data" / "engine.db"


def _store(args: argparse.Namespace) -> Store:
    return Store(args.db)


def cmd_init(args: argparse.Namespace) -> None:
    store = _store(args)
    for cfg in DEFAULT_SOURCES:
        store.upsert_source(cfg)
    store.commit()
    print(f"initialized {args.db} with {len(DEFAULT_SOURCES)} sources")


def cmd_sources(args: argparse.Namespace) -> None:
    store = _store(args)
    for cfg in store.load_sources(enabled_only=False):
        st = store.get_scheduler_state(cfg.id)
        checked = st["last_checked_at"] if st else None
        updated = st["last_updated_at"] if st else None
        print(f"{cfg.id:32} {cfg.kind.value:8} {cfg.doc_type.value:18} "
              f"checked={checked or '-':26} updated={updated or '-'}")


def cmd_run_once(args: argparse.Namespace) -> None:
    store = _store(args)
    engine = Engine(store)
    results = engine.run_once(only=[args.source] if args.source else None, force=args.force)
    if not results:
        print("nothing due (use --force to override the scheduler)")
    for r in results:
        status = "ok" if r.ok else f"ERROR: {r.error}"
        print(f"[{r.source_id}] {status} new={r.new} changed={r.changed} "
              f"unchanged={r.unchanged} properties={len(r.touched_properties)} ({r.duration_ms}ms)")


def cmd_run(args: argparse.Namespace) -> None:
    Engine(_store(args)).run_forever(tick_s=args.tick)


def cmd_status(args: argparse.Namespace) -> None:
    store = _store(args)
    total = store.conn.execute("SELECT COUNT(*) c FROM records").fetchone()["c"]
    props = store.conn.execute("SELECT COUNT(*) c FROM properties").fetchone()["c"]
    print(f"records={total} properties={props}\n")
    for cfg in store.load_sources(enabled_only=False):
        st = store.get_scheduler_state(cfg.id)
        n = store.conn.execute("SELECT COUNT(*) c FROM records WHERE source_id=?", (cfg.id,)).fetchone()["c"]
        print(f"{cfg.id:32} records={n:6} interval={int(st['interval_s']) if st else '-'}s "
              f"fails={st['consecutive_failures'] if st else '-'} "
              f"checked={st['last_checked_at'] or '-' if st else '-'}")


def cmd_search(args: argparse.Namespace) -> None:
    store = _store(args)
    rows = store.search_records(
        address=args.address, apn=args.apn, zip_code=args.zip, county=args.county,
        state=args.state, doc_type=args.doc_type, owner=args.owner, since=args.since,
        limit=args.limit,
    )
    for r in rows:
        print(f"{r['doc_type']:18} {(r['address_line'] or r['apn'] or '?'):40.40} "
              f"{(r['event_date'] or '')[:10]:10} conf={r['confidence']} src={r['source_id']}")
    print(f"\n{len(rows)} records")


def cmd_timeline(args: argparse.Namespace) -> None:
    store = _store(args)
    rows = store.property_records(args.key)
    prop = store.conn.execute("SELECT * FROM properties WHERE property_key=?", (args.key,)).fetchone()
    if prop:
        print(f"{prop['address_line'] or prop['apn']}  distress={prop['distress_score']} "
              f"reasons={json.loads(prop['distress_reasons_json'])}\n")
    for r in rows:
        print(f"{(r['event_date'] or '')[:10]:10} {r['doc_type']:18} "
              f"{(r['summary'] or '')[:70]:70} [{r['source_id']}]")


def cmd_health(args: argparse.Namespace) -> None:
    for f in diagnose(_store(args)):
        print(f"{f.severity.upper():5} [{f.source_id}] {f.message}")


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(prog="lotline-engine")
    p.add_argument("--db", default=str(DEFAULT_DB))
    sub = p.add_subparsers(dest="cmd", required=True)

    sub.add_parser("init").set_defaults(fn=cmd_init)
    sub.add_parser("sources").set_defaults(fn=cmd_sources)

    ro = sub.add_parser("run-once")
    ro.add_argument("--source")
    ro.add_argument("--force", action="store_true")
    ro.set_defaults(fn=cmd_run_once)

    rn = sub.add_parser("run")
    rn.add_argument("--tick", type=float, default=30.0)
    rn.set_defaults(fn=cmd_run)

    sub.add_parser("status").set_defaults(fn=cmd_status)

    se = sub.add_parser("search")
    for flag in ("--address", "--apn", "--zip", "--county", "--state", "--doc-type", "--owner", "--since"):
        se.add_argument(flag)
    se.add_argument("--limit", type=int, default=50)
    se.set_defaults(fn=cmd_search)

    tl = sub.add_parser("timeline")
    tl.add_argument("--key", required=True)
    tl.set_defaults(fn=cmd_timeline)

    sub.add_parser("health").set_defaults(fn=cmd_health)

    args = p.parse_args(argv)
    args.fn(args)
