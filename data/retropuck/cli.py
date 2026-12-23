"""retropuck command line.

retropuck import nhl game <game_id> [--refetch]
retropuck import nhl season <season_id> [--seed TOR] [--game-types 2 3]
retropuck import nst season|backfill ...
retropuck export-schemas <out_dir>
retropuck ledger sync [--from S] [--to S]
retropuck acquire [--once]   (pause and speed live in acq.control, set from the Coverage page)
retropuck ingest PATH... --season S --situation SIT [--playoffs]
"""

import argparse
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import Connection, Engine, create_engine

from retropuck.acq.control import Control, read_control
from retropuck.acq.hot import HotRefresher
from retropuck.acq.ledger import season_list, seed_season_items, sync_ledger
from retropuck.acq.runner import DEFAULT_NHL_HOURLY_CAP, HourlyWindow, run_cycle
from retropuck.importers.nhl import import_game, import_season
from retropuck.importers.nst import (
    DEFAULT_SITUATIONS,
    FIRST_NST_SEASON,
    NstSeasonResult,
    import_nst_season,
    season_range,
)
from retropuck.ingest.nst_csv import csv_files, ingest_file
from retropuck.mart import MartRefresher, refresh_marts
from retropuck.schemas import export_schemas
from retropuck.settings import database_url, nst_api_key
from retropuck.sources.nhl.client import NhlClient
from retropuck.sources.nst.client import NstClient, redact

CYCLE_S = 300.0  # one NST refill period
CONTROL_POLL_S = 10.0  # how quickly a pause or speed change is noticed while idle


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="retropuck")
    top = parser.add_subparsers(dest="command", required=True)
    imp = top.add_parser("import", help="import data").add_subparsers(dest="source", required=True)
    nhl = imp.add_parser("nhl", help="import from the NHL API").add_subparsers(
        dest="what", required=True
    )
    game = nhl.add_parser("game", help="import one game")
    game.add_argument("game_id", type=int)
    game.add_argument("--refetch", action="store_true", help="ignore stored raw payloads")
    season = nhl.add_parser("season", help="import every final game of a season")
    season.add_argument("season_id", type=int, help="e.g. 20242025")
    season.add_argument("--seed", default="TOR", help="team code to start discovery from")
    season.add_argument("--game-types", type=int, nargs="+", default=[2, 3])
    nst = imp.add_parser("nst", help="import from the NST data API").add_subparsers(
        dest="what", required=True
    )
    nst_season = nst.add_parser("season", help="import NST season tables")
    nst_season.add_argument("season_id", type=int)
    nst_backfill = nst.add_parser("backfill", help="import NST season tables for a range")
    nst_backfill.add_argument("--from", dest="first", type=int, default=FIRST_NST_SEASON)
    nst_backfill.add_argument("--to", dest="last", type=int, required=True)
    for p in (nst_season, nst_backfill):
        p.add_argument("--playoffs", action="store_true", help="playoffs instead of regular")
        p.add_argument("--teams-only", action="store_true", help="skip skater and goalie tables")
        p.add_argument("--situations", nargs="+", default=list(DEFAULT_SITUATIONS))
    ledger = top.add_parser("ledger", help="acquisition ledger").add_subparsers(
        dest="what", required=True
    )
    ledger_sync = ledger.add_parser("sync", help="add rows for every expected unit")
    ledger_sync.add_argument("--from", dest="first", type=int, help="first season, e.g. 19171918")
    ledger_sync.add_argument("--to", dest="last", type=int, help="last season, e.g. 20252026")
    acquire = top.add_parser("acquire", help="run the budget-aware acquisition loop")
    acquire.add_argument("--once", action="store_true", help="run a single cycle and exit")
    ingest = top.add_parser("ingest", help="load NST CSV exports from files or folders")
    ingest.add_argument("paths", type=Path, nargs="+")
    ingest.add_argument("--season", type=int, required=True, help="e.g. 20232024")
    ingest.add_argument("--situation", required=True, help="NST sit, e.g. 5v5, all, pp")
    ingest.add_argument("--playoffs", action="store_true", help="playoffs instead of regular")
    top.add_parser("refresh-marts", help="rebuild the mart.* season views now")
    export = top.add_parser("export-schemas", help="write JSON Schema for the TS types package")
    export.add_argument("out_dir", type=Path)
    return parser


def _print_nst(res: NstSeasonResult) -> None:
    print(
        f"nst {res.season_id} type={res.game_type}: {res.pages} pages, {res.rows} rows, "
        f"{len(res.unmatched_teams)} unmatched teams, "
        f"{len(res.unmatched_players)} players without an id, {len(res.failures)} failed"
    )
    for name in sorted(res.unmatched_teams):
        print(f"  unmatched team: {name}", file=sys.stderr)
    for name in sorted(res.unmatched_players):
        print(f"  player without NHL id link: {name}", file=sys.stderr)
    for label, err in res.failures.items():
        print(f"  {label}: {err}", file=sys.stderr)


def _raw_connection(engine: Engine) -> Connection:
    """Raw payloads commit at once, so a failed import never has to download them again."""
    return engine.connect().execution_options(isolation_level="AUTOCOMMIT")


def run_nst(args: argparse.Namespace) -> int:
    key = nst_api_key()
    engine = create_engine(database_url())
    seasons = [args.season_id] if args.what == "season" else season_range(args.first, args.last)
    failed = False
    try:
        with engine.connect() as conn, _raw_connection(engine) as raw:
            client = NstClient(conn, raw_conn=raw, key=key)
            for season_id in seasons:
                res = import_nst_season(
                    conn,
                    client,
                    season_id,
                    game_type=3 if args.playoffs else 2,
                    situations=args.situations,
                    players=not args.teams_only,
                    commit_each=True,
                    progress=lambda msg: print(msg, file=sys.stderr),
                )
                conn.commit()
                _print_nst(res)
                failed = failed or bool(res.failures)
    except Exception as exc:
        print(redact(f"{type(exc).__name__}: {exc}", key), file=sys.stderr)
        return 1
    return 1 if failed else 0


def run_ingest(args: argparse.Namespace) -> int:
    engine = create_engine(database_url())
    skipped = 0
    with engine.connect() as conn:
        for path in csv_files(args.paths):
            res = ingest_file(
                conn,
                path,
                season_id=args.season,
                game_type=3 if args.playoffs else 2,
                situation=args.situation,
            )
            conn.commit()
            detail = f"{res.rows} rows" if res.status == "loaded" else res.reason
            print(f"{res.status}: {path} ({detail})")
            skipped += res.status == "skipped"
    return 1 if skipped else 0


def run_acquire(args: argparse.Namespace) -> int:
    engine = create_engine(database_url())
    key = nst_api_key()
    window = HourlyWindow(DEFAULT_NHL_HOURLY_CAP)  # read_control sets the live cap
    with engine.connect() as conn, _raw_connection(engine) as raw:
        nhl = NhlClient(conn, raw_conn=raw)
        nst = NstClient(conn, raw_conn=raw, key=key) if key else None
        hot = HotRefresher()
        marts = MartRefresher()
        try:
            added = seed_season_items(conn, nhl)
            conn.commit()
            if added:
                print(f"ledger: {added} seasons queued for discovery", file=sys.stderr)
        except Exception as exc:  # retried on the next start; hot data still flows
            conn.rollback()
            print(f"season list failed: {redact(str(exc), key)}", file=sys.stderr)
        last: Control | None = None
        while True:
            control = read_control(conn)
            conn.commit()
            if control != last:
                print(f"controls: {control}", file=sys.stderr)
                last = control
            if control.paused:
                if args.once:
                    return 0
                time.sleep(CONTROL_POLL_S)
                continue
            cycle_start = time.monotonic()
            try:
                touched = hot.maybe_refresh(conn, nhl, now=datetime.now(UTC))
                conn.commit()
                if touched is not None:
                    print(f"hot refresh: {touched} ledger rows prioritised", file=sys.stderr)
            except Exception as exc:  # the backfill keeps going if the daily schedule fails
                conn.rollback()
                print(f"hot refresh failed: {redact(str(exc), key)}", file=sys.stderr)
            res = run_cycle(
                conn,
                nhl,
                nst,
                now=datetime.now(UTC),
                nhl_window=window,
                nst_key=key,
                control=control,
                should_stop=lambda c=control: _changed(conn, c),
            )
            print(
                f"cycle: {res.planned} planned, {res.done} done, {res.retrying} retrying, "
                f"{res.failed} failed, {res.unavailable} unavailable"
                + (", NST paused" if res.nst_on_hold else "")
                + (", stopped early: controls changed" if res.paused else ""),
                file=sys.stderr,
            )
            marts.note_imports(res.done)
            try:
                if marts.maybe_refresh(conn):
                    print("marts refreshed", file=sys.stderr)
                conn.commit()
            except Exception as exc:  # stale totals are better than a stopped backfill
                conn.rollback()
                print(f"mart refresh failed: {exc}", file=sys.stderr)
            if args.once:
                return 0
            # Wait out the rest of the 5-minute cycle, waking early when the controls change.
            while time.monotonic() - cycle_start < CYCLE_S and not _changed(conn, control):
                time.sleep(CONTROL_POLL_S)


def _changed(conn: Connection, control: Control) -> bool:
    """True when the controls differ from the ones this cycle started with."""
    current = read_control(conn)
    conn.commit()
    return current != control


def run_ledger(args: argparse.Namespace) -> int:
    engine = create_engine(database_url())
    with engine.connect() as conn, _raw_connection(engine) as raw:
        client = NhlClient(conn, raw_conn=raw)
        seasons = [
            s
            for s in season_list(client)
            if (args.first is None or s >= args.first) and (args.last is None or s <= args.last)
        ]
        for season_id in seasons:
            res = sync_ledger(conn, client, [season_id])
            conn.commit()
            print(f"season {season_id}: {res.inserted} new ledger rows", file=sys.stderr)
    return 0


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.command == "refresh-marts":
        with create_engine(database_url()).begin() as conn:
            refresh_marts(conn)
        return 0
    if args.command == "export-schemas":
        for path in export_schemas(args.out_dir):
            print(path)
        return 0
    if args.command == "ingest":
        return run_ingest(args)
    if args.command == "acquire":
        return run_acquire(args)
    if args.command == "ledger":
        return run_ledger(args)
    if args.source == "nst":
        return run_nst(args)
    engine = create_engine(database_url())
    with engine.connect() as conn, _raw_connection(engine) as raw:
        client = NhlClient(conn, raw_conn=raw)
        if args.what == "game":
            result = import_game(conn, client, args.game_id, refetch=args.refetch)
            conn.commit()
            print(f"game {result.game_id}: {result.rows}")
        else:
            res = import_season(
                conn,
                client,
                args.season_id,
                args.game_types,
                seed=args.seed,
                commit_each=True,
                progress=lambda msg: print(msg, file=sys.stderr),
            )
            conn.commit()
            print(
                f"season {res.season_id}: {len(res.teams)} teams, {res.games_seen} games, "
                f"{res.games_imported} imported, {res.games_not_final} not final, "
                f"{len(res.failures)} failed"
            )
            for gid, err in res.failures.items():
                print(f"  {gid}: {err}", file=sys.stderr)
            return 1 if res.failures else 0
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
