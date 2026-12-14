import copy
import json
from typing import Any

import httpx
import pytest
from sqlalchemy import Connection, text

from retropuck.fixtures import FIXTURE_DIR
from retropuck.importers.nhl import discover_season_games, import_game, import_season
from retropuck.mappers.nhl import map_schedule_game
from retropuck.sources.nhl.client import NhlClient
from retropuck.sources.nhl.models.schedule import ScheduleGame

GAME = 2024020001


def fixture(name: str) -> Any:
    return json.loads((FIXTURE_DIR / f"{name}.json").read_text())


def trimmed_schedule() -> dict[str, Any]:
    """Schedule with two games: 2024020001 (final, fixtures exist) and a postponed one."""
    sched = fixture("schedule_tor_20242025")
    box = fixture("boxscore_regular")
    final = copy.deepcopy(sched["games"][0])
    final.update(id=GAME, gameType=2, gameState="OFF")
    for side in ("homeTeam", "awayTeam"):
        final[side].update(id=box[side]["id"], abbrev=box[side]["abbrev"])
    ppd = copy.deepcopy(sched["games"][1])
    ppd.update(id=2024020777, gameType=2, gameState="PPD")
    ppd["homeTeam"].update(id=box["homeTeam"]["id"], abbrev=box["homeTeam"]["abbrev"])
    ppd["awayTeam"].update(id=box["awayTeam"]["id"], abbrev=box["awayTeam"]["abbrev"])
    sched["games"] = [final, ppd]
    return sched


class FixtureServer:
    def __init__(self) -> None:
        self.paths: list[str] = []
        self.schedule = trimmed_schedule()

    def __call__(self, req: httpx.Request) -> httpx.Response:
        path = req.url.path
        self.paths.append(path)
        if path.endswith(f"/gamecenter/{GAME}/boxscore"):
            return httpx.Response(200, json=fixture("boxscore_regular"))
        if path.endswith(f"/gamecenter/{GAME}/play-by-play"):
            return httpx.Response(200, json=fixture("pbp_regular"))
        if path.endswith("/shiftcharts") and req.url.params.get("cayenneExp") == f"gameId={GAME}":
            return httpx.Response(200, json=fixture("shifts_2024020001"))
        if "/club-schedule-season/" in path:
            return httpx.Response(200, json=self.schedule)
        return httpx.Response(404)


def client_for(conn: Connection, handler: Any) -> NhlClient:
    return NhlClient(
        conn, transport=httpx.MockTransport(handler), min_interval_s=0, sleep=lambda s: None
    )


def test_import_game_from_fixtures(db_conn: Connection) -> None:
    result = import_game(db_conn, client_for(db_conn, FixtureServer()), GAME)
    assert result.rows["game"] == 1
    assert result.rows["shift"] == 816
    assert result.rows["play_event"] == len(fixture("pbp_regular")["plays"])


def test_import_game_reuses_raw_without_http(db_conn: Connection) -> None:
    import_game(db_conn, client_for(db_conn, FixtureServer()), GAME)

    def no_network(req: httpx.Request) -> httpx.Response:
        raise AssertionError(f"unexpected request {req.url}")

    result = import_game(db_conn, client_for(db_conn, no_network), GAME)
    assert result.game_id == GAME


def test_import_game_refetch_hits_network(db_conn: Connection) -> None:
    server = FixtureServer()
    import_game(db_conn, client_for(db_conn, server), GAME)
    before = len(server.paths)
    import_game(db_conn, client_for(db_conn, server), GAME, refetch=True)
    assert len(server.paths) == before * 2


def test_non_final_game_not_imported_as_final(db_conn: Connection) -> None:
    server = FixtureServer()
    res = import_season(db_conn, client_for(db_conn, server), 20242025)
    assert res.games_seen == 2 and res.games_imported == 1 and res.games_not_final == 1
    assert res.failures == {}
    state = db_conn.execute(
        text("select game_state, home_score from nhl.game where game_id = 2024020777")
    ).one()
    assert state.game_state == "PPD" and state.home_score is None
    assert not any("2024020777" in p for p in server.paths)


def test_season_discovery_visits_opponents_once(db_conn: Connection) -> None:
    server = FixtureServer()
    res = import_season(db_conn, client_for(db_conn, server), 20242025)
    assert res.teams[0] == "TOR"
    assert len(res.teams) == len(set(res.teams))
    schedule_calls = [p for p in server.paths if "club-schedule-season" in p]
    assert len(schedule_calls) == len(res.teams)


def test_failed_game_is_reported_and_season_continues(db_conn: Connection) -> None:
    server = FixtureServer()
    broken = copy.deepcopy(server.schedule["games"][0])
    broken.update(id=2024020888)
    server.schedule["games"].append(broken)
    res = import_season(db_conn, client_for(db_conn, server), 20242025)
    assert res.games_imported == 1
    assert 2024020888 in res.failures


@pytest.mark.parametrize(
    "argv",
    [
        ["import", "nhl", "game", "1"],
        ["import", "nhl", "season", "1"],
        ["import", "nst", "season", "20232024", "--situations", "5v5"],
        ["import", "nst", "backfill", "--to", "20242025", "--playoffs"],
    ],
)
def test_cli_parses(argv: list[str]) -> None:
    from retropuck.cli import build_parser

    build_parser().parse_args(argv)


def test_exhibition_game_without_date_is_skipped_not_walked(db_conn: Connection) -> None:
    # Seen 2026-12 for 1990-91: a preseason game vs a European club, no gameDate.
    server = FixtureServer()
    exhibition = copy.deepcopy(server.schedule["games"][1])
    exhibition.update(id=2024010214, gameType=1, gameState="OFF")
    del exhibition["gameDate"]
    exhibition["awayTeam"].update(id=7783, abbrev="MUN")
    server.schedule["games"].append(exhibition)
    seen, games = discover_season_games(client_for(db_conn, server), 20242025)
    assert 2024010214 in games and "MUN" not in seen


def test_schedule_game_date_falls_back_to_start_time() -> None:
    raw = trimmed_schedule()["games"][0]
    del raw["gameDate"]
    g = ScheduleGame.model_validate(raw)
    assert map_schedule_game(g)["game_date"] == g.start_time_utc.date()
