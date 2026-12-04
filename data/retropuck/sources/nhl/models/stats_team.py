from retropuck.sources.nhl.models.base import NhlModel


class TeamSummaryRow(NhlModel):
    team_id: int
    team_full_name: str
    season_id: int
    games_played: int
    wins: int
    losses: int
    ot_losses: int
    ties: int | None
    points: int
    point_pct: float
    regulation_and_ot_wins: int
    wins_in_regulation: int
    wins_in_shootout: int
    goals_for: int
    goals_against: int
    goals_for_per_game: float
    goals_against_per_game: float
    shots_for_per_game: float
    shots_against_per_game: float
    power_play_pct: float
    power_play_net_pct: float
    penalty_kill_pct: float
    penalty_kill_net_pct: float
    faceoff_win_pct: float
    team_shutouts: int


class TeamSummaryPage(NhlModel):
    data: list[TeamSummaryRow]
    total: int
