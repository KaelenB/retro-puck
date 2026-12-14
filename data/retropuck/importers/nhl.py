"""Game and season importers. Payloads are reused from raw storage unless refetch is set."""

from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from datetime import date

from sqlalchemy import Connection

from retropuck.db import tables as t
from retropuck.db.load import load_game, upsert
from retropuck.mappers import nhl as m
from retropuck.sources.nhl.client import NhlClient, NhlNotFound
from retropuck.sources.nhl.models import Boxscore, ClubSchedule, PlayByPlay, ShiftCharts
from retropuck.sources.nhl.models.schedule import ScheduleGame
from retropuck.sources.nhl.models.standings import StandingsAlignment

FINAL_STATES = frozenset({"OFF", "FINAL"})


@dataclass(frozen=True, slots=True)
class GameImportResult:
    game_id: int
    rows: dict[str, int]


@dataclass(slots=True)
class SeasonImportResult:
    season_id: int
    teams: list[str] = field(default_factory=list[str])
    games_seen: int = 0
    games_imported: int = 0
    games_not_final: int = 0
    failures: dict[int, str] = field(default_factory=dict[int, str])


def import_game(
    conn: Connection, client: NhlClient, game_id: int, *, refetch: bool = False
) -> GameImportResult:
    box = Boxscore.model_validate(
        client.get_cached("boxscore", f"gamecenter/{game_id}/boxscore", refetch=refetch).body
    )
    pbp = PlayByPlay.model_validate(
        client.get_cached("pbp", f"gamecenter/{game_id}/play-by-play", refetch=refetch).body
    )
    shifts: ShiftCharts | None
    try:
        shifts = ShiftCharts.model_validate(
            client.get_cached(
                "shifts",
                "shiftcharts",
                {"cayenneExp": f"gameId={game_id}"},
                base="stats",
                refetch=refetch,
            ).body
        )
    except NhlNotFound:
        shifts = None
    return GameImportResult(game_id, load_game(conn, box, pbp, shifts))


def _club_schedule(client: NhlClient, abbrev: str, season_id: int) -> ClubSchedule:
    payload = client.get_cached("schedule", f"club-schedule-season/{abbrev}/{season_id}")
    return ClubSchedule.model_validate(payload.body)


def discover_season_games(
    client: NhlClient, season_id: int, seed: str = "TOR"
) -> tuple[list[str], dict[int, ScheduleGame]]:
    """Walk club schedules from a seed team through every opponent until no new teams appear.
    Uses only the club schedule endpoint, so it works for historical team codes too."""
    seen: list[str] = []
    queue = [seed]
    games: dict[int, ScheduleGame] = {}
    while queue:
        abbrev = queue.pop(0)
        if abbrev in seen:
            continue
        seen.append(abbrev)
        for g in _club_schedule(client, abbrev, season_id).games:
            if g.season != season_id:
                continue
            games[g.id] = g
            if g.game_type not in (2, 3):
                continue  # exhibition opponents (e.g. European clubs) have no NHL schedule
            for team in (g.away_team.abbrev, g.home_team.abbrev):
                if team not in seen and team not in queue:
                    queue.append(team)
    return seen, games


def import_season_meta(
    conn: Connection,
    client: NhlClient,
    season_id: int,
    games: Iterable[ScheduleGame],
    *,
    today: date,
) -> int:
    """Season dates, games per team, and each team's conference and division (one standings
    call; a finished season reads its last day, stored once and reused, and the season in
    progress reads today). Returns the number of teams aligned."""
    games = list(games)
    season = m.map_season_schedule(season_id, games)
    upsert(conn, t.season, [m.map_season_stub(season_id)], update=False)
    if season["regular_season_games"] is not None:
        upsert(conn, t.season, [season])
    day = m.standings_date(season, today)
    if day is None:
        return 0
    standings = StandingsAlignment.model_validate(
        client.get_cached("standings", f"standings/{day.isoformat()}").body
    )
    rows = m.map_alignment(season_id, games, standings)
    upsert(conn, t.team, [r for g in games for r in m.map_schedule_teams(g)], update=False)
    upsert(conn, t.team_season, rows)
    return len(rows)


def import_season(
    conn: Connection,
    client: NhlClient,
    season_id: int,
    game_types: Iterable[int] = (2, 3),
    *,
    seed: str = "TOR",
    commit_each: bool = False,
    progress: Callable[[str], None] | None = None,
) -> SeasonImportResult:
    """Record every game row for the season; import full payloads only for final games.
    With commit_each, each game commits on its own so a long run can resume."""
    types = set(game_types)
    teams, games = discover_season_games(client, season_id, seed)
    result = SeasonImportResult(season_id, teams=teams)
    wanted = sorted((g for g in games.values() if g.game_type in types), key=lambda g: g.id)
    upsert(conn, t.season, [m.map_season_stub(season_id)], update=False)
    for g in wanted:
        result.games_seen += 1
        upsert(conn, t.team, m.map_schedule_teams(g), update=False)
        upsert(conn, t.team_season, m.map_schedule_team_seasons(g), update=False)
        if g.game_state not in FINAL_STATES:
            upsert(conn, t.game, [m.map_schedule_game(g)])
            result.games_not_final += 1
        else:
            try:
                with conn.begin_nested():
                    import_game(conn, client, g.id)
                result.games_imported += 1
            except Exception as exc:  # recorded and reported; the season run continues
                result.failures[g.id] = f"{type(exc).__name__}: {exc}"
        if commit_each:
            conn.commit()
        if progress:
            progress(f"{result.games_seen}/{len(wanted)} {g.id} {g.game_state}")
    return result
