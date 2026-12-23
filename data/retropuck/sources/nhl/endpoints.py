"""Catalog of NHL endpoints we depend on. Each entry has a recorded fixture of the same name,
and the live drift tests check each one against its model."""

from dataclasses import dataclass, field
from typing import Any, Literal


@dataclass(frozen=True, slots=True)
class Endpoint:
    name: str
    base: Literal["web", "stats"]
    path: str
    params: dict[str, str] = field(default_factory=dict[str, str])


def _game(kind: str, label: str, game_id: int) -> Endpoint:
    suffix = "boxscore" if kind == "boxscore" else "play-by-play"
    return Endpoint(f"{kind}_{label}", "web", f"gamecenter/{game_id}/{suffix}")


SCHEDULE_FOR_SHOOTOUT = "schedule_tor_20242025"

ENDPOINTS: list[Endpoint] = [
    Endpoint(SCHEDULE_FOR_SHOOTOUT, "web", "club-schedule-season/TOR/20242025"),
    _game("boxscore", "regular", 2024020001),
    _game("pbp", "regular", 2024020001),
    _game("boxscore", "playoff", 2024030111),
    _game("pbp", "playoff", 2024030111),
    _game("pbp", "old_20082009", 2008020001),
    _game("boxscore", "old_19971998", 1997020753),
    _game("pbp", "old_19971998", 1997020753),
    _game("boxscore", "old_19961997", 1996020500),
    _game("pbp", "old_19961997", 1996020500),
    _game("boxscore", "old_19931994", 1993020500),
    _game("pbp", "old_19931994", 1993020500),
    _game("boxscore", "old_19871988", 1987020500),
    _game("pbp", "old_19871988", 1987020500),
    _game("boxscore", "old_19791980", 1979020500),
    _game("pbp", "old_19791980", 1979020500),
    _game("boxscore", "old_19671968", 1967020200),
    _game("pbp", "old_19671968", 1967020200),
    _game("boxscore", "old_19551956", 1955020100),
    _game("pbp", "old_19551956", 1955020100),
    _game("boxscore", "old_19421943", 1942020050),
    _game("pbp", "old_19421943", 1942020050),
    _game("boxscore", "old_19301931", 1930020050),
    _game("pbp", "old_19301931", 1930020050),
    _game("boxscore", "old_19171918", 1917020001),
    _game("pbp", "old_19171918", 1917020001),
    _game("boxscore", "playoff_19931994", 1993030111),
    _game("pbp", "playoff_19931994", 1993030111),
    Endpoint("roster_tor_20242025", "web", "roster/TOR/20242025"),
    Endpoint("standings_20250417", "web", "standings/2025-04-17"),
    Endpoint("player_landing_8478402", "web", "player/8478402/landing"),
    Endpoint("shifts_2024020001", "stats", "shiftcharts", {"cayenneExp": "gameId=2024020001"}),
    Endpoint("shifts_2019020389", "stats", "shiftcharts", {"cayenneExp": "gameId=2019020389"}),
    Endpoint("shifts_2020020056", "stats", "shiftcharts", {"cayenneExp": "gameId=2020020056"}),
    Endpoint("season_list", "web", "season"),
    Endpoint("schedule_date_20241008", "web", "schedule/2024-10-08"),
    Endpoint("team_summary_20242025", "stats", "team/summary", {"cayenneExp": "seasonId=20242025"}),
]


def shootout_endpoints(schedule_body: dict[str, Any]) -> list[Endpoint]:
    """Boxscore and play-by-play endpoints for the first regular-season shootout game."""
    for g in schedule_body.get("games", []):
        if g.get("gameType") == 2 and g.get("gameOutcome", {}).get("lastPeriodType") == "SO":
            return [_game("boxscore", "shootout", g["id"]), _game("pbp", "shootout", g["id"])]
    return []
