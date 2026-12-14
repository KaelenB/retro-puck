import pytest
from sqlalchemy import Connection, text

from retropuck.db.load import upsert
from retropuck.db.tables import nst_team_season, team
from retropuck.fixtures import NST_FIXTURE_DIR
from retropuck.mappers.nst import NstShapeError, map_team_season
from retropuck.sources.nst.columns import TEAM_STANDINGS_COLUMNS
from retropuck.sources.nst.parse import parse_table
from retropuck.xref.teams import record_unmatched, team_ids_for


def teamtable() -> str:
    return (NST_FIXTURE_DIR / "teamtable_20122013_5v4.html").read_text()


def ids_for_all(html: str) -> dict[str, int]:
    names = [r["team"].text for r in parse_table(html, "teams").rows]
    return {n: i + 1 for i, n in enumerate(sorted(names))}


def test_map_team_season_counts_and_values() -> None:
    html = teamtable()
    rows, unmatched = map_team_season(
        parse_table(html, "teams"),
        season_id=20122013,
        game_type=2,
        situation="5v4",
        team_ids=ids_for_all(html),
    )
    assert unmatched == [] and len(rows) == 30
    pit = next(r for r in rows if r["team_name"] == "Pittsburgh Penguins")
    assert pit["toi"] == pytest.approx(252.4167)
    assert pit["cf"] == 405 and pit["pdo"] == pytest.approx(1.007)
    assert "rank" not in pit and "team" not in pit


def test_unknown_column_fails_loudly() -> None:
    table = parse_table(teamtable(), "teams")
    table.columns.append("new_stat")
    with pytest.raises(NstShapeError, match=r"added=\['new_stat'\]"):
        map_team_season(table, season_id=1, game_type=2, situation="5v4", team_ids={})


def test_unmatched_team_names_returned_not_guessed() -> None:
    html = teamtable()
    ids = ids_for_all(html)
    ids.pop("Phoenix Coyotes")
    rows, unmatched = map_team_season(
        parse_table(html, "teams"), season_id=20122013, game_type=2, situation="5v4", team_ids=ids
    )
    assert unmatched == ["Phoenix Coyotes"] and len(rows) == 29


def test_unknown_team_name_reported_not_guessed(db_conn: Connection) -> None:
    db_conn.execute(team.insert().values(team_id=5, full_name="Pittsburgh Penguins"))
    ids = team_ids_for(db_conn, "nst")
    assert ids["Pittsburgh Penguins"] == 5 and "Phoenix Coyotes" not in ids
    record_unmatched(db_conn, "nst", ["Phoenix Coyotes", "Phoenix Coyotes"], 20122013)
    record_unmatched(db_conn, "nst", ["Phoenix Coyotes"], 20122013)
    n = db_conn.execute(text("select count(*) from xref.team_alias_unmatched")).scalar_one()
    assert n == 1


def test_alias_overrides_full_name(db_conn: Connection) -> None:
    db_conn.execute(team.insert().values(team_id=53, full_name="Arizona Coyotes"))
    db_conn.execute(text("insert into xref.team_alias values ('nst', 'Phoenix Coyotes', 53)"))
    assert team_ids_for(db_conn, "nst")["Phoenix Coyotes"] == 53


def test_team_rows_load_idempotently(db_conn: Connection) -> None:
    html = teamtable()
    ids = ids_for_all(html)
    db_conn.execute(team.insert(), [{"team_id": i, "full_name": n} for n, i in ids.items()])
    rows, _ = map_team_season(
        parse_table(html, "teams"), season_id=20122013, game_type=2, situation="5v4", team_ids=ids
    )
    assert upsert(db_conn, nst_team_season, rows) == 30
    assert upsert(db_conn, nst_team_season, rows) == 0


def test_playoff_table_without_standings_columns() -> None:
    # Seen 2026-12: NST playoff team tables have no otl/row/points/point_pct.
    html = teamtable()
    table = parse_table(html, "teams")
    for c in TEAM_STANDINGS_COLUMNS:
        table.columns.remove(c)
        for r in table.rows:
            del r[c]
    rows, _ = map_team_season(
        table, season_id=20122013, game_type=3, situation="5v4", team_ids=ids_for_all(html)
    )
    assert len(rows) == 30 and rows[0]["points"] is None and rows[0]["cf"] is not None
    with pytest.raises(NstShapeError, match="missing="):
        map_team_season(table, season_id=20122013, game_type=2, situation="5v4", team_ids={})
