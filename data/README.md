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
