# data/

Python data layer for retro-puck. It owns the Postgres schema (Alembic) and the NHL and NST importers.

```bash
docker compose up -d db        # from the repo root: Postgres 18 on :5432
cd data
uv sync
uv run pytest                  # offline tests (creates and drops a temp database)
uv run ruff check . && uv run ruff format --check . && uv run pyright
```

`DATABASE_URL` overrides the default `postgresql+psycopg://retropuck:retropuck@localhost:5432/retropuck`.

## Importing

```bash
uv run retropuck import nhl game 2024020001
uv run retropuck import nhl season 20242025            # ~3 requests per game, 2 s apart
NST_API_KEY=... uv run retropuck import nst season 20232024
NST_API_KEY=... uv run retropuck import nst backfill --from 20072008 --to 20252026
```

Re-runs reuse stored raw payloads (`raw.nhl_payload`, `raw.nst_payload`), so they make no requests
and spend no NST tokens. Unresolved NST team names land in `xref.team_alias_unmatched`; fix them
by adding rows to `xref.team_alias`.
