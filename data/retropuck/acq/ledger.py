"""The acquisition ledger: one acq.work_item row per expected unit of source data.

Sync only inserts rows; it never resets a status, so it is safe to rerun at any time.
"""

from collections.abc import Iterable, Sequence
from dataclasses import asdict, dataclass, field
from datetime import datetime

from sqlalchemy import Connection, select, update
from sqlalchemy.dialects.postgresql import insert

from retropuck.db import tables as t
from retropuck.importers.nhl import FINAL_STATES, discover_season_games
from retropuck.importers.nst import DEFAULT_SITUATIONS, FIRST_NST_SEASON, PlayerKind
from retropuck.sources.nhl.client import NhlClient
from retropuck.sources.nhl.models.schedule import ScheduleGame, SeasonList
from retropuck.sources.nst.client import REQUEST_COST

NHL_GAME = "nhl.game"
NHL_SEASON = "nhl.season"  # discover a season's games and add their ledger rows
NHL_SEASON_META = "nhl.season_meta"  # season dates, games per team, conference and division
NST_TEAMTABLE = "nst.teamtable"
NST_SKATERS_STD = "nst.skaters_std"
NST_SKATERS_OI = "nst.skaters_oi"
NST_GOALIES = "nst.goalies"
NST_PLAYER_DATASETS: dict[str, PlayerKind] = {
    NST_SKATERS_STD: "skater_std",
    NST_SKATERS_OI: "skater_oi",
    NST_GOALIES: "goalie",
}
NST_DATASETS = (NST_TEAMTABLE, *NST_PLAYER_DATASETS)
NHL_GAME_COST = 3  # boxscore, play-by-play, shift charts
NHL_SEASON_COST = 32  # one club-schedule call per team, at most 32 teams
NHL_SEASON_META_COST = 1  # one standings call; club schedules come from raw storage
NST_PAGE_COST = REQUEST_COST
GAME_TYPES = (2, 3)
BACKFILL_PRIORITY = 10
# Discover every season before backfilling games, so coverage totals and the ETA are complete.
DISCOVERY_PRIORITY = 5
# Right after discovery, whose stored club schedules it reads.
META_PRIORITY = 6
# The current season's games go before any history (Kaelen 2026-12-04: today first, then backfill).
CURRENT_PRIORITY = 1
HOT_PRIORITY = 0


@dataclass(slots=True)
class WorkItem:
    source: str
    dataset: str
    season_id: int
    key: str
    cost: int
    priority: int = BACKFILL_PRIORITY
    status: str = "missing"
    fulfilled_by: str | None = None
    note: str | None = None
    attempts: int = 0
    next_attempt_at: datetime | None = None
    last_error: str | None = None
    id: int | None = None

    def insert_values(self) -> dict[str, object]:
        values = asdict(self)
        del values["id"]
        return values


@dataclass(slots=True)
class SyncResult:
    seasons: list[int] = field(default_factory=list[int])
    inserted: int = 0


def nhl_game_item(season_id: int, game_id: int, *, priority: int = BACKFILL_PRIORITY) -> WorkItem:
    return WorkItem("nhl", NHL_GAME, season_id, str(game_id), NHL_GAME_COST, priority)


def nhl_season_item(season_id: int) -> WorkItem:
    return WorkItem(
        "nhl", NHL_SEASON, season_id, str(season_id), NHL_SEASON_COST, DISCOVERY_PRIORITY
    )


def nhl_season_meta_item(season_id: int) -> WorkItem:
    return WorkItem(
        "nhl", NHL_SEASON_META, season_id, str(season_id), NHL_SEASON_META_COST, META_PRIORITY
    )


def nhl_game_items(
    season_id: int, games: Iterable[ScheduleGame], *, priority: int = BACKFILL_PRIORITY
) -> list[WorkItem]:
    """Final regular-season and playoff games. Unplayed games join once they go final."""
    return [
        nhl_game_item(season_id, g.id, priority=priority)
        for g in sorted(games, key=lambda g: g.id)
        if g.game_type in GAME_TYPES and g.game_state in FINAL_STATES
    ]


def nst_key(season_id: int, game_type: int, situation: str) -> str:
    return f"{season_id}|{game_type}|{situation}"


def parse_nst_key(key: str) -> tuple[int, int, str]:
    season, game_type, situation = key.split("|")
    return int(season), int(game_type), situation


def nst_season_items(season_id: int) -> list[WorkItem]:
    """NST team, skater and goalie tables per game type and situation. NST starts in 2007-08."""
    available = season_id >= FIRST_NST_SEASON
    return [
        WorkItem(
            "nst",
            dataset,
            season_id,
            nst_key(season_id, gt, sit),
            NST_PAGE_COST,
            status="missing" if available else "unavailable",
            note=None if available else "NST data starts in 2007-08",
        )
        for dataset in NST_DATASETS
        for gt in GAME_TYPES
        for sit in DEFAULT_SITUATIONS
    ]


def insert_items(conn: Connection, items: Sequence[WorkItem]) -> int:
    """Insert rows that don't exist yet; existing rows keep their status."""
    if not items:
        return 0
    stmt = (
        insert(t.work_item)
        .values([i.insert_values() for i in items])
        .on_conflict_do_nothing(constraint="uq_work_item_source_dataset_key")
        .returning(t.work_item.c.id)
    )
    return len(conn.execute(stmt).all())


def mark_loaded_games_done(conn: Connection) -> int:
    """Games already imported (final rows in nhl.game) count as done."""
    loaded = select(t.game.c.game_id.cast(t.work_item.c.key.type)).where(
        t.game.c.game_state.in_(FINAL_STATES)
    )
    stmt = (
        update(t.work_item)
        .where(
            t.work_item.c.dataset == NHL_GAME,
            t.work_item.c.status != "done",
            t.work_item.c.key.in_(loaded),
        )
        .values(status="done", fulfilled_by="api")
    )
    return conn.execute(stmt).rowcount


def season_list(client: NhlClient) -> list[int]:
    return sorted(SeasonList.model_validate(client.get("season_list", "season").body).root)


def sync_season(
    conn: Connection, client: NhlClient, season_id: int, *, priority: int = BACKFILL_PRIORITY
) -> int:
    """Add the season's final games and NST tables to the ledger. Returns rows inserted.
    New game rows get `priority` (CURRENT_PRIORITY for the season in progress)."""
    _, games = discover_season_games(client, season_id)
    inserted = insert_items(conn, nhl_game_items(season_id, games.values(), priority=priority))
    inserted += insert_items(conn, nst_season_items(season_id))
    inserted += insert_items(conn, [nhl_season_meta_item(season_id)])
    mark_loaded_games_done(conn)
    return inserted


def seed_season_items(conn: Connection, client: NhlClient) -> int:
    """One nhl.season and one nhl.season_meta row per NHL season, so the acquire loop builds
    the whole ledger itself, newest season first, within the NHL budget. Costs one call; safe
    to rerun (seasons discovered before season_meta existed get their row here)."""
    seasons = season_list(client)
    return insert_items(conn, [nhl_season_item(s) for s in seasons]) + insert_items(
        conn, [nhl_season_meta_item(s) for s in seasons]
    )


def sync_ledger(conn: Connection, client: NhlClient, seasons: Sequence[int] | None) -> SyncResult:
    """Create ledger rows for the given seasons (default: every NHL season) right away."""
    result = SyncResult(seasons=list(seasons) if seasons is not None else season_list(client))
    for season_id in result.seasons:
        result.inserted += sync_season(conn, client, season_id)
        insert_items(conn, [nhl_season_item(season_id)])
        conn.execute(
            update(t.work_item)
            .where(t.work_item.c.dataset == NHL_SEASON, t.work_item.c.key == str(season_id))
            .values(status="done", fulfilled_by="api")
        )
    return result
