# retro-puck

Hockey stats app: Python data layer (`data/`) owns the Postgres schema and imports; TypeScript API and React app (`api/`, `web/`) read from it via the generated `@kaelenb/retropuck-db` package.

- Design: `docs/superpowers/specs/2026-12-04-data-layer-design.md`
- Language skills: `.claude/skills/python-data`, `.claude/skills/typescript-app`, `.claude/skills/postgres-schema`. Load the matching one before writing code.
- Never send automated requests to naturalstattrick.com. NST data comes only from exported CSVs.
- Throttle all nhle.com calls (2 s minimum between requests) and store raw payloads first.
