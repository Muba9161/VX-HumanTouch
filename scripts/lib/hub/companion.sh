#!/usr/bin/env bash
# Calls to the companion service for the commands whose data lives there
# (connect codes, connected projects, sync log, daily logs, versions).
#
# The companion authenticates every API caller by asking Forgejo who owns the
# token, exactly as it does for the employee CLI. vorldx-hub sends the super
# admin's token over loopback; the companion uses it for that one request and
# never stores it.

# companion_api METHOD PATH [JSON]  -> body on stdout; error message and
# return 1 on HTTP >= 400.
companion_api() {
  local method="$1" path="$2" data="${3:-}" out status body
  local -a args=(-sS -X "$method" -H 'Accept: application/json' -w $'\n%{http_code}'
    --config <(printf 'header = "Authorization: token %s"\n' "$(_vx_api_token)"))
  systemctl is-active --quiet vorldx-companion 2>/dev/null \
    || vx_fail "The companion service is not running (systemctl status vorldx-companion)."
  if [[ -n "$data" ]]; then
    args+=(-H 'Content-Type: application/json' --data-binary @-)
    out="$(printf '%s' "$data" | curl "${args[@]}" "$VX_COMPANION_HTTP$path")" || return 1
  else
    out="$(curl "${args[@]}" "$VX_COMPANION_HTTP$path")" || return 1
  fi
  status="${out##*$'\n'}"
  body="${out%$'\n'*}"
  [[ "$body" == "$status" ]] && body=""
  if ((status >= 400)); then
    # The companion answers errors as {"error":{"code":..., "message":...}}.
    printf '%s\n' "$(jq -r '(.error | if type == "object" then .message else . end) // .message // .' <<<"$body" 2>/dev/null \
      || printf '%s' "$body")" >&2
    return 1
  fi
  printf '%s' "$body"
}
