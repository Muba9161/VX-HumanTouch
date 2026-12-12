#!/usr/bin/env bash
# Forgejo REST API helpers for vorldx-hub and the bootstrap. Source after
# deploy/lib/common.sh. Needs curl and jq.
#
# Calls go to Forgejo over loopback with the super-admin API token from the
# root-only .env (HUB_ADMIN_TOKEN). The token is handed to curl through a file
# descriptor, never on the command line, so it cannot be read from `ps`.

# shellcheck disable=SC2034  # VX_API_STATUS is read by callers

VX_API_STATUS=""

_vx_api_token() {
  local t="${VX_API_TOKEN:-}"
  [[ -n "$t" ]] || t="$(vx_env_get HUB_ADMIN_TOKEN || true)"
  [[ -n "$t" ]] || vx_fail "No API token: HUB_ADMIN_TOKEN is not in $VX_ENV_FILE (run deploy/bootstrap.sh)."
  printf '%s' "$t"
}

# api METHOD PATH [JSON]
# Prints the response body. Returns 1 on HTTP >= 400 (body on stderr unless
# VX_API_QUIET=1). VX_API_STATUS holds the status code either way.
api() {
  local method="$1" path="$2" data="${3:-}" out
  local -a args=(-sS -X "$method" -H 'Accept: application/json' -w $'\n%{http_code}'
    --config <(printf 'header = "Authorization: token %s"\n' "$(_vx_api_token)"))
  if [[ -n "$data" ]]; then
    args+=(-H 'Content-Type: application/json' --data-binary @-)
    out="$(printf '%s' "$data" | curl "${args[@]}" "$FORGEJO_HTTP/api/v1$path")" || return 1
  else
    out="$(curl "${args[@]}" "$FORGEJO_HTTP/api/v1$path")" || return 1
  fi
  VX_API_STATUS="${out##*$'\n'}"
  local body="${out%$'\n'*}"
  [[ "$body" == "$VX_API_STATUS" ]] && body=""
  if ((VX_API_STATUS >= 400)); then
    [[ "${VX_API_QUIET:-0}" == 1 ]] || printf 'API %s %s -> %s %s\n' "$method" "$path" "$VX_API_STATUS" "$body" >&2
    return 1
  fi
  printf '%s' "$body"
}

# api_exists PATH -> 0 if GET returns 2xx, 1 on 404, fails on anything else.
api_exists() {
  VX_API_QUIET=1 api GET "$1" >/dev/null && return 0
  [[ "$VX_API_STATUS" == 404 ]] && return 1
  vx_fail "API GET $1 failed with HTTP $VX_API_STATUS"
}

# Every page of a list endpoint, as one JSON array.
api_all() {
  local path="$1" page=1 sep='?' chunk all='[]'
  [[ "$path" == *\?* ]] && sep='&'
  while :; do
    chunk="$(api GET "${path}${sep}limit=50&page=${page}")" || return 1
    [[ "$(jq 'length' <<<"$chunk")" -gt 0 ]] || break
    all="$(jq -s 'add' <(printf '%s' "$all") <(printf '%s' "$chunk"))"
    ((page++))
  done
  printf '%s' "$all"
}

# URL-encode one path segment.
uri() { jq -rn --arg v "$1" '$v|@uri'; }

# --- lookups ------------------------------------------------------------------

team_id() { # org team-name -> id (empty if absent)
  api_all "/orgs/$(uri "$1")/teams" | jq -r --arg n "$2" '.[] | select(.name == $n) | .id' | head -n1
}

user_exists() { api_exists "/users/$(uri "$1")"; }

# --- validation ---------------------------------------------------------------

valid_username() { [[ "$1" =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,38}$ ]]; }
valid_slug() { [[ "$1" =~ ^[a-z0-9][a-z0-9-]{0,48}[a-z0-9]$|^[a-z0-9]$ ]]; }
valid_email() { [[ "$1" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]]; }
