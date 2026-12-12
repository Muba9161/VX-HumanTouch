#!/usr/bin/env bash
# vorldx-hub: People commands.

# Tmp-xxxx-xxxx-xxxx: 18 characters with upper, lower and digit (Forgejo's
# PASSWORD_COMPLEXITY) and no look-alike characters, so it can be read out or
# typed on a phone. The employee replaces it at first sign-in.
temp_password() {
  local p=""
  until [[ "$p" =~ [a-z] && "$p" =~ [A-Z] && "$p" =~ [2-9] ]]; do
    p="$(openssl rand -base64 48 | tr -dc 'A-HJ-NP-Za-km-z2-9' | cut -c1-12)"
  done
  printf 'Tmp-%s-%s-%s' "${p:0:4}" "${p:4:4}" "${p:8:4}"
}

ensure_member() { # team username
  local id
  id="$(team_id "$VX_ORG" "$1")"
  [[ -n "$id" ]] || vx_fail "Team $1 does not exist."
  api PUT "/teams/$id/members/$(uri "$2")" >/dev/null
}

division_team_exists() { [[ -n "$(team_id "$VX_ORG" "div-$1")" ]]; }

require_division() {
  valid_slug "$1" || vx_fail "Division '$1' is not a valid slug (lowercase letters, digits and hyphens)."
  division_team_exists "$1" || vx_fail "No division '$1'. Create it first: vorldx-hub add-division $1 \"<Name>\""
}

require_user() {
  valid_username "$1" || vx_fail "'$1' is not a valid username."
  user_exists "$1" || vx_fail "No user '$1'. Check the spelling with: vorldx-hub list-users"
}

share_block() { # username password
  cat <<EOF
┌──────────────── share with employee ────────────────┐
│ Portal     $VX_URL
│ Username   $1
│ Password   $2  (must change on first login)
└─────────────────────────────────────────────────────┘
EOF
}

# add-user <username> <email> [division] [--name "Full Name"] [--maintainer] [--json]
cmd_add_user() {
  local username="" email="" division="" name="" maintainer=0 json=0 created=false password=""
  local -a pos=()
  while (($#)); do
    case "$1" in
      --name) name="${2:-}"; shift 2 ;;
      --maintainer) maintainer=1; shift ;;
      --json) json=1; shift ;;
      -*) vx_fail "Unknown option: $1" ;;
      *) pos+=("$1"); shift ;;
    esac
  done
  need_args 2 add-user "${pos[@]}"
  username="${pos[0]}"
  email="${pos[1]}"
  division="${pos[2]:-}"
  valid_username "$username" || vx_fail "'$username' is not a valid username (letters, digits, . _ -; up to 39)."
  valid_email "$email" || vx_fail "'$email' is not a valid email address."
  [[ -z "$division" ]] || require_division "$division"

  if user_exists "$username"; then
    local current
    current="$(api GET "/users/$(uri "$username")" | jq -r '.email')"
    [[ "${current,,}" == "${email,,}" ]] || vx_warn "$username already exists with a different email ($current); not changed."
    ((json)) || vx_info "$username already has an account: password not changed."
  else
    password="$(temp_password)"
    api POST /admin/users "$(jq -n --arg u "$username" --arg e "$email" --arg n "$name" --arg p "$password" '
      {username:$u, email:$e, full_name:$n, password:$p, must_change_password:true,
       send_notify:false, visibility:"limited"}')" >/dev/null
    created=true
  fi

  ensure_member General-Contributors "$username"
  [[ -z "$division" ]] || ensure_member "div-$division" "$username"
  ((maintainer)) && ensure_member Knowledge-Maintainers "$username"

  if ((json)); then
    jq -n --arg u "$username" --arg e "$email" --arg d "$division" --arg p "$password" \
      --argjson c "$created" '{username:$u, email:$e, division:$d, created:$c, password:(if $c then $p else null end)}'
  elif [[ "$created" == true ]]; then
    vx_ok "Account created · added to General-Contributors${division:+, div-$division}$( ((maintainer)) && echo ', Knowledge-Maintainers')"
    share_block "$username" "$password"
  else
    vx_ok "Account exists · in General-Contributors${division:+, div-$division}$( ((maintainer)) && echo ', Knowledge-Maintainers')"
  fi
}

# bulk-users <file.csv>   rows: username,email,division_slug (header optional)
# New accounts' temporary passwords go to <file>-credentials.txt (root-only),
# not to the screen.
cmd_bulk_users() {
  need_args 1 bulk-users "$@"
  local file="$1" line n=0 rows=0 created=0 failed=0 username email division out creds
  [[ -r "$file" ]] || vx_fail "Cannot read $file"
  creds="${file%.*}-credentials.txt"
  (umask 077 && : >"$creds")
  printf '# VorldX Human Touch accounts from %s, %s. Portal: %s\n# Passwords are temporary: each person sets their own at first login.\n' \
    "$(basename "$file")" "$(TZ=$VX_TZ date '+%Y-%m-%d %H:%M')" "$VX_URL" >>"$creds"
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    n=$((n + 1))
    [[ -z "${line// /}" || "$line" == \#* ]] && continue
    IFS=',' read -r username email division _ <<<"$line"
    username="$(xargs <<<"$username")"
    email="$(xargs <<<"$email")"
    division="$(xargs <<<"${division:-}")"
    [[ $n -eq 1 && "${username,,}" == "username" ]] && continue
    rows=$((rows + 1))
    # A separate process, so each row keeps strict error handling (set -e is
    # suspended inside an if condition).
    if out="$("$SELF" add-user "$username" "$email" ${division:+"$division"} --json)"; then
      if [[ "$(jq -r .created <<<"$out")" == true ]]; then
        created=$((created + 1))
        printf '%-20s %-34s %-16s %s\n' "$username" "$email" "${division:--}" "$(jq -r .password <<<"$out")" >>"$creds"
      else
        printf '%-20s %-34s %-16s %s\n' "$username" "$email" "${division:--}" "(existing account, password unchanged)" >>"$creds"
      fi
    else
      vx_warn "line $n ($username) skipped"
      failed=$((failed + 1))
    fi
  done <"$file"
  vx_ok "$created of $rows accounts created · credentials saved to $creds"
  ((failed == 0)) || vx_warn "$failed row(s) skipped: see the messages above"
  ((failed == 0))
}

# Map of username -> division slug from the div-* teams, as JSON.
division_map() {
  local teams id slug members map='{}'
  teams="$(api_all "/orgs/$VX_ORG/teams")"
  while IFS=$'\t' read -r id slug; do
    [[ -n "$id" ]] || continue
    members="$(api_all "/teams/$id/members")"
    map="$(jq --arg d "$slug" --argjson m "$members" \
      'reduce $m[].login as $u (.; .[$u] = ((.[$u] // []) + [$d]))' <<<"$map")"
  done < <(jq -r '.[] | select(.name | startswith("div-")) | [.id, (.name | ltrimstr("div-"))] | @tsv' <<<"$teams")
  printf '%s' "$map"
}

# list-users [--division <slug>] [--json]
cmd_list_users() {
  local division="" json=0
  while (($#)); do
    case "$1" in
      --division) division="${2:-}"; shift 2 ;;
      --json) json=1; shift ;;
      *) vx_fail "Unknown option: $1" ;;
    esac
  done
  [[ -z "$division" ]] || require_division "$division"
  local users divisions maint rows
  users="$(api_all /admin/users)"
  divisions="$(division_map)"
  maint="$(api_all "/teams/$(team_id "$VX_ORG" Knowledge-Maintainers)/members" | jq '[.[].login]')"
  rows="$(jq --argjson d "$divisions" --argjson m "$maint" --arg bot "$VX_BOT_USER" --arg want "$division" '
    [ .[] | select(.login != $bot)
      | { username: .login, name: .full_name, email: .email,
          divisions: ($d[.login] // []),
          maintainer: ((.login as $l | $m | index($l)) != null),
          admin: .is_admin,
          last_login: (if (.last_login | startswith("0001")) then null else .last_login end),
          status: (if .is_admin then "Admin" elif .prohibit_login then "Disabled"
                   elif (.last_login | startswith("0001")) then "Not signed in" else "Active" end) }
      | select($want == "" or (.divisions | index($want)))
    ] | sort_by(.username)' <<<"$users")"
  if ((json)); then
    printf '%s\n' "$rows"
    return 0
  fi
  printf '%-20s %-32s %-18s %-17s %s\n' USERNAME EMAIL DIVISION "LAST SIGN-IN" STATUS
  jq -r '.[] | [.username, .email,
      ((.divisions | join(",")) + (if .maintainer then " (maint.)" else "" end) | if . == "" then "-" else . end),
      (.last_login // "never" | .[0:16] | sub("T"; " ")), .status] | @tsv' <<<"$rows" \
    | while IFS=$'\t' read -r u e d l s; do printf '%-20s %-32s %-18s %-17s %s\n' "$u" "$e" "$d" "$l" "$s"; done
  vx_info "$(jq length <<<"$rows") employees"
}

# reset-password <username> [--json]
cmd_reset_password() {
  local json=0
  [[ "${2:-}" == "--json" ]] && json=1
  need_args 1 reset-password "$@"
  require_user "$1"
  local password
  password="$(temp_password)"
  api PATCH "/admin/users/$(uri "$1")" "$(jq -n --arg u "$1" --arg p "$password" \
    '{login_name:$u, source_id:0, password:$p, must_change_password:true}')" >/dev/null
  if ((json)); then
    jq -n --arg u "$1" --arg p "$password" '{username:$u, password:$p}'
  else
    vx_ok "New temporary password for $1"
    share_block "$1" "$password"
  fi
}

# move-user <username> <division>
cmd_move_user() {
  need_args 2 move-user "$@"
  require_user "$1"
  require_division "$2"
  local id name
  while IFS=$'\t' read -r id name; do
    [[ -n "$id" && "$name" != "div-$2" ]] || continue
    if VX_API_QUIET=1 api GET "/teams/$id/members/$(uri "$1")" >/dev/null; then
      api DELETE "/teams/$id/members/$(uri "$1")" >/dev/null
      vx_info "left $name"
    fi
  done < <(api_all "/orgs/$VX_ORG/teams" | jq -r '.[] | select(.name | startswith("div-")) | [.id, .name] | @tsv')
  ensure_member "div-$2" "$1"
  vx_info "$1 is now in $2; their past work stays where it is"
}

# make-maintainer <username>
cmd_make_maintainer() {
  need_args 1 make-maintainer "$@"
  require_user "$1"
  ensure_member Knowledge-Maintainers "$1"
  vx_info "$1 can now approve and merge pull requests in the Knowledge Hub"
}

# disable-user <username>
cmd_disable_user() {
  need_args 1 disable-user "$@"
  require_user "$1"
  [[ "$1" != "$VX_ADMIN_USER" ]] || vx_fail "Refusing to disable the super admin."
  api PATCH "/admin/users/$(uri "$1")" "$(jq -n --arg u "$1" \
    '{login_name:$u, source_id:0, prohibit_login:true}')" >/dev/null
  vx_info "$1 can no longer sign in; everything they made is kept"
}
