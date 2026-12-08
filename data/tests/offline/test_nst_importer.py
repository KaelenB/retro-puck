from typing import Any

import httpx
from sqlalchemy import Connection, text

from retropuck.db.tables import team
from retropuck.fixtures import NST_FIXTURE_DIR
from retropuck.importers.nst import import_nst_season, season_range
from retropuck.sources.nst.client import NstClient
from retropuck.sources.nst.parse import parse_table

KEY = "abcdefabcdefabcdefabcdefabcdef12"
HTML = (NST_FIXTURE_DIR / "teamtable_20122013_5v4.html").read_text()
NAMES = sorted(r["team"].text for r in parse_table(HTML, "teams").rows)


class Server:
    def __init__(self, fail_sit: str | None = None) -> None:
        self.calls = 0
        self.fail_sit = fail_sit

    def __call__(self, req: httpx.Request) -> httpx.Response:
        self.calls += 1
        if req.url.params.get("sit") == self.fail_sit:
            return httpx.Response(500)
        return httpx.Response(200, text=HTML, headers={"content-type": "text/html"})


def seed_teams(conn: Connection, skip: str | None = None) -> None:
    conn.execute(
        team.insert(),
        [{"team_id": i + 1, "full_name": n} for i, n in enumerate(NAMES) if n != skip],
    )


def client(conn: Connection, server: Any) -> NstClient:
    return NstClient(conn, key=KEY, transport=httpx.MockTransport(server), sleep=lambda s: None)


def test_season_range() -> None:
    assert season_range(20072008, 20092010) == [20072008, 20082009, 20092010]


def test_import_season_loads_team_tables(db_conn: Connection) -> None:
    seed_teams(db_conn)
    server = Server()
    res = import_nst_season(
        db_conn, client(db_conn, server), 20122013, situations=("5v4", "5v5"), players=False
    )
    assert res.failures == {} and res.pages == 2 and res.rows == 60
    n = db_conn.execute(text("select count(*) from nst.team_season")).scalar_one()
    assert n == 60
    cov = db_conn.execute(
        text("select available from coverage.season_coverage where source = 'nst'")
    ).scalar_one()
    assert cov is True


def test_reimport_spends_no_tokens(db_conn: Connection) -> None:
    seed_teams(db_conn)
    server = Server()
    c = client(db_conn, server)
    import_nst_season(db_conn, c, 20122013, situations=("5v4",), players=False)
    spent, calls = c.buckets.spent, server.calls
    import_nst_season(db_conn, c, 20122013, situations=("5v4",), players=False)
    assert c.buckets.spent == spent and server.calls == calls


def test_failed_page_reported_and_season_continues(db_conn: Connection) -> None:
    seed_teams(db_conn)
    res = import_nst_season(
        db_conn, client(db_conn, Server(fail_sit="pp")), 20122013, situations=("pp", "5v4")
    )
    # Every pp page fails (500); the 5v4 team page loads; 5v4 player pages fail to parse
    # because this server only serves team tables.
    assert [f for f in res.failures if "sit=pp" in f] == [
        f"{k} 20122013 type=2 sit=pp" for k in ("team", "skater_std", "skater_oi", "goalie")
    ]
    assert res.rows == 30 and res.pages == 1
    cov = db_conn.execute(
        text("select feature from coverage.season_coverage where source = 'nst'")
    ).scalars()
    assert list(cov) == []
    assert KEY not in str(res.failures)


def test_unmatched_team_recorded(db_conn: Connection) -> None:
    seed_teams(db_conn, skip="Phoenix Coyotes")
    res = import_nst_season(
        db_conn, client(db_conn, Server()), 20122013, situations=("5v4",), players=False
    )
    assert res.unmatched_teams == {"Phoenix Coyotes"} and res.rows == 29
    names = db_conn.execute(text("select source_name from xref.team_alias_unmatched")).scalars()
    assert list(names) == ["Phoenix Coyotes"]


def test_season_import_includes_player_tables(db_conn: Connection) -> None:
    seed_teams(db_conn)
    players = {
        s: (NST_FIXTURE_DIR / f"playerteams_20232024_5v5_{label}.html").read_text()
        for s, label in (("std", "std_skaters"), ("oi", "oi_skaters"), ("g", "goalies"))
    }

    def server(req: httpx.Request) -> httpx.Response:
        body = HTML if req.url.path == "/teamtable.php" else players[req.url.params["stdoi"]]
        return httpx.Response(200, text=body, headers={"content-type": "text/html"})

    res = import_nst_season(db_conn, client(db_conn, server), 20122013, situations=("5v4",))
    assert res.failures == {} and res.pages == 4 and res.rows == 30 + 924 + 924 + 98
    features = db_conn.execute(
        text("select feature from coverage.season_coverage where source = 'nst' order by 1")
    ).scalars()
    assert list(features) == ["player_tables", "team_tables"]
