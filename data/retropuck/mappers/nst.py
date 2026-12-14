"""Pure mappers: parsed NST tables -> nst.* rows."""

from collections.abc import Mapping
from typing import Any

from retropuck.sources.nst.columns import (
    GOALIE_COLUMNS,
    GOALIE_STAT_COLUMNS,
    SKATER_OI_COLUMNS,
    SKATER_OI_STAT_COLUMNS,
    SKATER_STD_COLUMNS,
    SKATER_STD_STAT_COLUMNS,
    TEAM_PLAYOFF_COLUMNS,
    TEAM_STANDINGS_COLUMNS,
    TEAM_STAT_COLUMNS,
    TEAM_TABLE_COLUMNS,
)
from retropuck.sources.nst.parse import NstTable, player_id_from_href, to_number

Row = dict[str, Any]


class NstShapeError(Exception):
    """A table's columns differ from what the mapper expects (NST changed its headers)."""


def check_columns(kind: str, table: NstTable, expected: tuple[str, ...]) -> None:
    got, want = set(table.columns), set(expected)
    if got != want:
        added, missing = sorted(got - want), sorted(want - got)
        raise NstShapeError(f"{kind}: columns changed; added={added} missing={missing}")


def map_team_season(
    table: NstTable,
    *,
    season_id: int,
    game_type: int,
    situation: str,
    team_ids: Mapping[str, int],
) -> tuple[list[Row], list[str]]:
    """Rows for nst.team_season plus team names that could not be resolved."""
    if game_type == 3 and not set(TEAM_STANDINGS_COLUMNS) & set(table.columns):
        check_columns("teamtable", table, TEAM_PLAYOFF_COLUMNS)
    else:
        check_columns("teamtable", table, TEAM_TABLE_COLUMNS)
    rows: list[Row] = []
    unmatched: list[str] = []
    for r in table.rows:
        name = r["team"].text
        team_id = team_ids.get(name)
        if team_id is None:
            unmatched.append(name)
            continue
        row: Row = {
            "season_id": season_id,
            "game_type": game_type,
            "situation": situation,
            "team_id": team_id,
            "team_name": name,
        }
        row.update({c: to_number(r[c]) if c in r else None for c in TEAM_STAT_COLUMNS})
        rows.append(row)
    return rows, unmatched


def _map_players(
    kind: str,
    table: NstTable,
    expected: tuple[str, ...],
    stats: tuple[str, ...],
    *,
    season_id: int,
    game_type: int,
    situation: str,
    position: bool,
) -> tuple[list[Row], list[str]]:
    check_columns(kind, table, expected)
    rows: list[Row] = []
    unmatched: list[str] = []
    for r in table.rows:
        name = r["player"].text
        player_id = player_id_from_href(r["player"].href)
        if player_id is None:
            unmatched.append(name)
            continue
        row: Row = {
            "season_id": season_id,
            "game_type": game_type,
            "situation": situation,
            "player_id": player_id,
            "player_name": name,
            "teams": r["team"].text,
        }
        if position:
            row["position"] = r["position"].text or None
        row.update({c: to_number(r[c]) for c in stats})
        rows.append(row)
    return rows, unmatched


def map_skater_individual(
    table: NstTable, *, season_id: int, game_type: int, situation: str
) -> tuple[list[Row], list[str]]:
    """Rows for nst.skater_season_individual plus names with no NHL player id link."""
    return _map_players(
        "skaters std",
        table,
        SKATER_STD_COLUMNS,
        SKATER_STD_STAT_COLUMNS,
        season_id=season_id,
        game_type=game_type,
        situation=situation,
        position=True,
    )


def map_skater_onice(
    table: NstTable, *, season_id: int, game_type: int, situation: str
) -> tuple[list[Row], list[str]]:
    """Rows for nst.skater_season_onice plus names with no NHL player id link."""
    return _map_players(
        "skaters oi",
        table,
        SKATER_OI_COLUMNS,
        SKATER_OI_STAT_COLUMNS,
        season_id=season_id,
        game_type=game_type,
        situation=situation,
        position=True,
    )


def map_goalie_season(
    table: NstTable, *, season_id: int, game_type: int, situation: str
) -> tuple[list[Row], list[str]]:
    """Rows for nst.goalie_season plus names with no NHL player id link."""
    return _map_players(
        "goalies",
        table,
        GOALIE_COLUMNS,
        GOALIE_STAT_COLUMNS,
        season_id=season_id,
        game_type=game_type,
        situation=situation,
        position=False,
    )
