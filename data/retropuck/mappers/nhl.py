"""Pure mappers: NHL payload models -> table rows (dicts keyed by column name)."""

from collections import Counter
from collections.abc import Iterable
from datetime import date
from typing import Any

from retropuck.sources.nhl.models import Boxscore, PlayByPlay, Roster, ShiftCharts
from retropuck.sources.nhl.models.base import toi_to_seconds
from retropuck.sources.nhl.models.boxscore import GameTeam, GoalieLine, SkaterLine
from retropuck.sources.nhl.models.pbp import Play, PlayDetails
from retropuck.sources.nhl.models.schedule import ScheduleGame, ScheduleTeam
from retropuck.sources.nhl.models.standings import StandingsAlignment

Row = dict[str, Any]

SHIFT_TYPE_CODE = 517  # 505 rows in shift charts are goal markers, not shifts

# Which detail fields fill player_1/2/3 for each event type.
PLAYER_SLOTS: dict[str, tuple[str | None, str | None, str | None]] = {
    "goal": ("scoring_player_id", "assist1_player_id", "assist2_player_id"),
    "shot-on-goal": ("shooting_player_id", None, None),
    "missed-shot": ("shooting_player_id", None, None),
    "blocked-shot": ("shooting_player_id", "blocking_player_id", None),
    "hit": ("hitting_player_id", "hittee_player_id", None),
    "faceoff": ("winning_player_id", "losing_player_id", None),
    "penalty": ("committed_by_player_id", "drawn_by_player_id", "served_by_player_id"),
    "giveaway": ("player_id", None, None),
    "takeaway": ("player_id", None, None),
}
_MAPPED_DETAIL_FIELDS = {
    "event_owner_team_id",
    "x_coord",
    "y_coord",
    "zone_code",
    "shot_type",
    "goalie_in_net_id",
}


def season_of_game(game_id: int) -> int:
    start = game_id // 1_000_000
    return start * 10000 + start + 1


def team_name(t: GameTeam) -> str:
    return f"{t.place_name.default} {t.common_name.default}"


def map_season_stub(season_id: int) -> Row:
    return {
        "season_id": season_id,
        "start_date": None,
        "end_date": None,
        "regular_season_games": None,
    }


def map_teams(box: Boxscore) -> list[Row]:
    return [
        {"team_id": t.id, "franchise_id": None, "full_name": team_name(t)}
        for t in (box.away_team, box.home_team)
    ]


def map_team_seasons(box: Boxscore) -> list[Row]:
    return [
        {
            "team_id": t.id,
            "season_id": box.season,
            "abbrev": t.abbrev,
            "conference": None,
            "division": None,
        }
        for t in (box.away_team, box.home_team)
    ]


def map_game(box: Boxscore) -> Row:
    final = box.game_state in ("OFF", "FINAL")
    return {
        "game_id": box.id,
        "season_id": box.season,
        "game_type": box.game_type,
        "game_date": box.game_date,
        "start_time_utc": box.start_time_utc,
        "venue": box.venue.default,
        "home_team_id": box.home_team.id,
        "away_team_id": box.away_team.id,
        "game_state": box.game_state,
        "home_score": box.home_team.score if final else None,
        "away_score": box.away_team.score if final else None,
        "last_period_type": box.game_outcome.last_period_type if box.game_outcome else None,
        "special_event": _special_event_name(box.special_event),
    }


def _special_event_name(event: dict[str, Any] | None) -> str | None:
    if not event:
        return None
    name = event.get("name")
    return name.get("default") if isinstance(name, dict) else None  # pyright: ignore[reportUnknownMemberType,reportUnknownVariableType]


def _team_lines(box: Boxscore) -> list[tuple[int, list[SkaterLine], list[GoalieLine]]]:
    stats = box.player_by_game_stats
    return [
        (
            box.away_team.id,
            stats.away_team.forwards + stats.away_team.defense,
            stats.away_team.goalies,
        ),
        (
            box.home_team.id,
            stats.home_team.forwards + stats.home_team.defense,
            stats.home_team.goalies,
        ),
    ]


def map_skater_stats(box: Boxscore) -> list[Row]:
    lines = _team_lines(box)
    # A missing toi means "never on the ice" in a game with recorded ice time, and "unknown" in
    # one without (before 1997-98).
    toi_recorded = any(s.toi is not None for _, skaters, _ in lines for s in skaters)
    missing_toi = 0 if toi_recorded else None
    rows: list[Row] = []
    for team_id, skaters, _ in lines:
        for s in skaters:
            rows.append(
                {
                    "game_id": box.id,
                    "player_id": s.player_id,
                    "team_id": team_id,
                    "toi_seconds": missing_toi if s.toi is None else toi_to_seconds(s.toi),
                    "goals": s.goals,
                    "assists": s.assists,
                    "points": s.points,
                    "plus_minus": s.plus_minus,
                    "pim": s.pim,
                    "hits": s.hits,
                    "blocks": s.blocked_shots,
                    "shots": s.sog,
                    "pp_goals": s.power_play_goals,
                    "faceoff_win_pct": s.faceoff_winning_pctg,
                }
            )
    return rows


def _has_goalie_stats(g: GoalieLine) -> bool:
    """False for a dressed backup the NHL lists by name only, who never went in."""
    return any(v is not None for v in (g.toi, g.shots_against, g.goals_against, g.decision))


def map_goalie_stats(box: Boxscore) -> list[Row]:
    rows: list[Row] = []
    for team_id, _, goalies in _team_lines(box):
        for g in goalies:
            if not _has_goalie_stats(g):
                continue
            rows.append(
                {
                    "game_id": box.id,
                    "player_id": g.player_id,
                    "team_id": team_id,
                    "toi_seconds": None if g.toi is None else toi_to_seconds(g.toi),
                    "shots_against": g.shots_against,
                    "saves": g.saves,
                    "goals_against": g.goals_against,
                    "decision": g.decision,
                    "starter": g.starter,
                }
            )
    return rows


def _slot(details: PlayDetails | None, field: str | None) -> int | None:
    if details is None or field is None:
        return None
    value = getattr(details, field)
    return value if isinstance(value, int) else None


def _extra_details(details: PlayDetails | None, slots: tuple[str | None, ...]) -> dict[str, Any]:
    if details is None:
        return {}
    used = _MAPPED_DETAIL_FIELDS | {s for s in slots if s}
    return details.model_dump(by_alias=True, exclude_none=True, exclude=used)


def map_event(game_id: int, play: Play) -> Row:
    d = play.details
    slots = PLAYER_SLOTS.get(play.type_desc_key, (None, None, None))
    return {
        "game_id": game_id,
        "event_id": play.event_id,
        "sort_order": play.sort_order,
        "period": play.period_descriptor.number,
        "period_type": play.period_descriptor.period_type,
        "time_in_period_s": toi_to_seconds(play.time_in_period),
        "situation_code": play.situation_code,
        "type_desc": play.type_desc_key,
        "x": d.x_coord if d else None,
        "y": d.y_coord if d else None,
        "zone": d.zone_code if d else None,
        "event_owner_team_id": d.event_owner_team_id if d else None,
        "player_1_id": _slot(d, slots[0]),
        "player_2_id": _slot(d, slots[1]),
        "player_3_id": _slot(d, slots[2]),
        "goalie_id": d.goalie_in_net_id if d else None,
        "shot_type": d.shot_type if d else None,
        "details": _extra_details(d, slots) or None,
    }


def map_events(pbp: PlayByPlay) -> list[Row]:
    return [map_event(pbp.id, p) for p in sorted(pbp.plays, key=lambda p: p.sort_order)]


def map_players_from_pbp(pbp: PlayByPlay) -> list[Row]:
    return [
        {
            "player_id": r.player_id,
            "first_name": r.first_name.default,
            "last_name": r.last_name.default,
            "birth_date": None,
            "shoots_catches": None,
            "position": r.position_code,
            "height_cm": None,
            "weight_kg": None,
        }
        for r in pbp.roster_spots
    ]


def map_shifts(charts: ShiftCharts) -> list[Row]:
    rows: list[Row] = []
    for s in charts.data:
        if s.type_code != SHIFT_TYPE_CODE or s.player_id is None:
            continue
        if not s.start_time or not s.end_time:
            continue  # 2019-20 charts have zero-length rows with endTime "" (duration "00:00")
        start, end = toi_to_seconds(s.start_time), toi_to_seconds(s.end_time)
        rows.append(
            {
                "game_id": s.game_id,
                "shift_id": s.id,
                "player_id": s.player_id,
                "team_id": s.team_id,
                "period": s.period,
                "start_s": start,
                "end_s": end,
                "duration_s": toi_to_seconds(s.duration) if s.duration else end - start,
            }
        )
    return rows


def map_players_from_roster(roster: Roster) -> list[Row]:
    return [
        {
            "player_id": p.id,
            "first_name": p.first_name.default,
            "last_name": p.last_name.default,
            "birth_date": p.birth_date,
            "shoots_catches": p.shoots_catches,
            "position": p.position_code,
            "height_cm": p.height_in_centimeters,
            "weight_kg": p.weight_in_kilograms,
        }
        for p in [*roster.forwards, *roster.defensemen, *roster.goalies]
    ]


def _schedule_team_name(t: ScheduleTeam) -> str:
    return f"{t.place_name.default} {t.common_name.default}"


def map_schedule_teams(g: ScheduleGame) -> list[Row]:
    return [
        {"team_id": t.id, "franchise_id": None, "full_name": _schedule_team_name(t)}
        for t in (g.away_team, g.home_team)
    ]


def map_schedule_team_seasons(g: ScheduleGame) -> list[Row]:
    return [
        {
            "team_id": t.id,
            "season_id": g.season,
            "abbrev": t.abbrev,
            "conference": None,
            "division": None,
        }
        for t in (g.away_team, g.home_team)
    ]


def map_schedule_game(g: ScheduleGame) -> Row:
    final = g.game_state in ("OFF", "FINAL")
    return {
        "game_id": g.id,
        "season_id": g.season,
        "game_type": g.game_type,
        "game_date": g.game_date or g.start_time_utc.date(),
        "start_time_utc": g.start_time_utc,
        "venue": g.venue.default,
        "home_team_id": g.home_team.id,
        "away_team_id": g.away_team.id,
        "game_state": g.game_state,
        "home_score": g.home_team.score if final else None,
        "away_score": g.away_team.score if final else None,
        "last_period_type": g.game_outcome.last_period_type if g.game_outcome else None,
        "special_event": None,
    }


def map_season_schedule(season_id: int, games: Iterable[ScheduleGame]) -> Row:
    """Season dates and games per team from the regular-season schedule (played or not)."""
    regular = [g for g in games if g.game_type == 2 and g.season == season_id]
    dates = [g.game_date for g in regular if g.game_date is not None]
    per_team = Counter(team.id for g in regular for team in (g.away_team, g.home_team))
    return {
        "season_id": season_id,
        "start_date": min(dates, default=None),
        "end_date": max(dates, default=None),
        "regular_season_games": max(per_team.values(), default=None),
    }


def standings_date(season: Row, today: date) -> date | None:
    """A regular-season day up to today whose standings carry the season's alignment: the last
    scheduled day for a finished season, today for the one in progress, None before it starts."""
    start: date | None = season["start_date"]
    end: date | None = season["end_date"]
    if start is None or end is None or today < start:
        return None
    return min(today, end)


def map_alignment(
    season_id: int, games: Iterable[ScheduleGame], standings: StandingsAlignment
) -> list[Row]:
    """Conference and division per team that season, matched on the season's tri-codes."""
    teams = {
        team.abbrev: team.id
        for g in games
        if g.season == season_id
        for team in (g.away_team, g.home_team)
    }
    rows: list[Row] = []
    for s in standings.standings:
        abbrev = s.team_abbrev.default
        if s.season_id != season_id or abbrev not in teams:
            continue
        rows.append(
            {
                "team_id": teams[abbrev],
                "season_id": season_id,
                "abbrev": abbrev,
                "conference": s.conference_name or None,
                "division": s.division_name or None,
            }
        )
    return rows
