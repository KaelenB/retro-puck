---
name: postgres-schema
description: Use when designing tables, indexes, migrations, materialized views or queries for the retro-puck Postgres database, or when a query is slow.
---

# Postgres schema and performance

Facts checked on 2026-12-04. Check the release notes before relying on a new feature.

## Baseline

- PostgreSQL **18** (current major; use the latest minor image, e.g. `postgres:18`).
- Schemas: `raw` (payloads as received), `nhl`, `nst`, `xref`, `coverage`, `mart`
  (materialized views the API reads).
- The Python data layer owns DDL through Alembic. Never change the schema by hand or from TypeScript.

## Rules

- Natural keys from the source (NHL game id, player id, team id) are primary keys; NST rows
  use composite keys (season, entity, situation, stat_type, rate, adjustment).
- Use `smallint`/`integer` deliberately, `numeric` only for exact values, `double precision`
  for rates/xG. Times as `interval` or integer seconds, never strings.
- Every foreign key gets an index. Add indexes from real `EXPLAIN (ANALYZE, BUFFERS)` output.
- Large event tables (`play_event`, `shift`) are range-partitioned by season.
- The API reads only from `mart.*` materialized views, refreshed `CONCURRENTLY` after imports
  (which requires a unique index on each view).
- Imports are idempotent: COPY into a temp table, then `INSERT ... ON CONFLICT DO UPDATE`.
- Comment every table and column (`COMMENT ON`); docs are generated from these.

## Up-to-date references

- Release notes: https://www.postgresql.org/docs/release/
- Current docs: https://www.postgresql.org/docs/current/
- Partitioning: https://www.postgresql.org/docs/current/ddl-partitioning.html
- Materialized views: https://www.postgresql.org/docs/current/rules-materializedviews.html
- EXPLAIN: https://www.postgresql.org/docs/current/using-explain.html
- COPY: https://www.postgresql.org/docs/current/sql-copy.html
