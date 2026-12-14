from datetime import UTC, date, datetime
from typing import Any

import httpx
from sqlalchemy import Connection, text

from retropuck.acq.ledger import NHL_SEASON_META, seed_season_items
from retropuck.acq.runner import HourlyWindow, run_cycle
from retropuck.mappers.nhl import map_alignment, map_season_schedule, standings_date
from retropuck.sources.nhl.models.schedule import ScheduleGame
from retropuck.sources.nhl.models.standings import StandingsAlignment
from tests.offline.test_importer import client_for, fixture, trimmed_schedule
from tests.offline.test_ledger import LedgerServer, _items


def _games() -> list[ScheduleGame]:
    return [ScheduleGame.model_validate(g) for g in trimmed_schedule()["games"]]


class MetaServer(LedgerServer):
    def __call__(self, req: httpx.Request) -> httpx.Response:
        if "/v1/standings/" in req.url.path:
            self.paths.append(req.url.path)
            return httpx.Response(200, json=fixture("standings_20250417"))
        return super().__call__(req)


def test_season_schedule_counts_games_per_team_and_dates() -> None:
    games = _games()
    row = map_season_schedule(20242025, games)
    assert row["regular_season_games"] == 2  # both trimmed games are between the same two clubs
    assert row["start_date"] == min(g.game_date for g in games if g.game_date)
    assert row["end_date"] == max(g.game_date for g in games if g.game_date)


def test_standings_date_is_last_day_or_today() -> None:
    season = {"start_date": date(2024, 10, 4), "end_date": date(2025, 4, 17)}
    assert standings_date(season, date(2024, 9, 1)) is None  # before the season
    assert standings_date(season, date(2024, 12, 14)) == date(2024, 12, 14)
    assert standings_date(season, date(2026, 12, 14)) == date(2025, 4, 17)
    assert standings_date({"start_date": None, "end_date": None}, date(2026, 1, 1)) is None


def test_alignment_maps_conference_and_division_by_tricode() -> None:
    games = _games()
    standings = StandingsAlignment.model_validate(fixture("standings_20250417"))
    rows = map_alignment(20242025, games, standings)
    by_abbrev = {r["abbrev"]: r for r in rows}
    assert set(by_abbrev) == {g.home_team.abbrev for g in games} | {
        g.away_team.abbrev for g in games
    }
    raw: dict[str, Any] = {
        s["teamAbbrev"]["default"]: s for s in fixture("standings_20250417")["standings"]
    }
    for abbrev, row in by_abbrev.items():
        assert row["conference"] == raw[abbrev]["conferenceName"]
        assert row["division"] == raw[abbrev]["divisionName"]
    # Another season's standings never align this one.
    assert map_alignment(20232024, games, standings) == []


def test_old_seasons_without_conferences_parse() -> None:
    body = {"standings": [{"seasonId": 19301931, "teamAbbrev": {"default": "MTL"}, "x": 1}]}
    row = StandingsAlignment.model_validate(body).standings[0]
    assert row.conference_name is None and row.division_name is None


def test_runner_fills_alignment_once(db_conn: Connection) -> None:
    server = MetaServer()
    client = client_for(db_conn, server)
    seed_season_items(db_conn, client)
    window = HourlyWindow(600, clock=lambda: 0.0)
    now = datetime(2026, 12, 11, tzinfo=UTC)
    run_cycle(db_conn, client, None, now=now, nhl_window=window, commit=False)
    assert {r.status for r in _items(db_conn, NHL_SEASON_META)} == {"done"}
    rows = db_conn.execute(
        text(
            "select abbrev, conference, division from nhl.team_season "
            "where season_id = 20242025 order by abbrev"
        )
    ).all()
    assert rows and all(r.conference and r.division for r in rows)
    games = db_conn.execute(
        text("select regular_season_games from nhl.season where season_id = 20242025")
    ).scalar_one()
    assert games == 2
    # The other season has no games in this schedule, so only 2024-25 needs standings.
    assert len([p for p in server.paths if "/standings/" in p]) == 1
    db_conn.execute(text("update acq.work_item set status = 'missing'"))
    run_cycle(db_conn, client, None, now=now, nhl_window=window, commit=False)
    assert len([p for p in server.paths if "/standings/" in p]) == 1  # stored payload reused
