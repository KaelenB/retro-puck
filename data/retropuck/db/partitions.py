"""Per-season partitions for the large event tables."""

from sqlalchemy import Connection, text

PARTITIONED = ("play_event", "shift")


def season_game_id_bounds(season_id: int) -> tuple[int, int]:
    """Game ids for a season start with its start year: 2024xxxxxx for 20242025."""
    start_year = season_id // 10000
    return start_year * 1_000_000, (start_year + 1) * 1_000_000


def ensure_season_partitions(conn: Connection, season_id: int) -> None:
    """Create the play_event and shift partitions for a season if missing."""
    lo, hi = season_game_id_bounds(season_id)
    for table in PARTITIONED:
        conn.execute(
            text(
                f"CREATE TABLE IF NOT EXISTS nhl.{table}_{season_id} "
                f"PARTITION OF nhl.{table} FOR VALUES FROM ({lo}) TO ({hi})"
            )
        )
