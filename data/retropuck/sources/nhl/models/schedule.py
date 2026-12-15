from datetime import date, datetime

from pydantic import Field, RootModel

from retropuck.sources.nhl.models.base import (
    GameOutcome,
    JsonObject,
    Localized,
    NhlModel,
)


class SchedulePeriodDescriptor(NhlModel):
    # Some schedule games carry only maxRegulationPeriods (seen 2026-12 in 2022-23 club
    # schedules). Nothing reads the period from the schedule; play-by-play keeps it required.
    number: int | None = None
    period_type: str | None = None
    max_regulation_periods: int


class ScheduleTeam(NhlModel):
    id: int
    abbrev: str
    common_name: Localized
    place_name: Localized
    place_name_with_preposition: Localized
    # Some schedule games come without logos (seen 2026-12 on recent and old seasons).
    logo: str | None = None
    dark_logo: str | None = None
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
    game_date: date | None = None  # missing on some old exhibition games (1990-91)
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
    period_descriptor: SchedulePeriodDescriptor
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
    # Only games are used. The edge fields are missing for a club's first or last season and
    # for seasons it didn't play (games: []).
    previous_season: int | None = None
    current_season: int | None = None
    next_season: int | None = None
    club_timezone: str | None = None
    club_utc_offset: str | None = Field(default=None, alias="clubUTCOffset")
    games: list[ScheduleGame]


class DayScheduleGame(ScheduleGame):
    """A game in the league-wide daily schedule; the date lives on the enclosing day."""


class GameDay(NhlModel):
    date: date
    day_abbrev: str
    number_of_games: int
    date_promo: list[JsonObject] = Field(default_factory=list[JsonObject])
    games: list[DayScheduleGame]


class DaySchedule(NhlModel):
    """schedule/{date}: the week of league games starting on that date."""

    next_start_date: date | None = None
    previous_start_date: date | None = None
    game_week: list[GameDay]
    number_of_games: int | None = None
    pre_season_start_date: date | None = None
    regular_season_start_date: date | None = None
    regular_season_end_date: date | None = None
    playoff_end_date: date | None = None


class SeasonList(RootModel[list[int]]):
    """season: every NHL season id, oldest first."""
