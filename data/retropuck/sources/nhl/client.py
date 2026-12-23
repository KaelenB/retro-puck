"""Throttled NHL API client. Every response is stored in raw.nhl_payload before it is returned."""

import hashlib
import json
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Literal

import httpx
from sqlalchemy import Connection, select
from sqlalchemy.dialects.postgresql import insert

from retropuck.db.tables import nhl_payload

BASE_URLS: dict[str, str] = {
    "web": "https://api-web.nhle.com/v1",
    "stats": "https://api.nhle.com/stats/rest/en",
}
USER_AGENT = "retro-puck/0.1 (personal project)"
RETRY_BACKOFF_S = (5.0, 15.0, 45.0)
RETRYABLE = {429, 500, 502, 503, 504}


class NhlNotFound(Exception):
    """The NHL API returned 404 for a URL."""


# Minimum spacing between nhle.com requests. The unofficial API's community guidance is 0.5-1 s
# for bulk pulls, with backoff on 429; acq.control caps the hourly rate at 3600 to match.
MIN_INTERVAL_S = 1.0


@dataclass(frozen=True, slots=True)
class RawPayload:
    id: int
    url: str
    sha256: str
    body: Any


class NhlClient:
    def __init__(
        self,
        conn: Connection,
        *,
        raw_conn: Connection | None = None,
        transport: httpx.BaseTransport | None = None,
        min_interval_s: float = MIN_INTERVAL_S,
        clock: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        """raw_conn, when given, stores payloads: pass an autocommit connection so they survive
        a rollback of conn and a retry reuses them instead of downloading them again."""
        self._conn = conn
        self._raw_conn = raw_conn or conn
        self._http = httpx.Client(
            transport=transport,
            headers={"User-Agent": USER_AGENT},
            timeout=30.0,
            follow_redirects=True,
        )
        self._min_interval_s = min_interval_s
        self._clock = clock
        self._sleep = sleep
        self._last_request: float | None = None

    def get(
        self,
        endpoint: str,
        path: str,
        params: dict[str, str] | None = None,
        *,
        base: Literal["web", "stats"] = "web",
    ) -> RawPayload:
        url = f"{BASE_URLS[base]}/{path.lstrip('/')}"
        response = self._fetch(url, params or {})
        content = response.content
        body: Any = json.loads(content)
        sha = hashlib.sha256(content).hexdigest()
        full_url = str(response.request.url)
        payload_id = self._store(endpoint, params or {}, full_url, sha, body)
        return RawPayload(id=payload_id, url=full_url, sha256=sha, body=body)

    def get_cached(
        self,
        endpoint: str,
        path: str,
        params: dict[str, str] | None = None,
        *,
        base: Literal["web", "stats"] = "web",
        refetch: bool = False,
    ) -> RawPayload:
        """Newest stored payload for this URL if any (no HTTP), else fetch."""
        if not refetch:
            url = str(httpx.URL(f"{BASE_URLS[base]}/{path.lstrip('/')}", params=params or {}))
            row = self._conn.execute(
                select(nhl_payload.c.id, nhl_payload.c.sha256, nhl_payload.c.body)
                .where(nhl_payload.c.url == url)
                .order_by(nhl_payload.c.fetched_at.desc(), nhl_payload.c.id.desc())
                .limit(1)
            ).first()
            if row is not None:
                return RawPayload(id=row.id, url=url, sha256=row.sha256, body=row.body)
        return self.get(endpoint, path, params, base=base)

    def _throttle(self) -> None:
        if self._last_request is not None:
            wait = self._min_interval_s - (self._clock() - self._last_request)
            if wait > 0:
                self._sleep(wait)
        self._last_request = self._clock()

    def _fetch(self, url: str, params: dict[str, str]) -> httpx.Response:
        attempt = 0
        while True:
            self._throttle()
            response = self._http.get(url, params=params)
            if response.status_code == 404:
                raise NhlNotFound(str(response.request.url))
            if response.status_code in RETRYABLE and attempt < len(RETRY_BACKOFF_S):
                self._sleep(_retry_delay(response, RETRY_BACKOFF_S[attempt]))
                attempt += 1
                continue
            response.raise_for_status()
            return response

    def _store(self, endpoint: str, params: dict[str, str], url: str, sha: str, body: Any) -> int:
        stmt = (
            insert(nhl_payload)
            .values(
                endpoint=endpoint,
                params=params,
                url=url,
                fetched_at=datetime.now(UTC),
                sha256=sha,
                body=body,
            )
            .on_conflict_do_nothing(constraint="uq_nhl_payload_url_sha256")
            .returning(nhl_payload.c.id)
        )
        inserted = self._raw_conn.execute(stmt).scalar_one_or_none()
        if inserted is not None:
            return inserted
        existing = select(nhl_payload.c.id).where(
            nhl_payload.c.url == url, nhl_payload.c.sha256 == sha
        )
        return self._raw_conn.execute(existing).scalar_one()


def _retry_delay(response: httpx.Response, default: float) -> float:
    header = response.headers.get("Retry-After")
    if header is not None and header.isdigit():
        return float(header)
    return default
