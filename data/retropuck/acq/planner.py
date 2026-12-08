"""Pick the next batch of ledger work within the NST token and NHL call budgets."""

from collections.abc import Sequence
from datetime import datetime, timedelta

from sqlalchemy import Connection, func, select

from retropuck.acq.ledger import WorkItem
from retropuck.db import tables as t
from retropuck.sources.nst.client import REFILL_INTERVAL_S, STANDARD_REFILL

NST_REFILL_PERIOD = timedelta(seconds=REFILL_INTERVAL_S)


def plan_cycle(
    candidates: Sequence[WorkItem],
    *,
    nst_tokens: int,
    nhl_calls: int,
    now: datetime,
    nst_on_hold: bool,
) -> list[WorkItem]:
    """Missing items in priority order (hot first, then newest season), within each source's
    budget. A source stops at the first item its remaining budget can't cover."""
    budget = {"nst": 0 if nst_on_hold else nst_tokens, "nhl": nhl_calls}
    closed: set[str] = set()
    ready = sorted(
        (
            i
            for i in candidates
            if i.status == "missing" and (i.next_attempt_at is None or i.next_attempt_at <= now)
        ),
        key=lambda i: (i.priority, -i.season_id, i.id or 0, i.key),
    )
    planned: list[WorkItem] = []
    for item in ready:
        if item.source in closed:
            continue
        if item.cost > budget.get(item.source, 0):
            closed.add(item.source)
            continue
        budget[item.source] -= item.cost
        planned.append(item)
    return planned


def estimate_eta(nst_tokens: int, nhl_calls: int, *, nhl_hourly_cap: int) -> timedelta:
    """NST refills STANDARD_REFILL tokens per 5 minutes; NHL runs at the hourly cap. The two
    sources run side by side, so the slower one sets the finish time."""
    nst_time = NST_REFILL_PERIOD * (nst_tokens / STANDARD_REFILL)
    nhl_time = timedelta(hours=nhl_calls / nhl_hourly_cap)
    return max(nst_time, nhl_time)


def eta(conn: Connection, *, nhl_hourly_cap: int) -> timedelta:
    rows = conn.execute(
        select(t.work_item.c.source, func.coalesce(func.sum(t.work_item.c.cost), 0))
        .where(t.work_item.c.status == "missing")
        .group_by(t.work_item.c.source)
    ).all()
    cost: dict[str, int] = {str(source): int(total) for source, total in rows}
    return estimate_eta(cost.get("nst", 0), cost.get("nhl", 0), nhl_hourly_cap=nhl_hourly_cap)
