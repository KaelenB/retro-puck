from datetime import UTC, datetime
from typing import Any

import httpx
from sqlalchemy import Connection, select, text, update

from retropuck.acq.hot import prioritise_current_season
from retropuck.acq.ledger import (
    CURRENT_PRIORITY,
    DISCOVERY_PRIORITY,
    HOT_PRIORITY,
    NHL_GAME,
    NHL_SEASON,
    NST_DATASETS,
    NST_GOALIES,
    NST_TEAMTABLE,
    nst_season_items,
    seed_season_items,
    sync_ledger,
)
from retropuck.acq.runner import HourlyWindow, run_cycle
from retropuck.db import tables as t
from retropuck.importers.nhl import import_game
from tests.offline.test_importer import GAME, FixtureServer, client_for


class LedgerServer(FixtureServer):
    """FixtureServer plus the season list."""

    def __call__(self, req: httpx.Request) -> httpx.Response:
        if req.url.path.endswith("/v1/season"):
            return httpx.Response(200, json=[20232024, 20242025])
        return super().__call__(req)


def _items(conn: Connection, dataset: str) -> list[Any]:
    return list(
        conn.execute(
            select(t.work_item).where(t.work_item.c.dataset == dataset).order_by(t.work_item.c.key)
        )
    )


def test_nst_items_before_2007_unavailable() -> None:
    items = nst_season_items(20052006)
    assert {i.status for i in items} == {"unavailable"}
    assert all(i.note for i in items)


def test_nst_items_count_and_cost() -> None:
    items = nst_season_items(20242025)
    assert len(items) == 56  # 4 tables x 2 game types x 7 situations
    assert {i.status for i in items} == {"missing"} and {i.cost for i in items} == {10}
    assert {i.dataset for i in items} == set(NST_DATASETS)
    goalies = {i.key for i in items if i.dataset == NST_GOALIES}
    assert "20242025|2|5v5" in goalies and len(goalies) == 14


def test_sync_adds_final_games_only(db_conn: Connection) -> None:
    res = sync_ledger(db_conn, client_for(db_conn, LedgerServer()), [20242025])
    games = _items(db_conn, NHL_GAME)
    assert [g.key for g in games] == [str(GAME)]  # the postponed game is not expected yet
    assert games[0].cost == 3 and games[0].status == "missing"
    assert len(_items(db_conn, NST_TEAMTABLE)) == 14
    assert len(_items(db_conn, NST_GOALIES)) == 14
    assert res.inserted == 58  # 1 game, 56 NST tables, 1 season_meta


def test_sync_is_idempotent_and_keeps_status(db_conn: Connection) -> None:
    client = client_for(db_conn, LedgerServer())
    sync_ledger(db_conn, client, [20242025])
    db_conn.execute(update(t.work_item).values(status="done", fulfilled_by="api"))
    res = sync_ledger(db_conn, client, [20242025])
    assert res.inserted == 0
    statuses = db_conn.execute(text("select distinct status from acq.work_item")).scalars().all()
    assert statuses == ["done"]


def test_sync_marks_loaded_games_done(db_conn: Connection) -> None:
    client = client_for(db_conn, LedgerServer())
    import_game(db_conn, client, GAME)
    sync_ledger(db_conn, client, [20242025])
    [game] = _items(db_conn, NHL_GAME)
    assert (game.status, game.fulfilled_by) == ("done", "api")


def test_sync_all_seasons_uses_season_list(db_conn: Connection) -> None:
    res = sync_ledger(db_conn, client_for(db_conn, LedgerServer()), None)
    assert res.seasons == [20232024, 20242025]


def test_seed_then_runner_discovers_season(db_conn: Connection) -> None:
    client = client_for(db_conn, LedgerServer())
    assert seed_season_items(db_conn, client) == 4  # season + season_meta per season
    assert seed_season_items(db_conn, client) == 0  # idempotent
    seasons = {r.key: r for r in _items(db_conn, NHL_SEASON)}
    assert set(seasons) == {"20232024", "20242025"} and seasons["20242025"].cost == 32
    assert seasons["20242025"].priority == 5  # after hot work, before game backfill
    run_cycle(
        db_conn,
        client,
        None,
        now=datetime(2026, 12, 11, tzinfo=UTC),
        nhl_window=HourlyWindow(600, clock=lambda: 0.0),
        commit=False,
    )
    assert {r.status for r in _items(db_conn, NHL_SEASON)} == {"done"}
    assert [g.key for g in _items(db_conn, NHL_GAME)] == [str(GAME)]
    assert len(_items(db_conn, NST_TEAMTABLE)) == 28  # both seasons


def test_sync_ledger_marks_its_seasons_done(db_conn: Connection) -> None:
    sync_ledger(db_conn, client_for(db_conn, LedgerServer()), [20242025])
    [season] = _items(db_conn, NHL_SEASON)
    assert (season.key, season.status) == ("20242025", "done")


def test_current_season_games_go_before_history(db_conn: Connection) -> None:
    client = client_for(db_conn, LedgerServer())
    seed_season_items(db_conn, client)
    now = datetime(2026, 12, 11, tzinfo=UTC)
    prioritise_current_season(db_conn, 20242025, now=now)
    seasons = {r.key: r.priority for r in _items(db_conn, NHL_SEASON)}
    assert seasons == {"20232024": DISCOVERY_PRIORITY, "20242025": HOT_PRIORITY}
    # One season's discovery fits this window, so only the current one runs.
    run_cycle(
        db_conn,
        client,
        None,
        now=now,
        nhl_window=HourlyWindow(32, clock=lambda: 0.0),
        commit=False,
    )
    status = {r.key: r.status for r in _items(db_conn, NHL_SEASON)}
    assert status == {"20232024": "missing", "20242025": "done"}
    [game] = _items(db_conn, NHL_GAME)
    assert (game.key, game.priority) == (str(GAME), CURRENT_PRIORITY)
