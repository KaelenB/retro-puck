"""Resolve source team names to NHL team ids. Unknown names are recorded, never guessed."""

from collections.abc import Iterable
from datetime import UTC, datetime

from sqlalchemy import Connection, select
from sqlalchemy.dialects.postgresql import insert

from retropuck.db.tables import team, team_alias, team_alias_unmatched


def team_ids_for(conn: Connection, source: str) -> dict[str, int]:
    """Explicit aliases first, then exact NHL full names."""
    ids: dict[str, int] = {
        name: tid for name, tid in conn.execute(select(team.c.full_name, team.c.team_id))
    }
    aliases = conn.execute(
        select(team_alias.c.source_name, team_alias.c.team_id).where(team_alias.c.source == source)
    )
    ids.update({name: tid for name, tid in aliases})
    return ids


def record_unmatched(conn: Connection, source: str, names: Iterable[str], season_id: int) -> None:
    rows = [
        {
            "source": source,
            "source_name": n,
            "season_id": season_id,
            "first_seen": datetime.now(UTC),
        }
        for n in sorted(set(names))
    ]
    if rows:
        conn.execute(insert(team_alias_unmatched).values(rows).on_conflict_do_nothing())
