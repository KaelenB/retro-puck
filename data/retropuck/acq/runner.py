"""Budget-aware acquisition runner: each cycle plans ledger work within the NST token
buckets and the NHL hourly cap, runs it through the importers, and records the outcome."""

import time
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import Connection, select, update

from retropuck.acq.control import Control, nhl_cycle_calls, nst_cycle_tokens
from retropuck.acq.ledger import (
    BACKFILL_PRIORITY,
    CURRENT_PRIORITY,
    HOT_PRIORITY,
    NHL_GAME,
    NHL_SEASON,
    NHL_SEASON_META,
    NST_PLAYER_DATASETS,
    NST_TEAMTABLE,
    WorkItem,
    parse_nst_key,
    sync_season,
)
from retropuck.acq.planner import plan_cycle
from retropuck.db import tables as t
from retropuck.importers.nhl import discover_season_games, import_game, import_season_meta
from retropuck.importers.nst import import_nst_page, import_nst_player_page
from retropuck.sources.nhl.client import NhlClient, NhlNotFound
from retropuck.sources.nst.client import NstAuthError, NstClient, redact

MAX_ATTEMPTS = 5
BACKOFF_BASE = timedelta(minutes=5)
DEFAULT_NHL_HOURLY_CAP = 600
CANDIDATES_PER_SOURCE = 500
NST_KEY_PENDING = "NST key pending or rejected (401); NST work is paused"


class HourlyWindow:
    """Sliding one-hour count of NHL calls spent."""

    def __init__(self, cap: int, clock: Callable[[], float] = time.monotonic) -> None:
        self.cap = cap
        self._clock = clock
        self._spent: deque[tuple[float, int]] = deque()

    def remaining(self) -> int:
        cutoff = self._clock() - 3600
        while self._spent and self._spent[0][0] <= cutoff:
            self._spent.popleft()
        return max(0, self.cap - sum(n for _, n in self._spent))

    def spend(self, calls: int) -> None:
        self._spent.append((self._clock(), calls))


@dataclass(slots=True)
class CycleResult:
    planned: int = 0
    done: int = 0
    failed: int = 0
    retrying: int = 0
    unavailable: int = 0
    nst_on_hold: bool = False
    paused: bool = False


def backoff(attempts: int) -> timedelta:
    """Wait after the nth failure: 5, 15, 45, 135 minutes."""
    return BACKOFF_BASE * 3 ** (attempts - 1)


def load_candidates(conn: Connection, now: datetime) -> list[WorkItem]:
    items: list[WorkItem] = []
    for source in ("nhl", "nst"):
        rows = conn.execute(
            select(t.work_item)
            .where(
                t.work_item.c.source == source,
                t.work_item.c.status == "missing",
                (t.work_item.c.next_attempt_at.is_(None)) | (t.work_item.c.next_attempt_at <= now),
            )
            .order_by(t.work_item.c.priority, t.work_item.c.season_id.desc(), t.work_item.c.id)
            .limit(CANDIDATES_PER_SOURCE)
        ).mappings()
        items.extend(
            WorkItem(**{k: v for k, v in r.items() if k in WorkItem.__dataclass_fields__})
            for r in rows
        )
    return items


def _set(conn: Connection, item: WorkItem, **values: object) -> None:
    conn.execute(
        update(t.work_item).where(t.work_item.c.id == item.id).values(**values, updated_at=_now())
    )


def _now() -> datetime:
    return datetime.now(UTC)


def _execute(
    conn: Connection, item: WorkItem, nhl: NhlClient, nst: NstClient | None, now: datetime
) -> None:
    if item.dataset == NHL_GAME:
        import_game(conn, nhl, int(item.key))
    elif item.dataset == NHL_SEASON_META:
        _, games = discover_season_games(nhl, item.season_id)
        import_season_meta(conn, nhl, item.season_id, games.values(), today=now.date())
    elif item.dataset == NHL_SEASON:
        # A hot season row is the season in progress: its games go before all history.
        current = item.priority == HOT_PRIORITY
        sync_season(
            conn, nhl, item.season_id, priority=CURRENT_PRIORITY if current else BACKFILL_PRIORITY
        )
    elif item.dataset == NST_TEAMTABLE or item.dataset in NST_PLAYER_DATASETS:
        if nst is None:
            raise NstAuthError("NST_API_KEY is not set")
        season_id, game_type, situation = parse_nst_key(item.key)
        # Hot NST rows are current-season tables that change daily: always refetch them.
        refetch = item.priority == HOT_PRIORITY
        if item.dataset == NST_TEAMTABLE:
            import_nst_page(conn, nst, season_id, game_type, situation, refetch=refetch)
        else:
            kind = NST_PLAYER_DATASETS[item.dataset]
            import_nst_player_page(
                conn, nst, kind, season_id, game_type, situation, refetch=refetch
            )
    else:
        raise ValueError(f"unknown dataset {item.dataset}")


def run_cycle(
    conn: Connection,
    nhl: NhlClient,
    nst: NstClient | None,
    *,
    now: datetime,
    nhl_window: HourlyWindow,
    nst_key: str | None = None,
    commit: bool = True,
    control: Control | None = None,
    should_stop: Callable[[], bool] | None = None,
) -> CycleResult:
    """Plan and run one cycle. With commit, each unit commits on its own, so a crash loses
    at most one unit's status (its raw payloads are already stored and get reused).
    With control, the cycle spends only its share of the configured rates; should_stop is
    checked before every unit, so a pause takes effect within one unit."""
    result = CycleResult(nst_on_hold=nst is None)
    if control is not None and control.paused:
        result.paused = True
        return result
    nst_tokens = 0
    if nst is not None:
        nst.buckets.refill()
        nst_tokens = min(nst.buckets.standard, nst.buckets.burst)
    if control is not None:
        nhl_window.cap = control.nhl_calls_per_hour
    nhl_calls = nhl_window.remaining()
    if control is not None:
        nst_tokens = nst_cycle_tokens(control, nst_tokens)
        nhl_calls = nhl_cycle_calls(control, nhl_calls)
    plan = plan_cycle(
        load_candidates(conn, now),
        nst_tokens=nst_tokens,
        nhl_calls=nhl_calls,
        now=now,
        nst_on_hold=result.nst_on_hold,
    )
    result.planned = len(plan)
    for item in plan:
        if should_stop is not None and should_stop():
            result.paused = True
            break
        if item.source == "nst" and result.nst_on_hold:
            continue
        if item.source == "nhl":
            nhl_window.spend(item.cost)
        try:
            with conn.begin_nested():
                _execute(conn, item, nhl, nst, now)
            _set(conn, item, status="done", fulfilled_by="api", last_error=None, note=None)
            result.done += 1
        except NstAuthError:
            result.nst_on_hold = True
            _set(conn, item, note=NST_KEY_PENDING)
        except NhlNotFound as exc:
            _set(conn, item, status="unavailable", note=f"not found: {exc}")
            result.unavailable += 1
        except Exception as exc:  # recorded on the ledger row; the cycle continues
            attempts = item.attempts + 1
            message = redact(f"{type(exc).__name__}: {exc}", nst_key)
            if attempts >= MAX_ATTEMPTS:
                _set(conn, item, status="failed", attempts=attempts, last_error=message)
                result.failed += 1
            else:
                _set(
                    conn,
                    item,
                    attempts=attempts,
                    last_error=message,
                    next_attempt_at=now + backoff(attempts),
                )
                result.retrying += 1
        if commit:
            conn.commit()
    return result
