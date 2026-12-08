from datetime import UTC, datetime, timedelta

from sqlalchemy import Connection

from retropuck.acq.ledger import WorkItem, insert_items, nhl_game_item, nst_season_items
from retropuck.acq.planner import estimate_eta, eta, plan_cycle

NOW = datetime(2026, 12, 8, 12, tzinfo=UTC)


def nst(season: int, n: int = 0, *, priority: int = 10) -> WorkItem:
    item = nst_season_items(season)[n]
    item.priority = priority
    return item


def keys(items: list[WorkItem]) -> list[str]:
    return [i.key for i in items]


def test_hot_beats_backfill_with_one_request_budget() -> None:
    cands = [nst(20242025), nst(20252026, priority=0), nst(20252026, 1)]
    assert keys(plan_cycle(cands, nst_tokens=10, nhl_calls=0, now=NOW, nst_on_hold=False)) == [
        "20252026|2|all"
    ]


def test_newest_season_first() -> None:
    cands = [nst(20102011), nst(20242025), nst(20172018)]
    planned = plan_cycle(cands, nst_tokens=100, nhl_calls=0, now=NOW, nst_on_hold=False)
    assert [i.season_id for i in planned] == [20242025, 20172018, 20102011]


def test_respects_nst_budget() -> None:
    cands = [nst(20242025, n) for n in range(5)]
    assert len(plan_cycle(cands, nst_tokens=35, nhl_calls=0, now=NOW, nst_on_hold=False)) == 3


def test_nhl_and_nst_budgets_independent() -> None:
    cands = [nst(20242025), nhl_game_item(20242025, 1), nhl_game_item(20242025, 2)]
    planned = plan_cycle(cands, nst_tokens=0, nhl_calls=3, now=NOW, nst_on_hold=False)
    assert keys(planned) == ["1"]


def test_skips_backoff() -> None:
    waiting = nst(20242025)
    waiting.next_attempt_at = NOW + timedelta(minutes=1)
    ready = nst(20242025, 1)
    ready.next_attempt_at = NOW - timedelta(minutes=1)
    planned = plan_cycle([waiting, ready], nst_tokens=100, nhl_calls=0, now=NOW, nst_on_hold=False)
    assert keys(planned) == [ready.key]


def test_on_hold_drops_nst() -> None:
    cands = [nst(20242025), nhl_game_item(20242025, 1)]
    planned = plan_cycle(cands, nst_tokens=100, nhl_calls=100, now=NOW, nst_on_hold=True)
    assert keys(planned) == ["1"]


def test_only_missing_items_are_planned() -> None:
    done = nst(20242025)
    done.status = "done"
    assert plan_cycle([done], nst_tokens=100, nhl_calls=0, now=NOW, nst_on_hold=False) == []


def test_estimate_eta() -> None:
    # 1500 NST tokens at 150 per 5 minutes is 50 minutes; 600 NHL calls at 600/hour is 1 hour.
    assert estimate_eta(1500, 600, nhl_hourly_cap=600) == timedelta(hours=1)
    assert estimate_eta(3000, 0, nhl_hourly_cap=600) == timedelta(minutes=100)


def test_eta_reads_missing_costs(db_conn: Connection) -> None:
    insert_items(db_conn, nst_season_items(20242025))  # 14 pages, 140 tokens
    insert_items(db_conn, [nhl_game_item(20242025, 1)])  # 3 calls
    assert eta(db_conn, nhl_hourly_cap=600) == timedelta(minutes=140 / 150 * 5)
