from datetime import date

from retropuck.sources.nhl.models.base import Localized, NhlModel


class RosterPlayer(NhlModel):
    id: int
    headshot: str
    first_name: Localized
    last_name: Localized
    sweater_number: int | None = None
    position_code: str
    shoots_catches: str
    height_in_inches: int
    weight_in_pounds: int
    height_in_centimeters: int
    weight_in_kilograms: int
    birth_date: date
    birth_city: Localized
    birth_country: str
    birth_state_province: Localized | None = None


class Roster(NhlModel):
    forwards: list[RosterPlayer]
    defensemen: list[RosterPlayer]
    goalies: list[RosterPlayer]
