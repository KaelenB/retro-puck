# Data Acquisition Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A ledger of every expected data unit, a budget-aware runner that fetches recent data first and backfills with the remaining budget, NST CSV ingest that fills gaps for free, and a Coverage page showing missing, processed and % complete.

**Architecture:** Python owns the ledger (`acq` schema), the planner (a pure function), the runner and the ingest command, reusing the existing NHL and NST clients, mappers and upserts. A new `api/` workspace serves `/coverage` from a view over the ledger, and the web app renders it.

**Tech Stack:** Python 3.14 (SQLAlchemy Core, Alembic, pydantic, polars for CSV), Hono 4.13 with `@hono/node-server`, Kysely 0.29 + pg, zod, React 19 + Vite 8, Vitest 5.

**Spec:** `docs/superpowers/specs/2026-12-04-acquisition-design.md` (extends `2026-12-04-data-layer-design.md`)

## Global Constraints

- NST only through `retropuck.sources.nst.client` and its `TokenBuckets` (10 tokens per request; standard 1800, +150 per 5 min; burst 800, full refill per 5 min). Never `www.naturalstattrick.com`.
- The NST key never appears in the repo, logs, ledger rows (`last_error` goes through `redact`), raw payloads or issues.
- nhle.com calls keep the 2-second minimum spacing; the runner adds an hourly cap, default 600.
- Ledger statuses are exactly `missing`, `done`, `failed`, `unavailable`. `fulfilled_by` is `api` or `file`.
- % complete = done ÷ (expected − unavailable), shown as 0 when the denominator is 0.
- Hot window: games final in the last 2 days; current-season NST rows older than 24 hours.
- A failed unit retries with backoff (5 min × 3^attempts) and becomes `failed` after 5 attempts.
- Ingest never guesses season, situation or table type. Unknown files are skipped with a reason.
- Every column has a `comment=`. Every migration has a working downgrade. Run `make types` after the migration and commit the output.
- All PR checks stay required: lint, typecheck, test-data, test-api-web, types-fresh, build.

## Review Focus

1. **NST key pending (401).** The runner must park NST work, keep NHL work going, and not burn attempts. Task 4 tests that a 401 leaves NST rows `missing` with attempts unchanged.
2. **Restart mid-cycle.** A crash between fetch and status update must not refetch: raw payloads are cached, so re-running re-uses them. Task 4 tests that a second `--once` run makes zero NST requests for units already fetched.
3. **Hot items starved by backfill.** Task 3 tests that with budget for one request, a priority 0 item wins over any backfill item.
4. **The same CSV ingested twice, or one CSV ingested with the wrong flags.** Task 6 tests the sha256 no-op, and that a file whose rows don't match the season's teams is rejected rather than loaded.
5. **Season with every unit unavailable.** Task 1 tests the coverage view returns 0%, not a division error, and Task 8 renders it as "n/a".

---

### Task 1: `acq` schema, ledger and coverage view

**Files:**
- Create: `data/migrations/versions/0004_acquisition.py`, `data/tests/offline/test_acq_schema.py`
- Modify: `data/retropuck/db/tables.py`, `packages/db-types/**` (via `make types`)

**Interfaces:**
- Produces: tables `acq.work_item` (`id` bigint PK; `source` text; `dataset` text; `season_id` int; `key` text; `priority` smallint; `status` text with CHECK in the four statuses; `cost` int; `attempts` int default 0; `next_attempt_at` timestamptz null; `last_error` text null; `fulfilled_by` text null CHECK in (`api`,`file`); `note` text null; `updated_at` timestamptz; UNIQUE (`source`,`dataset`,`key`)), and `raw.nst_file` (`id`, `sha256` unique, `filename`, `kind`, `params` jsonb, `body` text, `ingested_at`). Index on (`status`, `priority`, `season_id` desc).
- Produces: view `acq.coverage` with columns `source, dataset, season_id, expected, done, failed, unavailable, missing, pct numeric(5,2)`.

- [ ] **Step 1: Failing tests:** `test_coverage_counts` (insert 4 rows for one season: 2 done, 1 failed, 1 unavailable → expected 4, pct 66.67); `test_coverage_all_unavailable` (pct 0); `test_status_check_rejects_unknown` (inserting `status='queued'` raises IntegrityError).
- [ ] **Step 2:** `uv run pytest tests/offline/test_acq_schema.py -q` → FAIL.
- [ ] **Step 3:** Tables in `tables.py`, migration 0004 (view as `CREATE VIEW` SQL in the migration, dropped in downgrade).
- [ ] **Step 4:** Tests pass; `uv run alembic downgrade -1 && uv run alembic upgrade head` succeeds; `make types`.
- [ ] **Step 5: Commit** `feat(data): acquisition ledger and coverage view`

### Task 2: `retropuck ledger sync`

**Files:**
- Create: `data/retropuck/acq/__init__.py`, `data/retropuck/acq/ledger.py`, `data/tests/offline/test_ledger.py`
- Modify: `data/retropuck/sources/nhl/endpoints.py` (add `season_list` → `season`, and `schedule_date` → `schedule/{date}`), `data/retropuck/cli.py`

**Interfaces:**
- Consumes: `discover_season_games`, `NhlClient.get_cached`, `season_range`, `DEFAULT_SITUATIONS`, `teamtable_params`.
- Produces: `@dataclass(frozen=True) WorkKey(source: str, dataset: str, season_id: int, key: str)`; `nhl_game_items(season_id: int, games: Iterable[int]) -> list[WorkItemRow]`; `nst_season_items(season_id: int) -> list[WorkItemRow]` (game types 2 and 3 × situations; key `"{game_type}|{situation}"`; `unavailable` with a note before 20072008); `sync_ledger(conn, nhl: NhlClient, seasons: Sequence[int]) -> SyncResult` (inserts missing rows only, never resets status). Costs: NHL game 3 calls, NST page 10 tokens. Datasets: `nhl.game`, `nst.teamtable`.
- Already-loaded games (present in `nhl.game` with `game_state` final) are inserted as `done` with `fulfilled_by='api'`, so existing imports count.

- [ ] **Step 1: Failing tests:** `test_nst_items_before_2007_unavailable`; `test_nst_items_count` (2 × 7 = 14 per season); `test_sync_is_idempotent` (run twice with the schedule fixture via a fake transport, row count unchanged, a `done` row stays `done`); `test_sync_marks_loaded_games_done`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement plus `retropuck ledger sync [--from S] [--to S]` (default: every season in the NHL season list). **Step 4:** Tests, ruff, pyright pass. Push the endpoint catalog change so `record-fixtures` records `season_list` and `schedule_date` fixtures; add model tests once they land.
- [ ] **Step 5: Commit** `feat(data): ledger sync for NHL games and NST season tables`

### Task 3: Planner

**Files:**
- Create: `data/retropuck/acq/planner.py`, `data/tests/offline/test_planner.py`

**Interfaces:**
- Produces: `plan_cycle(candidates: Sequence[WorkItemRow], *, nst_tokens: int, nhl_calls: int, now: datetime, nst_on_hold: bool) -> list[WorkItemRow]`. Pure. Orders by (`priority`, `season_id` desc, `id`), skips rows whose `next_attempt_at` is in the future, spends `cost` from the matching budget, and stops taking a source once its budget can't cover the next item. `nst_on_hold` drops NST rows.
- Produces: `eta(conn) -> timedelta` from remaining missing cost: NST tokens ÷ 150 per 5 min + NHL calls ÷ hourly cap.

- [ ] **Step 1: Failing tests:** `test_hot_beats_backfill_with_one_request_budget`; `test_newest_season_first`; `test_respects_nst_budget` (35 tokens → 3 NST items); `test_nhl_and_nst_budgets_independent`; `test_skips_backoff`; `test_on_hold_drops_nst`.
- [ ] **Step 2–4:** FAIL, implement, PASS.
- [ ] **Step 5: Commit** `feat(data): acquisition planner`

### Task 4: Runner

**Files:**
- Create: `data/retropuck/acq/runner.py`, `data/tests/offline/test_runner.py`
- Modify: `data/retropuck/cli.py`

**Interfaces:**
- Consumes: Tasks 2–3, `import_game`, `import_nst_season` (split so one `(season, game_type, situation)` page can be imported: add `import_nst_page(conn, client, season_id, game_type, situation) -> int` in `importers/nst.py`), `NstClient.buckets`.
- Produces: `run_cycle(conn, nhl, nst, *, now, nhl_hourly_cap=600) -> CycleResult(done: int, failed: int, nst_on_hold: bool)`; CLI `retropuck acquire [--once] [--nhl-hourly-cap N]`, looping with `buckets.wait_for_next_refill()` between cycles. Each unit commits on its own.
- Status rules: success → `done`, `fulfilled_by='api'`; `NstAuthError` → stop NST for the cycle, `nst_on_hold=True`, row untouched; `NhlNotFound` on boxscore → `unavailable` with note; other errors → attempts+1, `next_attempt_at = now + 5 min × 3^attempts`, `last_error = redact(...)`, `failed` at 5.

- [ ] **Step 1: Failing tests** (fake transports, frozen clock): `test_success_marks_done`; `test_401_parks_nst_keeps_nhl`; `test_error_backoff_then_failed`; `test_error_text_is_redacted` (key absent from `last_error`); `test_rerun_reuses_raw_payloads` (second run, zero NST requests).
- [ ] **Step 2–4:** FAIL, implement, PASS (ruff, pyright).
- [ ] **Step 5: Commit** `feat(data): budget-aware acquisition runner`

### Task 5: Hot data refresh

**Files:**
- Create: `data/retropuck/acq/hot.py`, `data/tests/offline/test_hot.py`

**Interfaces:**
- Produces: `refresh_hot(conn, nhl: NhlClient, *, now: datetime, current_season: int) -> int` (count of rows set to priority 0). Uses `schedule/{date}` for today and the previous 2 days (always fetched fresh, not cached); final games get upserted ledger rows at priority 0; current-season `nst.teamtable` rows with `updated_at` older than 24 h go back to `missing` at priority 0. Everything else keeps priority 10. Called at the start of each `run_cycle`, at most once per hour.

- [ ] **Step 1: Failing tests:** `test_recent_final_game_gets_priority_0` (schedule_date fixture); `test_non_final_game_ignored`; `test_stale_current_season_nst_requeued`; `test_old_season_nst_not_requeued`; `test_runs_at_most_hourly`.
- [ ] **Step 2–4:** FAIL, implement, PASS.
- [ ] **Step 5: Commit** `feat(data): hot refresh for recent games and current-season NST`

### Task 6: NST CSV ingest

**Files:**
- Create: `data/retropuck/ingest/__init__.py`, `data/retropuck/ingest/nst_csv.py`, `data/tests/fixtures/nst_csv/team_table_sample.csv`, `data/tests/offline/test_ingest_nst_csv.py`
- Modify: `data/retropuck/cli.py`

**Interfaces:**
- Consumes: `normalize_header`, `NstTable`/`Cell`, `TEAM_TABLE_COLUMNS`, `map_team_season`, `upsert`, `record_unmatched`.
- Produces: `detect_kind(headers: list[str]) -> str | None` (`"teamtable"` when normalised headers equal `TEAM_TABLE_COLUMNS`; else None); `csv_to_table(text: str) -> NstTable` (polars read, every cell as text); `ingest_file(conn, path: Path, *, season_id: int, game_type: int, situation: str) -> IngestResult(status: Literal["loaded","duplicate","skipped"], reason: str | None, rows: int)`. CLI `retropuck ingest PATH... --season S --situation SIT [--playoffs]`; folders are walked for `*.csv`.
- Rejection rule: if more than 2 team names don't resolve for that season, or the row count isn't the season's team count, skip with reason "teams don't match season S". Matching ledger row → `done`, `fulfilled_by='file'`.
- The sample CSV is written from the recorded teamtable HTML fixture's headers and first rows. Before merge, ask Kaelen for one real export and replace it if the header text differs.

- [ ] **Step 1: Failing tests:** `test_detects_team_table`; `test_unknown_headers_skipped`; `test_loads_and_marks_ledger_done`; `test_same_file_twice_is_duplicate`; `test_wrong_season_rejected`.
- [ ] **Step 2–4:** FAIL, implement, PASS.
- [ ] **Step 5: Commit** `feat(data): NST CSV ingest`

### Task 7: `api/` workspace with `/coverage`

**Files:**
- Create: `api/package.json`, `api/tsconfig.json`, `api/src/app.ts`, `api/src/server.ts`, `api/src/db.ts`, `api/src/routes/coverage.ts`, `api/src/app.test.ts`
- Modify: `.github/workflows/ci.yml` (`test-api-web` gets the Postgres 18 service, `uv sync`, `alembic upgrade head`, `DATABASE_URL`)

**Interfaces:**
- Consumes: `DB` from `@kaelenb/retropuck-db` (workspace dependency `"*"`), `acq.coverage`, `eta` logic ported as SQL.
- Produces: `createApp(db: Kysely<DB>): Hono`. `GET /health` → `{ ok: true }`. `GET /coverage?source=nhl|nst` (zod-validated) → `{ rows: CoverageRow[], totals: { expected, done, failed, unavailable, missing, pct }, etaHours: number | null, nstOnHold: boolean }`, `Cache-Control: public, max-age=30`, ETag from `max(updated_at)`; 304 on match. `nstOnHold` is true when any NST row has a 401 note from the last cycle (stored by the runner in `acq.work_item.note`).
- Scripts: `dev` (`node --watch src/server.ts`), `build` (`tsc -p tsconfig.json`), `test` (`vitest run`), `typecheck`.

- [ ] **Step 1: Failing tests** (seeded rows): `coverage returns rows and totals`; `rejects bad source with 400`; `returns 304 for matching ETag`; `health ok`.
- [ ] **Step 2–4:** FAIL, implement, PASS; `npm run lint`, `typecheck`, `build` pass.
- [ ] **Step 5: Commit** `feat(api): Hono workspace with coverage endpoint`

### Task 8: Coverage page

**Files:**
- Create: `web/src/coverage/CoveragePage.tsx`, `web/src/coverage/CoverageGrid.tsx`, `web/src/coverage/api.ts`, `web/src/coverage/CoveragePage.test.tsx`
- Modify: `web/src/App.tsx`, `web/vite.config.ts` (dev proxy `/api` → `http://localhost:8787`)

**Interfaces:**
- Consumes: Task 7 response shape (import the type from `api` via a shared `CoverageResponse` type exported by `api/src/routes/coverage.ts`).
- Produces: grid with seasons as rows (newest first) and datasets as columns; each cell shows `pct%` and a background from a 5-step scale (0, <25, <50, <75, <100, 100); `title` gives done/missing/failed/unavailable counts; all-unavailable cells read "n/a". Header shows overall %, counts, ETA ("about N days") and "NST paused: key pending" when `nstOnHold`.

- [ ] **Step 1: Failing tests** (mocked fetch): `renders a cell per season and dataset`; `shows n/a when all unavailable`; `shows NST paused banner`; `shows ETA`.
- [ ] **Step 2–4:** FAIL, implement, PASS; lint, typecheck, build.
- [ ] **Step 5: Commit** `feat(web): coverage page`

After Task 8: run every check, open the PR as a draft, mark it ready once CI is green, and ask Kaelen for a real NST CSV export if Task 6 still uses the synthetic sample.
