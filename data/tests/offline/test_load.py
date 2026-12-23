import json

import pytest
from sqlalchemy import Connection, text

from retropuck.db.load import load_game
from retropuck.fixtures import FIXTURE_DIR
from retropuck.sources.nhl.models import Boxscore, PlayByPlay, ShiftCharts

TABLES = (
    "nhl.game",
    "nhl.skater_game_stats",
    "nhl.goalie_game_stats",
    "nhl.play_event",
    "nhl.shift",
    "nhl.player",
    "nhl.team",
)


def raw(name: str) -> dict[str, object]:
    return json.loads((FIXTURE_DIR / f"{name}.json").read_text())


def counts(conn: Connection) -> dict[str, int]:
    return {t: conn.execute(text(f"select count(*) from {t}")).scalar_one() for t in TABLES}


def load_regular(conn: Connection, box_body: dict[str, object] | None = None) -> None:
    load_game(
        conn,
        Boxscore.model_validate(box_body or raw("boxscore_regular")),
        PlayByPlay.model_validate(raw("pbp_regular")),
        ShiftCharts.model_validate(raw("shifts_2024020001")),
    )


def test_load_twice_same_counts(db_conn: Connection) -> None:
    load_regular(db_conn)
    first = counts(db_conn)
    assert first["nhl.game"] == 1 and first["nhl.shift"] == 816
    assert first["nhl.play_event"] == len(raw("pbp_regular")["plays"])  # type: ignore[arg-type]
    load_regular(db_conn)
    assert counts(db_conn) == first


@pytest.mark.parametrize(
    ("name", "goalies"), [("old_19971998", 2), ("playoff_19931994", 3), ("old_19171918", 2)]
)
def test_load_games_with_missing_stats(db_conn: Connection, name: str, goalies: int) -> None:
    load_game(
        db_conn,
        Boxscore.model_validate(raw(f"boxscore_{name}")),
        PlayByPlay.model_validate(raw(f"pbp_{name}")),
    )
    assert counts(db_conn)["nhl.goalie_game_stats"] == goalies


def test_reimport_changed_boxscore_updates_rows(db_conn: Connection) -> None:
    load_regular(db_conn)
    before = counts(db_conn)
    body = raw("boxscore_regular")
    line = body["playerByGameStats"]["homeTeam"]["forwards"][0]  # type: ignore[index]
    line["goals"] += 1  # type: ignore[index]
    load_regular(db_conn, body)
    assert counts(db_conn) == before
    goals = db_conn.execute(
        text(
            "select goals from nhl.skater_game_stats where game_id = 2024020001 and player_id = :p"
        ),
        {"p": line["playerId"]},  # type: ignore[index]
    ).scalar_one()
    assert goals == line["goals"]  # type: ignore[index]


def test_player_on_two_teams_keeps_both_rows(db_conn: Connection) -> None:
    load_regular(db_conn)
    body = raw("boxscore_regular")
    pbp = raw("pbp_regular")
    body["id"] = pbp["id"] = 2024020999
    body["homeTeam"], body["awayTeam"] = body["awayTeam"], body["homeTeam"]
    body["playerByGameStats"]["homeTeam"], body["playerByGameStats"]["awayTeam"] = (  # type: ignore[index]
        body["playerByGameStats"]["awayTeam"],  # type: ignore[index]
        body["playerByGameStats"]["homeTeam"],  # type: ignore[index]
    )
    # Same skaters, now credited to the other team in a second game.
    body["playerByGameStats"]["homeTeam"]["forwards"] = raw("boxscore_regular")[  # type: ignore[index]
        "playerByGameStats"
    ]["homeTeam"]["forwards"]  # type: ignore[index]
    load_game(db_conn, Boxscore.model_validate(body), PlayByPlay.model_validate(pbp))
    pid = body["playerByGameStats"]["homeTeam"]["forwards"][0]["playerId"]  # type: ignore[index]
    teams = (
        db_conn.execute(
            text("select distinct team_id from nhl.skater_game_stats where player_id = :p"),
            {"p": pid},
        )
        .scalars()
        .all()
    )
    assert len(teams) == 2
