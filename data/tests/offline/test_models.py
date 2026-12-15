import json
from pathlib import Path

import pytest

from retropuck.fixtures import FIXTURE_DIR
from retropuck.sources.nhl.models import Boxscore, PlayByPlay, model_for_fixture
from retropuck.sources.nhl.models.base import toi_to_seconds
from retropuck.sources.nhl.models.schedule import ClubSchedule
from retropuck.sources.nhl.models.shifts import ShiftCharts

FIXTURES = sorted(FIXTURE_DIR.glob("*.json"))


def load(name: str) -> str:
    return (FIXTURE_DIR / f"{name}.json").read_text()


def test_fixtures_present() -> None:
    assert len(FIXTURES) >= 13


@pytest.mark.parametrize("path", FIXTURES, ids=lambda p: p.stem)
def test_fixture_parses_strict(path: Path) -> None:
    model = model_for_fixture(path.stem)
    model.model_validate_json(path.read_text())


def test_unknown_key_rejected_in_strict_mode() -> None:
    raw = load("boxscore_regular").replace('"gameType":', '"brandNewKey": 1, "gameType":', 1)
    with pytest.raises(ValueError, match="brandNewKey"):
        Boxscore.model_validate_json(raw)


def test_event_without_coordinates_loads_null_xy() -> None:
    pbp = PlayByPlay.model_validate_json(load("pbp_old_20082009"))
    shots = [p for p in pbp.plays if p.type_desc_key == "shot-on-goal"]
    assert shots
    assert all(p.details is not None and p.details.x_coord is None for p in shots)


def test_shootout_plays_are_period_5_so() -> None:
    pbp = PlayByPlay.model_validate_json(load("pbp_shootout"))
    so = [p for p in pbp.plays if p.period_descriptor.period_type == "SO"]
    assert so and all(p.period_descriptor.number == 5 for p in so)


@pytest.mark.parametrize(("toi", "seconds"), [("17:23", 1043), ("00:00", 0), ("65:12", 3912)])
def test_toi_to_seconds(toi: str, seconds: int) -> None:
    assert toi_to_seconds(toi) == seconds


def test_club_schedule_without_edge_fields_or_logos() -> None:
    # Seen 2026-12: no nextSeason/clubTimezone for some seasons, games without logos.
    raw = json.loads(load("schedule_tor_20242025"))
    for k in ("previousSeason", "nextSeason", "clubTimezone", "clubUTCOffset"):
        raw.pop(k, None)
    for side in ("awayTeam", "homeTeam"):
        raw["games"][0][side].pop("logo")
        raw["games"][0][side].pop("darkLogo")
    sched = ClubSchedule.model_validate(raw)
    assert sched.next_season is None and sched.games[0].home_team.logo is None


def test_shift_without_detail_code() -> None:
    raw = json.loads(load("shifts_2024020001"))
    raw["data"][0]["detailCode"] = None
    raw["data"][0]["eventNumber"] = None
    raw["data"][0]["hexValue"] = None
    row = ShiftCharts.model_validate(raw).data[0]
    assert row.detail_code is None and row.event_number is None and row.hex_value is None


def test_club_schedule_game_with_bare_period_descriptor() -> None:
    # Seen 2026-12 in 2022-23 club schedules: periodDescriptor is {"maxRegulationPeriods": 3}.
    raw = json.loads(load("schedule_tor_20242025"))
    raw["games"][1]["periodDescriptor"] = {"maxRegulationPeriods": 3}
    pd = ClubSchedule.model_validate(raw).games[1].period_descriptor
    assert pd.number is None and pd.period_type is None and pd.max_regulation_periods == 3


def test_play_period_descriptor_still_requires_number() -> None:
    raw = json.loads(load("pbp_regular"))
    raw["plays"][0]["periodDescriptor"] = {"maxRegulationPeriods": 3}
    with pytest.raises(ValueError, match="number"):
        PlayByPlay.model_validate(raw)
