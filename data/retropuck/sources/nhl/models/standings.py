from datetime import date

from pydantic import ConfigDict, Field
from pydantic.alias_generators import to_camel

from retropuck.sources.nhl.models.base import Localized, NhlModel


class StandingRow(NhlModel):
    clinch_indicator: str | None = None
    conference_abbrev: str
    conference_home_sequence: int
    conference_l10_sequence: int
    conference_name: str
    conference_road_sequence: int
    conference_sequence: int
    standings_date: date = Field(alias="date")
    division_abbrev: str
    division_home_sequence: int
    division_l10_sequence: int
    division_name: str
    division_road_sequence: int
    division_sequence: int
    game_type_id: int
    games_played: int
    goal_against: int
    goal_differential: int
    goal_differential_pctg: float
    goal_for: int
    goals_for_pctg: float
    home_games_played: int
    home_goal_differential: int
    home_goals_against: int
    home_goals_for: int
    home_losses: int
    home_ot_losses: int
    home_points: int
    home_regulation_plus_ot_wins: int
    home_regulation_wins: int
    home_ties: int
    home_wins: int
    l_10_games_played: int
    l_10_goal_differential: int
    l_10_goals_against: int
    l_10_goals_for: int
    l_10_losses: int
    l_10_ot_losses: int
    l_10_points: int
    l_10_regulation_plus_ot_wins: int
    l_10_regulation_wins: int
    l_10_ties: int
    l_10_wins: int
    league_home_sequence: int
    league_l10_sequence: int
    league_road_sequence: int
    league_sequence: int
    losses: int
    ot_losses: int
    place_name: Localized
    point_pctg: float
    points: int
    regulation_plus_ot_win_pctg: float
    regulation_plus_ot_wins: int
    regulation_win_pctg: float
    regulation_wins: int
    road_games_played: int
    road_goal_differential: int
    road_goals_against: int
    road_goals_for: int
    road_losses: int
    road_ot_losses: int
    road_points: int
    road_regulation_plus_ot_wins: int
    road_regulation_wins: int
    road_ties: int
    road_wins: int
    season_id: int
    shootout_losses: int
    shootout_wins: int
    streak_code: str | None = None
    streak_count: int | None = None
    team_abbrev: Localized
    team_common_name: Localized
    team_logo: str
    team_logo_dark: str
    team_name: Localized
    ties: int
    waivers_sequence: int
    wildcard_sequence: int
    win_pctg: float
    wins: int


class Standings(NhlModel):
    wild_card_indicator: bool
    standings: list[StandingRow]


# Unknown fields are always ignored here, even in strict test mode.
LENIENT = ConfigDict(
    alias_generator=to_camel,
    validate_by_name=True,
    validate_by_alias=True,
    frozen=True,
    extra="ignore",
)


class AlignmentRow(NhlModel):
    """The few standings fields the season importer reads. Old seasons leave conference (before
    1974-75) and division (before 1926-27, 1938-74) blank, so both are optional; other fields
    are ignored, since their shape varies by era."""

    model_config = LENIENT
    season_id: int
    team_abbrev: Localized
    conference_name: str | None = None
    division_name: str | None = None


class StandingsAlignment(NhlModel):
    """standings/{date}, read only for each team's conference and division that season."""

    model_config = LENIENT
    standings: list[AlignmentRow]
