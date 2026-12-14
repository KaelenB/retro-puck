# Deploying to the OptiPlex

Every push to `master` that passes CI builds three images (`retro-puck-data`, `retro-puck-api`, `retro-puck-web`), pushes them to ghcr.io, and deploys them on the OptiPlex through a self-hosted GitHub Actions runner. The deploy pulls the images, runs `alembic upgrade head`, and only then restarts the stack. A failed migration stops the deploy, and the old containers keep running.

The stack (`deploy/compose.yml`):

| Service   | What it does                                                                                       |
| --------- | -------------------------------------------------------------------------------------------------- |
| `db`      | Postgres 18, data in the `retro-puck_pgdata` volume                                                |
| `migrate` | One-shot `alembic upgrade head`, run by the deploy before `up`                                     |
| `acquire` | `retropuck acquire`: the budget-aware runner, restarts automatically                               |
| `api`     | Hono API on port 8787 (internal only)                                                              |
| `web`     | nginx serving the app on `WEB_PORT` (default 8095; 8080 is taken on the OptiPlex), proxying `/api` |

Backups: `.github/workflows/backup.yml` runs `pg_dump` nightly at 02:00 Edmonton time into `/opt/retro-puck/backups` and keeps 14 days.

## One-time setup on the OptiPlex

1. Install Docker Engine with the Compose plugin: <https://docs.docker.com/engine/install/>.
2. Create a dedicated user for the runner and let it use Docker. Membership in the `docker` group is root-equivalent, so use this account for nothing else.

   ```bash
   sudo useradd --create-home --shell /bin/bash ghrunner
   sudo usermod -aG docker ghrunner
   ```

3. Register the runner: GitHub, then the repo's **Settings > Actions > Runners > New self-hosted runner** (Linux, x64). Follow the commands it shows as `ghrunner`. When `config.sh` asks for labels, add `optiplex`. Then install it as a service:

   ```bash
   sudo ./svc.sh install ghrunner
   sudo ./svc.sh start
   ```

4. Create the config folder and give it to the runner:

   ```bash
   sudo mkdir -p /opt/retro-puck/backups
   sudo chown -R ghrunner:ghrunner /opt/retro-puck
   ```

   Each deploy runs `deploy/write-env.sh`, which keeps `/opt/retro-puck/.env` (mode 600) in step. The first deploy creates the file with a generated `POSTGRES_PASSWORD` and `WEB_PORT=8095`. Every deploy sets `NST_API_KEY` from the repo's `NST_API_KEY` Actions secret, so rotating the key means updating the secret and re-running the deploy. It also sets `WEB_PORT` from the `WEB_PORT` repo variable (default 8095), which the streamflix nginx route for `retro-puck.kaelenb.duckdns.org` proxies to. Never commit this file.

5. Run the first deploy: GitHub, **Actions > deploy > Run workflow** on `master`.
6. Nothing to run for the backlog. On start, `acquire` queues one `nhl.season` ledger row per NHL season. It works through them newest first within the NHL hourly cap: each one walks that season's club schedules (up to 32 calls) and adds its games and NST tables to the ledger. A matching `nhl.season_meta` row (one standings call) then fills the season's dates, games per team and each club's conference and division, which the standings page needs; seasons discovered before it existed get theirs queued on the next start. Hot refresh adds new games as they go final. `retropuck ledger sync` still exists to build the ledger in one go.

7. Open `https://retro-puck.kaelenb.duckdns.org` (or `http://<optiplex>:8095` on the LAN) to see the Coverage page.

## Access and controls

- The API and the UI are locked behind `RETRO_PUCK_ADMIN_KEY`, an Actions secret that each deploy writes into `/opt/retro-puck/.env`. Every API route except `/api/health` (used by the smoke test) needs it as `Authorization: Bearer <key>`. If the key is missing, the API answers 503 instead of serving data. The page asks for the key once and keeps it in the browser.
- The Coverage page has the acquisition controls: Pause or Resume, NHL calls per hour (0 to 3,600, which is 1 s spacing) and the share of NST's token allowance (0 to 100%). They live in `acq.control`, take effect within one unit of work, and survive restarts. NST's own limit (150 tokens per 5 minutes) is never exceeded.

## Hardening

- The runner only serves this private repo. Workflows that use it (`deploy`, `backup`) run only from `master` pushes, a schedule or a manual dispatch, never from pull requests.
- The `deploy` job uses the `production` environment. You can add a required reviewer or a branch rule to it in **Settings > Environments**.
- On the OptiPlex, secrets live only in `/opt/retro-puck/.env` (mode 600), written by the deploy from Actions secrets without echoing them. Images contain no secrets.
- Nothing is exposed beyond `WEB_PORT`. Postgres and the API are on the Compose network only. Public access (for example a Cloudflare Tunnel) is a later decision.

## Everyday commands

```bash
C="docker compose -p retro-puck"
$C ps                      # status
$C logs -f acquire         # watch the runner
$C exec db psql -U retropuck   # SQL shell
# Restore a backup into an empty database:
$C exec -T db pg_restore -U retropuck -d retropuck --clean < /opt/retro-puck/backups/<file>.dump
```
