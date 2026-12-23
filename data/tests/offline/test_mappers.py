import json

from retropuck.fixtures import FIXTURE_DIR
from retropuck.mappers.nhl import (
    map_events,
    map_game,
    map_goalie_stats,
    map_shifts,
    map_skater_stats,
    season_of_game,
)
from retropuck.sources.nhl.models import Boxscore, PlayByPlay, ShiftCharts


def box(name: str) -> Boxscore:
    return Boxscore.model_validate_json((FIXTURE_DIR / f"boxscore_{name}.json").read_text())


def pbp(name: str) -> PlayByPlay:
    return PlayByPlay.model_validate_json((FIXTURE_DIR / f"pbp_{name}.json").read_text())


def test_season_of_game() -> None:
    assert season_of_game(2024020001) == 20242025
    assert season_of_game(2008020001) == 20082009


def test_map_skater_stats_regular_game() -> None:
    b = box("regular")
    rows = map_skater_stats(b)
    stats = b.player_by_game_stats
    expected = sum(len(t.forwards) + len(t.defense) for t in (stats.home_team, stats.away_team))
    assert len(rows) == expected
    benson = next(r for r in rows if r["player_id"] == 8484145)
    assert benson["toi_seconds"] == 17 * 60 + 23
    assert benson["team_id"] == b.home_team.id


def test_map_goalie_stats_has_one_starter_per_team() -> None:
    rows = map_goalie_stats(box("regular"))
    starters = {r["team_id"] for r in rows if r["starter"]}
    assert len(starters) == 2


def test_backup_goalie_without_stats_is_skipped() -> None:
    b = box("old_19971998")
    stats = b.player_by_game_stats
    assert len(stats.away_team.goalies) == len(stats.home_team.goalies) == 2
    rows = {r["player_id"]: r for r in map_goalie_stats(b)}
    assert set(rows) == {8452157, 8458568}  # Vanbiesbrouck, Osgood; not Weekes or Hodson
    assert rows[8452157]["toi_seconds"] == 3600
    assert (rows[8452157]["saves"], rows[8452157]["shots_against"]) == (31, 34)


def test_skater_without_toi_has_zero_when_the_game_recorded_ice_time() -> None:
    body = json.loads((FIXTURE_DIR / "boxscore_old_19971998.json").read_text())
    skater = body["playerByGameStats"]["awayTeam"]["forwards"][0]
    del skater["toi"]
    rows = {r["player_id"]: r for r in map_skater_stats(Boxscore.model_validate(body))}
    assert rows[skater["playerId"]]["toi_seconds"] == 0


def test_skaters_have_unknown_toi_before_it_was_recorded() -> None:
    b = box("playoff_19931994")
    rows = map_skater_stats(b)
    assert len(rows) == 36
    assert {r["toi_seconds"] for r in rows} == {None}
    assert sum(r["goals"] for r in rows) == (b.home_team.score or 0) + (b.away_team.score or 0)
    # Both away goalies played; the unused home backup has no stats.
    assert sorted(r["toi_seconds"] for r in map_goalie_stats(b)) == [1342, 2258, 3600]


def test_oldest_games_have_unknown_goalie_shots() -> None:
    rows = map_goalie_stats(box("old_19171918"))
    assert [r["decision"] for r in rows] == ["W", "L"]
    assert all(r["shots_against"] is None and r["saves"] is None for r in rows)
    assert all(r["goals_against"] is not None and r["toi_seconds"] == 3600 for r in rows)


def test_shootout_goals_not_in_skater_goals() -> None:
    b = box("shootout")
    assert b.game_outcome is not None and b.game_outcome.last_period_type == "SO"
    home, away = b.home_team.score, b.away_team.score
    assert home is not None and away is not None
    total = sum(r["goals"] for r in map_skater_stats(b))
    assert total == home + away - 1


def test_map_game_final_and_special_event() -> None:
    row = map_game(box("regular"))
    assert row["game_id"] == 2024020001
    assert row["game_state"] in ("OFF", "FINAL")
    assert row["home_score"] is not None
    assert row["special_event"] == "2024 Global Series"


def test_events_sorted_and_keyed() -> None:
    rows = map_events(pbp("regular"))
    keys = [(r["game_id"], r["event_id"]) for r in rows]
    assert len(keys) == len(set(keys))
    orders = [r["sort_order"] for r in rows]
    assert orders == sorted(orders)


def test_goal_event_player_slots() -> None:
    goals = [r for r in map_events(pbp("regular")) if r["type_desc"] == "goal"]
    assert goals and all(r["player_1_id"] for r in goals)
    assert any(r["player_2_id"] for r in goals)


def test_event_without_coordinates_maps_null_xy() -> None:
    shots = [r for r in map_events(pbp("old_20082009")) if r["type_desc"] == "shot-on-goal"]
    assert shots and all(r["x"] is None and r["y"] is None for r in shots)


def test_map_shifts_excludes_goal_markers() -> None:
    charts = ShiftCharts.model_validate_json((FIXTURE_DIR / "shifts_2024020001.json").read_text())
    rows = map_shifts(charts)
    assert len(rows) == 816
    assert all(r["end_s"] - r["start_s"] == r["duration_s"] for r in rows)


def test_map_shifts_skips_rows_without_end_time() -> None:
    # 2019-20 shift charts have zero-length rows with endTime "" and duration "00:00".
    charts = ShiftCharts.model_validate_json((FIXTURE_DIR / "shifts_2019020389.json").read_text())
    assert sum(1 for s in charts.data if s.end_time == "") == 5
    rows = map_shifts(charts)
    assert rows
    assert all(r["end_s"] - r["start_s"] == r["duration_s"] for r in rows)


def test_map_shifts_accepts_goal_markers_without_player() -> None:
    # 2020-22 shift charts have goal markers (typeCode 505) with null playerId and names.
    charts = ShiftCharts.model_validate_json((FIXTURE_DIR / "shifts_2020020056.json").read_text())
    assert any(s.player_id is None for s in charts.data)
    rows = map_shifts(charts)
    assert rows and all(r["player_id"] is not None for r in rows)
