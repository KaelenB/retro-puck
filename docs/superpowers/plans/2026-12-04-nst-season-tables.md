# NST Season Tables Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Load Natural Stat Trick season tables (team, skater individual, skater on-ice, goalie) for every season since 2007-08, through the official data API, into an `nst` schema keyed to NHL ids.

**Architecture:** `NstClient` (merged in PR 21) fetches HTML pages within the token budget and stores them in `raw.nst_payload`. A generic HTML table parser turns a page's `<table>` into typed records with normalized column names. Per-table mappers produce rows that `upsert()` loads. Player ids come straight from NST's `playerid=` links, which are NHL ids. Team names resolve through `xref.team_alias`.

**Tech Stack:** Python 3.14, lxml (HTML parsing), the existing SQLAlchemy/Alembic/psycopg/pytest stack.

**Spec:** `docs/superpowers/specs/2026-12-04-data-layer-design.md`. **Issue:** #11.

## Findings from the recorded fixtures

- Responses are full HTML pages. Season tables are `<table id="teams">` (teamtable) and `<table id="players">` (playerteams), with `<thead>` headers and a `<tbody>` holding one `<tr>` per row.
- TOI cells carry `data-sort` in decimal minutes, for example `data-sort="252.4167"` next to the display text `252:25`. The parser prefers `data-sort` whenever it's present.
- Missing values are `-`. Percent columns are plain numbers such as `90.00`, with no `%` sign in the cells.
- Player cells link to `playerreport.php?...&playerid=8445739`, which is the **NHL player id**, so no name matching is needed for players.
- Team cells hold full names (`Pittsburgh Penguins`) on teamtable, and tri-codes on playerteams. Players traded mid-season appear as `"CGY, PHX"` on a single combined row.

## Global Constraints

- Every NST request goes through `NstClient` (10 tokens per page). Always request counts (`rate=n`); per-60 rates are computed later in `mart`, which halves the requests.
- Situations loaded per season: `all`, `ev`, `5v5`, `pp`, `5v4`, `pk`, `4v5`. That's 28 pages per season (4 tables × 7 situations), 280 tokens. A full 2007-08 to 2025-26 backfill is 532 pages, about 2.5 hours at the sustained rate.
- `score=all`, `loc=B`, `stype=2` (regular season). Playoffs (`stype=3`) use the same tables with `game_type = 3`.
- The key never appears in params, fixtures or logs, as enforced by the existing tests.
- Every table and column has a comment. Every migration has a downgrade.

## Review Focus

1. **Mid-season trades.** A combined row with team text `"CGY, PHX"` loads once per (season, situation, player), with `teams` stored as text. Test: `test_traded_player_single_row_with_team_list` (Task 3).
2. **Historical team names.** Names like "Phoenix Coyotes" and "Atlanta Thrashers" resolve to the right `team_id`. Unknown names go to the unmatched report, never guessed. Test: `test_unknown_team_name_reported_not_guessed` (Task 4).
3. **Dash and empty cells.** `-` and empty cells become null, and never 0. Test: `test_dash_is_null` (Task 2).
4. **Header drift.** NST adds or renames a column. The mapper fails loudly with the column name instead of silently dropping it. Test: `test_unknown_column_fails_loudly` (Task 3).
5. **Resumable backfill.** Rerunning a season skips pages already in `raw.nst_payload` and spends no tokens. Test: `test_reimport_spends_no_tokens` (Task 5).

---

### Task 1: Record the season-table fixtures we will parse

**Files:** Modify `data/retropuck/sources/nst/endpoints.py`. The `record-fixtures` workflow commits `data/tests/fixtures/nst/*.html`.

- [ ] Add four `NstEndpoint`s for 2023-24 regular season at 5v5 with `rate=n`:
  - `teamtable_20232024_5v5_counts`
  - `playerteams_20232024_5v5_std_skaters`: `stdoi=std`, `pos=S`
  - `playerteams_20232024_5v5_oi_skaters`: `stdoi=oi`, `pos=S`
  - `playerteams_20232024_5v5_goalies`: `stdoi=g`, `pos=G`

  Use the same remaining params as the existing sample URLs. This costs 40 tokens.
- [ ] Push. The workflow records them. Expected: 4 new `.html` files, and the key-leak check passes.
- [ ] Commit: `test(data): record NST season-table fixtures`.

### Task 2: Generic NST HTML table parser

**Files:** Create `data/retropuck/sources/nst/parse.py` and `data/tests/offline/test_nst_parse.py`. Add `lxml` to dependencies.

**Interfaces:**
- Produces:
  - `normalize_header(h: str) -> str`. Examples: `"CF%"` → `cf_pct`, `"xGF/60"` → `xgf_per60`, `"Point %"` → `point_pct`, `"TOI/GP"` → `toi_per_gp`, `"On-Ice SH%"` → `on_ice_sh_pct`, `"Total Assists"` → `total_assists`, `""` → `rank`.
  - `parse_table(html: str, table_id: str) -> NstTable`, where `NstTable(columns: list[str], rows: list[dict[str, Cell]])` and `Cell(text: str, sort: str | None, href: str | None)`.
  - `to_number(cell: Cell) -> float | None`. It uses `sort` when set, treats `-` and empty as None, and strips `%` and commas.
  - `player_id_from_href(href: str | None) -> int | None`.

- [ ] Write failing tests on the fixtures:
  - `test_teamtable_columns`: the first columns are `rank`, `team`, `gp`, `toi`, `w`, `l`, `otl`, `row`, `points`, `point_pct`, `cf`, `ca`, `cf_pct`.
  - `test_toi_uses_data_sort`: Pittsburgh's 5v4 TOI in 2012-13 is 252.4167.
  - `test_dash_is_null`.
  - `test_player_id_from_link`: Patrice Brisebois is 8445739.
  - `test_missing_table_raises`.
- [ ] Implement with lxml.html. Read `thead th` text for headers and `tbody tr` for rows.
- [ ] Run the tests (pass), then ruff and pyright. Commit: `feat(data): NST HTML table parser`.

### Task 3: `nst` schema and table mappers

**Files:** Create `data/migrations/versions/0003_nst_season.py`, add tables in `data/retropuck/db/tables.py`, and create `data/retropuck/mappers/nst.py` and `data/tests/offline/test_nst_mappers.py`.

**Interfaces:**
- Tables in schema `nst`, columns named by `normalize_header`, all stats `double precision`, `toi` in minutes:
  - `nst.team_season`: PK (season_id, game_type, situation, team_id).
  - `nst.skater_season_individual`: PK (season_id, game_type, situation, player_id), plus `teams text` and `position text`.
  - `nst.skater_season_onice`: same keys as individual.
  - `nst.goalie_season`: same keys plus `teams`.
  - The exact stat columns are generated once from the Task 1 fixtures' headers by a throwaway script, then committed. No FK on `player_id`, because NST players may arrive before the NHL backfill. Index `player_id`.
- Produces `map_team_season(table: NstTable, *, season_id: int, game_type: int, situation: str, team_ids: Mapping[str, int]) -> tuple[list[Row], list[str]]`, which returns rows plus unmatched team names. Also `map_skater_individual`, `map_skater_onice` and `map_goalie`, each `(table, *, season_id, game_type, situation) -> list[Row]`.
- Every mapper checks `set(table.columns) == EXPECTED_COLUMNS[kind]`. If they differ, it raises `NstShapeError` listing the added and missing columns.

- [ ] Write failing tests on the fixtures:
  - The row counts match the `<tbody>` row counts.
  - `test_traded_player_single_row_with_team_list`.
  - `test_unknown_column_fails_loudly`, which injects an extra `<th>`.
  - The migration round trip passes, and the comment and metadata-match tests pass for the new tables (the existing schema tests already cover any new schema once `nst` is added to `SCHEMAS`).
- [ ] Implement and run the tests. Commit: `feat(data): nst season schema and mappers`.

### Task 4: Team-name resolution

**Files:** Create `data/retropuck/xref/teams.py` and `data/tests/offline/test_team_alias.py`.

**Interfaces:**
- Produces:
  - `team_ids_for_nst(conn, season_id: int) -> dict[str, int]`. It reads `xref.team_alias` where source is `nst`, then falls back to an exact match on `nhl.team.full_name`.
  - `record_unmatched(conn, names: Iterable[str], season_id: int) -> None`, which writes to `xref.team_alias_unmatched(source, source_name, season_id, first_seen)` (added in the 0003 migration).
  - A seed list in `xref/team_alias_seed.py` for historical NST names that differ from NHL names. It's filled from the unmatched report after the first backfill, not guessed up front.

- [ ] Write failing tests: `test_exact_full_name_matches` and `test_unknown_team_name_reported_not_guessed`.
- [ ] Implement and test. Commit: `feat(data): NST team name resolution with unmatched report`.

### Task 5: Resumable season importer and CLI

**Files:** Create `data/retropuck/importers/nst.py`. Modify `data/retropuck/sources/nst/client.py` (add `get_cached`) and `data/retropuck/cli.py`. Create `data/tests/offline/test_nst_importer.py`.

**Interfaces:**
- Produces:
  - `NstClient.get_cached(page, params, *, refetch=False) -> NstPayload`. It returns the newest stored payload for the keyless URL without taking tokens.
  - `import_nst_season(conn, client, season_id, *, game_type=2, situations=DEFAULT_SITUATIONS, commit_each=False) -> NstSeasonResult`, with fields pages_fetched, pages_cached, rows and unmatched_teams.
  - It upserts `coverage.season_coverage` rows `(season, 'nst', 'xg', true)` for seasons from 2007-08 on.
  - CLI: `retropuck import nst season <id> [--playoffs] [--situations ...]` and `retropuck import nst backfill --from 20072008 --to <current>`.

- [ ] Write failing tests, with MockTransport serving the Task 1 fixtures:
  - `test_import_season_loads_all_four_tables`
  - `test_reimport_spends_no_tokens`, which checks `client.buckets.spent` is unchanged on the second run
  - `test_failed_page_reported_and_season_continues`
- [ ] Implement and test. Commit: `feat(data): resumable NST season importer and CLI`.

### Task 6: NST drift check (low token cost)

**Files:** Create `data/tests/live/test_nst_drift.py`. Modify `.github/workflows/nightly-drift.yml` to pass `NST_API_KEY`.

- [ ] Add a live test, marked `live`, that fetches the 4 Task 1 endpoints (40 tokens a night) and checks that their headers still equal `EXPECTED_COLUMNS`. On failure it reports added and missing columns. It's skipped when `NST_API_KEY` is unset.
- [ ] Commit: `test(data): nightly NST header drift check`.
