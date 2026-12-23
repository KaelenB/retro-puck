"""mart.* materialized views: season totals the API reads."""

import time
from collections.abc import Callable

from sqlalchemy import Connection, text

# In dependency order: the analytics views read the season totals.
VIEWS = (
    "skater_season",
    "goalie_season",
    "team_season",
    "skater_analytics",
    "goalie_analytics",
    "team_analytics",
)
REFRESH_EVERY_S = 900.0  # at most every 15 minutes while games are being imported


def refresh_marts(conn: Connection) -> None:
    """Rebuild every mart view without blocking readers (each has a unique index)."""
    for name in VIEWS:
        conn.execute(text(f"REFRESH MATERIALIZED VIEW CONCURRENTLY mart.{name}"))


class MartRefresher:
    """Refreshes the marts after new data, at most once per REFRESH_EVERY_S."""

    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._last: float | None = None
        self._dirty = False

    def note_imports(self, units_done: int) -> None:
        if units_done > 0:
            self._dirty = True

    def maybe_refresh(self, conn: Connection) -> bool:
        now = self._clock()
        if not self._dirty or (self._last is not None and now - self._last < REFRESH_EVERY_S):
            return False
        refresh_marts(conn)
        self._last = now
        self._dirty = False
        return True
