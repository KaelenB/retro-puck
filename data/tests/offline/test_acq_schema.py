from decimal import Decimal

import pytest
from sqlalchemy import Connection, insert, select, text
from sqlalchemy.exc import IntegrityError

from retropuck.db import tables as t


def _item(key: str, status: str, *, season_id: int = 20242025) -> dict[str, object]:
    return {
        "source": "nhl",
        "dataset": "nhl.game",
        "season_id": season_id,
        "key": key,
        "priority": 10,
        "status": status,
        "cost": 3,
    }


def _coverage(conn: Connection, season_id: int) -> dict[str, object]:
    row = (
        conn.execute(text("SELECT * FROM acq.coverage WHERE season_id = :s"), {"s": season_id})
        .mappings()
        .one()
    )
    return dict(row)


def test_coverage_counts(db_conn: Connection) -> None:
    conn = db_conn
    conn.execute(
        insert(t.work_item),
        [_item("1", "done"), _item("2", "done"), _item("3", "failed"), _item("4", "unavailable")],
    )
    cov = _coverage(conn, 20242025)
    assert (cov["expected"], cov["done"], cov["failed"], cov["unavailable"], cov["missing"]) == (
        4,
        2,
        1,
        1,
        0,
    )
    assert cov["pct"] == Decimal("66.67")


def test_coverage_all_unavailable(db_conn: Connection) -> None:
    db_conn.execute(insert(t.work_item), [_item("1", "unavailable"), _item("2", "unavailable")])
    assert _coverage(db_conn, 20242025)["pct"] == Decimal("0.00")


def test_status_check_rejects_unknown(db_conn: Connection) -> None:
    with pytest.raises(IntegrityError):
        db_conn.execute(insert(t.work_item), [_item("1", "queued")])


def test_key_is_unique_per_dataset(db_conn: Connection) -> None:
    db_conn.execute(insert(t.work_item), [_item("1", "missing")])
    with pytest.raises(IntegrityError):
        db_conn.execute(insert(t.work_item), [_item("1", "done")])


def test_nst_file_sha_unique(db_conn: Connection) -> None:
    row = {"sha256": "a" * 64, "filename": "x.csv", "kind": "teamtable", "params": {}, "body": ""}
    db_conn.execute(insert(t.nst_file), [row])
    assert db_conn.execute(select(t.nst_file.c.kind)).scalar_one() == "teamtable"
    with pytest.raises(IntegrityError):
        db_conn.execute(insert(t.nst_file), [row])
