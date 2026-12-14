import pytest
from sqlalchemy import Connection, select, update
from sqlalchemy.exc import IntegrityError

from retropuck.acq.control import Control, nhl_cycle_calls, nst_cycle_tokens, read_control
from retropuck.acq.ledger import insert_items, nhl_game_item
from retropuck.acq.runner import run_cycle
from retropuck.db import tables as t
from tests.offline.test_importer import GAME, FixtureServer, client_for
from tests.offline.test_runner import NOW, window


def test_default_row_from_migration(db_conn: Connection) -> None:
    assert read_control(db_conn) == Control(
        paused=False, nhl_calls_per_hour=600, nst_budget_pct=100
    )


def test_limits_enforced_by_the_database(db_conn: Connection) -> None:
    with pytest.raises(IntegrityError), db_conn.begin_nested():
        db_conn.execute(update(t.control).values(nhl_calls_per_hour=3601))
    with pytest.raises(IntegrityError), db_conn.begin_nested():
        db_conn.execute(update(t.control).values(nst_budget_pct=101))
    with pytest.raises(IntegrityError), db_conn.begin_nested():
        db_conn.execute(t.control.insert().values(id=2))


def test_cycle_shares() -> None:
    assert nhl_cycle_calls(Control(nhl_calls_per_hour=3600), 3600) == 300
    assert nhl_cycle_calls(Control(nhl_calls_per_hour=600), 20) == 20  # window nearly spent
    assert nhl_cycle_calls(Control(nhl_calls_per_hour=0), 600) == 0
    assert nst_cycle_tokens(Control(nst_budget_pct=100), 800) == 800  # NST's buckets decide
    assert nst_cycle_tokens(Control(nst_budget_pct=50), 800) == 70  # 75 tokens -> 7 pages
    assert nst_cycle_tokens(Control(nst_budget_pct=0), 800) == 0


def test_paused_cycle_fetches_nothing(db_conn: Connection) -> None:
    insert_items(db_conn, [nhl_game_item(20242025, GAME)])
    server = FixtureServer()
    res = run_cycle(
        db_conn,
        client_for(db_conn, server),
        None,
        now=NOW,
        nhl_window=window(),
        commit=False,
        control=Control(paused=True),
    )
    assert res.paused and res.planned == 0
    status = db_conn.execute(select(t.work_item.c.status)).scalar_one()
    assert status == "missing"


def test_should_stop_ends_cycle_before_next_unit(db_conn: Connection) -> None:
    insert_items(db_conn, [nhl_game_item(20242025, GAME), nhl_game_item(20242025, GAME + 1)])
    checks: list[int] = []

    def stop() -> bool:
        checks.append(1)
        return len(checks) > 1  # pause arrives after the first unit

    res = run_cycle(
        db_conn,
        client_for(db_conn, FixtureServer()),
        None,
        now=NOW,
        nhl_window=window(),
        commit=False,
        control=Control(),
        should_stop=stop,
    )
    assert res.paused and res.planned == 2 and res.done + res.retrying + res.unavailable == 1


def test_speed_caps_nhl_work_per_cycle(db_conn: Connection) -> None:
    insert_items(db_conn, [nhl_game_item(20242025, GAME + i) for i in range(20)])
    res = run_cycle(
        db_conn,
        client_for(db_conn, FixtureServer()),
        None,
        now=NOW,
        nhl_window=window(),
        commit=False,
        control=Control(nhl_calls_per_hour=72),  # 6 a cycle, raised to the 32-call minimum
    )
    assert res.planned == 10  # 3 calls a game


def test_slow_rate_still_fits_a_season() -> None:
    # 360/hour is 30 a cycle, less than one season's 32 calls; the hour still caps the total.
    assert nhl_cycle_calls(Control(nhl_calls_per_hour=360), 360) == 32
    assert nhl_cycle_calls(Control(nhl_calls_per_hour=360), 10) == 10
