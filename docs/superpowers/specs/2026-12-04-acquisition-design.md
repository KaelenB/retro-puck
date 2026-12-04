# Data acquisition phase: design

Status: proposed 2026-12-04. Extends `2026-12-04-data-layer-design.md`.

## Intent

Before the app gets its API and screens, retro-puck needs one large acquisition phase that brings the whole backlog in and then keeps it current. NST's token budget is the bottleneck (a full NST history takes days), so spending has to be deliberate: the current day's data first, then whatever budget remains goes to the backfill. Data Kaelen already has as files (NST CSV exports for now) should fill gaps without spending any budget. Kaelen wants to see what is missing, what is processed, and the percentage complete.

## Goals

- Know exactly what data we expect, what we have, what failed, and what can't exist (for example, pre-2007-08 features).
- Spend the NST budget on recent data first and backfill with the rest, never exceeding NST's limits, and resume after restarts with no wasted requests.
- Ingest NST CSV exports: recognise which table a file is, validate it, load it, and mark it covered.
- A Coverage page: seasons by dataset, % complete, counts, and an estimated finish date.

## Non-goals

- Other bulk sources (MoneyPuck and the like). The ingest design leaves room for adapters but only ships NST CSV.
- The full read API (#15). Only a `/coverage` endpoint is built now.
- Deployment (#16). The runner is a CLI command; #16 runs it as a Compose service on the OptiPlex.

## Anti-goals

- Exceeding or gaming NST's token limits, or touching `www.naturalstattrick.com`.
- Losing track of a unit: every expected unit has a ledger row, and every status change is recorded.
- Ingesting a file whose table type or season is guessed. Ambiguous files are rejected with a reason.

## Approaches considered

1. **Ledger plus budget-aware runner (chosen).** A table of expected units with status and cost; a planner picks what to fetch each cycle by priority within the budget. Coverage is a query over the ledger. Kaelen agreed to this shape on 2026-12-04.
2. Derive coverage from loaded data only (count games in `nhl.game` against schedules). No new table, but it can't express failed, unavailable or cost, and can't drive scheduling.
3. A job queue (pg-boss, Celery). More machinery than one runner process needs.

## Design

**Ledger (`acq.work_item`).** One row per unit: an NHL game (boxscore, play-by-play and shifts, loaded together) or an NST page (for now, `teamtable` per season, game type and situation). Columns: source, dataset, season, key, priority, status (`missing`, `done`, `failed`, `unavailable`), estimated cost (NST tokens or NHL calls), attempts, last error, how it was fulfilled (`api` or `file`), and timestamps. `retropuck ledger sync` creates rows from the NHL season list and season schedules (reusing cached schedule payloads) and from the NST season range. Units that can't exist (for example, NST before 2007-08 or shift charts for old seasons) are `unavailable` with a note.

**Priorities.** Priority 0 is "hot": games that went final in the last two days (from the NHL daily schedule) and current-season NST tables older than 24 hours, which are re-queued daily. Then the backfill runs newest season first, because recent seasons are the most useful.

**Runner (`retropuck acquire`).** A loop: refresh hot items, ask the planner for the next batch, and execute it through the existing importers, updating each row. NST spending goes through the existing token buckets, so the planner only plans what the buckets allow and waits for the next refill. NHL calls keep the 2-second throttle and add an hourly cap (default 600) to stay polite. A `401` from NST (key pending) puts NST work on hold without marking anything failed. Failures retry with backoff and become `failed` after 5 attempts. `--once` runs a single cycle for testing and cron.

**ETA.** Remaining NST cost divided by the sustained refill rate (150 tokens per 5 minutes, which is 15 requests per 5 minutes with the client's conservative double charge), plus remaining NHL calls at the hourly cap.

**NST CSV ingest (`retropuck ingest PATH... --season S --situation SIT [--playoffs]`).** Each file is identified by its header row: it must match a known table's column set (only the team table for now, using the same normalised headers as the HTML parser). NST's CSV doesn't carry the season or situation, so those come from flags and are never guessed. The file is stored in `raw.nst_file` (sha256, name, kind, params, body) so re-ingesting it is a no-op. Rows go through the same mapper and upsert as the API path, and matching ledger rows become `done` with `fulfilled_by = 'file'`. Unknown or mismatched files are reported and skipped.

**Coverage.** The `acq.coverage` view groups the ledger by source, dataset and season: expected, done, failed, unavailable, missing, and % complete (done ÷ (expected − unavailable)). A new `api/` workspace (Hono, Kysely, `@kaelenb/retropuck-db`) serves `GET /coverage` (rows plus totals and ETA) and `/health`. The web app gets a Coverage page: a grid of seasons by dataset, each cell coloured by % complete with counts on hover, plus totals, a failed list and the ETA.

## Left to the builder

Index choices on `acq.work_item`, exact colour scale on the grid, and the batch size per cycle.

## Open risk

The exact header text of NST's CSV export hasn't been checked against a real file. The plan builds the detector from the HTML table headers, and a sample export from Kaelen confirms or corrects it before merge.
