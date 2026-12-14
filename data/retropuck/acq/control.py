"""Run-time acquisition controls (acq.control): pause, NHL calls per hour, NST budget share.

The acquire loop reads them before every unit of work, so changes from the Coverage page take
effect within one unit, and they survive restarts and redeploys."""

import math
from dataclasses import dataclass

from sqlalchemy import Connection, select

from retropuck.acq.ledger import NHL_SEASON_COST
from retropuck.db import tables as t
from retropuck.sources.nst.client import REQUEST_COST, STANDARD_REFILL

CYCLES_PER_HOUR = 12  # one cycle per NST refill period (5 minutes)
NHL_MAX_CALLS_PER_HOUR = t.NHL_MAX_CALLS_PER_HOUR


@dataclass(frozen=True, slots=True)
class Control:
    paused: bool = False
    nhl_calls_per_hour: int = 600
    nst_budget_pct: int = 100


def read_control(conn: Connection) -> Control:
    row = conn.execute(
        select(t.control.c.paused, t.control.c.nhl_calls_per_hour, t.control.c.nst_budget_pct)
    ).first()
    if row is None:
        return Control()
    return Control(bool(row.paused), int(row.nhl_calls_per_hour), int(row.nst_budget_pct))


# The largest NHL unit (one season's schedule, a call per team). A cycle may always spend this
# much, or a slow rate (under 384 calls an hour) would never fit a season and stall the queue.
# The hourly window still holds the hour to the configured rate.
NHL_MIN_CYCLE_CALLS = NHL_SEASON_COST


def nhl_cycle_calls(control: Control, remaining_this_hour: int) -> int:
    """NHL calls one cycle may spend: an even share of the hourly rate (at least the largest
    unit), within what the hourly window has left."""
    if control.nhl_calls_per_hour <= 0:
        return 0
    share = max(math.ceil(control.nhl_calls_per_hour / CYCLES_PER_HOUR), NHL_MIN_CYCLE_CALLS)
    return max(0, min(remaining_this_hour, share))


def nst_cycle_tokens(control: Control, available: int) -> int:
    """NST tokens one cycle may spend. At 100% the runner may use everything NST's buckets
    allow (NST's own limits always apply); below that, a share of one refill, in whole pages."""
    if control.nst_budget_pct >= 100:
        return available
    allowance = STANDARD_REFILL * control.nst_budget_pct // 100
    return min(available, allowance // REQUEST_COST * REQUEST_COST)
