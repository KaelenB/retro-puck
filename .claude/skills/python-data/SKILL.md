---
name: python-data
description: Use when writing or reviewing Python in data/ (schema, Alembic migrations, NHL/NST models, importers, pytest). Points to current docs and the project's Python conventions.
---

# Python data layer (data/)

Versions move fast. Before pinning or using a feature you are unsure of, check the
official docs or changelog linked below rather than relying on memory. Facts here
were checked on 2026-12-04.

## Baseline (as of 2026-12-04)

- Python **3.14** is the pinned runtime. 3.15 (Oct 2026) is out; move up once polars,
  psycopg and pydantic ship wheels for it (check PyPI "Files").
- Project and env management: **uv** (`uv sync`, `uv run`, `uv add`). Never call pip directly.
- SQLAlchemy **2.1** (Core, not ORM, for tables), Alembic for migrations, psycopg 3.
- pydantic v2 for source models; polars for CSV/bulk work; httpx for HTTP.
- Lint/format: ruff (`ruff check`, `ruff format`). Types: pyright in strict mode for `retropuck/`.
- Tests: pytest. `-m live` marks tests that hit the real NHL API (skipped by default).

## Conventions

- Fully typed code; no `Any` leaking out of `sources/`. Prefer `@dataclass(frozen=True, slots=True)`
  or pydantic models over dicts.
- Source models use `model_config = ConfigDict(extra="forbid")` in tests so API drift fails loudly.
- Mappers are pure functions (model in, rows out); all I/O lives in `sources/` and `cli.py`.
- Bulk loads use Postgres COPY (psycopg `cursor.copy`), never row-by-row INSERT.
- Every HTTP call goes through the shared throttled client (≥1 s between nhle.com requests, backoff on 429)
  and stores the raw payload in `raw.nhl_payload` first.
- NST: only the official keyed API (`https://data.naturalstattrick.com/<page>.php?...&key=`), only
  through `retropuck.sources.nst.client.NstClient`. Its token bucket mirrors NST's budget:
  10 tokens per request, standard tokens max 1800 (+150 every 5 min), burst tokens max 800
  (fully refilled every 5 min). Never bypass it, never scrape www.naturalstattrick.com.
- The NST key comes from `NST_API_KEY` only. Redact it from every stored URL, log line,
  exception message, fixture and issue. Tests assert this.
- Each column has a `comment=`; the docs site renders the schema reference from them.
- Migrations: autogenerate, then read and hand-fix. Every migration needs a working downgrade.

## Up-to-date references

- Python what's new: https://docs.python.org/3/whatsnew/index.html
- uv: https://docs.astral.sh/uv/
- ruff rules and settings: https://docs.astral.sh/ruff/
- SQLAlchemy 2.1 docs and migration notes: https://docs.sqlalchemy.org/en/21/changelog/migration_21.html
- Alembic: https://alembic.sqlalchemy.org/en/latest/
- psycopg 3 (COPY): https://www.psycopg.org/psycopg3/docs/basic/copy.html
- pydantic v2: https://docs.pydantic.dev/latest/
- polars: https://docs.pola.rs/
- pytest: https://docs.pytest.org/en/stable/
- pyright config: https://microsoft.github.io/pyright/#/configuration
- NHL API endpoint map (community): https://github.com/Zmalski/NHL-API-Reference
- NST data API: pages `game.php`, `teamtable.php`, `playerreport.php`, `games.php`,
  `playerteams.php` on https://data.naturalstattrick.com (same query params as the website).
