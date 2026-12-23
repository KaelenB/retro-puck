from typing import Any

from sqlalchemy import Connection, text

from retropuck.importers.nhl import import_game
from retropuck.mart import MartRefresher, refresh_marts
from tests.offline.test_importer import GAME, FixtureServer, client_for


def _rows(conn: Connection, sql: str) -> list[dict[str, Any]]:
    return [dict(r) for r in conn.execute(text(sql)).mappings()]


def test_season_views_from_an_imported_game(db_conn: Connection) -> None:
    import_game(db_conn, client_for(db_conn, FixtureServer()), GAME)
    refresh_marts(db_conn)
    game = _rows(
        db_conn,
        "select season_id, game_type, home_team_id, away_team_id, home_score, away_score,"
        " last_period_type from nhl.game",
    )[0]
    teams = {
        r["team_id"]: r
        for r in _rows(db_conn, "select * from mart.team_season where game_type = 2")
    }
    home, away = teams[game["home_team_id"]], teams[game["away_team_id"]]
    assert home["gp"] == away["gp"] == 1
    assert (home["goals_for"], home["goals_against"]) == (game["home_score"], game["away_score"])
    assert home["wins"] + away["wins"] == 1
    assert home["points"] + away["points"] in (2, 3)  # 3 when the loser went to OT/SO

    # Skater lines sum to the box score: total goals equal the final score.
    total = db_conn.execute(
        text("select sum(goals) from mart.skater_season where season_id = :s"),
        {"s": game["season_id"]},
    ).scalar_one()
    shootout = game["last_period_type"] == "SO"
    assert total == home["goals_for"] + away["goals_for"] - (1 if shootout else 0)

    goalies = _rows(db_conn, "select * from mart.goalie_season")
    # The box score also lists each team's unused backup; only goalies who played count.
    assert db_conn.execute(text("select count(*) from nhl.goalie_game_stats")).scalar_one() == 4
    assert [(g["gp"], g["starts"]) for g in goalies] == [(1, 1), (1, 1)]
    assert sum(g["wins"] for g in goalies) == 1
    assert all(g["saves"] <= g["shots_against"] for g in goalies)


def test_goalie_with_only_a_shootout_decision_counts(db_conn: Connection) -> None:
    import_game(db_conn, client_for(db_conn, FixtureServer()), GAME)
    db_conn.execute(
        text(
            "update nhl.goalie_game_stats set toi_seconds = 0, shots_against = 0, saves = 0,"
            " goals_against = 0 where decision = 'L'"
        )
    )
    refresh_marts(db_conn)
    losses = _rows(db_conn, "select gp, losses from mart.goalie_season where losses = 1")
    assert losses == [{"gp": 1, "losses": 1}]


def test_refresher_waits_for_new_data_and_interval(db_conn: Connection) -> None:
    now = [0.0]
    r = MartRefresher(clock=lambda: now[0])
    assert r.maybe_refresh(db_conn) is False  # nothing imported yet
    r.note_imports(3)
    assert r.maybe_refresh(db_conn) is True
    r.note_imports(1)
    now[0] = 60
    assert r.maybe_refresh(db_conn) is False  # too soon
    now[0] = 1000
    assert r.maybe_refresh(db_conn) is True
