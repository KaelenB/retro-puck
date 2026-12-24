from retropuck.fixtures import FIXTURE_DIR, fixture_path
from retropuck.sources.nhl.endpoints import (
    ENDPOINTS,
    Endpoint,
    season_report_params,
    shootout_endpoints,
)


def test_fixture_path_for_endpoint() -> None:
    path = fixture_path(Endpoint("x", "web", "a/b", {}))
    assert path == FIXTURE_DIR / "x.json"
    assert str(path).endswith("tests/fixtures/nhl/x.json")


def test_endpoint_names_unique() -> None:
    names = [e.name for e in ENDPOINTS]
    assert len(names) == len(set(names))


def test_shootout_endpoints_pick_first_regular_season_shootout() -> None:
    schedule = {
        "games": [
            {"id": 2024010001, "gameType": 1, "gameOutcome": {"lastPeriodType": "SO"}},
            {"id": 2024020005, "gameType": 2, "gameOutcome": {"lastPeriodType": "OT"}},
            {"id": 2024020050, "gameType": 2, "gameOutcome": {"lastPeriodType": "SO"}},
            {"id": 2024020090, "gameType": 2, "gameOutcome": {"lastPeriodType": "SO"}},
        ]
    }
    eps = shootout_endpoints(schedule)
    assert [(e.name, e.path) for e in eps] == [
        ("boxscore_shootout", "gamecenter/2024020050/boxscore"),
        ("pbp_shootout", "gamecenter/2024020050/play-by-play"),
    ]


def test_shootout_endpoints_empty_when_none() -> None:
    assert shootout_endpoints({"games": []}) == []


def test_season_report_params_use_the_only_shape_the_stats_api_accepts() -> None:
    params = season_report_params(20242025)
    assert params["cayenneExp"] == ("gameTypeId=2 and seasonId<=20242025 and seasonId>=20242025")
    assert params.keys() == {"isAggregate", "isGame", "sort", "start", "limit", "cayenneExp"}
