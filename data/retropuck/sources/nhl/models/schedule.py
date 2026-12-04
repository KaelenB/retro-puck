from datetime import date, datetime

from pydantic import Field

from retropuck.sources.nhl.models.base import (
    GameOutcome,
    JsonObject,
    Localized,
    NhlModel,
    PeriodDescriptor,
)


class ScheduleTeam(NhlModel):
    id: int
    abbrev: str
    common_name: Localized
    place_name: Localized
    place_name_with_preposition: Localized
    logo: str
    dark_logo: str
    score: int | None = None
    away_split_squad: bool | None = None
    home_split_squad: bool | None = None
    hotel_desc: str | None = None
    hotel_link: str | None = None
    airline_desc: str | None = None
    airline_link: str | None = None


class ScheduleGame(NhlModel):
    id: int
    season: int
    game_type: int
    game_date: date
    venue: Localized
    neutral_site: bool
    start_time_utc: datetime = Field(alias="startTimeUTC")
    eastern_utc_offset: str = Field(alias="easternUTCOffset")
    venue_utc_offset: str = Field(alias="venueUTCOffset")
    venue_timezone: str
    game_state: str
    game_schedule_state: str
    tv_broadcasts: list[JsonObject]
    away_team: ScheduleTeam
    home_team: ScheduleTeam
    period_descriptor: PeriodDescriptor
    game_outcome: GameOutcome | None = None
    winning_goalie: JsonObject | None = None
    winning_goal_scorer: JsonObject | None = None
    series_status: JsonObject | None = None
    series_url: str | None = None
    game_center_link: str
    three_min_recap: str | None = None
    three_min_recap_fr: str | None = None
    condensed_game: str | None = None
    condensed_game_fr: str | None = None


class ClubSchedule(NhlModel):
    previous_season: int
    current_season: int
    next_season: int
    club_timezone: str
    club_utc_offset: str = Field(alias="clubUTCOffset")
    games: list[ScheduleGame]
