import csv
import io
from pathlib import Path

from sqlalchemy import Connection, select, text

from retropuck.acq.ledger import NST_TEAMTABLE, insert_items, nst_season_items
from retropuck.db import tables as t
from retropuck.fixtures import FIXTURE_DIR
from retropuck.ingest.nst_csv import IngestResult, csv_to_table, detect_kind, ingest_file

SAMPLE = FIXTURE_DIR.parent / "nst_csv" / "teamtable_20232024_5v5_sample.csv"


def names() -> list[str]:
    rows = list(csv.DictReader(io.StringIO(SAMPLE.read_text())))
    return [r["Team"] for r in rows]


def seed(conn: Connection, *, season_teams: int | None = None) -> None:
    """Teams from the sample; optionally a season roster of the first N of them."""
    conn.execute(
        t.team.insert(), [{"team_id": i + 1, "full_name": n} for i, n in enumerate(names())]
    )
    if season_teams is not None:
        conn.execute(t.season.insert(), [{"season_id": 20122013}])
        conn.execute(
            t.team_season.insert(),
            [
                {"season_id": 20122013, "team_id": i + 1, "abbrev": f"T{i:02d}"}
                for i in range(season_teams)
            ],
        )


def ingest(conn: Connection, path: Path = SAMPLE, season: int = 20232024) -> IngestResult:
    return ingest_file(conn, path, season_id=season, game_type=2, situation="5v5")


def test_detects_team_table() -> None:
    table = csv_to_table(SAMPLE.read_text())
    assert detect_kind(table.columns) == "teamtable"
    assert len(table.rows) == 32


def test_toi_clock_matches_html_minutes() -> None:
    row = csv_to_table(SAMPLE.read_text()).rows[0]
    assert row["toi"].text == "3910:03" and row["toi"].sort == "3910.0500"


def test_unknown_headers_skipped(db_conn: Connection, tmp_path: Path) -> None:
    path = tmp_path / "players.csv"
    path.write_text("Player,Team,GP\nA,B,1\n")
    res = ingest(db_conn, path)
    assert res.status == "skipped" and "not a known NST table" in (res.reason or "")


def test_loads_and_marks_ledger_done(db_conn: Connection) -> None:
    seed(db_conn)
    insert_items(db_conn, nst_season_items(20232024))
    res = ingest(db_conn)
    assert (res.status, res.rows) == ("loaded", 32)
    n = db_conn.execute(text("select count(*) from nst.team_season where season_id=20232024"))
    assert n.scalar_one() == 32
    row = db_conn.execute(
        select(t.work_item).where(
            t.work_item.c.dataset == NST_TEAMTABLE, t.work_item.c.key == "20232024|2|5v5"
        )
    ).one()
    assert (row.status, row.fulfilled_by) == ("done", "file")


def test_same_file_twice_is_duplicate(db_conn: Connection) -> None:
    seed(db_conn)
    assert ingest(db_conn).status == "loaded"
    assert ingest(db_conn).status == "duplicate"


def test_wrong_season_rejected(db_conn: Connection) -> None:
    seed(db_conn, season_teams=30)  # 2012-13 had 30 teams; the file has 32
    res = ingest(db_conn, season=20122013)
    assert res.status == "skipped" and "don't match season 20122013" in (res.reason or "")
    assert db_conn.execute(text("select count(*) from nst.team_season")).scalar_one() == 0
    assert db_conn.execute(text("select count(*) from raw.nst_file")).scalar_one() == 0


def test_unknown_team_names_rejected(db_conn: Connection) -> None:
    res = ingest(db_conn)  # no teams seeded, so every name is unknown
    assert res.status == "skipped" and "unknown names" in (res.reason or "")
