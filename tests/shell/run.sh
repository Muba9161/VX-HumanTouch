#!/usr/bin/env bash
#
# Shell-script tests (npm run test:shell, and CI). Checks the syntax of every
# script, then the parts of the command lines that need no server: argument
# checks, parsers, the help table, the root helper's refusals and the connect
# script's file edits. Needs bash 4+, git and jq.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT" || exit 1
PASS=0
FAIL=0
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

ok() { PASS=$((PASS + 1)); }
bad() {
  FAIL=$((FAIL + 1))
  printf 'FAIL: %s\n' "$*" >&2
}
# eq <description> <expected> <actual>
eq() { if [[ "$2" == "$3" ]]; then ok; else bad "$1: expected [$2], got [$3]"; fi; }
# succeeds/fails <description> <command...>
succeeds() {
  local d="$1"
  shift
  if "$@" >/dev/null 2>&1; then ok; else bad "$d"; fi
}
fails() {
  local d="$1"
  shift
  if "$@" >/dev/null 2>&1; then bad "$d"; else ok; fi
}
contains() { if [[ "$3" == *"$2"* ]]; then ok; else bad "$1: [$3] does not contain [$2]"; fi; }

command -v jq >/dev/null || {
  echo "tests/shell: jq is required" >&2
  exit 1
}

# --- every script parses ----------------------------------------------------------
mapfile -t SCRIPTS < <(git ls-files '*.sh' 'scripts/kit/vorldx' 'scripts/kit/vorldx-hub-sync' 2>/dev/null)
if ((${#SCRIPTS[@]} == 0)); then # not a checkout, or nothing committed yet
  mapfile -t SCRIPTS < <(find . \( -path ./node_modules -o -path ./local-docs \) -prune -o \
    \( -name '*.sh' -o -path ./scripts/kit/vorldx -o -path ./scripts/kit/vorldx-hub-sync \) -type f -print)
fi
((${#SCRIPTS[@]} > 20)) && ok || bad "expected more than 20 scripts, found ${#SCRIPTS[@]}"
for f in "${SCRIPTS[@]}"; do succeeds "bash -n $f" bash -n "$f"; done

# --- shared validators (scripts/lib/api.sh) -------------------------------------
(
  # shellcheck source=../../deploy/lib/common.sh
  . deploy/lib/common.sh
  # shellcheck source=../../scripts/lib/api.sh
  . scripts/lib/api.sh
  for s in crm-app a billing-api-2; do valid_slug "$s" || exit 1; done
  for s in CRM -crm crm- crm_app "crm app" ""; do valid_slug "$s" && exit 2; done
  valid_username meera && valid_username Rahul.K && ! valid_username "-x" && ! valid_username "a b" || exit 3
  valid_email ritu@vorldx.com && ! valid_email ritu@vorldx && ! valid_email "a b@x.com" || exit 4
  exit 0
)
eq "slug, username and email validators" 0 $?

# --- temporary passwords (scripts/lib/hub/people.sh) ------------------------------
if command -v openssl >/dev/null; then
  (
    . deploy/lib/common.sh
    . scripts/lib/hub/people.sh
    for _ in $(seq 1 25); do
      p="$(temp_password)"
      [[ "$p" =~ ^Tmp-[A-HJ-NP-Za-km-z2-9]{4}-[A-HJ-NP-Za-km-z2-9]{4}-[A-HJ-NP-Za-km-z2-9]{4}$ ]] || exit 1
      [[ "$p" =~ [a-z] && "$p" =~ [A-Z] && "${p#Tmp-}" =~ [2-9] ]] || exit 2
    done
  )
  eq "temp_password: Tmp-xxxx-xxxx-xxxx with upper, lower and digit" 0 $?
fi

# --- vorldx-hub help table --------------------------------------------------------
(
  . scripts/lib/hub/help.sh
  for e in "${HUB_COMMANDS[@]}"; do
    IFS='^' read -r g n u w x <<<"$e"
    [[ -n "$g" && -n "$n" && -n "$u" && -n "$w" && "$x" == "vorldx-hub $n"* ]] || exit 1
  done
  hub_known add-user && hub_known restore-backup && ! hub_known rm || exit 2
)
eq "every HUB_COMMANDS entry has group, name, usage, text and an example" 0 $?
out="$(bash scripts/vorldx-hub.sh help 2>&1)"
contains "vorldx-hub help lists the groups" "Backups and system" "$out"
out="$(bash scripts/vorldx-hub.sh help add-user 2>&1)"
contains "vorldx-hub help add-user shows an example" "Example:  vorldx-hub add-user" "$out"
fails "vorldx-hub rejects unknown commands" bash scripts/vorldx-hub.sh frobnicate

# --- root helper: refuses anything off its list -----------------------------------
helper() { printf '%s\n' "$1" | bash scripts/host-helper.sh 2>/dev/null; }
out="$(helper '{"cmd":"rm","args":["-rf","/"],"actor":"doc"}')"
eq "helper refuses unknown commands" "false" "$(jq -r .ok <<<"$out")"
contains "helper says why" "Unknown command" "$(jq -r .stderr <<<"$out")"
out="$(helper 'not json')"
eq "helper refuses malformed requests" "Malformed request." "$(jq -r .stderr <<<"$out")"
out="$(helper '{"cmd":"move-user","args":["meera\nx","sales"],"actor":"doc"}')"
eq "helper refuses arguments with line breaks" "Malformed request." "$(jq -r .stderr <<<"$out")"
out="$(helper '{"cmd":"move-user","args":["-rf","sales"],"actor":"doc"}')"
contains "helper checks argument patterns" "Invalid username" "$(jq -r .stderr <<<"$out")"
out="$(helper '{"cmd":"link-project","args":["crm-app","https://evil.example/a/b;rm","github"],"opts":{"by":"meera"},"actor":"meera"}')"
contains "helper checks repository URLs" "Invalid repository URL" "$(jq -r .stderr <<<"$out")"
out="$(helper '{"cmd":"restore-backup","args":["$(reboot)"],"actor":"doc"}')"
contains "helper checks backup dates" "Invalid date" "$(jq -r .stderr <<<"$out")"

# --- connect script helpers -------------------------------------------------------
sed -n -e '/^repo_path()/,/^}/p' -e '/^upsert_block()/,/^}/p' scripts/kit/connect.sh >"$TMP/connect-fns.sh"
(
  . "$TMP/connect-fns.sh"
  [[ "$(repo_path https://github.com/vorldx/crm-app.git github.com)" == vorldx/crm-app ]] || exit 1
  [[ "$(repo_path git@github.com:vorldx/crm-app.git github.com)" == vorldx/crm-app ]] || exit 2
  [[ "$(repo_path https://github.com/vorldx/crm-app/ github.com)" == vorldx/crm-app ]] || exit 3
  [[ "$(repo_path ssh://git@vorldxhumantouch.com:2222/VorldX/field-app.git vorldxhumantouch.com)" == VorldX/field-app ]] || exit 4
)
eq "connect.sh reads owner/repo from every remote style" 0 $?
(
  . "$TMP/connect-fns.sh"
  B="<!-- >>> VorldX Knowledge Hub >>> -->" E="<!-- <<< VorldX Knowledge Hub <<< -->"
  printf '%s\nnew rules\n%s\n' "$B" "$E" >"$TMP/block.md"
  printf '# My project\n\nOwn notes.\n\n%s\nold rules\n%s\n' "$B" "$E" >"$TMP/CLAUDE.md"
  upsert_block "$TMP/CLAUDE.md" "$TMP/block.md" "$B" "$E"
  first="$(cat "$TMP/CLAUDE.md")"
  upsert_block "$TMP/CLAUDE.md" "$TMP/block.md" "$B" "$E"
  [[ "$(cat "$TMP/CLAUDE.md")" == "$first" ]] || exit 1
  grep -q "Own notes." "$TMP/CLAUDE.md" && grep -q "new rules" "$TMP/CLAUDE.md" && ! grep -q "old rules" "$TMP/CLAUDE.md" || exit 2
  [[ "$(grep -c "$B" "$TMP/CLAUDE.md")" == 1 ]] || exit 3
  upsert_block "$TMP/AGENTS.md" "$TMP/block.md" "$B" "$E"
  cmp -s "$TMP/AGENTS.md" "$TMP/block.md" || exit 4
)
eq "connect.sh replaces its rules block once and keeps the project's own text" 0 $?

# --- the employee command ---------------------------------------------------------
out="$(bash scripts/kit/vorldx help 2>&1)"
contains "vorldx help lists sync" "vorldx sync" "$out"
contains "vorldx help lists restore" "vorldx restore" "$out"
contains "vorldx version" "vorldx " "$(bash scripts/kit/vorldx version)"
mkdir -p "$TMP/plain"
out="$(cd "$TMP/plain" && HOME="$TMP" bash "$ROOT/scripts/kit/vorldx" status 2>&1)"
eq "vorldx status outside a connected project fails" 1 "$?"
contains "vorldx explains how to connect" "not connected to VorldX" "$out"
fails "vorldx rejects unknown commands" bash scripts/kit/vorldx frobnicate

# --- the hub -> project sync engine -----------------------------------------------
out="$(bash scripts/kit/vorldx-hub-sync --after not-a-sha 2>&1)"
contains "vorldx-hub-sync checks its arguments" "--after must be a commit id" "$out"
out="$(bash scripts/kit/vorldx-hub-sync --project 'Bad;Slug' --after "$(printf 'a%.0s' {1..40})" 2>&1)"
contains "vorldx-hub-sync checks the project slug" "--project must be a project slug" "$out"

printf 'shell tests: %d passed, %d failed\n' "$PASS" "$FAIL"
((FAIL == 0))
