---
name: typescript-app
description: Use when writing or reviewing TypeScript in api/, web/ or packages/db-types (Hono API, React/Vite app, generated Kysely types, ESLint/Prettier setup). Points to current docs and the project's TS conventions.
---

# TypeScript app (api/, web/, packages/)

Versions move fast. Before pinning a version or relying on an API you are unsure of,
check the official release notes linked below. Facts here were checked on 2026-12-04.

## Baseline (as of 2026-12-04)

- Node: use the current **Active LTS** (check https://nodejs.org/en/about/previous-releases);
  pin it in `.nvmrc` and `engines`.
- TypeScript **7** (native Go compiler) for `tsc` builds and type checks. TS 7.0 ships **no
  programmatic API**, so typescript-eslint must run on TS 6 via the `@typescript/typescript6`
  compatibility package (npm alias). Re-check this when TS 7.1 lands with its API.
- tsconfig: `strict: true` (default in 7), `module: esnext` / `moduleResolution: bundler`
  for web, `nodenext` for api. No `baseUrl`, no `esModuleInterop: false` (hard errors in 7).
- Web: React + **Vite 8** (Rolldown bundler). Replace Create React App entirely.
- API: Hono on Node, Kysely for queries, types from `@kaelenb/retropuck-db`.
- Lint/format: **ESLint 10** flat config (`eslint.config.ts`) with typescript-eslint;
  Prettier for formatting (ESLint does not format). Tests: Vitest.
- Workspace setup: root `typescript` is the npm alias `npm:@typescript/typescript6` (bin `tsc6`,
  used by typescript-eslint) and `@typescript/native` is `npm:typescript@7` (bin `tsc`, used for
  builds and checks). ESLint's TS config needs `jiti`. Node runs `.ts` scripts directly
  (type stripping), so script imports use `.ts` extensions.

## Conventions

- Never hand-edit `packages/db-types/src`; regenerate with `make types` after a migration or a
  source model change, and commit the output (the `types-fresh` check compares it).
- The API is read-only over Postgres. Writes happen only in the Python data layer.
- Validate every request param at the edge (Hono validator + zod); never trust query strings.
- Keep responses small and cacheable: send `Cache-Control`/ETag, paginate, query summary
  tables and materialized views, not raw play-by-play.
- No `any`; prefer `unknown` + narrowing. Exhaustive `switch` on unions with a `never` check.
- Retro UI (cards, recaps) must be original designs inspired by the era, not copies of a
  specific game's art, names or logos.

## Up-to-date references

- TypeScript release notes: https://devblogs.microsoft.com/typescript/
- TS 7.0 announcement (API/tooling limits): https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/
- Node release schedule: https://nodejs.org/en/about/previous-releases
- Vite: https://vite.dev/guide/ and https://vite.dev/blog/
- React: https://react.dev/
- Hono: https://hono.dev/docs/
- Kysely: https://kysely.dev/docs/intro and kysely-codegen: https://github.com/RobinBlomberg/kysely-codegen
- ESLint 10 migration: https://eslint.org/docs/latest/use/migrate-to-10.0.0
- typescript-eslint: https://typescript-eslint.io/getting-started
- Prettier: https://prettier.io/docs/
- Vitest: https://vitest.dev/guide/
