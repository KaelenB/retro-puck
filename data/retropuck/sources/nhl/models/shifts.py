from retropuck.sources.nhl.models.base import NhlModel


class ShiftRow(NhlModel):
    id: int
    game_id: int
    player_id: int | None  # null on some goal markers (typeCode 505), seen in 2020-22 games
    team_id: int
    team_abbrev: str
    team_name: str
    first_name: str | None
    last_name: str | None
    period: int
    shift_number: int
    start_time: str
    end_time: str
    duration: str | None
    detail_code: int | None  # null on some rows (seen 2026-12)
    event_number: int | None  # null on some rows (seen 2026-12)
    event_description: str | None
    event_details: str | None
    hex_value: str | None  # null on some rows (seen 2026-12, 2024-25 games)
    type_code: int


class ShiftCharts(NhlModel):
    data: list[ShiftRow]
    total: int
