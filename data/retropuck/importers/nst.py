"""NST season importer. Pages are reused from raw.nst_payload, so reruns spend no tokens."""

from collections.abc import Callable, Sequence
from dataclasses import dataclass, field

from sqlalchemy import Connection

from retropuck.db import tables as t
from retropuck.db.load import upsert
from retropuck.mappers import nhl as nhl_m
from retropuck.mappers.nst import map_team_season
from retropuck.sources.nst.client import NstClient, NstError
from retropuck.sources.nst.parse import NstParseError, parse_table
from retropuck.xref.teams import record_unmatched, team_ids_for

DEFAULT_SITUATIONS: tuple[str, ...] = ("all", "ev", "5v5", "pp", "5v4", "pk", "4v5")
FIRST_NST_SEASON = 20072008


def season_range(first: int, last: int) -> list[int]:
    """20072008..20242025 inclusive, stepping one season at a time."""
    out: list[int] = []
    start = first // 10000
    while (season := start * 10000 + start + 1) <= last:
        out.append(season)
        start += 1
    return out


def teamtable_params(season_id: int, game_type: int, situation: str) -> dict[str, str]:
    s = str(season_id)
    return {
        "fromseason": s, "thruseason": s, "stype": str(game_type), "sit": situation,
        "score": "all", "rate": "n", "team": "all", "loc": "B", "gpf": "410", "fd": "", "td": "",
    }  # fmt: skip


def import_nst_page(
    conn: Connection,
    client: NstClient,
    season_id: int,
    game_type: int,
    situation: str,
    *,
    team_ids: dict[str, int] | None = None,
    refetch: bool = False,
) -> tuple[int, set[str]]:
    """Import one teamtable page. Returns (rows upserted, unmatched team names).
    Raises NstError (including NstAuthError) and NstParseError to the caller."""
    ids = team_ids if team_ids is not None else team_ids_for(conn, "nst")
    upsert(conn, t.season, [nhl_m.map_season_stub(season_id)], update=False)
    payload = client.get_cached(
        "teamtable", teamtable_params(season_id, game_type, situation), refetch=refetch
    )
    rows, unmatched = map_team_season(
        parse_table(payload.body, "teams"),
        season_id=season_id,
        game_type=game_type,
        situation=situation,
        team_ids=ids,
    )
    count = upsert(conn, t.nst_team_season, rows)
    record_unmatched(conn, "nst", unmatched, season_id)
    return count, set(unmatched)


@dataclass(slots=True)
class NstSeasonResult:
    season_id: int
    game_type: int
    pages: int = 0
    rows: int = 0
    unmatched_teams: set[str] = field(default_factory=set[str])
    failures: dict[str, str] = field(default_factory=dict[str, str])


def import_nst_season(
    conn: Connection,
    client: NstClient,
    season_id: int,
    *,
    game_type: int = 2,
    situations: Sequence[str] = DEFAULT_SITUATIONS,
    refetch: bool = False,
    commit_each: bool = False,
    progress: Callable[[str], None] | None = None,
) -> NstSeasonResult:
    result = NstSeasonResult(season_id, game_type)
    upsert(conn, t.season, [nhl_m.map_season_stub(season_id)], update=False)
    team_ids = team_ids_for(conn, "nst")
    for sit in situations:
        label = f"teamtable {season_id} type={game_type} sit={sit}"
        try:
            with conn.begin_nested():
                rows, unmatched = import_nst_page(
                    conn, client, season_id, game_type, sit, team_ids=team_ids, refetch=refetch
                )
                result.pages += 1
                result.rows += rows
                result.unmatched_teams.update(unmatched)
        except (NstError, NstParseError) as exc:
            result.failures[label] = f"{type(exc).__name__}: {exc}"
        if commit_each:
            conn.commit()
        if progress:
            progress(f"{label}: {client.buckets.standard} standard tokens left")
    if season_id >= FIRST_NST_SEASON and not result.failures:
        upsert(
            conn,
            t.season_coverage,
            [{"season_id": season_id, "source": "nst", "feature": "team_tables",
              "available": True, "note": None}],
        )  # fmt: skip
    return result
