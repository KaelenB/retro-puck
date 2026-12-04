from datetime import date

from pydantic import Field

from retropuck.sources.nhl.models.base import JsonObject, Localized, NhlModel


class PlayerLanding(NhlModel):
    player_id: int
    is_active: bool
    current_team_id: int | None = None
    current_team_abbrev: str | None = None
    full_team_name: Localized | None = None
    team_common_name: Localized | None = None
    team_place_name_with_preposition: Localized | None = None
    first_name: Localized
    last_name: Localized
    badges: list[JsonObject]
    team_logo: str | None = None
    sweater_number: int | None = None
    position: str
    headshot: str
    hero_image: str
    height_in_inches: int
    height_in_centimeters: int
    weight_in_pounds: int
    weight_in_kilograms: int
    birth_date: date
    birth_city: Localized
    birth_state_province: Localized | None = None
    birth_country: str
    shoots_catches: str
    draft_details: JsonObject | None = None
    player_slug: str
    in_top100_all_time: int = Field(alias="inTop100AllTime")
    in_hhof: int = Field(alias="inHHOF")
    featured_stats: JsonObject | None = None
    career_totals: JsonObject
    shop_link: str | None = None
    twitter_link: str | None = None
    watch_link: str | None = None
    last5_games: list[JsonObject] = Field(alias="last5Games")
    season_totals: list[JsonObject]
    awards: list[JsonObject] | None = None
    current_team_roster: list[JsonObject] | None = None
