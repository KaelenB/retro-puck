"""retropuck command line.

retropuck import nhl game <game_id> [--refetch]
retropuck import nhl season <season_id> [--seed TOR] [--game-types 2 3]
"""

import argparse
import sys

from sqlalchemy import create_engine

from retropuck.importers.nhl import import_game, import_season
from retropuck.settings import database_url
from retropuck.sources.nhl.client import NhlClient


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
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    engine = create_engine(database_url())
    with engine.connect() as conn:
        client = NhlClient(conn)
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
