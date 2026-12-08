#!/usr/bin/env bash
# Keep /opt/retro-puck/.env in step with the deploy's secrets, without ever printing them.
# - Creates the file (mode 600) on first deploy, with a generated POSTGRES_PASSWORD.
# - Sets NST_API_KEY from the environment when it is non-empty; otherwise keeps the file's value.
# The key is read from the environment, never from argv, so it doesn't show up in `ps`.
set -euo pipefail

ENV_FILE="${ENV_FILE:-/opt/retro-puck/.env}"
umask 077
mkdir -p "$(dirname "$ENV_FILE")"

if [[ ! -f "$ENV_FILE" ]]; then
  {
    echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)"
    echo "NST_API_KEY="
    echo "WEB_PORT=8080"
  } >"$ENV_FILE"
  echo "created $ENV_FILE with a generated POSTGRES_PASSWORD"
fi

if [[ -n "${NST_API_KEY:-}" ]]; then
  tmp="$(mktemp "$ENV_FILE.XXXXXX")"
  awk 'BEGIN { key = ENVIRON["NST_API_KEY"]; done = 0 }
       /^NST_API_KEY=/ { print "NST_API_KEY=" key; done = 1; next }
       { print }
       END { if (!done) print "NST_API_KEY=" key }' "$ENV_FILE" >"$tmp"
  mv "$tmp" "$ENV_FILE"
  echo "NST_API_KEY set from the deploy secret"
else
  echo "no NST_API_KEY secret; keeping the existing value"
fi
chmod 600 "$ENV_FILE"
