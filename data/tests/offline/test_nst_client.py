import httpx
import pytest
from sqlalchemy import Connection, text

from retropuck.sources.nst.client import (
    BURST_MAX,
    REQUEST_COST,
    STANDARD_MAX,
    NstAuthError,
    NstClient,
    TokenBuckets,
    redact,
)

KEY = "0123456789abcdef0123456789abcdef"


class FakeTime:
    def __init__(self) -> None:
        self.now = 0.0
        self.slept: list[float] = []

    def clock(self) -> float:
        return self.now

    def sleep(self, s: float) -> None:
        self.slept.append(s)
        self.now += s


def make(conn: Connection, handler: httpx.MockTransport, t: FakeTime) -> NstClient:
    return NstClient(conn, key=KEY, transport=handler, clock=t.clock, sleep=t.sleep)


def html(req: httpx.Request) -> httpx.Response:
    return httpx.Response(
        200, text="<table><tr><td>1</td></tr></table>", headers={"content-type": "text/html"}
    )


def test_budget_constants() -> None:
    assert (REQUEST_COST, STANDARD_MAX, BURST_MAX) == (10, 1800, 800)


def test_burst_allows_80_requests_then_waits() -> None:
    t = FakeTime()
    b = TokenBuckets(clock=t.clock, sleep=t.sleep)
    for _ in range(80):
        b.take()
    assert t.slept == []
    b.take()
    assert t.slept and t.slept[0] == pytest.approx(300.0)


def test_sustained_rate_is_15_per_5_minutes() -> None:
    t = FakeTime()
    b = TokenBuckets(clock=t.clock, sleep=t.sleep)
    for _ in range(80 + 15 * 4):
        b.take()
    # 80 burst up front, then the standard bucket (1800) still has 1000 after 80; burst refills
    # every 5 min, so the binding limit is whichever empties: spend must never exceed either.
    assert b.standard >= 0 and b.burst >= 0
    assert b.spent == (80 + 60) * REQUEST_COST


def test_standard_refills_150_every_5_minutes() -> None:
    t = FakeTime()
    b = TokenBuckets(clock=t.clock, sleep=t.sleep, standard=0, burst=BURST_MAX)
    t.now += 300
    b.refill()
    assert b.standard == 150
    t.now += 299
    b.refill()
    assert b.standard == 150
    t.now += 1
    b.refill()
    assert b.standard == 300


def test_burst_refills_fully_every_5_minutes() -> None:
    t = FakeTime()
    b = TokenBuckets(clock=t.clock, sleep=t.sleep, standard=STANDARD_MAX, burst=0)
    t.now += 300
    b.refill()
    assert b.burst == BURST_MAX


def test_never_overdraws_either_bucket() -> None:
    t = FakeTime()
    b = TokenBuckets(clock=t.clock, sleep=t.sleep, standard=15, burst=BURST_MAX)
    b.take()
    assert b.standard == 5
    b.take()
    assert t.slept and b.standard >= 0


def test_redact_removes_key_everywhere() -> None:
    url = f"https://data.naturalstattrick.com/game.php?season=20172018&game=21138&key={KEY}"
    assert (
        redact(url, KEY) == "https://data.naturalstattrick.com/game.php?season=20172018&game=21138"
    )
    assert KEY not in redact(f"error for {url}", KEY)


def test_get_stores_payload_without_key(db_conn: Connection) -> None:
    seen: list[httpx.Request] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(req)
        return html(req)

    client = make(db_conn, httpx.MockTransport(handler), FakeTime())
    payload = client.get("game", {"season": "20172018", "game": "21138", "key": "stray"})
    assert len(seen) == 1
    assert seen[0].headers["nst-key"] == KEY  # the key travels in a header, never the URL
    assert "key" not in seen[0].url.params and KEY not in str(seen[0].url)
    rows = db_conn.execute(text("select url, params::text, body from raw.nst_payload")).all()
    assert len(rows) == 1
    assert KEY not in rows[0].url and KEY not in rows[0].params
    assert rows[0].url == "https://data.naturalstattrick.com/game.php?season=20172018&game=21138"
    assert payload.body.startswith("<table>")


def test_errors_never_contain_key(db_conn: Connection) -> None:
    client = make(
        db_conn, httpx.MockTransport(lambda r: httpx.Response(403, text="bad key")), FakeTime()
    )
    with pytest.raises(NstAuthError) as exc:
        client.get("game", {"season": "20172018"})
    assert KEY not in str(exc.value)


def test_429_waits_and_retries(db_conn: Connection) -> None:
    calls = {"n": 0}

    def handler(req: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        return httpx.Response(429) if calls["n"] == 1 else html(req)

    t = FakeTime()
    make(db_conn, httpx.MockTransport(handler), t).get("game", {})
    assert 300.0 in t.slept


def test_missing_key_refuses_to_run(db_conn: Connection) -> None:
    with pytest.raises(NstAuthError):
        NstClient(db_conn, key=None)
