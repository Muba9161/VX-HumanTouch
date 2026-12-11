#!/usr/bin/env bash
# Shared settings and helpers for the deploy scripts. Source it; do not run it.
#
# Every path the server uses is defined here once, so provision, deploy,
# backup and the admin CLI always agree on where things live.

# shellcheck disable=SC2034  # variables are used by the scripts that source this file

VX_REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

# shellcheck source=../versions.env
. "$VX_REPO_DIR/deploy/versions.env"

VX_DOMAIN="${VX_DOMAIN:-vorldxhumantouch.com}"
VX_URL="https://${VX_DOMAIN}"
VX_TZ="Asia/Kolkata"

# Code and secrets
VX_APP_DIR="/opt/vorldx-human-touch"
VX_ENV_FILE="$VX_APP_DIR/.env"
VX_BACKUP_DIR="$VX_APP_DIR/backups"
VX_ADMIN_WORKSPACE="$VX_APP_DIR/admin-workspace"

# Forgejo (native binary, systemd service "forgejo", user "git")
FORGEJO_BIN="/usr/local/bin/forgejo"
FORGEJO_USER="git"
FORGEJO_HOME="/home/git"
FORGEJO_WORK="/var/lib/forgejo"
FORGEJO_CUSTOM="$FORGEJO_WORK/custom"
FORGEJO_CONF_DIR="/etc/forgejo"
FORGEJO_CONF="$FORGEJO_CONF_DIR/app.ini"
FORGEJO_HTTP="http://127.0.0.1:3000"
FORGEJO_SSH_PORT=2222

# Companion service (systemd "vorldx-companion", user "vorldx")
VX_USER="vorldx"
VX_DATA_DIR="/var/lib/vorldx"
VX_RUN_DIR="/run/vorldx"
VX_COMPANION_PORT=3100
VX_COMPANION_HTTP="http://127.0.0.1:${VX_COMPANION_PORT}"

# Forgejo Runner (systemd "forgejo-runner", user "forgejo-runner")
RUNNER_BIN="/usr/local/bin/forgejo-runner"
RUNNER_USER="forgejo-runner"
RUNNER_HOME="/var/lib/forgejo-runner"

# Accounts and repositories
VX_ORG="VorldX"
VX_ADMIN_USER="doc"
VX_ADMIN_EMAIL="admin@vorldx.com"
VX_BOT_USER="vorldx-sync-bot"
VX_BOT_EMAIL="vorldx-sync-bot@noreply.${VX_DOMAIN}"
VX_HUB_REPO="vorldx-knowledge-hub"
VX_VAULT_REPO="executive-vault"
VX_TEMPLATE_REPO="project-starter-template"

vx_log()  { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
vx_info() { printf '    %s\n' "$*"; }
vx_ok()   { printf '\033[32m✓\033[0m %s\n' "$*"; }   # a finished step, as on the canvas CLI screens
vx_next() { printf '\033[36m→\033[0m %s\n' "$*"; }   # what the admin does next
vx_warn() { printf '\033[1;33m!   %s\033[0m\n' "$*" >&2; }
vx_fail() { printf '\n\033[1;31m!!  %s\033[0m\n' "$*" >&2; exit 1; }

vx_require_root() { [[ $EUID -eq 0 ]] || vx_fail "Run as root (sudo -i)."; }

vx_require_cmd() {
  local c
  for c in "$@"; do command -v "$c" >/dev/null 2>&1 || vx_fail "Missing command: $c"; done
}

# Read KEY from the server .env without sourcing it (values may hold any byte).
vx_env_get() {
  local key="$1" file="${2:-$VX_ENV_FILE}"
  [[ -f "$file" ]] || return 1
  grep -E "^${key}=" "$file" | tail -n1 | cut -d= -f2-
}

# Set KEY=VALUE in the server .env, adding or replacing the line. The file is
# kept root-only (600) whatever its previous mode was.
vx_env_set() {
  local key="$1" value="$2" file="${3:-$VX_ENV_FILE}" tmp
  [[ "$key" =~ ^[A-Z][A-Z0-9_]*$ ]] || vx_fail "bad env key: $key"
  [[ "$value" != *$'\n'* ]] || vx_fail "env value for $key contains a newline"
  touch "$file"
  chmod 600 "$file"
  tmp="$(mktemp "${file}.XXXXXX")"
  grep -vE "^${key}=" "$file" >"$tmp" || true
  printf '%s=%s\n' "$key" "$value" >>"$tmp"
  chmod 600 "$tmp"
  mv "$tmp" "$file"
}

# Return the existing value, or generate, store and return a new random one.
vx_env_secret() {
  local key="$1" bytes="${2:-32}" value
  value="$(vx_env_get "$key" || true)"
  if [[ -z "$value" ]]; then
    value="$(openssl rand -hex "$bytes")"
    vx_env_set "$key" "$value"
  fi
  printf '%s' "$value"
}

# Run the Forgejo CLI as the service user against the live configuration.
vx_forgejo() {
  sudo -u "$FORGEJO_USER" -H "$FORGEJO_BIN" --config "$FORGEJO_CONF" --work-path "$FORGEJO_WORK" "$@"
}

# Scopes for every non-admin token: the sync bot's and each employee's CLI
# token. Enough to push branches, open pull requests and read who you are.
VX_WORK_SCOPES="write:repository,write:issue,read:user,read:organization"

# Mint a new access token for USER named NAME-<timestamp>; prints it.
vx_mint_token() { # user name scopes
  local t
  t="$(vx_forgejo admin user generate-access-token --username "$1" \
    --token-name "$2-$(date +%Y%m%d%H%M%S)" --scopes "$3" --raw | tail -n1 | tr -d '[:space:]')"
  [[ "$t" =~ ^[0-9a-f]{40}$ ]] || vx_fail "Could not mint a token for $1"
  printf '%s' "$t"
}

# Create a login role if missing and set its password. Through stdin, not -c:
# psql only interpolates :'pw' (safely quoted) there.
vx_pg_role() { # name password
  sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='$1'" | grep -q 1 \
    || sudo -u postgres psql -qc "CREATE ROLE \"$1\" LOGIN"
  printf 'ALTER ROLE "%s" PASSWORD :%s;\n' "$1" "'pw'" | sudo -u postgres psql -q -v pw="$2" >/dev/null
}

# Create a UTF-8 database if missing, owned (with its public schema) by owner.
vx_pg_db() { # name owner
  sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='$1'" | grep -q 1 \
    || sudo -u postgres createdb -O "$2" -E UTF8 --locale=C.UTF-8 -T template0 "$1"
  sudo -u postgres psql -q -d "$1" -c "ALTER SCHEMA public OWNER TO \"$2\"" >/dev/null
}

# Wait until an HTTP endpoint answers 2xx, or fail with the given unit's log.
vx_wait_http() {
  local url="$1" unit="$2" tries="${3:-60}" i
  for ((i = 1; i <= tries; i++)); do
    if curl -fsS --max-time 3 -o /dev/null "$url"; then
      vx_info "$url answered after ${i}s"
      return 0
    fi
    sleep 1
  done
  journalctl -u "$unit" -n 60 --no-pager || true
  vx_fail "$url did not answer within ${tries}s"
}
