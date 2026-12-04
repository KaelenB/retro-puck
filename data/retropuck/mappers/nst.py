"""Pure mappers: parsed NST tables -> nst.* rows."""

from collections.abc import Mapping
from typing import Any

from retropuck.sources.nst.columns import TEAM_STAT_COLUMNS, TEAM_TABLE_COLUMNS
from retropuck.sources.nst.parse import NstTable, to_number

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
        row.update({c: to_number(r[c]) for c in TEAM_STAT_COLUMNS})
        rows.append(row)
    return rows, unmatched
