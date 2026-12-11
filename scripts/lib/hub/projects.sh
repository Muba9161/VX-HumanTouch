#!/usr/bin/env bash
# vorldx-hub: Projects and sync commands.
#
# The hub's _system/project-repo-map.json routes hub -> project sync and is
# kept here. Connect codes, the connected-project registry, the sync log and
# the daily logs live in the companion service, which these commands call.

MAP_FILE="_system/project-repo-map.json"

# owner/repo from a URL on this portal, or empty.
forgejo_repo_path() {
  local url="${1%.git}" base="$VX_URL/"
  url="${url%/}"
  [[ "$url" == "$base"* ]] || return 1
  local path="${url#"$base"}"
  [[ "$path" =~ ^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$ ]] || return 1
  printf '%s' "$path"
}

# Open (or reuse) a pull request on the hub from BRANCH; prints "number url".
hub_pull_request() { # branch title body
  local existing
  existing="$(api GET "/repos/$VX_ORG/$VX_HUB_REPO/pulls?state=open&limit=50" \
    | jq -r --arg b "$1" '.[] | select(.head.ref == $b) | "\(.number) \(.html_url)"' | head -n1)"
  if [[ -n "$existing" ]]; then
    printf '%s' "$existing"
    return 0
  fi
  api POST "/repos/$VX_ORG/$VX_HUB_REPO/pulls" "$(jq -n --arg h "$1" --arg t "$2" --arg b "$3" \
    '{head:$h, base:"main", title:$t, body:$b}')" | jq -r '"\(.number) \(.html_url)"'
}

# link-project <slug> <repo-url> <github|forgejo|folder> [--pr --by <username> --division <slug>] [--json]
cmd_link_project() {
  local pr=0 by="" division="" json=0
  local -a pos=()
  while (($#)); do
    case "$1" in
      --pr) pr=1; shift ;;
      --by) by="${2:-}"; shift 2 ;;
      --division) division="${2:-}"; shift 2 ;;
      --json) json=1; shift ;;
      -*) vx_fail "Unknown option: $1" ;;
      *) pos+=("$1"); shift ;;
    esac
  done
  need_args 3 link-project "${pos[@]}"
  local slug="${pos[0]}" url="${pos[1]}" host="${pos[2]}" repo_path="" dir entry changed=false
  valid_slug "$slug" || vx_fail "'$slug' is not a valid project slug: lowercase letters, digits and hyphens."
  [[ "$host" =~ ^(github|forgejo|folder)$ ]] || vx_fail "Host must be github, forgejo or folder."
  [[ -z "$by" ]] || valid_username "$by" || vx_fail "'$by' is not a valid username."
  [[ -z "$division" ]] || valid_slug "$division" || vx_fail "'$division' is not a valid division slug."
  case "$host" in
    github) [[ "$url" =~ ^https://github\.com/[A-Za-z0-9._-]+/[A-Za-z0-9._-]+(\.git)?/?$ ]] \
      || vx_fail "Expected https://github.com/<owner>/<repo>, got $url" ;;
    forgejo)
      repo_path="$(forgejo_repo_path "$url")" || vx_fail "Expected $VX_URL/<owner>/<repo>, got $url"
      api_exists "/repos/$repo_path" || vx_fail "No repository $repo_path on this portal."
      # The bot opens the hub -> project pull requests there.
      api PUT "/repos/$repo_path/collaborators/$(uri "$VX_BOT_USER")" '{"permission":"write"}' >/dev/null
      url="$VX_URL/$repo_path" ;;
    folder) url="" ;;
  esac

  dir="$(workspace_repo "$VX_HUB_REPO")"
  [[ -f "$dir/$MAP_FILE" ]] || printf '{}\n' >"$dir/$MAP_FILE"
  entry="$(jq -n --arg h "$host" --arg u "${url%.git}" --arg by "${by:-$VX_ADMIN_USER}" --arg d "$division" \
    '{host:$h, url:$u, branch:"main", connected_by:$by, division:$d}')"
  if ! jq -e --arg s "$slug" --argjson e "$entry" '.[$s] == $e' "$dir/$MAP_FILE" >/dev/null; then
    jq --arg s "$slug" --argjson e "$entry" '.[$s] = $e' "$dir/$MAP_FILE" >"$dir/$MAP_FILE.tmp"
    mv "$dir/$MAP_FILE.tmp" "$dir/$MAP_FILE"
    changed=true
  fi
  # projects/<slug>/ starts with its log folder; the rest arrives with the
  # project's first sync (a README here would collide with the project's own).
  local log_readme="$dir/projects/$slug/project-development-log/README.md"
  if [[ ! -f "$log_readme" ]]; then
    install -d "$(dirname "$log_readme")"
    cp "$VX_SEEDS/project-kit/project-development-log/README.md" "$log_readme"
    changed=true
  fi

  local message="chore: register $slug in project-repo-map [skip-sync]" number="" link=""
  if [[ "$changed" == true && $pr -eq 1 ]]; then
    local branch="projects/register-$slug"
    hub_git "$dir" checkout --quiet -B "$branch"
    hub_git "$dir" add -A
    hub_git "$dir" commit --quiet -m "$message"
    hub_git "$dir" push --quiet --force origin "$branch"
    read -r number link < <(hub_pull_request "$branch" "$message" \
      "Connects **$slug**${by:+ for @$by}${division:+ (division $division)}: adds it to \`$MAP_FILE\` and creates \`projects/$slug/\`.")
    hub_git "$dir" checkout --quiet main
    ((json)) || vx_ok "$MAP_FILE updated · projects/$slug/ created · pull request #$number"
  elif [[ "$changed" == true ]]; then
    hub_git "$dir" add -A
    hub_git "$dir" commit --quiet -m "$message"
    hub_git "$dir" push --quiet origin HEAD:main
    ((json)) || vx_ok "$MAP_FILE updated · projects/$slug/ created · pushed to main"
  else
    ((json)) || vx_ok "$slug is already linked to ${url:-a folder}"
  fi
  if ((json)); then
    jq -n --arg s "$slug" --argjson c "$changed" --arg n "$number" --arg l "$link" \
      '{slug:$s, changed:$c, pr_number:(if $n == "" then null else ($n|tonumber) end), pr_url:(if $l == "" then null else $l end)}'
    return 0
  fi
  # Linked by hand (not through a connect code): say what the project still needs.
  if ((pr == 0)); then
    case "$host" in
      github)
        local token_file="/root/$slug-KNOWLEDGE_HUB_TOKEN.txt"
        (umask 077 && vx_mint_token "$VX_BOT_USER" "sync-$slug" "$VX_WORK_SCOPES" >"$token_file")
        vx_next "In the GitHub repo, add secret KNOWLEDGE_HUB_TOKEN (value in $token_file), then copy .github/workflows/push-knowledge-to-hub.yml"
        ;;
      forgejo) vx_next "In $repo_path, copy .forgejo/workflows/push-knowledge-to-hub.yml (the organisation secret KNOWLEDGE_HUB_TOKEN covers it)" ;;
      folder) vx_next "The folder syncs with vorldx sync once someone connects it" ;;
    esac
    vx_info "Simpler: vorldx-hub connect-code <username> $slug gives a developer one command that does all of it."
  fi
}

# Revoke the tokens minted for a project: the sync bot's (sync-<slug>-<time>)
# and every employee CLI token made by its connect codes (vorldx-cli-<slug>-<time>).
# Forgejo's token API needs each owner's password, so this goes to the database.
revoke_project_tokens() { # slug
  local slug="$1" sql db
  valid_slug "$slug" || return 1
  sql="DELETE FROM access_token WHERE (uid = (SELECT id FROM \"user\" WHERE lower_name = '${VX_BOT_USER,,}') AND name LIKE 'sync-${slug}-%') OR name LIKE 'vorldx-cli-${slug}-%';"
  db="$(vx_env_get FORGEJO_DB_TYPE)"
  if [[ "$db" == postgres ]]; then
    sudo -u postgres psql -qtA -d forgejo -c "$sql" >/dev/null
  else
    sqlite3 "$FORGEJO_WORK/data/forgejo.db" "${sql//\"user\"/\`user\`}"
  fi
}

# connect-code <username> <project> [--division <slug>] [--host github|forgejo|folder]
cmd_connect_code() {
  local division="" host="" json=0
  local -a pos=()
  while (($#)); do
    case "$1" in
      --division) division="${2:-}"; shift 2 ;;
      --host) host="${2:-}"; shift 2 ;;
      --json) json=1; shift ;;
      -*) vx_fail "Unknown option: $1" ;;
      *) pos+=("$1"); shift ;;
    esac
  done
  need_args 2 connect-code "${pos[@]}"
  require_user "${pos[0]}"
  valid_slug "${pos[1]}" || vx_fail "'${pos[1]}' is not a valid project slug."
  local out
  out="$(companion_api POST /vorldx/api/connect/codes "$(jq -n --arg u "${pos[0]}" --arg p "${pos[1]}" \
    --arg d "$division" --arg h "$host" '{for_user:$u, project:$p, division:$d, host:$h}')")"
  if ((json)); then
    printf '%s\n' "$out"
    return 0
  fi
  vx_info "one-time code for ${pos[0]} · ${pos[1]} (works once, expires $(jq -r .expires_at <<<"$out"))"
  printf '\n    %s\n\n' "$(jq -r .command <<<"$out")"
}

# list-projects [--json]
cmd_list_projects() {
  local out
  out="$(companion_api GET /vorldx/api/projects)"
  if [[ "${1:-}" == "--json" ]]; then
    printf '%s\n' "$out"
    return 0
  fi
  printf '%-22s %-9s %-16s %7s %-20s %s\n' PROJECT HOST "CONNECTED BY" FILES "LAST SYNC" STATUS
  jq -r '.projects[] | [.slug, .host, (.connected_by // "-"), (.files // 0), (.last_sync_at // "never" | .[0:16] | sub("T"; " ")), .status] | @tsv' <<<"$out" \
    | while IFS=$'\t' read -r s h b f l st; do printf '%-22s %-9s %-16s %7s %-20s %s\n' "$s" "$h" "$b" "$f" "$l" "$st"; done
}

# resync <project>
cmd_resync() {
  need_args 1 resync "$@"
  valid_slug "$1" || vx_fail "'$1' is not a valid project slug."
  companion_api POST "/vorldx/api/projects/$1/resync" '{}' | jq -r '.message // .'
}

# unlink-project <project>
cmd_unlink_project() {
  need_args 1 unlink-project "$@"
  local slug="$1" dir
  valid_slug "$slug" || vx_fail "'$slug' is not a valid project slug."
  dir="$(workspace_repo "$VX_HUB_REPO")"
  if [[ -f "$dir/$MAP_FILE" ]] && jq -e --arg s "$slug" 'has($s)' "$dir/$MAP_FILE" >/dev/null; then
    jq --arg s "$slug" 'del(.[$s])' "$dir/$MAP_FILE" >"$dir/$MAP_FILE.tmp" && mv "$dir/$MAP_FILE.tmp" "$dir/$MAP_FILE"
    workspace_commit_push "$dir" "chore: unlink $slug from project-repo-map [skip-sync]"
  else
    vx_info "$slug is not in $MAP_FILE"
  fi
  revoke_project_tokens "$slug" && vx_info "sync tokens for $slug revoked"
  # When the companion itself asked (admin console), it records the disconnect.
  if [[ -z "${VX_FROM_COMPANION:-}" ]]; then
    companion_api POST "/vorldx/api/projects/$slug/disconnect" '{"unlinked":true}' >/dev/null || vx_warn "companion not updated"
  fi
  vx_info "$slug no longer syncs; projects/$slug/ stays in the hub"
}

# Send a digest by mail when SMTP is configured: to Executive-Admins and
# Knowledge-Maintainers. Uses curl's SMTP client; no local mail server needed.
mail_digest() { # subject file
  local host port user pass from rcpts
  host="$(vx_env_get SMTP_HOST || true)"
  [[ -n "$host" ]] || return 0
  port="$(vx_env_get SMTP_PORT || echo 587)"
  user="$(vx_env_get SMTP_USER || true)"
  pass="$(vx_env_get SMTP_PASSWORD || true)"
  from="$(vx_env_get SMTP_FROM || echo "noreply@$VX_DOMAIN")"
  rcpts="$(for t in Executive-Admins Knowledge-Maintainers; do
    api_all "/teams/$(team_id "$VX_ORG" "$t")/members" | jq -r '.[].login'
  done | sort -u | while read -r u; do api GET "/users/$(uri "$u")" | jq -r '.email // empty'; done)"
  [[ -n "$rcpts" ]] || return 0
  local scheme=smtp sender="${from##*<}"
  [[ "$port" == 465 ]] && scheme=smtps
  local -a args=(--ssl-reqd --url "$scheme://$host:$port" --mail-from "${sender%>}")
  local r
  for r in $rcpts; do args+=(--mail-rcpt "$r"); done
  { printf 'From: %s\r\nSubject: %s\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n' "$from" "$1"; cat "$2"; } \
    | curl -sS "${args[@]}" --config <(printf 'user = "%s:%s"\n' "$user" "$pass") --upload-file - \
    && vx_info "digest mailed to $(wc -w <<<"$rcpts") people"
}

# daily-digest [--week] [--save]
cmd_daily_digest() {
  local period=day save=0
  while (($#)); do
    case "$1" in
      --week) period=week; shift ;;
      --save) save=1; shift ;;
      *) vx_fail "Unknown option: $1" ;;
    esac
  done
  if ((save == 0)); then
    companion_api GET "/vorldx/api/logs/digest?period=$period&format=text"
    echo
    return 0
  fi
  local today periods=("$period") p file
  today="$(TZ=$VX_TZ date +%F)"
  # The 19:05 timer runs with --save: the day's digest, plus the week's on Friday.
  [[ "$period" == day && "$(TZ=$VX_TZ date +%u)" == 5 ]] && periods+=(week)
  install -d -m 750 -o "$VX_USER" -g "$VX_USER" "$VX_DATA_DIR/digests"
  for p in "${periods[@]}"; do
    file="$VX_DATA_DIR/digests/${today}$([[ $p == week ]] && echo _Weekly).md"
    companion_api GET "/vorldx/api/logs/digest?period=$p&format=text" >"$file"
    chown "$VX_USER:$VX_USER" "$file"
    vx_info "saved $file"
    mail_digest "VorldX daily digest · $(TZ=$VX_TZ date '+%A %-d %B')$([[ $p == week ]] && echo ' · week')" "$file" || vx_warn "mail not sent"
  done
}
