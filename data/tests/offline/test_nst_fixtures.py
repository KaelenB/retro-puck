import httpx
import pytest
from sqlalchemy import Connection

from retropuck.fixtures import NST_FIXTURE_DIR, nst_extension, record_nst
from retropuck.sources.nst.client import NstClient
from retropuck.sources.nst.endpoints import NST_ENDPOINTS

KEY = "fedcba9876543210fedcba9876543210"


def test_endpoint_names_unique_and_keyless() -> None:
    names = [e.name for e in NST_ENDPOINTS]
    assert len(names) == len(set(names)) == 10
    assert all("key" not in e.params for e in NST_ENDPOINTS)


@pytest.mark.parametrize(
    ("ct", "ext"),
    [
        ("text/html; charset=UTF-8", "html"),
        ("text/csv", "csv"),
        ("application/json", "json"),
        (None, "txt"),
    ],
)
def test_nst_extension(ct: str | None, ext: str) -> None:
    assert nst_extension(ct) == ext


def test_record_refuses_body_containing_key(
    db_conn: Connection, monkeypatch: pytest.MonkeyPatch, tmp_path: object
) -> None:
    monkeypatch.setattr("retropuck.fixtures.NST_FIXTURE_DIR", NST_FIXTURE_DIR / "_never")
    transport = httpx.MockTransport(lambda r: httpx.Response(200, text=f"echo {KEY}"))
    client = NstClient(db_conn, key=KEY, transport=transport, sleep=lambda s: None)
    with pytest.raises(RuntimeError, match="echoes the API key"):
        record_nst(client, KEY, {NST_ENDPOINTS[0].name})


def test_committed_nst_fixtures_never_contain_a_key_param() -> None:
    for path in NST_FIXTURE_DIR.glob("*"):
        assert "key=" not in path.read_text(errors="ignore"), path.name
