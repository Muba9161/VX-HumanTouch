#!/usr/bin/env bash
# vorldx-hub: Version commands. History comes straight from Forgejo; restore
# and revert go through the companion, the one place that builds restore and
# undo pull requests (the web buttons and the employee CLI use it too).

repo_option() { # args... -> sets REPO (default the hub) and ARGS without --repo
  REPO="$VX_ORG/$VX_HUB_REPO"
  ARGS=()
  while (($#)); do
    case "$1" in
      --repo) REPO="${2:-}"; shift 2 ;;
      *) ARGS+=("$1"); shift ;;
    esac
  done
  [[ "$REPO" =~ ^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$ ]] || vx_fail "--repo must be <owner>/<repo>"
}

# history <path> [--repo owner/name]
cmd_history() {
  local REPO
  local -a ARGS
  repo_option "$@"
  need_args 1 history "${ARGS[@]}"
  local path="${ARGS[0]#/}" out
  out="$(api GET "/repos/$REPO/commits?path=$(uri "$path")&limit=50&stat=false&verification=false&files=false")"
  [[ "$(jq length <<<"$out")" -gt 0 ]] || vx_fail "No history for $path in $REPO (check the path: it is case-sensitive)."
  printf '%-10s %-17s %-14s %s\n' VERSION DATE AUTHOR MESSAGE
  jq -r '.[] | [.sha[0:10], (.commit.author.date | .[0:16] | sub("T"; " ")),
      (.author.login // .commit.author.name), (.commit.message | split("\n")[0])] | @tsv' <<<"$out" \
    | while IFS=$'\t' read -r v d a m; do printf '%-10s %-17s %-14s %s\n' "$v" "$d" "$a" "$m"; done
  vx_info "restore one with: vorldx-hub restore-file \"$path\" <version>"
}

reason_option() { # args... -> sets REASON and REST
  REASON=""
  REST=()
  while (($#)); do
    case "$1" in
      --reason) REASON="${2:-}"; shift 2 ;;
      *) REST+=("$1"); shift ;;
    esac
  done
}

# restore-file <path> <version> [--reason "..."] [--repo owner/name]
cmd_restore_file() {
  local REPO REASON
  local -a ARGS REST
  repo_option "$@"
  reason_option "${ARGS[@]}"
  need_args 2 restore-file "${REST[@]}"
  [[ "${REST[1]}" =~ ^[0-9a-f]{7,64}$ ]] || vx_fail "Version must be a commit id from 'vorldx-hub history', e.g. 3f9c2ab."
  local out
  out="$(companion_api POST /vorldx/api/versions/restore "$(jq -n --arg r "$REPO" --arg p "${REST[0]#/}" \
    --arg v "${REST[1]}" --arg why "${REASON:-Restored by an admin with vorldx-hub}" \
    '{repo:$r, path:$p, version:$v, reason:$why}')")"
  vx_info "pull request #$(jq -r .pr_number <<<"$out"): $(jq -r .pr_url <<<"$out")"
  vx_info "a maintainer approves it like any other change; the newer version stays in history"
}

# revert-pr <number> [--reason "..."] [--repo owner/name]
cmd_revert_pr() {
  local REPO REASON
  local -a ARGS REST
  repo_option "$@"
  reason_option "${ARGS[@]}"
  need_args 1 revert-pr "${REST[@]}"
  [[ "${REST[0]}" =~ ^[0-9]+$ ]] || vx_fail "Give the pull request number, e.g. 65."
  local out
  out="$(companion_api POST /vorldx/api/versions/undo "$(jq -n --arg r "$REPO" --argjson n "${REST[0]}" \
    --arg why "${REASON:-Undone by an admin with vorldx-hub}" '{repo:$r, pr:$n, reason:$why}')")"
  vx_info "pull request #$(jq -r .pr_number <<<"$out") undoes #${REST[0]}: $(jq -r .pr_url <<<"$out")"
}
