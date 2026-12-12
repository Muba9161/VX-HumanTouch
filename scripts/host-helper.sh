#!/usr/bin/env bash
#
# VorldX host helper: the companion's only way to run privileged commands.
#
# systemd starts it as root once per connection on /run/vorldx/host.sock
# (vorldx-host.socket, Accept=yes; only the vorldx group may connect), with the
# connection on stdin and stdout. It reads ONE request line:
#
#   {"cmd":"add-user","args":["asha","asha@vorldx.com","marketing"],
#    "opts":{"name":"Asha Rao"},"actor":"doc"}
#
# checks it against the fixed list below (command, argument count and the
# pattern of every argument), runs it, and answers with ONE JSON document:
#
#   {"ok":true,"exit":0,"stdout":"...","stderr":"..."}
#
# Everything else is refused. The companion checks who may ask (Executive-Admins
# for the admin console, a valid one-time code for mint-token); this helper
# limits what can be asked: it never touches the super admin, the sync bot or
# any site admin, and it has no command that runs arbitrary input. Every
# request is logged to the journal: journalctl -t vorldx-host
set -euo pipefail
umask 077
export LC_ALL=C.UTF-8

HERE="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"
# shellcheck source=../deploy/lib/common.sh
. "$HERE/../deploy/lib/common.sh"
# shellcheck source=lib/api.sh
. "$HERE/lib/api.sh"

HUB="$HERE/vorldx-hub.sh"
MAX_REQUEST=65536
RESPONDED=0

log() { printf '%s\n' "$*" >&2; } # stderr goes to the journal, not the socket

respond() { # ok exit stdout stderr
  # shellcheck disable=SC2034 # read by the EXIT trap
  RESPONDED=1
  jq -cn --argjson ok "$1" --argjson e "$2" --arg o "$3" --arg r "$4" \
    '{ok:$ok, exit:$e, stdout:$o, stderr:$r}'
}

refuse() {
  log "refused: $1"
  respond false 64 "" "$1"
  exit 0
}

# Whatever happens, the companion gets an answer it can parse.
trap 'if ((RESPONDED == 0)); then respond false 70 "" "The server helper failed. See: journalctl -t vorldx-host"; fi' EXIT

# --- argument patterns ----------------------------------------------------------

is_user() { valid_username "$1"; }
is_slug() { valid_slug "$1"; }
is_email() { [[ "$1" != -* ]] && valid_email "$1"; }
is_name() { [[ -n "$1" && ${#1} -le 80 && "$1" != -* && "$1" =~ ^[[:print:]]+$ ]]; }
is_url() { [[ -z "$1" || "$1" =~ ^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._-]+){2}(\.git)?/?$ ]]; }
is_host() { [[ "$1" =~ ^(github|forgejo|folder)$ ]]; }
is_date() { [[ "$1" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}(_[0-9]{4})?$ ]]; }

check() { # pattern value label
  "is_$1" "$2" || refuse "Invalid $3: '$2'"
}

count() { # min max
  ((${#ARGS[@]} >= $1 && ${#ARGS[@]} <= $2)) || refuse "$CMD takes $1 to $2 arguments, got ${#ARGS[@]}"
}

opt() { jq -r --arg k "$1" '.opts[$k] // empty | tostring' <<<"$REQUEST"; }

# The super admin, the sync bot and site admins are managed on the server only.
protected_user() {
  [[ "${1,,}" == "${VX_ADMIN_USER,,}" || "${1,,}" == "${VX_BOT_USER,,}" ]] && return 0
  local info
  info="$(VX_API_QUIET=1 api GET "/users/$(uri "$1")")" || refuse "No user '$1'."
  [[ "$(jq -r '.is_admin' <<<"$info")" == true ]]
}

# --- the request ------------------------------------------------------------------

REQUEST=""
IFS= read -r -n "$MAX_REQUEST" -t 15 REQUEST || [[ -n "$REQUEST" ]] || refuse "No request received."
jq -e 'type == "object" and (.cmd | type == "string")
  and ((.args // []) | type == "array" and all(type == "string" and (test("[\\r\\n]") | not) and (index("\u0000") == null)))
  and ((.opts // {}) | type == "object")' <<<"$REQUEST" >/dev/null 2>&1 \
  || refuse "Malformed request."
CMD="$(jq -r .cmd <<<"$REQUEST")"
ACTOR="$(jq -r '.actor // "?"' <<<"$REQUEST")"
mapfile -d '' -t ARGS < <(jq -j '(.args // [])[] + "\u0000"' <<<"$REQUEST")
valid_username "$ACTOR" || ACTOR="?"
log "request from companion: actor=$ACTOR cmd=$CMD args=${#ARGS[@]}"

# Build the vorldx-hub argv for CMD, or handle it here and exit.
ARGV=()
case "$CMD" in
  add-user)
    count 2 3
    check user "${ARGS[0]}" username
    check email "${ARGS[1]}" email
    [[ -z "${ARGS[2]:-}" ]] || check slug "${ARGS[2]}" division
    ARGV=(add-user "${ARGS[@]}" --json)
    name="$(opt name)"
    if [[ -n "$name" ]]; then
      check name "$name" name
      ARGV+=(--name "$name")
    fi
    [[ "$(opt maintainer)" == true ]] && ARGV+=(--maintainer)
    ;;
  list-users)
    count 0 0
    ARGV=(list-users --json)
    division="$(opt division)"
    if [[ -n "$division" ]]; then
      check slug "$division" division
      ARGV+=(--division "$division")
    fi
    ;;
  reset-password | disable-user)
    count 1 1
    check user "${ARGS[0]}" username
    protected_user "${ARGS[0]}" && refuse "${ARGS[0]} is managed on the server only."
    ARGV=("$CMD" "${ARGS[0]}")
    [[ "$CMD" == reset-password ]] && ARGV+=(--json)
    ;;
  move-user)
    count 2 2
    check user "${ARGS[0]}" username
    check slug "${ARGS[1]}" division
    ARGV=(move-user "${ARGS[@]}")
    ;;
  make-maintainer)
    count 1 1
    check user "${ARGS[0]}" username
    ARGV=(make-maintainer "${ARGS[0]}")
    ;;
  add-division | rename-division)
    count 2 2
    check slug "${ARGS[0]}" division
    check name "${ARGS[1]}" "division name"
    ARGV=("$CMD" "${ARGS[@]}")
    ;;
  archive-division)
    count 1 1
    check slug "${ARGS[0]}" division
    ARGV=(archive-division "${ARGS[0]}")
    ;;
  list-divisions | list-backups)
    count 0 0
    ARGV=("$CMD" --json)
    ;;
  link-project)
    count 3 3
    check slug "${ARGS[0]}" project
    check url "${ARGS[1]}" "repository URL"
    check host "${ARGS[2]}" host
    by="$(opt by)"
    check user "$by" username
    ARGV=(link-project "${ARGS[@]}" --pr --by "$by" --json)
    division="$(opt division)"
    if [[ -n "$division" ]]; then
      check slug "$division" division
      ARGV+=(--division "$division")
    fi
    ;;
  unlink-project)
    count 1 1
    check slug "${ARGS[0]}" project
    ARGV=(unlink-project "${ARGS[0]}")
    ;;
  status)
    count 0 0
    ARGV=(status --json --write)
    ;;
  backup)
    # Minutes of work: hand it to the nightly unit and answer at once. The
    # console follows progress through last-backup.json.
    count 0 0
    systemctl start --no-block vorldx-backup.service
    log "backup started for $ACTOR"
    respond true 0 "started" ""
    exit 0
    ;;
  restore-backup)
    # Stops the companion itself, so it runs as its own transient unit.
    count 1 1
    check date "${ARGS[0]}" date
    unit="vorldx-restore-$(date +%Y%m%d%H%M%S)"
    systemd-run --quiet --unit="$unit" --collect /usr/local/bin/vorldx-hub restore-backup "${ARGS[0]}" --yes
    log "restore of ${ARGS[0]} started for $ACTOR as $unit"
    respond true 0 "$unit" ""
    exit 0
    ;;
  mint-token)
    # user <username> <project>: the employee's CLI token, made when they redeem
    #   a one-time connect code.  project <project>: the project's own sync-bot
    #   token (the repo secret KNOWLEDGE_HUB_TOKEN), revoked by unlink-project.
    count 2 3
    case "${ARGS[0]}" in
      user)
        count 3 3
        check user "${ARGS[1]}" username
        check slug "${ARGS[2]}" project
        protected_user "${ARGS[1]}" && refuse "No CLI tokens for ${ARGS[1]}."
        info="$(api GET "/users/$(uri "${ARGS[1]}")")"
        [[ "$(jq -r '.prohibit_login' <<<"$info")" != true ]] || refuse "${ARGS[1]} is disabled."
        token="$(vx_mint_token "${ARGS[1]}" "vorldx-cli-${ARGS[2]}" "$VX_WORK_SCOPES")"
        ;;
      project)
        count 2 2
        check slug "${ARGS[1]}" project
        token="$(vx_mint_token "$VX_BOT_USER" "sync-${ARGS[1]}" "$VX_WORK_SCOPES")"
        ;;
      *) refuse "mint-token takes 'user' or 'project'." ;;
    esac
    log "token minted for $ACTOR: ${ARGS[*]}"
    respond true 0 "$token" ""
    exit 0
    ;;
  *)
    refuse "Unknown command: $CMD"
    ;;
esac

# --- run it -------------------------------------------------------------------------

out="$(mktemp)"
err="$(mktemp)"
trap 'rm -f "$out" "$err"; if ((RESPONDED == 0)); then respond false 70 "" "The server helper failed. See: journalctl -t vorldx-host"; fi' EXIT
code=0
VX_FROM_COMPANION=1 "$HUB" "${ARGV[@]}" >"$out" 2>"$err" </dev/null || code=$?
log "done: cmd=$CMD exit=$code"
# Colour codes are for terminals; the console shows plain text.
respond "$( ((code == 0)) && echo true || echo false)" "$code" \
  "$(sed 's/\x1b\[[0-9;]*m//g' "$out")" "$(sed 's/\x1b\[[0-9;]*m//g' "$err")"
