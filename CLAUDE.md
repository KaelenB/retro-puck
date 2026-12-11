# retro-puck

Hockey stats app: Python data layer (`data/`) owns the Postgres schema and imports; TypeScript API and React app (`api/`, `web/`) read from it via the generated `@kaelenb/retropuck-db` package.

- Design: `docs/superpowers/specs/2026-12-04-data-layer-design.md`
- UI design guide ("Wax Pack" retro card look, tokens, components): `docs/design/README.md`. Web styles use only the tokens in `web/src/styles/tokens.css`.
- Language skills: `.claude/skills/python-data`, `.claude/skills/typescript-app`, `.claude/skills/postgres-schema`. Load the matching one before writing code.
- NST data comes only from the official keyed API at `data.naturalstattrick.com`, through `retropuck.sources.nst.client`. It enforces NST's token budget: 10 tokens per request, 1800 standard tokens refilling 150 every 5 minutes, and 800 burst tokens refilling fully every 5 minutes. Never scrape `www.naturalstattrick.com`.
- The NST key is a secret. It lives in the `NST_API_KEY` env var or Actions secret, never in the repo, fixtures, logs, raw payload URLs or issues. The client sends it in the `nst-key` header, never in URLs; stored URLs also strip any `key` param.
- Throttle all nhle.com calls (1 s minimum between requests, exponential backoff on 429/5xx, follow redirects) and store raw payloads first; never refetch a completed game.
