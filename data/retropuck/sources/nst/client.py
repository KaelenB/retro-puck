"""Natural Stat Trick data API client (https://data.naturalstattrick.com).

Budget (from NST): each page request costs 10 tokens. Standard tokens: max 1800, +150 every
5 minutes. Burst tokens: max 800, refilled completely every 5 minutes. NST hasn't said how the
pools interact, so every request is charged to both, which can never overdraw either.

The key is a secret. It is sent only in the request and is stripped from every stored URL,
parameter set, and exception message. httpx request logging is silenced for the same reason.
"""

import hashlib
import logging
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import httpx
from sqlalchemy import Connection, select
from sqlalchemy.dialects.postgresql import insert

from retropuck.db.tables import nst_payload

BASE_URL = "https://data.naturalstattrick.com"
USER_AGENT = "retro-puck/0.1 (personal project)"
KEY_HEADER = "nst-key"
REQUEST_COST = 10
STANDARD_MAX = 1800
STANDARD_REFILL = 150
BURST_MAX = 800
REFILL_INTERVAL_S = 300.0
MAX_RETRIES = 3

logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)


class NstError(Exception):
    """An NST request failed. Messages never contain the key."""


class NstAuthError(NstError):
    """Missing, pending or rejected API key."""


def redact(text: str, key: str | None) -> str:
    """Remove the key parameter from URLs and any other occurrence of the key."""
    if not key:
        return text
    out: list[str] = []
    for token in text.split(" "):
        if "key=" in token and "://" in token:
            parts = urlsplit(token)
            query = [
                (k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True) if k != "key"
            ]
            token = urlunsplit(parts._replace(query=urlencode(query)))
        out.append(token)
    return " ".join(out).replace(key, "[redacted]")


class TokenBuckets:
    def __init__(
        self,
        *,
        clock: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], None] = time.sleep,
        standard: int = STANDARD_MAX,
        burst: int = BURST_MAX,
    ) -> None:
        self._clock = clock
        self._sleep = sleep
        self.standard = standard
        self.burst = burst
        self.spent = 0
        self._period_start = clock()

    def refill(self) -> None:
        periods = int((self._clock() - self._period_start) // REFILL_INTERVAL_S)
        if periods > 0:
            self.standard = min(STANDARD_MAX, self.standard + STANDARD_REFILL * periods)
            self.burst = BURST_MAX
            self._period_start += periods * REFILL_INTERVAL_S

    def wait_for_next_refill(self) -> None:
        self._sleep(max(0.0, self._period_start + REFILL_INTERVAL_S - self._clock()))
        self.refill()

    def take(self, cost: int = REQUEST_COST) -> None:
        self.refill()
        while self.standard < cost or self.burst < cost:
            self.wait_for_next_refill()
        self.standard -= cost
        self.burst -= cost
        self.spent += cost


@dataclass(frozen=True, slots=True)
class NstPayload:
    id: int
    url: str
    sha256: str
    content_type: str | None
    body: str


class NstClient:
    def __init__(
        self,
        conn: Connection,
        *,
        raw_conn: Connection | None = None,
        key: str | None,
        transport: httpx.BaseTransport | None = None,
        clock: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], None] = time.sleep,
        buckets: TokenBuckets | None = None,
    ) -> None:
        """raw_conn, when given, stores payloads: pass an autocommit connection so they survive
        a rollback of conn and a retry reuses them instead of downloading them again."""
        if not key:
            raise NstAuthError("NST_API_KEY is not set")
        self._conn = conn
        self._raw_conn = raw_conn or conn
        self._key = key
        self._sleep = sleep
        self._buckets = buckets or TokenBuckets(clock=clock, sleep=sleep)
        self._http = httpx.Client(
            transport=transport,
            # NST accepts the key as a key= param or an nst-key header. The header keeps it
            # out of URLs, so it can't leak through request URLs in errors or proxy logs.
            headers={"User-Agent": USER_AGENT, KEY_HEADER: key},
            timeout=60.0,
            follow_redirects=True,
        )

    @property
    def buckets(self) -> TokenBuckets:
        return self._buckets

    def get(self, page: str, params: dict[str, str]) -> NstPayload:
        clean = {k: v for k, v in params.items() if k != "key"}
        public_url = str(httpx.URL(f"{BASE_URL}/{page}.php", params=clean))
        response = self._fetch(page, clean)
        content = response.content
        sha = hashlib.sha256(content).hexdigest()
        content_type = response.headers.get("content-type")
        body = response.text
        payload_id = self._store(page, clean, public_url, sha, content_type, body)
        return NstPayload(payload_id, public_url, sha, content_type, body)

    def get_cached(self, page: str, params: dict[str, str], *, refetch: bool = False) -> NstPayload:
        """Newest stored payload for this keyless URL, spending no tokens; else fetch."""
        clean = {k: v for k, v in params.items() if k != "key"}
        if not refetch:
            public_url = str(httpx.URL(f"{BASE_URL}/{page}.php", params=clean))
            row = self._conn.execute(
                select(
                    nst_payload.c.id,
                    nst_payload.c.sha256,
                    nst_payload.c.content_type,
                    nst_payload.c.body,
                )
                .where(nst_payload.c.url == public_url)
                .order_by(nst_payload.c.fetched_at.desc(), nst_payload.c.id.desc())
                .limit(1)
            ).first()
            if row is not None:
                return NstPayload(row.id, public_url, row.sha256, row.content_type, row.body)
        return self.get(page, clean)

    def _fetch(self, page: str, params: dict[str, str]) -> httpx.Response:
        url = f"{BASE_URL}/{page}.php"
        for attempt in range(MAX_RETRIES + 1):
            self._buckets.take()
            try:
                response = self._http.get(url, params=params)
            except httpx.HTTPError as exc:
                raise NstError(redact(f"{type(exc).__name__}: {exc}", self._key)) from None
            if response.status_code in (401, 403):
                raise NstAuthError(
                    redact(f"{response.status_code} for {response.request.url}", self._key)
                )
            if response.status_code == 429 and attempt < MAX_RETRIES:
                self._buckets.wait_for_next_refill()
                continue
            if response.status_code >= 400:
                raise NstError(
                    redact(f"{response.status_code} for {response.request.url}", self._key)
                )
            return response
        raise NstError(f"{page}: still rate limited after {MAX_RETRIES} retries")

    def _store(
        self,
        page: str,
        params: dict[str, str],
        url: str,
        sha: str,
        content_type: str | None,
        body: str,
    ) -> int:
        stmt = (
            insert(nst_payload)
            .values(
                page=page,
                params=params,
                url=url,
                fetched_at=datetime.now(UTC),
                sha256=sha,
                content_type=content_type,
                body=body,
            )
            .on_conflict_do_nothing(constraint="uq_nst_payload_url_sha256")
            .returning(nst_payload.c.id)
        )
        inserted = self._raw_conn.execute(stmt).scalar_one_or_none()
        if inserted is not None:
            return inserted
        existing = select(nst_payload.c.id).where(
            nst_payload.c.url == url, nst_payload.c.sha256 == sha
        )
        return self._raw_conn.execute(existing).scalar_one()
