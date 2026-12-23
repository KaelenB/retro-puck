from datetime import date, datetime

from pydantic import Field

from retropuck.sources.nhl.models.base import (
    GameOutcome,
    JsonObject,
    Localized,
    NhlModel,
    PeriodDescriptor,
)


class GameTeam(NhlModel):
    id: int
    abbrev: str
    common_name: Localized
    place_name: Localized
    place_name_with_preposition: Localized
    logo: str
    dark_logo: str
    score: int | None = None
    sog: int | None = None


class SkaterLine(NhlModel):
    player_id: int
    sweater_number: int
    name: Localized
    position: str
    goals: int
    assists: int
    points: int
    plus_minus: int
    pim: int
    hits: int
    power_play_goals: int
    sog: int
    faceoff_winning_pctg: float
    toi: str | None = None  # not recorded before 1997-98, or dressed but never on the ice
    blocked_shots: int
    shifts: int
    giveaways: int
    takeaways: int


class GoalieLine(NhlModel):
    """Shots and saves are missing from the oldest games. A backup who never went in may have
    only the identity fields and starter."""

    player_id: int
    sweater_number: int
    name: Localized
    position: str
    even_strength_shots_against: str | None = None
    power_play_shots_against: str | None = None
    shorthanded_shots_against: str | None = None
    save_shots_against: str | None = None
    even_strength_goals_against: int | None = None
    power_play_goals_against: int | None = None
    shorthanded_goals_against: int | None = None
    pim: int | None = None
    goals_against: int | None = None
    toi: str | None = None
    starter: bool
    shots_against: int | None = None
    saves: int | None = None
    decision: str | None = None
    save_pctg: float | None = None


class TeamPlayerStats(NhlModel):
    forwards: list[SkaterLine]
    defense: list[SkaterLine]
    goalies: list[GoalieLine]


class PlayerByGameStats(NhlModel):
    away_team: TeamPlayerStats
    home_team: TeamPlayerStats


class Boxscore(NhlModel):
    id: int
    season: int
    game_type: int
    limited_scoring: bool
    game_date: date
    venue: Localized
    venue_location: Localized
    start_time_utc: datetime = Field(alias="startTimeUTC")
    eastern_utc_offset: str = Field(alias="easternUTCOffset")
    venue_utc_offset: str = Field(alias="venueUTCOffset")
    tv_broadcasts: list[JsonObject]
    game_state: str
    game_schedule_state: str
    period_descriptor: PeriodDescriptor
    special_event: JsonObject | None = None
    reg_periods: int
    away_team: GameTeam
    home_team: GameTeam
    clock: JsonObject
    player_by_game_stats: PlayerByGameStats
    game_outcome: GameOutcome | None = None
