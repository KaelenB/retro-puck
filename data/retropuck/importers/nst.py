"""NST season importer. Pages are reused from raw.nst_payload, so reruns spend no tokens."""

from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from typing import Literal

from sqlalchemy import Connection, Table

from retropuck.db import tables as t
from retropuck.db.load import upsert
from retropuck.mappers import nhl as nhl_m
from retropuck.mappers.nst import (
    Row,
    map_goalie_season,
    map_skater_individual,
    map_skater_onice,
    map_team_season,
)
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


PlayerKind = Literal["skater_std", "skater_oi", "goalie"]


@dataclass(frozen=True, slots=True)
class PlayerPage:
    stdoi: str
    pos: str
    table_id: str
    table: Table
    mapper: Callable[..., tuple[list[Row], list[str]]]


PLAYER_PAGES: dict[PlayerKind, PlayerPage] = {
    "skater_std": PlayerPage("std", "S", "indreg", t.nst_skater_individual, map_skater_individual),
    "skater_oi": PlayerPage("oi", "S", "players", t.nst_skater_onice, map_skater_onice),
    "goalie": PlayerPage("g", "G", "players", t.nst_goalie_season, map_goalie_season),
}


def playerteams_params(
    season_id: int, game_type: int, situation: str, *, stdoi: str, pos: str
) -> dict[str, str]:
    s = str(season_id)
    return {
        "fromseason": s, "thruseason": s, "stype": str(game_type), "sit": situation,
        "score": "all", "stdoi": stdoi, "rate": "n", "team": "ALL", "pos": pos, "loc": "B",
        "toi": "0", "gpfilt": "none", "fd": "", "td": "", "tgp": "410", "lines": "single",
        "draftteam": "ALL",
    }  # fmt: skip


def import_nst_player_page(
    conn: Connection,
    client: NstClient,
    kind: PlayerKind,
    season_id: int,
    game_type: int,
    situation: str,
    *,
    refetch: bool = False,
) -> tuple[int, set[str]]:
    """Import one playerteams page (all teams, counts). Returns (rows upserted, player names
    without an NHL player id link). Raises NstError and NstParseError to the caller."""
    page = PLAYER_PAGES[kind]
    upsert(conn, t.season, [nhl_m.map_season_stub(season_id)], update=False)
    payload = client.get_cached(
        "playerteams",
        playerteams_params(season_id, game_type, situation, stdoi=page.stdoi, pos=page.pos),
        refetch=refetch,
    )
    rows, unmatched = page.mapper(
        parse_table(payload.body, page.table_id),
        season_id=season_id,
        game_type=game_type,
        situation=situation,
    )
    return upsert(conn, page.table, rows), set(unmatched)


@dataclass(slots=True)
class NstSeasonResult:
    season_id: int
    game_type: int
    pages: int = 0
    rows: int = 0
    unmatched_teams: set[str] = field(default_factory=set[str])
    unmatched_players: set[str] = field(default_factory=set[str])
    failures: dict[str, str] = field(default_factory=dict[str, str])


def import_nst_season(
    conn: Connection,
    client: NstClient,
    season_id: int,
    *,
    game_type: int = 2,
    situations: Sequence[str] = DEFAULT_SITUATIONS,
    players: bool = True,
    refetch: bool = False,
    commit_each: bool = False,
    progress: Callable[[str], None] | None = None,
) -> NstSeasonResult:
    """Team tables, and unless players=False the skater and goalie tables, per situation."""
    result = NstSeasonResult(season_id, game_type)
    upsert(conn, t.season, [nhl_m.map_season_stub(season_id)], update=False)
    team_ids = team_ids_for(conn, "nst")
    kinds: tuple[PlayerKind, ...] = tuple(PLAYER_PAGES) if players else ()
    failed_kinds: set[str] = set()
    for sit in situations:
        for kind in ("team", *kinds):
            label = f"{kind} {season_id} type={game_type} sit={sit}"
            try:
                with conn.begin_nested():
                    if kind == "team":
                        rows, unmatched = import_nst_page(
                            conn, client, season_id, game_type, sit,
                            team_ids=team_ids, refetch=refetch,
                        )  # fmt: skip
                        result.unmatched_teams.update(unmatched)
                    else:
                        rows, unmatched = import_nst_player_page(
                            conn, client, kind, season_id, game_type, sit, refetch=refetch
                        )
                        result.unmatched_players.update(unmatched)
                    result.pages += 1
                    result.rows += rows
            except (NstError, NstParseError) as exc:
                result.failures[label] = f"{type(exc).__name__}: {exc}"
                failed_kinds.add(kind)
            if commit_each:
                conn.commit()
            if progress:
                progress(f"{label}: {client.buckets.standard} standard tokens left")
    if season_id >= FIRST_NST_SEASON:
        features = {"team_tables": {"team"}}
        if players:
            features["player_tables"] = set(kinds)
        covered = [
            {"season_id": season_id, "source": "nst", "feature": feature,
             "available": True, "note": None}
            for feature, needed in features.items()
            if not needed & failed_kinds
        ]  # fmt: skip
        if covered:
            upsert(conn, t.season_coverage, covered)
    return result
