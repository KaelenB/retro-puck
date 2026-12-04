# Data Layer Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up `data/`, the Python project that owns the Postgres schema. It needs a throttled NHL client that stores raw payloads, typed NHL models checked against recorded fixtures, mappers that load core game data idempotently, live drift tests, and required PR checks.

**Architecture:** SQLAlchemy Core tables and Alembic own the DDL. Every NHL call goes through one throttled httpx client, which writes `raw.nhl_payload` before anything is parsed. Pydantic models validate the payloads. Pure mappers turn them into rows, which are loaded by COPY into a temp table and then `INSERT ... ON CONFLICT DO UPDATE`. Fixtures are recorded by a GitHub Actions workflow, because GitHub-hosted runners can reach nhle.com and the cloud dev sandbox can't.

**Tech Stack:** Python 3.14, uv, SQLAlchemy 2.1 (Core), Alembic, psycopg 3, pydantic v2, httpx, pytest, ruff, pyright, PostgreSQL 18, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-04-data-layer-design.md`

**Out of scope for this plan (later plans):** NST CSV import (blocked until Kaelen sends sample exports), the generated TS package, the API and web app, deployment to the OptiPlex, and the docs site.

## Global Constraints

- At most 1 request every 2 seconds to nhle.com. Every response is stored in `raw.nhl_payload` before parsing.
- No automated requests to naturalstattrick.com, ever.
- A mapper fails loudly on unexpected shapes and never guesses nulls. Test runs use pydantic `extra="forbid"`; production uses `extra="ignore"`, but unknown keys are logged.
- Every table and column has a comment.
- Every migration has a working downgrade.
- Imports are idempotent: loading the same payload twice gives identical row counts and values.
- Postgres schemas: `raw`, `nhl`, `xref`, `coverage` (`nst` and `mart` come in later plans).
- Lint and format with ruff. Type check with pyright in strict mode for `retropuck/`.

## Review Focus

1. **Shootout games.** Shootout attempts are period 5 events and must not count as regular goals in `skater_game_stats`. Test: `test_shootout_goals_not_in_skater_goals` (Task 6).
2. **Old games without coordinates.** Events with no `xCoord`/`yCoord` load with null x/y and don't fail. Test: `test_event_without_coordinates_loads_null_xy` (Task 5 model plus Task 6 mapper).
3. **Postponed or unfinished games.** Schedule entries whose `gameState` is not `OFF`/`FINAL` are recorded in `nhl.game` but not imported as finals. Test: `test_non_final_game_not_imported_as_final` (Task 7).
4. **Stat corrections.** Re-importing a changed payload for the same game updates rows in place, with no duplicates. Test: `test_reimport_changed_boxscore_updates_rows` (Task 6).
5. **Mid-season trades.** One player appears in game stats for two teams across the season, and both rows survive. Test: `test_player_on_two_teams_keeps_both_rows` (Task 6).

---

### Task 1: Scaffold data/ with Postgres test harness

**Files:**
- Create: `data/pyproject.toml`, `data/retropuck/__init__.py`, `data/retropuck/settings.py`, `data/tests/conftest.py`, `data/tests/offline/test_smoke.py`, `docker-compose.yml`, `.editorconfig`, `lefthook.yml`

**Interfaces:**
- Produces: `retropuck.settings.database_url() -> str`, which reads `DATABASE_URL` and defaults to `postgresql+psycopg://retropuck:retropuck@localhost:5432/retropuck`. The pytest fixture `db_engine` (session-scoped) creates a fresh database `retropuck_test_<random>`, runs `alembic upgrade head`, yields an `Engine`, and drops the database afterward. The pytest fixture `db_conn` is a function-scoped transaction that rolls back.

- [ ] **Step 1:** Write `data/pyproject.toml` with `requires-python = ">=3.14,<3.15"`. Dependencies: sqlalchemy>=2.1, alembic, psycopg[binary]>=3.2, pydantic>=2, httpx. Dev dependencies: pytest, ruff, pyright. Configure ruff `line-length = 100` with rule sets `E,F,I,UP,B,SIM,RUF`, pyright `strict = ["retropuck"]`, and pytest `markers = ["live: hits real NHL endpoints"]` with `addopts = "-m 'not live'"`.
- [ ] **Step 2:** Write `docker-compose.yml` with service `db` using image `postgres:18`, user, password and db all `retropuck`, port 5432, and a healthcheck running `pg_isready`.
- [ ] **Step 3:** Write the failing test `test_db_select_one(db_conn)`, which asserts `db_conn.execute(text("select 1")).scalar() == 1`.
- [ ] **Step 4:** Run `cd data && uv run pytest tests/offline/test_smoke.py -v`. Expected: an error, because the `db_engine` fixture doesn't exist yet.
- [ ] **Step 5:** Implement `conftest.py` and `settings.py`.
- [ ] **Step 6:** Run `docker compose up -d db && cd data && uv run pytest -v`. Expected: 1 passed.
- [ ] **Step 7:** Add `lefthook.yml` (pre-commit: `ruff format` and `ruff check --fix` on staged `data/**/*.py`) and `.editorconfig`. Run `uv run ruff check . && uv run pyright`. Expected: clean.
- [ ] **Step 8:** Commit: `feat(data): scaffold python data project and test db harness`.

### Task 2: Schema v1 (raw, nhl core, xref, coverage) and first migration

**Files:**
- Create: `data/retropuck/db/tables.py`, `data/migrations/env.py`, `data/migrations/versions/0001_core.py`, `data/alembic.ini`, `data/tests/offline/test_schema.py`

**Interfaces:**
- Produces: `retropuck.db.tables.metadata: MetaData` and these Table objects. Primary keys are marked (PK).
  - `raw.nhl_payload`: id bigserial (PK), endpoint text, params jsonb, url text, fetched_at timestamptz, sha256 char(64), body jsonb. Unique (url, sha256).
  - `nhl.season`: season_id int (PK, e.g. 20242025), start_date, end_date, regular_season_games smallint.
  - `nhl.franchise`: franchise_id (PK), full_name.
  - `nhl.team`: team_id (PK), franchise_id FK, full_name.
  - `nhl.team_season`: (team_id, season_id) PK, abbrev char(3), conference, division.
  - `nhl.player`: player_id (PK), first_name, last_name, birth_date, shoots_catches char(1), position char(1), height_cm, weight_kg.
  - `nhl.game`: game_id int (PK), season_id FK, game_type smallint, game_date date (local), start_time_utc timestamptz, venue, home_team_id FK, away_team_id FK, game_state text, home_score, away_score, last_period_type text, special_event text null.
  - `nhl.skater_game_stats`: (game_id, player_id) PK, team_id, toi_seconds int, goals, assists, points, plus_minus, pim, hits, blocks, shots, pp_goals, faceoff_win_pct double null.
  - `nhl.goalie_game_stats`: (game_id, player_id) PK, team_id, toi_seconds, shots_against, saves, goals_against, decision char(1) null, starter bool.
  - `nhl.play_event`: (game_id, event_id) PK, sort_order int, period smallint, period_type text, time_in_period_s int, situation_code char(4), type_desc text, x smallint null, y smallint null, zone char(1) null, event_owner_team_id null, player_1_id null, player_2_id null, player_3_id null, goalie_id null, shot_type text null, details jsonb. **Range-partitioned by game_id**, with one partition per season (game_id 2024000000 to 2025000000 is 2024-25).
  - `nhl.shift`: (game_id, shift_id) PK, player_id, team_id, period, start_s, end_s, duration_s. Partitioned the same way as `nhl.play_event`.
  - `xref.player_alias`: (source, source_name, source_team, season_id) PK, player_id FK null.
  - `xref.team_alias`: (source, source_name) PK, team_id FK.
  - `coverage.season_coverage`: (season_id, source, feature) PK, available bool, note text.
- Produces: `retropuck.db.partitions.ensure_season_partitions(conn, season_id: int) -> None`, which creates the `play_event` and `shift` partitions for a season if they're missing.

- [ ] **Step 1:** Write failing tests.
  - `test_upgrade_creates_schemas`: the schemas `raw`, `nhl`, `xref` and `coverage` exist.
  - `test_every_column_has_comment`: query `pg_description` for all columns in those schemas. Every column has a non-empty comment.
  - `test_downgrade_upgrade_roundtrip`: run `alembic downgrade base` then `alembic upgrade head` with no error.
  - `test_ensure_season_partitions_idempotent`: calling it twice for 20242025 leaves one `play_event_20242025` partition.
- [ ] **Step 2:** Run `uv run pytest tests/offline/test_schema.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement the tables, `0001_core.py` (hand-written, since autogenerate doesn't handle partitioning), and `partitions.py`.
- [ ] **Step 4:** Run the tests. Expected: all pass.
- [ ] **Step 5:** Commit: `feat(data): core schema v1 with partitioned events`.

### Task 3: Throttled NHL client with raw payload store

**Files:**
- Create: `data/retropuck/sources/nhl/client.py`, `data/tests/offline/test_client.py`

**Interfaces:**
- Produces:
  - `NhlClient(conn: Connection, *, transport: httpx.BaseTransport | None = None, min_interval_s: float = 2.0, clock: Callable[[], float] = time.monotonic, sleep: Callable[[float], None] = time.sleep)`.
  - `NhlClient.get(endpoint: str, path: str, params: dict[str, str] | None = None, *, base: Literal["web", "stats"] = "web") -> RawPayload`.
  - `RawPayload(id: int, url: str, sha256: str, body: Any)`.
  - Base URLs: web is `https://api-web.nhle.com/v1`, stats is `https://api.nhle.com/stats/rest/en`.
  - Retry 429 and 5xx up to 3 times with backoff of 5, 15 and 45 seconds, honoring `Retry-After`. A 404 raises `NhlNotFound`.

- [ ] **Step 1:** Write failing tests, using `httpx.MockTransport` and a fake clock and sleep.
  - `test_get_stores_raw_payload_before_returning`: a row exists with the right sha256.
  - `test_min_interval_enforced`: two calls 0.5 s apart make sleep get called with 1.5.
  - `test_same_body_twice_not_duplicated`: the unique key (url, sha256) means one row.
  - `test_retry_after_honored_on_429`.
  - `test_404_raises_not_found`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Set a `User-Agent` of `retro-puck/0.1 (personal project)`, with no contact details.
- [ ] **Step 4:** Run. Expected: all pass.
- [ ] **Step 5:** Commit: `feat(data): throttled NHL client storing raw payloads`.

### Task 4: Endpoint catalog and fixture-recording workflow

**Files:**
- Create: `data/retropuck/sources/nhl/endpoints.py`, `data/retropuck/fixtures.py`, `.github/workflows/record-fixtures.yml`, `data/tests/fixtures/nhl/` (populated by the workflow)

**Interfaces:**
- Produces: `ENDPOINTS: list[Endpoint]`, where `Endpoint(name: str, base: Literal["web","stats"], path: str, params: dict[str,str])`. The `name` is the fixture filename stem, and the list defines which fixtures exist. Initial list:
  - `schedule_tor_20242025`: `club-schedule-season/TOR/20242025`
  - `boxscore_regular`: `gamecenter/2024020001/boxscore`
  - `pbp_regular`: `gamecenter/2024020001/play-by-play`
  - A shootout game's boxscore and play-by-play. The builder picks one from the 2024-25 schedule where `gameOutcome.lastPeriodType == "SO"` and records the id here.
  - A playoff game's boxscore and play-by-play (`2024030111`).
  - An old game's play-by-play from 2008-09, to check events without coordinates.
  - `roster_tor_20242025`: `roster/TOR/20242025`
  - `standings_20250417`: `standings/2025-04-17`
  - `player_landing_8478402`: `player/8478402/landing`
  - `shifts_2024020001` (stats base): `shiftcharts` with `cayenneExp=gameId=2024020001`
  - `team_summary_20242025` (stats base): `team/summary` with `cayenneExp=seasonId=20242025`
- Produces: the CLI `python -m retropuck.fixtures record [--only NAME]`, which writes `tests/fixtures/nhl/<name>.json` (pretty-printed, sorted keys) using `NhlClient` with an in-memory SQLite stand-in for raw storage. Only the recorder uses that stand-in.

- [ ] **Step 1:** Write the failing test `test_fixture_path_for_endpoint`, asserting that `fixture_path(Endpoint("x","web","a/b",{}))` ends with `tests/fixtures/nhl/x.json`.
- [ ] **Step 2:** Implement `endpoints.py` and `fixtures.py`. Run the test. Expected: PASS.
- [ ] **Step 3:** Write `record-fixtures.yml`. It runs on `workflow_dispatch` with input `branch`, on ubuntu-latest, with `permissions: contents: write`. Steps: set up uv, run `uv run python -m retropuck.fixtures record`, then commit `data/tests/fixtures/nhl` to the input branch if it changed.
- [ ] **Step 4:** Push the branch and trigger the workflow with `gh api -X POST repos/KaelenB/retro-puck/actions/workflows/record-fixtures.yml/dispatches -f ref=<branch> -f inputs[branch]=<branch>`. Pull afterward. Expected: 13 or more JSON fixtures exist.
- [ ] **Step 5:** Commit: `feat(data): endpoint catalog and fixture recorder`. The fixtures are committed by the workflow.

### Task 5: NHL pydantic models

**Files:**
- Create: `data/retropuck/sources/nhl/models/{base,schedule,boxscore,pbp,roster,standings,player,shifts,stats_team}.py`, `data/tests/offline/test_models.py`

**Interfaces:**
- Produces: `NhlModel(BaseModel)`, whose `model_config` takes `extra` from `retropuck.settings.strict_models()`. That returns True when `RETROPUCK_STRICT=1`, which `conftest.py` sets.
- Top-level models: `ClubSchedule`, `Boxscore`, `PlayByPlay`, `Roster`, `Standings`, `PlayerLanding`, `ShiftCharts`, `TeamSummaryPage`.
- Produces: `MODEL_FOR: dict[str, type[NhlModel]]`, which maps each endpoint name prefix (`schedule`, `boxscore`, `pbp`, `roster`, `standings`, `player_landing`, `shifts`, `team_summary`) to its model.
- Localized names (`{"default": "..."}`) parse into a `Localized` model whose `default: str` is required.

- [ ] **Step 1:** Write the failing parametrized test `test_fixture_parses_strict[name]` over every file in `fixtures/nhl/`, asserting that `MODEL_FOR[prefix].model_validate_json(path.read_text())` succeeds.
- [ ] **Step 2:** Write the failing test `test_event_without_coordinates_loads_null_xy`, which parses the 2008-09 play-by-play fixture and asserts that at least one event has `details.x_coord is None`.
- [ ] **Step 3:** Run. Expected: FAIL.
- [ ] **Step 4:** Implement the models. Derive the fields from the fixtures, use the `Field(alias=...)` camelCase aliases, and type optional fields as `X | None` only where a fixture shows them missing.
- [ ] **Step 5:** Run. Expected: all pass with strict on.
- [ ] **Step 6:** Commit: `feat(data): NHL pydantic models validated against fixtures`.

### Task 6: Mappers and idempotent loader

**Files:**
- Create: `data/retropuck/mappers/nhl.py`, `data/retropuck/db/load.py`, `data/tests/offline/test_mappers.py`, `data/tests/offline/test_load.py`

**Interfaces:**
- Consumes: the models from Task 5 and the tables from Task 2.
- Produces: pure functions that return `list[dict[str, object]]` keyed by column name:
  - `map_game(box: Boxscore) -> dict`
  - `map_skater_stats(box: Boxscore) -> list[dict]`
  - `map_goalie_stats(box: Boxscore) -> list[dict]`
  - `map_events(pbp: PlayByPlay) -> list[dict]`
  - `map_shifts(s: ShiftCharts) -> list[dict]`
  - `map_players_from_roster(r: Roster) -> list[dict]`
- Produces: `upsert(conn: Connection, table: Table, rows: Sequence[Mapping[str, object]]) -> int`. It COPYs into a temp table shaped like the target, then runs `INSERT ... ON CONFLICT (pk) DO UPDATE SET` all non-PK columns, and returns the number of rows affected.

- [ ] **Step 1:** Write failing tests.
  - `test_map_skater_stats_regular_game`: for `boxscore_regular`, there's one row per skater in both teams' `playerByGameStats`, and `toi_seconds` is parsed from `"MM:SS"`.
  - `test_shootout_goals_not_in_skater_goals`: in the shootout fixture, the sum of goals across skater rows equals the final score minus 1 for the winner.
  - `test_events_sorted_and_keyed`: `(game_id, event_id)` is unique and `sort_order` is increasing.
  - `test_load_twice_same_counts`: upserting the regular game twice gives identical counts in game, skater, goalie and event tables.
  - `test_reimport_changed_boxscore_updates_rows`: change one skater's goals in a copy of the payload and re-upsert. The row is updated and the count is unchanged.
  - `test_player_on_two_teams_keeps_both_rows`: synthetic boxscores for two games with the same player_id on different team_ids give two rows.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Call `ensure_season_partitions` before loading events and shifts.
- [ ] **Step 4:** Run. Expected: all pass.
- [ ] **Step 5:** Commit: `feat(data): NHL mappers and idempotent COPY upsert`.

### Task 7: Import CLI (game and season), resumable from raw

**Files:**
- Create: `data/retropuck/cli.py`, `data/retropuck/importers/nhl.py`, `data/tests/offline/test_importer.py`
- Modify: `data/pyproject.toml` (add the `[project.scripts] retropuck = "retropuck.cli:main"` entry)

**Interfaces:**
- Consumes: `NhlClient`, the models, the mappers and `upsert`.
- Produces:
  - `import_game(conn, client, game_id: int, *, refetch: bool = False) -> GameImportResult`. It reuses the newest `raw.nhl_payload` for the game's URLs unless `refetch` is set.
  - `import_season(conn, client, season_id: int, game_types: set[int] = {2, 3}) -> SeasonImportResult`. It walks each team's `club-schedule-season`, dedupes game ids, upserts every game row, and calls `import_game` only for games in `OFF` or `FINAL` state.
- CLI: `retropuck import nhl game <id> [--refetch]` and `retropuck import nhl season <id>`.

- [ ] **Step 1:** Write failing tests, using a MockTransport that serves the fixtures.
  - `test_import_game_from_fixtures`: the row counts match the Task 6 expectations.
  - `test_import_game_reuses_raw_without_http`: a second call with a transport that raises on any request still succeeds.
  - `test_non_final_game_not_imported_as_final`: a schedule fixture with one entry edited to `gameState: "PPD"` creates a game row with `game_state = 'PPD'` and makes no boxscore request.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: all pass.
- [ ] **Step 5:** Commit: `feat(data): import CLI for NHL games and seasons`.

### Task 8: Live drift tests and nightly workflow

**Files:**
- Create: `data/tests/live/test_drift.py`, `.github/workflows/nightly-drift.yml`

**Interfaces:**
- Consumes: `ENDPOINTS`, `MODEL_FOR` and `NhlClient`.
- Produces: `test_live_endpoint_matches_model[name]`, marked `live`. It fetches each endpoint with throttling, validates it strictly, and on failure reports the added, missing and retyped keys relative to the fixture.

- [ ] **Step 1:** Write the test, plus the helper `diff_keys(fixture: Any, live: Any) -> list[str]` with its own offline unit test `test_diff_keys_reports_added_and_missing`.
- [ ] **Step 2:** Run `uv run pytest tests/offline -k diff_keys`. Expected: PASS.
- [ ] **Step 3:** Write `nightly-drift.yml`. It runs on cron `0 10 * * *` (UTC) and `workflow_dispatch`, on ubuntu-latest, and runs `uv run pytest -m live`. On failure, it opens or updates an issue labeled `api-drift` with the report.
- [ ] **Step 4:** Trigger it once with workflow_dispatch. Expected: green, or a drift issue that's then fixed in Task 5's models.
- [ ] **Step 5:** Commit: `test(data): live drift tests and nightly workflow`.

### Task 9: Required PR checks and branch protection

**Files:**
- Create: `.github/workflows/ci.yml`

**Interfaces:**
- Produces these check names, which branch protection requires: `lint`, `typecheck` and `test-data`. Later plans add `test-api-web`, `types-fresh`, `build` and `docs`.

- [ ] **Step 1:** Write `ci.yml`. It runs on `pull_request` to master and `push` to master, with three jobs.
  - `lint`: `ruff check` and `ruff format --check`.
  - `typecheck`: `pyright`.
  - `test-data`: pytest with a `postgres:18` service container and `DATABASE_URL` set.
- [ ] **Step 2:** Push and open the PR. Expected: all three checks green.
- [ ] **Step 3:** Apply branch protection to master with `gh api -X PUT repos/KaelenB/retro-puck/branches/master/protection`. Settings: required checks `lint`, `typecheck` and `test-data`, strict mode on, `enforce_admins` true, `required_linear_history` true, `allow_force_pushes` false, `allow_deletions` false, and `required_pull_request_reviews` null. If the token lacks admin rights, ask Kaelen to apply the same settings and give them the exact settings.
- [ ] **Step 4:** Commit: `ci: required PR checks for data layer`.
