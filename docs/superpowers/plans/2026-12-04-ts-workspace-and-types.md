# TypeScript Workspace and Generated DB Types Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Create React App root with an npm workspace (`web/` on Vite 8, `packages/db-types/`), enforce ESLint and Prettier in CI, and generate, check and publish the private `@kaelenb/retropuck-db` types package from the Alembic schema and pydantic models. Covers issues #14 and #13.

**Architecture:** The repo root becomes an npm workspace that holds shared tooling (TypeScript, ESLint, Prettier, Vitest). `web/` is the existing React app moved to Vite with the Babylon scene removed. `packages/db-types/` is generated: a Node script runs kysely-codegen against a Postgres migrated to Alembic head, converts JSON Schema exported by a new `retropuck export-schemas` command, and writes a column snapshot that decides the semver bump. CI fails when the committed output is stale. A master-only workflow publishes to GitHub Packages when the output changed.

**Tech Stack:** Node 26 LTS, npm workspaces, TypeScript 7.0.2 (`tsc`) with `@typescript/typescript6` 6.0.2 for typescript-eslint, ESLint 10.16, typescript-eslint 8.74, Prettier 3.10, Vite 8.4, @vitejs/plugin-react 6.3, React 19.3, Vitest 5.1, kysely 0.29.9, kysely-codegen 0.20.0, pg 8.23, json-schema-to-typescript 16.0.0. Python side unchanged (uv, pydantic v2).

**Spec:** `docs/superpowers/specs/2026-12-04-data-layer-design.md` (sections "Generated TypeScript package" and "Code quality, CI/CD and branch rules")

## Global Constraints

- Package name `@kaelenb/retropuck-db`, private, published only to `https://npm.pkg.github.com`, scoped to the retro-puck repo.
- Never hand-edit `packages/db-types/src/`. `make types` regenerates it; CI fails if the committed output is stale.
- Types cover every schema: raw, nhl, nst, xref, coverage. Partition child tables (for example `nhl.play_event_20242025`) are excluded; only the parent table appears.
- Semver: a dropped table or column, a retyped column, or a column that became nullable bumps major. Additions bump minor. No change means no publish. First publish is `0.1.0`.
- The Alembic head revision is recorded in `packages/db-types/package.json` under `"retropuck": { "alembicRevision": "<id>" }`.
- TS 7 `tsc` for builds and type checks. typescript-eslint resolves `typescript` to TS 6 via npm alias: root devDependency `"typescript": "npm:@typescript/typescript6@6.0.2"` (bin `tsc6`) and `"@typescript/native": "npm:typescript@7.0.2"` (bin `tsc`). Re-check when TS 7.1 ships its API.
- tsconfig: `strict: true`; `module: esnext`, `moduleResolution: bundler` for web and db-types. No `baseUrl`, no `esModuleInterop: false`.
- Node pinned in `.nvmrc` (`26`) and root `engines` (`">=26"`). Vite 8 needs `^20.19 || >=22.12`, so this is compatible.
- The Babylon 3D demo is removed entirely (`@babylonjs/core`, `src/components/SceneComponent.tsx`).
- Existing required checks `lint`, `typecheck`, `test-data` keep their job names; TS steps are added inside `lint` and `typecheck`. New checks `test-api-web`, `types-fresh`, `build` are added as jobs; Kaelen adds them to the master ruleset (Claude's token cannot write rulesets).
- No secrets in the repo. Publishing uses the workflow's `GITHUB_TOKEN` with `packages: write`. No NST key is involved anywhere in this plan.
- Pin actions: `actions/checkout@v6`, `astral-sh/setup-uv@v8.0.0`, `actions/setup-node` at its latest release tag (check https://github.com/actions/setup-node/releases when implementing).

## Review Focus

1. **Partition tables leaking into types.** Each season adds `nhl.play_event_<season>` and `nhl.shift_<season>` partitions, so generated output would change on every backfill. Task 4 excludes them and tests that a database with two partitions yields only the parents.
2. **Non-deterministic output making `types-fresh` flaky.** Table, column and schema order must be sorted, and output must not embed timestamps. Task 4 generates twice and asserts byte-identical files.
3. **Column reorder or no-op migration triggering a publish.** The snapshot compare is order-insensitive. Task 5 tests that a reordered snapshot returns `none`.
4. **Nullable change classified as minor.** `T` to `T | null` breaks readers. Task 5 tests that it returns `major`, while nullable to not-null returns `minor`.
5. **First publish with no prior package.** The publish workflow must treat a 404 from the registry as "no previous snapshot" and publish `0.1.0`. Task 6 handles it, and Task 5 tests `nextVersion(null, ...)`.

---

### Task 1: npm workspace and Vite web app

**Files:**
- Create: `package.json` (root, replaces CRA), `.nvmrc`, `tsconfig.base.json`, `web/package.json`, `web/tsconfig.json`, `web/vite.config.ts`, `web/index.html`, `web/src/main.tsx`, `web/src/App.tsx`, `web/src/App.test.tsx`
- Move: `src/App.css`, `src/index.css`, `public/*` to `web/src/` and `web/public/`
- Delete: `src/` (rest), `tsconfig.json`, CRA `package-lock.json` (regenerated), `src/components/SceneComponent.tsx`, `src/react-app-env.d.ts`, `src/reportWebVitals.ts`, `src/setupTests.ts`, `public/index.html`

**Interfaces:**
- Produces: root scripts `build`, `test`, `typecheck` that run across workspaces (`npm run <x> --workspaces --if-present`). Workspaces: `["web", "packages/*"]`. Root devDependencies hold TS (both aliases), Vitest, ESLint and Prettier for all workspaces.
- Produces: `web` scripts `dev` (`vite`), `build` (`tsc -b && vite build`), `test` (`vitest run`), `typecheck` (`tsc -b`).

- [ ] **Step 1: Write the failing test** `web/src/App.test.tsx`: render `<App />` with `@testing-library/react` under Vitest `jsdom` environment and assert `screen.getByRole("heading", { name: "retro-puck" })` is in the document.
- [ ] **Step 2: Scaffold root and web workspace files and `npm install`.** Run: `npm test -w web`. Expected: FAIL (App still the old Babylon app or missing heading).
- [ ] **Step 3: Replace `App.tsx`** with a placeholder page: an `<h1>retro-puck</h1>` and one line of text. No Babylon import. `main.tsx` uses `createRoot` from `react-dom/client`.
- [ ] **Step 4: Verify.** Run: `npm test -w web && npm run build -w web && npm run typecheck -w web`. Expected: test passes, `web/dist/index.html` exists, `tsc` exits 0. `grep -r babylon web package.json` prints nothing.
- [ ] **Step 5: Commit** `feat(web): move app to Vite 8 in an npm workspace, drop Babylon (#14)`

### Task 2: ESLint, Prettier and CI for TypeScript

**Files:**
- Create: `eslint.config.ts`, `.prettierrc.json`, `.prettierignore`
- Modify: `.github/workflows/ci.yml`, `lefthook.yml`, `.editorconfig` (if it conflicts with Prettier)

**Interfaces:**
- Consumes: Task 1 root scripts.
- Produces: root scripts `lint` (`eslint .`), `format` (`prettier --write .`), `format:check` (`prettier --check .`). CI jobs `lint` and `typecheck` gain Node steps; new jobs `test-api-web` (`npm test`) and `build` (`npm run build`).

- [ ] **Step 1: Write the configs.** `eslint.config.ts`: `tseslint.config(js.configs.recommended, ...tseslint.configs.strictTypeChecked, react-hooks recommended)` with `parserOptions.projectService: true`; ignore `**/dist`, `data/**`, `packages/db-types/src/**` (generated). Prettier: defaults plus `printWidth: 100`; `.prettierignore` covers `data/`, `**/dist`, `packages/db-types/src/`, `package-lock.json`, `docs/superpowers/**`.
- [ ] **Step 2: Prove lint fails on a violation.** Add a temporary `const x: any = 1` to `web/src/App.tsx`. Run: `npm run lint`. Expected: FAIL with `@typescript-eslint/no-explicit-any`. Remove it.
- [ ] **Step 3: Format and verify.** Run: `npm run format && npm run lint && npm run format:check`. Expected: exit 0.
- [ ] **Step 4: CI.** In `ci.yml`, add a `setup-node` step (`node-version-file: .nvmrc`, `cache: npm`) and `npm ci` to `lint` and `typecheck`, then `npm run lint` + `npm run format:check` in `lint` and `npm run typecheck` in `typecheck`, each with `working-directory: .` (the file default stays `data`). Add `test-api-web` and `build` jobs. Add Prettier and ESLint commands to `lefthook.yml` with `glob: "*.{ts,tsx,json,md,yml}"` and `stage_fixed: true` for Prettier.
- [ ] **Step 5: Commit** `ci: ESLint 10, Prettier and TS checks in CI (#14)`

### Task 3: `retropuck export-schemas` command

**Files:**
- Create: `data/retropuck/schemas.py`
- Modify: `data/retropuck/cli.py`
- Test: `data/tests/offline/test_schemas.py`

**Interfaces:**
- Consumes: `MODEL_FOR` from `retropuck.sources.nhl.models`, `DEFAULT_SITUATIONS` from `retropuck.importers.nst`, `TEAM_STAT_COLUMNS` from `retropuck.sources.nst.columns`.
- Produces: `export_schemas(out_dir: Path) -> list[Path]` writing one `<name>.schema.json` per `MODEL_FOR` entry (pydantic `model_json_schema(mode="serialization")`, `json.dumps(..., indent=2, sort_keys=True)` plus trailing newline) and `constants.json` with keys `nstSituations` (list) and `nstTeamStatColumns` (list). CLI: `retropuck export-schemas OUT_DIR`.

- [ ] **Step 1: Write the failing tests:** `test_export_writes_one_schema_per_model` (file names equal `{f"{k}.schema.json" for k in MODEL_FOR} | {"constants.json"}`); `test_schema_title_matches_model` (`boxscore.schema.json` has `"title": "Boxscore"`); `test_constants` (`nstSituations == list(DEFAULT_SITUATIONS)`); `test_export_is_deterministic` (two runs into different dirs produce identical bytes).
- [ ] **Step 2: Run** `uv run pytest tests/offline/test_schemas.py -q`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `export_schemas` and the `export-schemas` subcommand. Strict mode (tests) only changes `extra`, so remove every `additionalProperties: false` key from the output; the schemas then match production whether or not `RETROPUCK_STRICT` is set. Add `test_export_ignores_strict_mode` (output identical with the env var set and unset).
- [ ] **Step 4: Run** the tests plus `uv run pyright` and `uv run ruff check .`. Expected: PASS, 0 errors.
- [ ] **Step 5: Commit** `feat(data): export pydantic JSON Schema and constants for TS types (#13)`

### Task 4: Generate `packages/db-types`

**Files:**
- Create: `packages/db-types/package.json`, `packages/db-types/tsconfig.json`, `packages/db-types/scripts/generate.ts`, `packages/db-types/scripts/snapshot.ts`, `packages/db-types/src/index.ts` (generated), `packages/db-types/src/db.ts` (generated), `packages/db-types/src/sources/*.ts` (generated), `packages/db-types/src/constants.ts` (generated), `packages/db-types/schema-snapshot.json` (generated), `Makefile`
- Test: `packages/db-types/scripts/generate.test.ts` (`live-db`-gated: skipped unless `DATABASE_URL` is set)

**Interfaces:**
- Consumes: Task 3 CLI; `DATABASE_URL` pointing at a database at Alembic head.
- Produces: `type Snapshot = Record<string, Record<string, { type: string; nullable: boolean }>>` keyed `"schema.table"` then column name, in `snapshot.ts` with `readSnapshot(databaseUrl: string): Promise<Snapshot>` (query `information_schema.columns` joined to `pg_class` where `relispartition = false`, schemas raw/nhl/nst/xref/coverage, keys sorted). `generate.ts` CLI: `node scripts/generate.ts` (Node 26 runs TS directly via type stripping) writes all `src/` files, `schema-snapshot.json`, and sets `retropuck.alembicRevision` from `SELECT version_num FROM alembic_version`.
- Produces: `make types`: `cd data && uv run alembic upgrade head && uv run retropuck export-schemas ../packages/db-types/.schemas && cd .. && npm run generate -w packages/db-types && npx prettier --write packages/db-types/src packages/db-types/schema-snapshot.json`.
- Package exports: `"exports": { ".": "./dist/index.js" }`, `"types": "./dist/index.d.ts"`, built by `tsc`; `src/index.ts` re-exports `DB` (Kysely database interface), each source model type, and constants as `as const` arrays.

- [ ] **Step 1: Write the failing tests** in `generate.test.ts`: `excludes partition children` (after `ensure_season_partitions` for 20232024 and 20242025 via `uv run python -c`, snapshot keys include `nhl.play_event` and no key matches `/_\d{8}$/`); `output is deterministic` (run generate twice, all files byte-identical); `db.ts covers every schema` (contains `"nhl.game"`, `"raw.nhl_payload"`, `"nst.team_season"`, `"xref.team_alias_unmatched"`, and a `coverage.` table).
- [ ] **Step 2: Run** `DATABASE_URL=... npx vitest run packages/db-types`. Expected: FAIL, script missing.
- [ ] **Step 3: Implement** `generate.ts`: call kysely-codegen programmatically or via its CLI with `--dialect postgres --include-pattern "(raw|nhl|nst|xref|coverage).*" --out-file src/db.ts`, then remove partition children (filter by the snapshot's parent list, or pass `--exclude-pattern` built from `pg_inherits`). Convert each `.schemas/*.schema.json` with json-schema-to-typescript (`bannerComment` fixed text, no timestamp) into `src/sources/<name>.ts`; write `constants.ts` from `constants.json`. Add `.schemas/` and `dist/` to `.gitignore`.
- [ ] **Step 4: Run** `make types`, then the tests, then `npm run build -w packages/db-types && npm run typecheck`. Expected: PASS, `dist/index.d.ts` exists.
- [ ] **Step 5: Commit** generated output and scripts: `feat(db-types): generate @kaelenb/retropuck-db from schema and models (#13)`

### Task 5: Semver bump from snapshots

**Files:**
- Create: `packages/db-types/scripts/bump.ts`
- Test: `packages/db-types/scripts/bump.test.ts`

**Interfaces:**
- Consumes: `Snapshot` from Task 4.
- Produces: `bumpKind(prev: Snapshot, next: Snapshot): "major" | "minor" | "none"` and `nextVersion(prevVersion: string | null, prev: Snapshot | null, next: Snapshot): string | null` (null means do not publish).

- [ ] **Step 1: Write the failing tests:** identical snapshots give `none`; same columns in a different key order give `none`; added column gives `minor`; added table gives `minor`; dropped column gives `major`; dropped table gives `major`; type change `integer` to `bigint` gives `major`; `nullable: false` to `true` gives `major`; `true` to `false` gives `minor`. `nextVersion(null, null, s)` is `"0.1.0"`; `nextVersion("1.4.2", a, b)` is `"2.0.0"` for major, `"1.5.0"` for minor, `null` for none.
- [ ] **Step 2: Run** `npx vitest run packages/db-types/scripts/bump.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** both functions (major wins over minor; compare by key lookup, never by position).
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat(db-types): semver bump from schema snapshots (#13)`

### Task 6: `types-fresh` check and publish workflow

**Files:**
- Modify: `.github/workflows/ci.yml`
- Create: `.github/workflows/publish-db-types.yml`, `packages/db-types/scripts/publish.ts`, `.npmrc` (registry mapping only, no token)
- Modify: `docs/superpowers/specs/2026-12-04-data-layer-design.md` (note the partition exclusion and nullable rule), `.claude/skills/typescript-app/SKILL.md` (TS alias setup, `make types`)

**Interfaces:**
- Consumes: Tasks 3 to 5.
- Produces: CI job `types-fresh`: Postgres 18 service (same as `test-data`), `uv sync --frozen`, `npm ci`, `make types`, then `git diff --exit-code packages/db-types`. On failure it prints "Generated types are stale. Run `make types` and commit."
- Produces: `publish.ts` CLI: fetches the latest published version's `schema-snapshot.json` (via `npm view @kaelenb/retropuck-db version` and `npm pack`; a 404 or E404 means none), calls `nextVersion`, and if non-null sets `version` in `package.json` and runs `npm publish`. Logs the decision.
- `.npmrc`: `@kaelenb:registry=https://npm.pkg.github.com`. The token comes from `setup-node`'s `registry-url` and `NODE_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}`.

- [ ] **Step 1: Add the `types-fresh` job.** Prove it fails: on the branch, add a throwaway comment column to a migration copy locally, run the job's steps, see the diff fail; revert.
- [ ] **Step 2: Add `publish-db-types.yml`:** `on: push: branches: [master], paths: [data/migrations/**, data/retropuck/sources/**, packages/db-types/**]` plus `workflow_dispatch`; `permissions: { contents: read, packages: write }`; steps: checkout, setup-uv, setup-node with `registry-url: https://npm.pkg.github.com`, Postgres service, `make types`, `npm run build -w packages/db-types`, `node packages/db-types/scripts/publish.ts`. Concurrency group `publish-db-types`, no cancel.
- [ ] **Step 3: Verify locally** that `publish.ts --dry-run` against the sandbox database prints `would publish 0.1.0` (no prior package). Run all checks: `npm run lint && npm run format:check && npm run typecheck && npm test && npm run build`, and `cd data && uv run pytest -q && uv run pyright`. Expected: all pass.
- [ ] **Step 4: Update docs and skill** as listed above.
- [ ] **Step 5: Commit** `ci: types-fresh check and GitHub Packages publish for db-types (#13)`. After merge, ask Kaelen to add `types-fresh`, `test-api-web` and `build` to the master ruleset's required checks, and confirm the first publish run.
