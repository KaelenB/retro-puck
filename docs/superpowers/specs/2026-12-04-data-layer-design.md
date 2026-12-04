# retro-puck data layer: schema and endpoint test suite

Status: draft for Kaelen's review · 2026-12-04

## Intent

retro-puck will become a hockey stats web app that combines the public NHL APIs with Natural Stat Trick (NST) advanced stats. Eventually it will show original retro-styled player and team cards and game recaps inspired by 90s hockey games, but that is later work. This phase builds the foundation underneath it: a Postgres database whose schema follows the NHL API and NST data models, plus a test suite that proves our models match what the live endpoints actually return. Getting data in at scale (bulk import, then scraping) follows once the schema is trusted.

## Goals

1. A versioned Postgres schema covering NHL core entities (seasons, teams, players, games, box scores, play-by-play, shifts, standings) and NST season-level team, skater, and goalie tables.
2. A typed model (pydantic) for every endpoint and CSV we depend on. That model is the contract between the source and the database.
3. A test suite with two modes:
   - **Offline (default, CI):** parses committed sample responses (fixtures), runs the mappers, and loads results into a throwaway Postgres to check constraints.
   - **Live (opt-in):** hits a small set of real endpoints slowly, validates them against the models, reports drift (new, missing, or retyped fields), and can refresh the fixtures.
4. Speed: the app reads from indexed tables and precomputed summaries (materialized views per season and situation), never by aggregating raw events at request time.
5. A written plan for acquiring historical data (the next phase), informed by what the live tests reveal.

## Non-goals (this phase)

- No UI work beyond removing the Babylon.js 3D demo. Cards and recaps come later as original designs, not copies of any specific game's look.
- No scraping of the NST website. NST data comes only from NST's official keyed data API (`data.naturalstattrick.com`), within its token budget.
- No full historical backfill. The importer is built and tested; running it across many seasons is the next phase.

## Anti-goals

- Hammering either source. Every live call is throttled (at most 1 request every 2 seconds to nhle.com) and cached on disk.
- A schema that silently drifts from the source. A mapper must fail loudly on unexpected shapes, never insert nulls by guessing.
- Losing source data. Raw payloads are kept, so we can re-parse without re-fetching when the schema changes.

## Constraints

- NST provides an official data API at `data.naturalstattrick.com`, keyed per user (Kaelen's key was pending approval on 2026-12-04; sample URLs work meanwhile). Pages mirror the website's: `game.php`, `teamtable.php`, `playerreport.php`, `games.php` and `playerteams.php`, with the same query parameters plus `key`.
- NST token budget: each page request costs 10 tokens. Standard tokens max out at 1800 and refill by 150 every 5 minutes, which works out to 15 requests per 5 minutes sustained. Burst tokens max out at 800 and refill completely every 5 minutes. NST hasn't said how the two pools interact, so the client charges every request to both buckets and waits rather than overdraw either. That's the conservative reading: at most 80 requests back to back, then 15 every 5 minutes.
- The NST key is a secret, held in the `NST_API_KEY` env var or Actions secret. It never appears in the repo, fixtures, raw payload URLs, logs or issues.
- The NHL APIs are undocumented and change without notice. The community reference (github.com/Zmalski/NHL-API-Reference) is the endpoint map.
- The cloud workspace cannot reach nhle.com or naturalstattrick.com. Live tests run on Kaelen's home server (server-optiplex-3070) or desktop. Offline tests run anywhere.
- Existing repo: Create React App + TypeScript + Babylon.js, started in 2023 (the 3D part is being cut).

## Approaches considered

1. **Python data layer + TypeScript app (chosen).** Python owns the schema, imports and tests: Postgres with SQLAlchemy Core and Alembic migrations, pydantic models per endpoint and CSV, polars for bulk CSV work, loads via Postgres COPY, pytest. A TypeScript API (Hono) and React/Vite front end read Postgres, with types from a private, auto-generated package (see below), so the database is the single contract between the two. Python is also the natural home for a future in-house xG model. Kaelen picked this.
2. TypeScript end to end (Drizzle, zod, Vitest). One language, but weaker tooling for bulk data and modeling.
3. Either of the above on SQLite. Simplest start, outgrown once play-by-play history reaches millions of rows.

## Design

### Repo layout

```
retro-puck/
  data/                 Python 3.12 project (uv), owns the schema
    retropuck/
      sources/nhl/      endpoint clients + pydantic models, one module per endpoint family
      sources/nst/      token-bucket API client + table parsers (polars)
      db/               SQLAlchemy Core tables (raw, nhl, nst, xref, coverage)
      mappers/          source model -> rows (pure functions)
      cli.py            `retropuck import nhl --season`, `retropuck import nst ...`
    migrations/         Alembic, committed
    tests/
      fixtures/nhl/     recorded JSON, named by endpoint + params
      fixtures/nst/     recorded NST API responses (key stripped)
      offline/          model, mapper, DB-load tests
      live/             drift tests (marker `live`, skipped by default)
  packages/db-types/    generated TypeScript package (never hand-edited)
  api/                  TypeScript (Hono), read-only over Postgres, depends on @kaelenb/retropuck-db
  web/                  existing React app moved here (3D removed; Vite migration later)
  docker-compose.yml    Postgres 16 for dev and tests
```

### Schema layers

- **raw**: `raw.nhl_payload(id, endpoint, params jsonb, url, fetched_at, sha256, body jsonb)` and `raw.nst_payload(id, page, params jsonb, url, fetched_at, sha256, content_type, body text)`, where `url` and `params` never include the key. These are the source of truth for re-parsing.
- **nhl**: `season`, `franchise`, `team` (by NHL team id, with abbreviations per season, because relocations like ARI to UTA happen), `player`, `game` (NHL game id, for example 2024020001, plus type, date, venue, home and away teams, final score, period count), `game_team_stats`, `skater_game_stats`, `goalie_game_stats`, `play_event` (game id, event index, period, time, type, x and y, involved players, situation code), `shift`, `standing_snapshot` (date, team).
- **nst**: `team_season`, `skater_season`, `goalie_season`. Each is keyed by season, entity, situation (5v5, all, ev, pp, pk, and so on), stat type (individual or on-ice, for skaters), rate (counts or per 60), and score/venue adjustment. Columns are typed and named from NST headers (CF, CA, CF%, xGF, xGA, HDCF, PDO, GSAA, ...), normalized to snake_case.
- **coverage**: `season_coverage(season, source, feature, available)`. All history is imported where it exists. Features such as NST xG (from 2007-08) or play coordinates are marked unavailable for older seasons, and the app hides them there instead of showing empty values.
- **xref**: `player_alias(source, source_name, source_team, season, player_id)` and `team_alias`. These map NST names to NHL ids. Ambiguous or unknown names go to an `unmatched` report and are never guessed.

### Test suite

- pytest throughout. `pytest` runs offline tests and needs only Docker for Postgres.
- Each NHL endpoint we use has one or more fixtures and a pydantic model with `extra="forbid"` in tests: unknown keys fail, so drift shows up.
- `pytest -m live` reads `tests/live/endpoints.py` (a curated list: a regular-season game, a playoff game, a game with a shootout, current and past rosters, standings, player landing, shift charts, a stats-API team summary). It fetches each with throttling, validates it, and prints a drift report. `--update-fixtures` rewrites the fixtures for review in a PR.
- NST: fixtures are recorded from NST's sample URLs by the record-fixtures workflow, using the `NST_API_KEY` secret, with the key stripped. Tests cover the token bucket, key redaction, header detection, number parsing ("-" as null, percent columns), and alias resolution. Live NST drift checks spend 10 tokens per page, so they stay small.

### Generated TypeScript package

- `@kaelenb/retropuck-db` is a private npm package on GitHub Packages, scoped to the retro-puck repo.
- It contains Kysely table types for every schema (raw, nhl, nst, xref, coverage), generated by kysely-codegen from a Postgres instance with all Alembic migrations applied. It also contains TypeScript types for the pydantic source models, exported as JSON Schema and converted with json-schema-to-typescript, plus enum and constant lists such as situations and stat types.
- A GitHub Actions workflow runs whenever `data/migrations/` or `data/retropuck/sources/` changes on the main branch. It starts Postgres, runs `alembic upgrade head`, generates the types, type-checks them, and publishes a new version only when the output changed. The version is semver: a migration that drops or retypes a column bumps the major version, and additions bump the minor version. The Alembic revision id is recorded in the package metadata.
- Locally, `make types` produces the same output into `packages/db-types/` so the API can use unpublished schema changes during development. CI fails if the committed output is stale.
- Partition child tables (such as `nhl.play_event_20242025`) are left out of the types, so backfilling a season never changes the package. A column that becomes nullable counts as a major change, because readers then get `T | null`. A change only to source model types or constants publishes as minor. The bump is computed from `schema-snapshot.json`, which ships inside the package.

### Code quality, CI/CD and branch rules

- **Formatting and linting.** Python uses ruff (lint and format) and pyright (types). TypeScript uses Prettier, ESLint (typescript-eslint) and `tsc --noEmit`. SQL migrations are checked by running `alembic upgrade head` and then a downgrade/upgrade round trip. A shared `.editorconfig` applies everywhere. Pre-commit hooks (lefthook) run the formatters on staged files, and CI runs the same checks in check-only mode, so nothing unformatted merges.
- **Pull requests into master** must pass these required checks: `lint` (ruff, Prettier, ESLint), `typecheck` (pyright, tsc), `test-data` (pytest offline, with Postgres in a service container), `test-api-web`, `types-fresh` (the generated package matches the schema), `build` (API and web), and `docs` (the docs site builds with no broken links). Live endpoint tests never block a PR. They run nightly on the self-hosted runner and open an issue when they detect drift.
- **Branch protection on master.** Changes land only through PRs, the checks above are required, branches must be up to date before merging, history stays linear (squash merges), and force-pushes and deletion are blocked. Approvals are not required because Kaelen works solo, which avoids blocking on self-review. Admins are included.
- **On every push to master:** run the full check suite again, publish `@kaelenb/retropuck-db` if it changed, build Docker images for the API and web (pushed to GitHub Container Registry, ghcr.io, privately), then deploy. Deployment runs on a self-hosted GitHub Actions runner on the home server (OptiPlex). The runner applies migrations (`alembic upgrade head`) and then runs `docker compose pull && docker compose up -d`, which restarts Postgres, the API, the web app and the docs site. A failed migration stops the deploy before the app restarts.
- **Deploy target, as proposed:** the OptiPlex running Docker Compose. Public exposure (for example, a Cloudflare Tunnel) is left for later.

### Documentation (single source)

- Everything lives in `docs/` in the repo and is built into one MkDocs Material site, served from the same deploy. The README only points to it.
- Generated reference pages are built on every docs build, never written by hand: the schema reference (tables, columns and descriptions, taken from SQLAlchemy column comments that are also written into Postgres), the source endpoint catalog (from `tests/live/endpoints.py` and the pydantic models), the CLI reference, and the TypeScript package API.
- Design specs (like this file) and decision records live under `docs/` too.

### Data acquisition plan (next phase, outline only)

- Scope: all seasons the sources provide. Features that need newer data are flagged per season in `season_coverage`.
- NHL: iterate season by season through schedule, then game, then boxscore, play-by-play, and shifts, with throttling, resumable from `raw`.
- NST: the importer walks seasons, situations and tables through the API client. At 15 requests per 5 minutes sustained, a full history backfill takes days, so it runs in the background on the OptiPlex, resumes from `raw.nst_payload`, and loads idempotently (by sha256).

## Extra considerations

**Data and modeling**
- **Player identity.** NST exports use names, not ids. Real collisions exist: there are two Sebastian Ahos and two Elias Petterssons, and names change spelling (Alex/Alexander, accents). Resolve by name plus team plus season plus position, and send anything ambiguous to the `unmatched` report.
- **Franchise continuity.** Team ids and abbreviations change with relocations and renames (Atlanta to Winnipeg, Phoenix to Arizona to Utah, Utah Hockey Club to Utah Mammoth). Franchise is a separate entity from team-season.
- **Uneven history.** Basic box scores go back decades. Real-time stats (hits, blocks, giveaways) start in 2005-06, NST xG in 2007-08, and play-by-play coordinates and shift charts are reliable from about 2010-11. `season_coverage` records this per feature.
- **Game types.** Game ids encode season, type (1 preseason, 2 regular, 3 playoffs, 4 All-Star) and number. Special events like 4 Nations or the Olympics need their own flag so they don't pollute season stats.
- **Stat corrections.** The NHL revises scoring after games. Re-fetch final games after 48 hours and keep both payloads, deduplicated by sha256.
- **Time zones.** Store start times in UTC plus the local game date. "Tonight's games" uses Eastern time, as the NHL does.
- **xG sources differ.** NST's xG and any future in-house model will disagree. Every xG column records its source.

**Operations**
- **Backups.** The OptiPlex is a single point of failure. Run a nightly `pg_dump` with weekly off-machine copies (to the desktop or cloud storage). Raw payloads are slow to re-fetch politely.
- **Disk.** Raw play-by-play for every season since 2010 is roughly 10 to 20 GB of JSON. Postgres compresses it, but plan for at least 100 GB free, including backups.
- **Self-hosted runner safety.** The runner executes code from the repo, so it must only serve this private repo, run as an unprivileged user, and never run workflows from forks.
- **Secrets.** Database credentials and the package token live in GitHub Actions secrets and a root-only `.env` on the OptiPlex, never in the repo.
- **Dependency updates.** Renovate (or Dependabot) opens grouped weekly PRs, which the same required checks gate.
- **Monitoring.** An import run log table, an API `/health` endpoint, and nightly drift issues from the live tests.

**Legal and product**
- **NST terms.** Follow the API key's terms. NST data is for personal analysis. If the app becomes public, ask NST for permission and credit them on every NST-derived view. Never redistribute raw NST tables.
- **NHL marks.** Team logos, player headshots and NHL branding are trademarked. Retro cards and recaps use original art, colors and type inspired by the era, not logos or any specific game's look.
- **Public exposure.** If the app is shared beyond your network, use a Cloudflare Tunnel with Cloudflare Access in front of it rather than opening ports.

**Tooling caveats (checked 2026-12-04)**
- TypeScript 7 (the native compiler) has no programmatic API yet, so ESLint's TypeScript rules run on TypeScript 6 alongside it until TS 7.1.
- Create React App is retired. The web app moves to Vite 8.
- Python is pinned to 3.14. Move to 3.15 once polars, psycopg and pydantic ship wheels for it.
- GitHub Pages on a private repo needs a paid plan, which is why the docs site is served from the OptiPlex.

## Left to the builder

The exact pydantic field lists (derived from real fixtures), index choices, table naming conventions, and whether to use testcontainers or docker-compose for test Postgres. The API and web work is a separate design once data is flowing.
