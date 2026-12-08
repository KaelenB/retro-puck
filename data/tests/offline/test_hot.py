import json
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import Connection, select, update

from retropuck.acq.hot import HotRefresher, refresh_hot
from retropuck.acq.ledger import (
    HOT_PRIORITY,
    NHL_GAME,
    NST_GOALIES,
    NST_TEAMTABLE,
    insert_items,
    nhl_game_item,
)
from retropuck.db import tables as t
from retropuck.fixtures import FIXTURE_DIR
from tests.offline.test_importer import client_for

SCHEDULE = json.loads((FIXTURE_DIR / "schedule_date_20241008.json").read_text())
NOW = datetime(2024, 10, 9, 18, tzinfo=UTC)  # window: 2024-10-07 .. 2024-10-09


class DayServer:
    def __init__(self) -> None:
        self.paths: list[str] = []

    def __call__(self, req: httpx.Request) -> httpx.Response:
        self.paths.append(req.url.path)
        if "/schedule/" in req.url.path:
            return httpx.Response(200, json=SCHEDULE)
        return httpx.Response(404)


def game_ids(day: str) -> set[str]:
    [d] = [d for d in SCHEDULE["gameWeek"] if d["date"] == day]
    return {str(g["id"]) for g in d["games"]}


def ledger(conn: Connection, dataset: str) -> dict[str, Any]:
    return {
        r.key: r for r in conn.execute(select(t.work_item).where(t.work_item.c.dataset == dataset))
    }


def test_recent_final_games_get_priority_0(db_conn: Connection) -> None:
    refresh_hot(db_conn, client_for(db_conn, DayServer()), now=NOW)
    games = ledger(db_conn, NHL_GAME)
    assert set(games) == game_ids("2024-10-08") | game_ids("2024-10-09")
    assert {g.priority for g in games.values()} == {HOT_PRIORITY}


def test_future_dated_games_ignored(db_conn: Connection) -> None:
    refresh_hot(db_conn, client_for(db_conn, DayServer()), now=NOW)
    assert not set(ledger(db_conn, NHL_GAME)) & game_ids("2024-10-12")


def test_existing_backfill_row_is_promoted(db_conn: Connection) -> None:
    gid = int(next(iter(game_ids("2024-10-08"))))
    insert_items(db_conn, [nhl_game_item(20242025, gid)])
    refresh_hot(db_conn, client_for(db_conn, DayServer()), now=NOW)
    assert ledger(db_conn, NHL_GAME)[str(gid)].priority == HOT_PRIORITY


def test_stale_current_season_nst_requeued(db_conn: Connection) -> None:
    client = client_for(db_conn, DayServer())
    refresh_hot(db_conn, client, now=NOW)
    db_conn.execute(
        update(t.work_item)
        .where(t.work_item.c.source == "nst")
        .values(status="done", fulfilled_by="api", priority=10, updated_at=NOW)
    )
    refresh_hot(db_conn, client, now=NOW + timedelta(hours=2))
    assert {r.status for r in ledger(db_conn, NST_TEAMTABLE).values()} == {"done"}
    refresh_hot(db_conn, client, now=NOW + timedelta(hours=25))
    for dataset in (NST_TEAMTABLE, NST_GOALIES):
        rows = ledger(db_conn, dataset).values()
        assert {(r.status, r.priority, r.season_id) for r in rows} == {
            ("missing", HOT_PRIORITY, 20242025)
        }


def test_old_season_nst_not_requeued(db_conn: Connection) -> None:
    from retropuck.acq.ledger import nst_season_items

    insert_items(db_conn, nst_season_items(20202021))
    db_conn.execute(update(t.work_item).values(status="done", updated_at=NOW - timedelta(days=9)))
    refresh_hot(db_conn, client_for(db_conn, DayServer()), now=NOW)
    old = [r for r in ledger(db_conn, NST_TEAMTABLE).values() if r.season_id == 20202021]
    assert {r.status for r in old} == {"done"}


def test_runs_at_most_hourly(db_conn: Connection) -> None:
    server = DayServer()
    client = client_for(db_conn, server)
    refresher = HotRefresher()
    assert refresher.maybe_refresh(db_conn, client, now=NOW) is not None
    assert refresher.maybe_refresh(db_conn, client, now=NOW + timedelta(minutes=30)) is None
    assert refresher.maybe_refresh(db_conn, client, now=NOW + timedelta(minutes=61)) is not None
    assert len(server.paths) == 2
