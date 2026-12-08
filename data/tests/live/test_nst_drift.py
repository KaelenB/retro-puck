"""Nightly NST header drift check. Costs 10 tokens per page; skipped without NST_API_KEY."""

import pytest
from sqlalchemy import Connection

from retropuck.mappers.nst import check_columns
from retropuck.settings import nst_api_key
from retropuck.sources.nst.client import NstClient
from retropuck.sources.nst.columns import (
    GOALIE_COLUMNS,
    SKATER_OI_COLUMNS,
    SKATER_STD_COLUMNS,
    TEAM_TABLE_COLUMNS,
)
from retropuck.sources.nst.endpoints import NST_ENDPOINTS
from retropuck.sources.nst.parse import parse_table

# (endpoint name, table id, expected columns). One page per table the importers read.
CHECKS = [
    ("teamtable_20122013_5v4", "teams", TEAM_TABLE_COLUMNS),
    ("playerteams_20232024_5v5_std_skaters", "indreg", SKATER_STD_COLUMNS),
    ("playerteams_20232024_5v5_oi_skaters", "players", SKATER_OI_COLUMNS),
    ("playerteams_20232024_5v5_goalies", "players", GOALIE_COLUMNS),
]


@pytest.mark.live
@pytest.mark.parametrize(("name", "table_id", "expected"), CHECKS, ids=[c[0] for c in CHECKS])
def test_nst_headers_unchanged(
    db_conn: Connection, name: str, table_id: str, expected: tuple[str, ...]
) -> None:
    key = nst_api_key()
    if not key:
        pytest.skip("NST_API_KEY not set")
    endpoint = next(e for e in NST_ENDPOINTS if e.name == name)
    payload = NstClient(db_conn, key=key).get(endpoint.page, endpoint.params)
    check_columns(name, parse_table(payload.body, table_id), expected)
