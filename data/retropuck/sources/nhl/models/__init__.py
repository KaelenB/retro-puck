"""Pydantic models for NHL API payloads.

Objects we map into tables are modeled field by field. Nested objects we don't use yet
(broadcasts, logos, awards...) are typed as plain dicts/lists so their presence is still
checked under strict mode without pinning their contents.
"""

from pydantic import BaseModel

from retropuck.sources.nhl.models.base import Localized, NhlModel
from retropuck.sources.nhl.models.boxscore import Boxscore
from retropuck.sources.nhl.models.pbp import PlayByPlay
from retropuck.sources.nhl.models.player import PlayerLanding
from retropuck.sources.nhl.models.roster import Roster
from retropuck.sources.nhl.models.schedule import ClubSchedule, DaySchedule, SeasonList
from retropuck.sources.nhl.models.shifts import ShiftCharts
from retropuck.sources.nhl.models.standings import Standings
from retropuck.sources.nhl.models.stats_team import TeamSummaryPage

MODEL_FOR: dict[str, type[BaseModel]] = {
    "schedule": ClubSchedule,
    "schedule_date": DaySchedule,
    "season_list": SeasonList,
    "boxscore": Boxscore,
    "pbp": PlayByPlay,
    "roster": Roster,
    "standings": Standings,
    "player_landing": PlayerLanding,
    "shifts": ShiftCharts,
    "team_summary": TeamSummaryPage,
}


def model_for_fixture(name: str) -> type[BaseModel]:
    """Model for a fixture/endpoint name, matched by its longest known prefix."""
    for prefix in sorted(MODEL_FOR, key=len, reverse=True):
        if name.startswith(prefix):
            return MODEL_FOR[prefix]
    raise KeyError(name)


__all__ = [
    "MODEL_FOR",
    "Boxscore",
    "ClubSchedule",
    "DaySchedule",
    "Localized",
    "NhlModel",
    "PlayByPlay",
    "PlayerLanding",
    "Roster",
    "SeasonList",
    "ShiftCharts",
    "Standings",
    "TeamSummaryPage",
    "model_for_fixture",
]
