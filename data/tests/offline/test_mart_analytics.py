"""mart.*_analytics against NST's real 2023-24 5v5 tables, reused as every situation."""

from typing import Any

import pytest
from sqlalchemy import Connection, Table, text

from retropuck.db.load import upsert as load_rows
from retropuck.db.tables import (
    game,
    goalie_game_stats,
    nst_goalie_season,
    nst_skater_individual,
    nst_skater_onice,
    nst_team_season,
    player,
    season,
    skater_game_stats,
    team,
    team_season,
)
from retropuck.fixtures import NST_FIXTURE_DIR
from retropuck.mappers.nst import (
    map_goalie_season,
    map_skater_individual,
    map_skater_onice,
    map_team_season,
)
from retropuck.mart import refresh_marts
from retropuck.sources.nst.parse import NstTable, parse_table

SEASON = 20232024
OLD = 19931994
KEY: dict[str, Any] = {"season_id": SEASON, "game_type": 2}
PERRY = 8470621  # traded: CHI, EDM
MATTHEWS = 8479318
TOR = 10


def upsert(conn: Connection, table: Table, rows: list[dict[str, Any]]) -> None:
    """Load rows that name only the columns the test cares about; the rest are null."""
    blank = {c.name: None for c in table.columns}
    load_rows(conn, table, [{**blank, **r} for r in rows])


def _table(name: str, table_id: str) -> NstTable:
    return parse_table((NST_FIXTURE_DIR / name).read_text(), table_id)


def _one(conn: Connection, view: str, where: str) -> dict[str, Any]:
    return dict(conn.execute(text(f"select * from mart.{view} where {where}")).mappings().one())


@pytest.fixture
def nst(db_conn: Connection) -> Connection:
    std = _table("playerteams_20232024_5v5_std_skaters.html", "indreg")
    oi = _table("playerteams_20232024_5v5_oi_skaters.html", "players")
    goalies = _table("playerteams_20232024_5v5_goalies.html", "players")
    teams = _table("teamtable_20232024_5v5_counts.html", "teams")
    names = [r["team"].text for r in teams.rows]
    ids = {n: TOR if n == "Toronto Maple Leafs" else 100 + i for i, n in enumerate(names)}
    upsert(db_conn, season, [{"season_id": SEASON}, {"season_id": OLD}])
    upsert(db_conn, team, [{"team_id": i, "full_name": n} for n, i in ids.items()])
    for sit in ("all", "5v5", "pp", "pk"):
        k = {**KEY, "situation": sit}
        upsert(db_conn, nst_skater_individual, map_skater_individual(std, **k)[0])
        upsert(db_conn, nst_skater_onice, map_skater_onice(oi, **k)[0])
        upsert(db_conn, nst_goalie_season, map_goalie_season(goalies, **k)[0])
        upsert(db_conn, nst_team_season, map_team_season(teams, **k, team_ids=ids)[0])
    return db_conn


def _seed_games(conn: Connection, season_id: int, n: int) -> list[int]:
    ids = list(range(1, n + 1))
    upsert(conn, team, [{"team_id": 1, "full_name": "Harbor City Comets"}])
    upsert(conn, team_season, [{"team_id": 1, "season_id": season_id, "abbrev": "HCC"}])
    upsert(
        conn,
        game,
        [
            {
                "game_id": i,
                "season_id": season_id,
                "game_type": 2,
                "game_date": "1993-11-01",
                "home_team_id": TOR,
                "away_team_id": 1,
                "game_state": "OFF",
                "home_score": 3,
                "away_score": 2,
            }
            for i in ids
        ],
    )
    return ids


def test_skater_rates_match_nst_and_never_infinite(nst: Connection) -> None:
    refresh_marts(nst)
    n = nst.execute(text("select count(*) from mart.skater_analytics")).scalar_one()
    assert n == 924
    row = _one(nst, "skater_analytics", f"player_id = {MATTHEWS}")
    src = dict(
        nst.execute(
            text(
                "select i.goals, i.ixg, i.toi, o.xgf_pct, o.cf_pct"
                " from nst.skater_season_individual i join nst.skater_season_onice o"
                " using (player_id, season_id, game_type, situation)"
                f" where player_id = {MATTHEWS} and situation = '5v5'"
            )
        )
        .mappings()
        .one()
    )
    assert row["goals_60"] == pytest.approx(60 * src["goals"] / src["toi"])
    assert row["goals_above_x"] == pytest.approx(src["goals"] - src["ixg"])
    # Our share from counts agrees with the percentage NST prints.
    assert row["xgf_pct"] == pytest.approx(src["xgf_pct"], abs=0.02)
    assert row["cf_pct"] == pytest.approx(src["cf_pct"], abs=0.02)
    assert (row["pos_group"], row["source"]) == ("F", "nst")
    bad = nst.execute(
        text(
            "select count(*) from mart.skater_analytics a, jsonb_each_text(to_jsonb(a)) v"
            " where v.value in ('Infinity', '-Infinity', 'NaN')"
        )
    ).scalar_one()
    assert bad == 0


def test_relative_share_needs_one_team(nst: Connection) -> None:
    ids = _seed_games(nst, SEASON, 1)
    upsert(
        nst,
        player,
        [
            {"player_id": MATTHEWS, "first_name": "A", "last_name": "M", "position": "C"},
            {"player_id": PERRY, "first_name": "C", "last_name": "P", "position": "R"},
        ],
    )
    upsert(
        nst,
        skater_game_stats,
        [{"game_id": ids[0], "player_id": p, "team_id": TOR} for p in (MATTHEWS, PERRY)],
    )
    refresh_marts(nst)
    on = nst.execute(
        text(
            "select o.xgf, o.xga, t.xgf as tf, t.xga as ta from nst.skater_season_onice o"
            f" join nst.team_season t on t.team_id = {TOR} and t.situation = o.situation"
            f" where o.player_id = {MATTHEWS} and o.situation = '5v5'"
        )
    ).one()
    off_f, off_a = on.tf - on.xgf, on.ta - on.xga
    want = 100 * on.xgf / (on.xgf + on.xga) - 100 * off_f / (off_f + off_a)
    row = _one(nst, "skater_analytics", f"player_id = {MATTHEWS}")
    assert row["xgf_rel"] == pytest.approx(want)
    assert _one(nst, "skater_analytics", f"player_id = {PERRY}")["xgf_rel"] is None


def test_goalie_and_team_save_percentages_are_fractions(nst: Connection) -> None:
    refresh_marts(nst)
    g = _one(nst, "goalie_analytics", "player_id = 8470594")
    # NST stores goalie percentages as 0-1 and team percentages as 0-100.
    raw = nst.execute(
        text(
            "select sv_pct, hdsv_pct from nst.goalie_season"
            " where player_id = 8470594 and situation = 'all'"
        )
    ).one()
    assert g["sv_pct"] == pytest.approx(raw.sv_pct, abs=0.001)
    assert g["hdsv_pct"] == pytest.approx(raw.hdsv_pct, abs=0.001)
    assert g["quality_start_pct"] is None  # no games loaded
    t = _one(nst, "team_analytics", f"team_id = {TOR}")
    raw_t = nst.execute(
        text(
            "select sv_pct, pdo, xgf_pct from nst.team_season"
            f" where team_id = {TOR} and situation = '5v5'"
        )
    ).one()
    assert t["sv_pct"] == pytest.approx(raw_t.sv_pct / 100, abs=0.001)
    assert t["pdo"] == pytest.approx(raw_t.pdo, abs=0.001)
    assert t["xgf_pct"] == pytest.approx(raw_t.xgf_pct, abs=0.02)


def test_box_score_seasons_and_quality_starts(db_conn: Connection) -> None:
    upsert(db_conn, season, [{"season_id": OLD}])
    upsert(db_conn, team, [{"team_id": TOR, "full_name": "Toronto Maple Leafs"}])
    ids = _seed_games(db_conn, OLD, 4)
    upsert(
        db_conn,
        player,
        [
            {"player_id": 1, "first_name": "A", "last_name": "B", "position": "D"},
            {"player_id": 2, "first_name": "C", "last_name": "D", "position": "G"},
        ],
    )
    upsert(
        db_conn,
        skater_game_stats,
        [
            {"game_id": i, "player_id": 1, "team_id": 1, "goals": 1, "assists": 1, "points": 2}
            for i in ids[:2]
        ],
    )
    # League save % is 100/115 = .870. Quality: 29/30, and 18/20 (.900 on few shots). Bad: 24/30.
    lines = [(30, 29), (20, 18), (30, 24), (35, 29)]
    upsert(
        db_conn,
        goalie_game_stats,
        [
            {
                "game_id": i,
                "player_id": 2,
                "team_id": 1,
                "starter": True,
                "shots_against": sa,
                "saves": sv,
                "goals_against": sa - sv,
                "toi_seconds": 3600,
            }
            for i, (sa, sv) in zip(ids, lines, strict=True)
        ],
    )
    refresh_marts(db_conn)
    s = _one(db_conn, "skater_analytics", "player_id = 1")
    assert (s["pos_group"], s["source"], s["teams"]) == ("D", "nhl", "HCC")
    assert (s["points_gp"], s["points_60"], s["xgf_pct"]) == (2.0, None, None)
    g = _one(db_conn, "goalie_analytics", "player_id = 2")
    assert (g["starts"], g["quality_start_pct"], g["bad_start_pct"]) == (4, 50.0, 50.0)
    assert g["gaa"] == pytest.approx(15 / 4)
    assert g["gsax"] is None
