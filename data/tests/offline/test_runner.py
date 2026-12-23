from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import Connection, Engine, delete, func, select, update

from retropuck.acq.ledger import (
    NST_PLAYER_DATASETS,
    insert_items,
    nhl_game_item,
    nst_season_items,
)
from retropuck.acq.runner import NST_KEY_PENDING, HourlyWindow, backoff, run_cycle
from retropuck.db import tables as t
from retropuck.fixtures import NST_FIXTURE_DIR
from retropuck.sources.nhl.client import NhlClient
from retropuck.sources.nst.client import NstClient
from tests.offline.test_importer import GAME, FixtureServer, client_for
from tests.offline.test_nst_importer import HTML, KEY, seed_teams

NOW = datetime(2026, 12, 8, 12, tzinfo=UTC)


class NstServer:
    def __init__(self, status: int = 200) -> None:
        self.calls = 0
        self.status = status

    def __call__(self, req: httpx.Request) -> httpx.Response:
        self.calls += 1
        if self.status != 200:
            return httpx.Response(self.status, text=f"error for {req.url}")
        return httpx.Response(200, text=HTML, headers={"content-type": "text/html"})


def nst_client(conn: Connection, server: Any) -> NstClient:
    return NstClient(conn, key=KEY, transport=httpx.MockTransport(server), sleep=lambda s: None)


def window(cap: int = 600) -> HourlyWindow:
    return HourlyWindow(cap, clock=lambda: 0.0)


def seed(conn: Connection, *, nst_pages: int = 1, game: bool = True) -> None:
    items = nst_season_items(20122013)[:nst_pages]
    if game:
        items.append(nhl_game_item(20242025, GAME))
    insert_items(conn, items)
    seed_teams(conn)


def rows(conn: Connection) -> dict[str, Any]:
    return {r.key: r for r in conn.execute(select(t.work_item))}


def test_success_marks_done(db_conn: Connection) -> None:
    seed(db_conn)
    res = run_cycle(
        db_conn,
        client_for(db_conn, FixtureServer()),
        nst_client(db_conn, NstServer()),
        now=NOW,
        nhl_window=window(),
        commit=False,
        nst_key=KEY,
    )
    assert (res.done, res.failed, res.nst_on_hold) == (2, 0, False)
    assert {(r.status, r.fulfilled_by) for r in rows(db_conn).values()} == {("done", "api")}


def test_401_parks_nst_keeps_nhl(db_conn: Connection) -> None:
    seed(db_conn, nst_pages=2)
    res = run_cycle(
        db_conn,
        client_for(db_conn, FixtureServer()),
        nst_client(db_conn, NstServer(401)),
        now=NOW,
        nhl_window=window(),
        commit=False,
        nst_key=KEY,
    )
    assert res.nst_on_hold and res.done == 1
    by_key = rows(db_conn)
    assert by_key[str(GAME)].status == "done"
    nst_rows = [r for r in by_key.values() if r.source == "nst"]
    assert {(r.status, r.attempts) for r in nst_rows} == {("missing", 0)}
    assert NST_KEY_PENDING in {r.note for r in nst_rows}


def test_no_key_runs_nhl_only(db_conn: Connection) -> None:
    seed(db_conn)
    res = run_cycle(
        db_conn,
        client_for(db_conn, FixtureServer()),
        None,
        now=NOW,
        nhl_window=window(),
        commit=False,
    )
    assert res.nst_on_hold and res.done == 1


def test_error_backoff_then_failed(db_conn: Connection) -> None:
    seed(db_conn, game=False)
    nst = nst_client(db_conn, NstServer(500))
    res = run_cycle(
        db_conn,
        client_for(db_conn, FixtureServer()),
        nst,
        now=NOW,
        nhl_window=window(),
        commit=False,
        nst_key=KEY,
    )
    [row] = rows(db_conn).values()
    assert res.retrying == 1 and row.attempts == 1 and row.status == "missing"
    assert row.next_attempt_at == NOW + timedelta(minutes=5)
    db_conn.execute(update(t.work_item).values(attempts=4, next_attempt_at=None))
    run_cycle(
        db_conn,
        client_for(db_conn, FixtureServer()),
        nst,
        now=NOW,
        nhl_window=window(),
        commit=False,
        nst_key=KEY,
    )
    [row] = rows(db_conn).values()
    assert (row.status, row.attempts) == ("failed", 5)


def test_error_text_is_redacted(db_conn: Connection) -> None:
    seed(db_conn, game=False)
    run_cycle(
        db_conn,
        client_for(db_conn, FixtureServer()),
        nst_client(db_conn, NstServer(500)),
        now=NOW,
        nhl_window=window(),
        commit=False,
        nst_key=KEY,
    )
    [row] = rows(db_conn).values()
    assert row.last_error and KEY not in row.last_error


def test_rerun_reuses_raw_payloads(db_conn: Connection) -> None:
    seed(db_conn, game=False)
    server = NstServer()
    nst = nst_client(db_conn, server)
    run_cycle(
        db_conn,
        client_for(db_conn, FixtureServer()),
        nst,
        now=NOW,
        nhl_window=window(),
        commit=False,
        nst_key=KEY,
    )
    assert server.calls == 1
    # Simulate a crash after the fetch but before the status update.
    db_conn.execute(update(t.work_item).values(status="missing", fulfilled_by=None))
    run_cycle(
        db_conn,
        client_for(db_conn, FixtureServer()),
        nst,
        now=NOW,
        nhl_window=window(),
        commit=False,
        nst_key=KEY,
    )
    assert server.calls == 1


def test_nhl_hourly_cap(db_conn: Connection) -> None:
    seed(db_conn, game=True, nst_pages=0)
    res = run_cycle(
        db_conn,
        client_for(db_conn, FixtureServer()),
        None,
        now=NOW,
        nhl_window=window(cap=2),
        commit=False,
    )
    assert res.planned == 0


def test_backoff_schedule() -> None:
    assert [backoff(n) for n in (1, 2, 3, 4)] == [timedelta(minutes=m) for m in (5, 15, 45, 135)]


def test_hot_nst_item_refetches(db_conn: Connection) -> None:
    seed(db_conn, game=False)
    server = NstServer()
    nst = nst_client(db_conn, server)
    nhl = client_for(db_conn, FixtureServer())
    run_cycle(db_conn, nhl, nst, now=NOW, nhl_window=window(), nst_key=KEY, commit=False)
    db_conn.execute(update(t.work_item).values(status="missing", priority=0))
    run_cycle(db_conn, nhl, nst, now=NOW, nhl_window=window(), nst_key=KEY, commit=False)
    assert server.calls == 2


class PlayerServer:
    """Serves the 2023-24 playerteams fixture that matches the stdoi param."""

    def __init__(self) -> None:
        self.paths: list[str] = []

    def __call__(self, req: httpx.Request) -> httpx.Response:
        self.paths.append(req.url.path)
        label = {"std": "std_skaters", "oi": "oi_skaters", "g": "goalies"}[req.url.params["stdoi"]]
        body = (NST_FIXTURE_DIR / f"playerteams_20232024_5v5_{label}.html").read_text()
        return httpx.Response(200, text=body, headers={"content-type": "text/html"})


def test_player_datasets_load_skater_and_goalie_tables(db_conn: Connection) -> None:
    items = [
        i
        for i in nst_season_items(20232024)
        if i.dataset in NST_PLAYER_DATASETS and i.key == "20232024|2|5v5"
    ]
    insert_items(db_conn, items)
    server = PlayerServer()
    res = run_cycle(
        db_conn,
        client_for(db_conn, FixtureServer()),
        nst_client(db_conn, server),
        now=NOW,
        nhl_window=window(),
        nst_key=KEY,
        commit=False,
    )
    assert (res.done, res.failed) == (3, 0)
    assert server.paths == ["/playerteams.php"] * 3
    counts = [
        db_conn.execute(select(func.count()).select_from(tbl)).scalar_one()
        for tbl in (t.nst_skater_individual, t.nst_skater_onice, t.nst_goalie_season)
    ]
    assert counts == [924, 924, 98]


def test_failed_game_keeps_its_payloads_for_the_retry(db_engine: Engine) -> None:
    server = FixtureServer()

    def broken_pbp(req: httpx.Request) -> httpx.Response:
        response = server(req)
        return httpx.Response(200, json={}) if "play-by-play" in req.url.path else response

    with db_engine.connect() as conn, db_engine.connect() as raw_conn:
        raw = raw_conn.execution_options(isolation_level="AUTOCOMMIT")
        nhl = NhlClient(
            conn,
            raw_conn=raw,
            transport=httpx.MockTransport(broken_pbp),
            min_interval_s=0,
            sleep=lambda s: None,
        )
        try:
            insert_items(conn, [nhl_game_item(20242025, GAME)])
            for attempt in range(2):
                res = run_cycle(
                    conn,
                    nhl,
                    None,
                    now=NOW + attempt * timedelta(hours=1),
                    nhl_window=window(),
                    commit=False,
                )
                assert res.retrying == 1
            # Boxscore and play-by-play were each downloaded once, not once per attempt.
            assert len(server.paths) == 2
            conn.rollback()
            stored = raw.execute(select(t.nhl_payload.c.endpoint)).scalars().all()
            assert sorted(stored) == ["boxscore", "pbp"]
        finally:
            conn.rollback()
            raw.execute(delete(t.nhl_payload))
