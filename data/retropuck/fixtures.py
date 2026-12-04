"""Record NHL API fixtures for offline tests.

Run where nhle.com is reachable (the record-fixtures GitHub workflow):
    uv run python -m retropuck.fixtures record [--only NAME ...]
"""

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from sqlalchemy import create_engine

from retropuck.settings import database_url
from retropuck.sources.nhl.client import NhlClient, NhlNotFound
from retropuck.sources.nhl.endpoints import (
    ENDPOINTS,
    SCHEDULE_FOR_SHOOTOUT,
    Endpoint,
    shootout_endpoints,
)

FIXTURE_DIR = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "nhl"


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


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="retropuck.fixtures")
    sub = parser.add_subparsers(dest="cmd", required=True)
    rec = sub.add_parser("record", help="record fixtures from the live NHL API")
    rec.add_argument("--only", nargs="*", help="endpoint names to record")
    args = parser.parse_args(argv)
    if args.cmd == "record":
        engine = create_engine(database_url())
        with engine.begin() as conn:
            only: set[str] | None = set(args.only) if args.only else None
            names = record(NhlClient(conn), only)
        print("\n".join(names))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
