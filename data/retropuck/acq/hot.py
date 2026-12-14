"""Hot refresh: put recent final games, the current season's games and its NST tables first in
line."""

from datetime import date, datetime, timedelta

from sqlalchemy import Connection, update

from retropuck.acq.ledger import (
    CURRENT_PRIORITY,
    GAME_TYPES,
    HOT_PRIORITY,
    NHL_GAME,
    NHL_SEASON,
    NHL_SEASON_META,
    NST_DATASETS,
    insert_items,
    nhl_game_item,
    nhl_season_item,
    nhl_season_meta_item,
    nst_season_items,
)
from retropuck.db import tables as t
from retropuck.importers.nhl import FINAL_STATES
from retropuck.sources.nhl.client import NhlClient
from retropuck.sources.nhl.models.schedule import DaySchedule

HOT_DAYS = 2
NST_STALE_AFTER = timedelta(hours=24)
# Rediscover the current season's games daily, so games missed while acquisition was stopped
# (older than HOT_DAYS) still join the ledger.
SEASON_STALE_AFTER = timedelta(hours=24)
REFRESH_EVERY = timedelta(hours=1)


def recent_final_games(schedule: DaySchedule, today: date) -> list[tuple[int, int]]:
    """(season, game id) for final games dated within the last HOT_DAYS days."""
    first = today - timedelta(days=HOT_DAYS)
    return [
        (g.season, g.id)
        for day in schedule.game_week
        if first <= day.date <= today
        for g in day.games
        if g.game_type in GAME_TYPES and g.game_state in FINAL_STATES
    ]


def refresh_hot(conn: Connection, nhl: NhlClient, *, now: datetime) -> int:
    """Mark recent final games and the current season's NST tables as priority 0. Returns the
    number of ledger rows touched. The daily schedule is always fetched fresh (one call)."""
    today = now.date()
    start = today - timedelta(days=HOT_DAYS)
    schedule = DaySchedule.model_validate(
        nhl.get("schedule_date", f"schedule/{start.isoformat()}").body
    )
    games = recent_final_games(schedule, today)
    touched = 0
    if games:
        hot_games = [nhl_game_item(season, gid, priority=HOT_PRIORITY) for season, gid in games]
        touched += insert_items(conn, hot_games)
        touched += conn.execute(
            update(t.work_item)
            .where(
                t.work_item.c.dataset == NHL_GAME,
                t.work_item.c.status == "missing",
                t.work_item.c.key.in_([str(gid) for _, gid in games]),
                t.work_item.c.priority != HOT_PRIORITY,
            )
            .values(priority=HOT_PRIORITY)
        ).rowcount
    seasons = [g.season for day in schedule.game_week for g in day.games]
    if seasons:
        touched += prioritise_current_season(conn, max(seasons), now=now)
        touched += requeue_current_nst(conn, max(seasons), now=now)
    return touched


def prioritise_current_season(conn: Connection, season_id: int, *, now: datetime) -> int:
    """Discover the season in progress first (and again once a day), and fetch its games
    before any older season's."""
    items = [nhl_season_item(season_id), nhl_season_meta_item(season_id)]
    for item in items:
        item.priority = HOT_PRIORITY
    touched = insert_items(conn, items)
    row = t.work_item.c.dataset.in_([NHL_SEASON, NHL_SEASON_META]) & (
        t.work_item.c.key == str(season_id)
    )
    touched += conn.execute(
        update(t.work_item)
        .where(row, t.work_item.c.status == "missing", t.work_item.c.priority != HOT_PRIORITY)
        .values(priority=HOT_PRIORITY)
    ).rowcount
    touched += conn.execute(
        update(t.work_item)
        .where(
            row, t.work_item.c.status == "done", t.work_item.c.updated_at < now - SEASON_STALE_AFTER
        )
        .values(status="missing", fulfilled_by=None, priority=HOT_PRIORITY, updated_at=now)
    ).rowcount
    touched += conn.execute(
        update(t.work_item)
        .where(
            t.work_item.c.dataset == NHL_GAME,
            t.work_item.c.season_id == season_id,
            t.work_item.c.status == "missing",
            t.work_item.c.priority > CURRENT_PRIORITY,
        )
        .values(priority=CURRENT_PRIORITY)
    ).rowcount
    return touched


def requeue_current_nst(conn: Connection, season_id: int, *, now: datetime) -> int:
    """Current-season NST tables change daily: refetch any older than NST_STALE_AFTER."""
    items = nst_season_items(season_id)
    for item in items:
        item.priority = HOT_PRIORITY
    touched = insert_items(conn, items)
    current = t.work_item.c.dataset.in_(NST_DATASETS) & (t.work_item.c.season_id == season_id)
    touched += conn.execute(
        update(t.work_item)
        .where(
            current,
            t.work_item.c.status == "done",
            t.work_item.c.updated_at < now - NST_STALE_AFTER,
        )
        .values(status="missing", fulfilled_by=None, priority=HOT_PRIORITY, updated_at=now)
    ).rowcount
    touched += conn.execute(
        update(t.work_item)
        .where(current, t.work_item.c.status == "missing", t.work_item.c.priority != HOT_PRIORITY)
        .values(priority=HOT_PRIORITY)
    ).rowcount
    return touched


class HotRefresher:
    """Runs refresh_hot at most once per REFRESH_EVERY."""

    def __init__(self) -> None:
        self.last_run: datetime | None = None

    def maybe_refresh(self, conn: Connection, nhl: NhlClient, *, now: datetime) -> int | None:
        if self.last_run is not None and now - self.last_run < REFRESH_EVERY:
            return None
        self.last_run = now
        return refresh_hot(conn, nhl, now=now)


__all__ = [
    "HotRefresher",
    "prioritise_current_season",
    "recent_final_games",
    "refresh_hot",
    "requeue_current_nst",
]
