from datetime import date, datetime

from pydantic import Field

from retropuck.sources.nhl.models.base import (
    GameOutcome,
    JsonObject,
    Localized,
    NhlModel,
    PeriodDescriptor,
)
from retropuck.sources.nhl.models.boxscore import GameTeam


class PlayDetails(NhlModel):
    event_owner_team_id: int | None = None
    x_coord: int | None = None
    y_coord: int | None = None
    zone_code: str | None = None
    shot_type: str | None = None
    desc_key: str | None = None
    type_code: str | None = None
    reason: str | None = None
    secondary_reason: str | None = None
    duration: int | None = None
    player_id: int | None = None
    shooting_player_id: int | None = None
    scoring_player_id: int | None = None
    scoring_player_total: int | None = None
    assist1_player_id: int | None = Field(default=None, alias="assist1PlayerId")
    assist1_player_total: int | None = Field(default=None, alias="assist1PlayerTotal")
    assist2_player_id: int | None = Field(default=None, alias="assist2PlayerId")
    assist2_player_total: int | None = Field(default=None, alias="assist2PlayerTotal")
    goalie_in_net_id: int | None = None
    blocking_player_id: int | None = None
    hitting_player_id: int | None = None
    hittee_player_id: int | None = None
    winning_player_id: int | None = None
    losing_player_id: int | None = None
    committed_by_player_id: int | None = None
    drawn_by_player_id: int | None = None
    served_by_player_id: int | None = None
    away_sog: int | None = Field(default=None, alias="awaySOG")
    home_sog: int | None = Field(default=None, alias="homeSOG")
    away_score: int | None = None
    home_score: int | None = None
    goal_in_game: int | None = None
    discrete_clip: int | None = None
    discrete_clip_fr: int | None = None
    highlight_clip: int | None = None
    highlight_clip_fr: int | None = None
    highlight_clip_sharing_url: str | None = None
    highlight_clip_sharing_url_fr: str | None = None


class Play(NhlModel):
    event_id: int
    sort_order: int
    period_descriptor: PeriodDescriptor
    time_in_period: str
    time_remaining: str
    situation_code: str | None = None
    home_team_defending_side: str | None = None
    type_code: int
    type_desc_key: str
    details: PlayDetails | None = None
    ppt_replay_url: str | None = None


class RosterSpot(NhlModel):
    team_id: int
    player_id: int
    first_name: Localized
    last_name: Localized
    sweater_number: int
    position_code: str
    headshot: str


class PlayByPlay(NhlModel):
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
    away_team: GameTeam
    home_team: GameTeam
    shootout_in_use: bool
    ot_in_use: bool
    clock: JsonObject
    display_period: int
    max_periods: int | None = None
    game_outcome: GameOutcome | None = None
    plays: list[Play]
    roster_spots: list[RosterSpot]
    reg_periods: int
    summary: JsonObject
