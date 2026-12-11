import json

import httpx
import pytest
from sqlalchemy import Connection, text

from retropuck.sources.nhl.client import NhlClient, NhlNotFound


class FakeTime:
    def __init__(self) -> None:
        self.now = 1000.0
        self.slept: list[float] = []

    def clock(self) -> float:
        return self.now

    def sleep(self, s: float) -> None:
        self.slept.append(s)
        self.now += s


def make_client(conn: Connection, handler: httpx.MockTransport, t: FakeTime) -> NhlClient:
    return NhlClient(conn, transport=handler, clock=t.clock, sleep=t.sleep)


def ok(body: object) -> httpx.MockTransport:
    return httpx.MockTransport(lambda req: httpx.Response(200, json=body))


def test_get_stores_raw_payload_before_returning(db_conn: Connection) -> None:
    t = FakeTime()
    client = make_client(db_conn, ok({"a": 1}), t)
    payload = client.get("standings", "standings/2025-04-17")
    row = db_conn.execute(
        text("select endpoint, url, sha256, body from raw.nhl_payload where id = :i"),
        {"i": payload.id},
    ).one()
    assert row.endpoint == "standings"
    assert row.url == "https://api-web.nhle.com/v1/standings/2025-04-17"
    assert row.sha256 == payload.sha256 and len(row.sha256) == 64
    assert row.body == {"a": 1}
    assert payload.body == {"a": 1}


def test_stats_base_url_and_params(db_conn: Connection) -> None:
    seen: list[str] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(str(req.url))
        return httpx.Response(200, json={"data": []})

    client = make_client(db_conn, httpx.MockTransport(handler), FakeTime())
    client.get("team_summary", "team/summary", {"cayenneExp": "seasonId=20242025"}, base="stats")
    assert seen == [
        "https://api.nhle.com/stats/rest/en/team/summary?cayenneExp=seasonId%3D20242025"
    ]


def test_min_interval_enforced(db_conn: Connection) -> None:
    t = FakeTime()
    client = make_client(db_conn, ok({}), t)
    client.get("x", "a")
    t.now += 0.25
    client.get("x", "b")
    assert t.slept == [pytest.approx(0.75)]  # 1 s minimum spacing


def test_same_body_twice_not_duplicated(db_conn: Connection) -> None:
    client = make_client(db_conn, ok({"same": True}), FakeTime())
    first = client.get("x", "a")
    second = client.get("x", "a")
    assert first.id == second.id
    count = db_conn.execute(text("select count(*) from raw.nhl_payload")).scalar()
    assert count == 1


def test_retry_after_honored_on_429(db_conn: Connection) -> None:
    calls = {"n": 0}

    def handler(req: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        if calls["n"] == 1:
            return httpx.Response(429, headers={"Retry-After": "7"})
        return httpx.Response(200, json={"ok": 1})

    t = FakeTime()
    client = make_client(db_conn, httpx.MockTransport(handler), t)
    assert client.get("x", "a").body == {"ok": 1}
    assert 7 in t.slept


def test_5xx_retries_then_gives_up(db_conn: Connection) -> None:
    t = FakeTime()
    client = make_client(db_conn, httpx.MockTransport(lambda r: httpx.Response(503)), t)
    with pytest.raises(httpx.HTTPStatusError):
        client.get("x", "a")
    assert [s for s in t.slept if s >= 5] == [5, 15, 45]


def test_404_raises_not_found(db_conn: Connection) -> None:
    client = make_client(db_conn, httpx.MockTransport(lambda r: httpx.Response(404)), FakeTime())
    with pytest.raises(NhlNotFound):
        client.get("x", "missing")


def test_user_agent_has_no_contact_details(db_conn: Connection) -> None:
    agents: list[str] = []

    def handler(req: httpx.Request) -> httpx.Response:
        agents.append(req.headers["user-agent"])
        return httpx.Response(200, content=json.dumps({}).encode())

    make_client(db_conn, httpx.MockTransport(handler), FakeTime()).get("x", "a")
    assert agents == ["retro-puck/0.1 (personal project)"]
