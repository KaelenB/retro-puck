"""Record NHL API fixtures for offline tests.

Run where the APIs are reachable (the record-fixtures GitHub workflow):
    uv run python -m retropuck.fixtures record [--only NAME ...]
    uv run python -m retropuck.fixtures record-nst [--only NAME ...]   # needs NST_API_KEY
"""

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from sqlalchemy import create_engine

from retropuck.settings import database_url, nst_api_key
from retropuck.sources.nhl.client import NhlClient, NhlNotFound
from retropuck.sources.nhl.endpoints import (
    ENDPOINTS,
    SCHEDULE_FOR_SHOOTOUT,
    Endpoint,
    shootout_endpoints,
)
from retropuck.sources.nst.client import NstAuthError, NstClient, redact
from retropuck.sources.nst.endpoints import NST_ENDPOINTS, NstEndpoint

FIXTURE_ROOT = Path(__file__).resolve().parent.parent / "tests" / "fixtures"
FIXTURE_DIR = FIXTURE_ROOT / "nhl"
NST_FIXTURE_DIR = FIXTURE_ROOT / "nst"


def fixture_path(endpoint: Endpoint) -> Path:
    return FIXTURE_DIR / f"{endpoint.name}.json"


def write_fixture(endpoint: Endpoint, body: Any) -> Path:
    path = fixture_path(endpoint)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(body, indent=2, sort_keys=True, ensure_ascii=False) + "\n")
    return path


def record(client: NhlClient, only: set[str] | None = None) -> list[str]:
    """Fetch every catalog endpoint (plus a discovered shootout game) and write fixtures.
    Returns the names written. Missing endpoints (404) are reported and skipped."""
    written: list[str] = []
    queue = list(ENDPOINTS)
    while queue:
        ep = queue.pop(0)
        try:
            payload = client.get(ep.name, ep.path, ep.params, base=ep.base)
        except NhlNotFound as exc:
            print(f"skip {ep.name}: 404 {exc}", file=sys.stderr)
            continue
        if ep.name == SCHEDULE_FOR_SHOOTOUT:
            queue.extend(shootout_endpoints(payload.body))
        if only is None or ep.name in only:
            write_fixture(ep, payload.body)
            written.append(ep.name)
    return written


def nst_extension(content_type: str | None) -> str:
    ct = (content_type or "").lower()
    if "json" in ct:
        return "json"
    if "csv" in ct:
        return "csv"
    if "html" in ct:
        return "html"
    return "txt"


def nst_fixture_path(endpoint: NstEndpoint, content_type: str | None) -> Path:
    return NST_FIXTURE_DIR / f"{endpoint.name}.{nst_extension(content_type)}"


def record_nst(client: NstClient, key: str, only: set[str] | None = None) -> list[str]:
    """Record NST fixtures. Refuses to write any body that contains the key."""
    written: list[str] = []
    for ep in NST_ENDPOINTS:
        if only is not None and ep.name not in only:
            continue
        try:
            payload = client.get(ep.page, ep.params)
        except NstAuthError as exc:
            # A pending key only works for NST's sample URLs; keep going with the rest.
            print(f"skip {ep.name}: {exc}", file=sys.stderr)
            continue
        if key in payload.body:
            raise RuntimeError(f"{ep.name}: response echoes the API key; not writing fixture")
        path = nst_fixture_path(ep, payload.content_type)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(payload.body)
        written.append(f"{ep.name} ({payload.content_type})")
    return written


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="retropuck.fixtures")
    sub = parser.add_subparsers(dest="cmd", required=True)
    rec = sub.add_parser("record", help="record fixtures from the live NHL API")
    rec.add_argument("--only", nargs="*", help="endpoint names to record")
    nst = sub.add_parser("record-nst", help="record NST data API fixtures (needs NST_API_KEY)")
    nst.add_argument("--only", nargs="*", help="endpoint names to record")
    args = parser.parse_args(argv)
    if args.cmd == "record-nst":
        key = nst_api_key()
        engine = create_engine(database_url())
        try:
            with engine.begin() as conn:
                only_nst: set[str] | None = set(args.only) if args.only else None
                print("\n".join(record_nst(NstClient(conn, key=key), key or "", only_nst)))
        except Exception as exc:
            print(redact(f"{type(exc).__name__}: {exc}", key), file=sys.stderr)
            return 1
        return 0
    if args.cmd == "record":
        engine = create_engine(database_url())
        with engine.begin() as conn:
            only: set[str] | None = set(args.only) if args.only else None
            names = record(NhlClient(conn), only)
        print("\n".join(names))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
