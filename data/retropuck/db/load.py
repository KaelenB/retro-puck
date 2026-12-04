"""Idempotent bulk loads: COPY into a temp table, then INSERT ... ON CONFLICT."""

import json
import secrets
from collections.abc import Mapping, Sequence
from typing import Any

from sqlalchemy import Connection, Table

from retropuck.db import tables as t
from retropuck.db.partitions import ensure_season_partitions
from retropuck.mappers import nhl as m
from retropuck.sources.nhl.models import Boxscore, PlayByPlay, ShiftCharts


def _copy_value(value: Any) -> Any:
    if isinstance(value, dict | list):
        return json.dumps(value)
    return value


def upsert(
    conn: Connection,
    table: Table,
    rows: Sequence[Mapping[str, object]],
    *,
    update: bool = True,
) -> int:
    """Load rows via COPY + INSERT ... ON CONFLICT. With update=False existing rows are kept
    (used for stub rows that must not overwrite richer data). Returns rows inserted/updated."""
    if not rows:
        return 0
    cols = [c.name for c in table.columns]
    pk = [c.name for c in table.primary_key.columns]
    target = f"{table.schema}.{table.name}"
    tmp = f"tmp_{table.name}_{secrets.token_hex(4)}"
    col_list = ", ".join(cols)
    raw = conn.connection.driver_connection
    assert raw is not None
    with raw.cursor() as cur:  # pyright: ignore[reportUnknownMemberType,reportUnknownVariableType]
        cur.execute(f"CREATE TEMP TABLE {tmp} (LIKE {target}) ON COMMIT DROP")  # pyright: ignore[reportUnknownMemberType]
        with cur.copy(f"COPY {tmp} ({col_list}) FROM STDIN") as copy:  # pyright: ignore[reportUnknownMemberType,reportUnknownVariableType]
            for row in _dedupe(rows, pk):
                copy.write_row([_copy_value(row[c]) for c in cols])  # pyright: ignore[reportUnknownMemberType]
        if update:
            non_pk = [c for c in cols if c not in pk]
            action = "DO UPDATE SET " + ", ".join(f"{c} = EXCLUDED.{c}" for c in non_pk)
            action += " WHERE (" + ", ".join(f"{target}.{c}" for c in non_pk) + ")"
            action += " IS DISTINCT FROM (" + ", ".join(f"EXCLUDED.{c}" for c in non_pk) + ")"
        else:
            action = "DO NOTHING"
        cur.execute(  # pyright: ignore[reportUnknownMemberType]
            f"INSERT INTO {target} ({col_list}) SELECT {col_list} FROM {tmp} "
            f"ON CONFLICT ({', '.join(pk)}) {action}"
        )
        affected: int = cur.rowcount  # pyright: ignore[reportUnknownMemberType,reportUnknownVariableType]
        cur.execute(f"DROP TABLE {tmp}")  # pyright: ignore[reportUnknownMemberType]
    return affected


def _dedupe(rows: Sequence[Mapping[str, object]], pk: list[str]) -> list[Mapping[str, object]]:
    """Last row wins per primary key, so one batch never conflicts with itself."""
    by_key: dict[tuple[object, ...], Mapping[str, object]] = {}
    for row in rows:
        by_key[tuple(row[c] for c in pk)] = row
    return list(by_key.values())


def load_game(
    conn: Connection,
    box: Boxscore,
    pbp: PlayByPlay,
    shifts: ShiftCharts | None = None,
) -> dict[str, int]:
    """Load one game's payloads in foreign-key order; pbp roster spots supply player rows.
    Returns rows inserted or changed per table."""
    counts: dict[str, int] = {}
    upsert(conn, t.season, [m.map_season_stub(box.season)], update=False)
    upsert(conn, t.team, m.map_teams(box), update=False)
    upsert(conn, t.team_season, m.map_team_seasons(box), update=False)
    counts["game"] = upsert(conn, t.game, [m.map_game(box)])
    upsert(conn, t.player, m.map_players_from_pbp(pbp), update=False)
    counts["skater_game_stats"] = upsert(conn, t.skater_game_stats, m.map_skater_stats(box))
    counts["goalie_game_stats"] = upsert(conn, t.goalie_game_stats, m.map_goalie_stats(box))
    ensure_season_partitions(conn, box.season)
    counts["play_event"] = upsert(conn, t.play_event, m.map_events(pbp))
    if shifts is not None:
        counts["shift"] = upsert(conn, t.shift, m.map_shifts(shifts))
    return counts
