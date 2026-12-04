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
    toi: str
    blocked_shots: int
    shifts: int
    giveaways: int
    takeaways: int


class GoalieLine(NhlModel):
    player_id: int
    sweater_number: int
    name: Localized
    position: str
    even_strength_shots_against: str
    power_play_shots_against: str
    shorthanded_shots_against: str
    save_shots_against: str
    even_strength_goals_against: int
    power_play_goals_against: int
    shorthanded_goals_against: int
    pim: int
    goals_against: int
    toi: str
    starter: bool
    shots_against: int
    saves: int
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
