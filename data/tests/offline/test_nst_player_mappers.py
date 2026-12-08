import pytest
from sqlalchemy import Connection, func, select

from retropuck.db.load import upsert
from retropuck.db.tables import nst_goalie_season, nst_skater_individual, nst_skater_onice
from retropuck.fixtures import NST_FIXTURE_DIR
from retropuck.mappers.nst import (
    NstShapeError,
    map_goalie_season,
    map_skater_individual,
    map_skater_onice,
)
from retropuck.sources.nst.parse import Cell, NstTable, parse_table

KEY = {"season_id": 20232024, "game_type": 2, "situation": "5v5"}


def table(name: str, table_id: str) -> NstTable:
    return parse_table((NST_FIXTURE_DIR / name).read_text(), table_id)


def std() -> NstTable:
    return table("playerteams_20232024_5v5_std_skaters.html", "indreg")


def oi() -> NstTable:
    return table("playerteams_20232024_5v5_oi_skaters.html", "players")


def goalies() -> NstTable:
    return table("playerteams_20232024_5v5_goalies.html", "players")


def test_skater_individual_keyed_by_nhl_id_and_traded_player_is_one_row() -> None:
    rows, unmatched = map_skater_individual(std(), **KEY)
    assert unmatched == [] and len(rows) == 924
    perry = [r for r in rows if r["player_id"] == 8470621]
    assert len(perry) == 1
    assert perry[0]["teams"] == "CHI, EDM" and perry[0]["player_name"] == "Corey Perry"
    assert perry[0]["goals"] == 9 and perry[0]["toi"] == pytest.approx(600.2667)
    assert "rank" not in perry[0] and "player" not in perry[0]


def test_skater_onice_and_goalie_counts() -> None:
    skaters, u1 = map_skater_onice(oi(), **KEY)
    goalie_rows, u2 = map_goalie_season(goalies(), **KEY)
    assert (len(skaters), u1, len(goalie_rows), u2) == (924, [], 98, [])
    fleury = next(r for r in goalie_rows if r["player_id"] == 8470594)
    assert fleury["toi"] == pytest.approx(1758.75) and fleury["saves"] == 738
    assert "position" not in fleury


def test_unknown_player_column_fails_loudly() -> None:
    t = goalies()
    t.columns.append("new_stat")
    with pytest.raises(NstShapeError, match=r"goalies: columns changed; added=\['new_stat'\]"):
        map_goalie_season(t, **KEY)


def test_row_without_player_link_is_reported_not_guessed() -> None:
    t = std()
    first = t.rows[0]
    first["player"] = Cell(text="Mystery Skater", sort=None, href=None)
    rows, unmatched = map_skater_individual(t, **KEY)
    assert unmatched == ["Mystery Skater"] and len(rows) == 923


def test_player_rows_load_idempotently(db_conn: Connection) -> None:
    for tbl, rows in (
        (nst_skater_individual, map_skater_individual(std(), **KEY)[0]),
        (nst_skater_onice, map_skater_onice(oi(), **KEY)[0]),
        (nst_goalie_season, map_goalie_season(goalies(), **KEY)[0]),
    ):
        upsert(db_conn, tbl, rows)
        upsert(db_conn, tbl, rows)
        assert db_conn.execute(select(func.count()).select_from(tbl)).scalar_one() == len(rows)
