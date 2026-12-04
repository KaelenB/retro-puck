"""Live drift tests: fetch each catalog endpoint and validate it strictly.

Run with `uv run pytest -m live` where nhle.com is reachable (nightly workflow).
Payloads are stored in raw.nhl_payload of the throwaway test database."""

import json

import pytest
from pydantic import ValidationError
from sqlalchemy import Connection

from retropuck.drift import diff_keys
from retropuck.fixtures import fixture_path
from retropuck.sources.nhl.client import NhlClient
from retropuck.sources.nhl.endpoints import ENDPOINTS, Endpoint
from retropuck.sources.nhl.models import model_for_fixture


@pytest.mark.live
@pytest.mark.parametrize("endpoint", ENDPOINTS, ids=lambda e: e.name)
def test_live_endpoint_matches_model(db_conn: Connection, endpoint: Endpoint) -> None:
    client = NhlClient(db_conn)
    live = client.get(endpoint.name, endpoint.path, endpoint.params, base=endpoint.base).body
    recorded = json.loads(fixture_path(endpoint).read_text())
    drift = diff_keys(recorded, live)
    try:
        model_for_fixture(endpoint.name).model_validate(live)
    except ValidationError as exc:
        report = "\n".join(drift) or "(no key changes; value-level failure)"
        pytest.fail(f"{endpoint.name} no longer matches its model.\n{report}\n\n{exc}")
