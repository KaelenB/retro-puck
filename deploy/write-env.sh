#!/usr/bin/env bash
# Keep /opt/retro-puck/.env in step with the deploy's secrets, without ever printing them.
# - Creates the file (mode 600) on first deploy, with a generated POSTGRES_PASSWORD.
# - Sets NST_API_KEY, RETRO_PUCK_ADMIN_KEY and WEB_PORT from the environment when non-empty;
#   otherwise keeps the file's values.
# The key is read from the environment, never from argv, so it doesn't show up in `ps`.
set -euo pipefail

ENV_FILE="${ENV_FILE:-/opt/retro-puck/.env}"
umask 077
mkdir -p "$(dirname "$ENV_FILE")"

if [[ ! -f "$ENV_FILE" ]]; then
  {
    echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)"
    echo "NST_API_KEY="
    echo "WEB_PORT=8095"
  } >"$ENV_FILE"
  echo "created $ENV_FILE with a generated POSTGRES_PASSWORD"
fi

# set_var NAME [quote]: write NAME=<value of $NAME> into the file, replacing any existing line.
# The value is read by awk from the environment, so it never appears in argv or output.
# With "quote", the value is single-quoted so Compose takes it literally (no $ interpolation).
set_var() {
  local tmp
  if [[ "${2:-}" == quote && "${!1}" == *"'"* ]]; then
    echo "$1 contains a single quote, which .env can't hold literally; not written" >&2
    exit 1
  fi
  tmp="$(mktemp "$ENV_FILE.XXXXXX")"
  VAR_NAME="$1" QUOTE="${2:-}" awk 'BEGIN { name = ENVIRON["VAR_NAME"]; value = ENVIRON[name]; done = 0
                 if (ENVIRON["QUOTE"] == "quote") value = "\047" value "\047" }
       index($0, name "=") == 1 { print name "=" value; done = 1; next }
       { print }
       END { if (!done) print name "=" value }' "$ENV_FILE" >"$tmp"
  mv "$tmp" "$ENV_FILE"
}

if [[ -n "${NST_API_KEY:-}" ]]; then
  set_var NST_API_KEY quote
  echo "NST_API_KEY set from the deploy secret"
else
  echo "no NST_API_KEY secret; keeping the existing value"
fi

if [[ -n "${RETRO_PUCK_ADMIN_KEY:-}" ]]; then
  set_var RETRO_PUCK_ADMIN_KEY quote
  echo "RETRO_PUCK_ADMIN_KEY set from the deploy secret"
else
  echo "no RETRO_PUCK_ADMIN_KEY secret; keeping the existing value (API stays locked if empty)"
fi

if [[ -n "${WEB_PORT:-}" ]]; then
  export WEB_PORT
  set_var WEB_PORT
  echo "WEB_PORT=$WEB_PORT"
fi
chmod 600 "$ENV_FILE"
