#!/usr/bin/env bash
# vorldx-hub: Division commands. Divisions are folders under divisions/<slug>/
# in the Knowledge Hub, each with a div-<slug> team that reviews it.

DIVISION_UNITS='["repo.code","repo.issues","repo.pulls","repo.releases","repo.wiki","repo.projects","repo.packages","repo.actions"]'

division_team_body() { # name description permission
  jq -n --arg n "$1" --arg d "$2" --arg p "$3" --argjson units "$DIVISION_UNITS" '
    {name:$n, description:$d, permission:$p, includes_all_repositories:false,
     can_create_org_repo:false, units_map: ($units | map({(.): $p}) | add)}'
}

valid_display_name() { [[ -n "$1" && "$1" != *$'\n'* && ${#1} -le 80 ]]; }

# add-division <slug> "<Name>"
cmd_add_division() {
  need_args 2 add-division "$@"
  local slug="$1" name="$2" id dir folder
  valid_slug "$slug" || vx_fail "'$slug' is not a valid slug: lowercase letters, digits and hyphens, e.g. legal or field-ops."
  valid_display_name "$name" || vx_fail "Give the division a name of up to 80 characters."

  id="$(team_id "$VX_ORG" "div-$slug")"
  if [[ -z "$id" ]]; then
    id="$(api POST "/orgs/$VX_ORG/teams" "$(division_team_body "div-$slug" \
      "$name division. Reviews for divisions/$slug/." write)" | jq -r .id)"
    api PUT "/teams/$id/repos/$VX_ORG/$VX_HUB_REPO" >/dev/null
    vx_ok "Team div-$slug created with write access to $VX_HUB_REPO"
  else
    api PUT "/teams/$id/repos/$VX_ORG/$VX_HUB_REPO" >/dev/null
    vx_ok "Team div-$slug exists with write access to $VX_HUB_REPO"
  fi

  dir="$(workspace_repo "$VX_HUB_REPO")"
  folder="$dir/divisions/$slug"
  if [[ -d "$folder" ]]; then
    vx_info "divisions/$slug/ exists: content left as it is"
  else
    [[ -d "$dir/_system/DIVISION-TEMPLATE" ]] || vx_fail "The hub has no _system/DIVISION-TEMPLATE/ (run deploy/bootstrap.sh)."
    install -d "$dir/divisions"
    cp -R "$dir/_system/DIVISION-TEMPLATE" "$folder"
    seed_fill "$folder" DIVISION_NAME "$name" DIVISION_SLUG "$slug"
    [[ -f "$folder/AGENTS.md" ]] || cp "$folder/CLAUDE.md" "$folder/AGENTS.md"
    vx_ok "divisions/$slug/ scaffolded from _system/DIVISION-TEMPLATE/"
  fi

  # Forgejo reads CODEOWNERS patterns as anchored regular expressions.
  local rule="divisions/$slug/.*" owners="@$VX_ORG/div-$slug @$VX_ORG/Knowledge-Maintainers"
  if ! grep -qE "^divisions/${slug}/\\.\\*[[:space:]]" "$dir/CODEOWNERS" 2>/dev/null; then
    printf '%-24s %s\n' "$rule" "$owners" >>"$dir/CODEOWNERS"
    vx_ok "CODEOWNERS: /divisions/$slug/ $owners"
  fi

  if ! api_all "/repos/$VX_ORG/$VX_HUB_REPO/labels" | jq -e --arg n "$slug" 'any(.[]; .name == $n)' >/dev/null; then
    api POST "/repos/$VX_ORG/$VX_HUB_REPO/labels" "$(jq -n --arg n "$slug" --arg d "$name" \
      '{name:$n, color:"#46ada3", description:("Division: " + $d)}')" >/dev/null
  fi

  workspace_commit_push "$dir" "feat: scaffold division workspace for $slug"
  vx_info "division $slug ready: add people with vorldx-hub add-user <username> <email> $slug"
}

archived_patterns() {
  VX_API_QUIET=1 api GET "/repos/$VX_ORG/$VX_HUB_REPO/branch_protections/main" 2>/dev/null \
    | jq -r '.protected_file_patterns // ""'
}

# list-divisions [--json]
cmd_list_divisions() {
  local json=0 dir slug name files members archived rows='[]' protected
  [[ "${1:-}" == "--json" ]] && json=1
  dir="$(workspace_repo "$VX_HUB_REPO")"
  protected="$(archived_patterns)"
  for slug in $(find "$dir/divisions" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' 2>/dev/null | sort); do
    name="$(sed -n 's/^# //p' "$dir/divisions/$slug/README.md" 2>/dev/null | head -n1)"
    files="$(git -C "$dir" ls-files "divisions/$slug" | grep -cvE '/\.gitkeep$|/(README|CLAUDE|AGENTS)\.md$' || true)"
    members="$(api_all "/teams/$(team_id "$VX_ORG" "div-$slug")/members" 2>/dev/null | jq length || echo 0)"
    archived=false
    [[ ";$protected;" == *";divisions/$slug/**;"* ]] && archived=true
    rows="$(jq --arg s "$slug" --arg n "${name:-$slug}" --argjson f "${files:-0}" --argjson m "${members:-0}" \
      --argjson a "$archived" '. + [{slug:$s, name:$n, files:$f, members:$m, archived:$a}]' <<<"$rows")"
  done
  if ((json)); then
    printf '%s\n' "$rows"
    return 0
  fi
  printf '%-20s %-32s %8s %6s %s\n' SLUG NAME MEMBERS FILES ""
  jq -r '.[] | [.slug, .name, .members, .files, (if .archived then "archived" else "" end)] | @tsv' <<<"$rows" \
    | while IFS=$'\t' read -r s n m f a; do printf '%-20s %-32s %8s %6s %s\n' "$s" "$n" "$m" "$f" "$a"; done
}

# rename-division <slug> "<New name>"
cmd_rename_division() {
  need_args 2 rename-division "$@"
  local slug="$1" name="$2" dir folder f id
  valid_display_name "$name" || vx_fail "Give the division a name of up to 80 characters."
  dir="$(workspace_repo "$VX_HUB_REPO")"
  folder="$dir/divisions/$slug"
  [[ -d "$folder" ]] || vx_fail "No division '$slug' in the hub. See: vorldx-hub list-divisions"
  # Only the first heading of each guide changes; the folder keeps its slug.
  for f in README.md CLAUDE.md AGENTS.md; do
    [[ -f "$folder/$f" ]] || continue
    NAME="$name" awk 'BEGIN{done=0} !done && /^# / { sub(/^# [^:]*/, "# " ENVIRON["NAME"]); done=1 } { print }' \
      "$folder/$f" >"$folder/$f.tmp" && mv "$folder/$f.tmp" "$folder/$f"
  done
  id="$(team_id "$VX_ORG" "div-$slug")"
  [[ -n "$id" ]] && api PATCH "/teams/$id" "$(jq -n --arg d "$name division. Reviews for divisions/$slug/." \
    --arg n "div-$slug" '{name:$n, description:$d}')" >/dev/null
  workspace_commit_push "$dir" "docs: rename division $slug to $name"
}

# archive-division <slug>
cmd_archive_division() {
  need_args 1 archive-division "$@"
  local slug="$1" dir folder protected id body
  dir="$(workspace_repo "$VX_HUB_REPO")"
  folder="$dir/divisions/$slug"
  [[ -d "$folder" ]] || vx_fail "No division '$slug' in the hub. See: vorldx-hub list-divisions"
  protected="$(archived_patterns)"
  if [[ ";$protected;" == *";divisions/$slug/**;"* ]]; then
    vx_info "divisions/$slug/ is already archived"
    return 0
  fi
  # The note goes in before the folder is locked: afterwards nobody can push to it.
  if ! grep -q '^> \*\*Archived' "$folder/README.md" 2>/dev/null; then
    { printf '> **Archived on %s.** This folder is read-only; nothing was deleted.\n\n' "$(TZ=$VX_TZ date '+%-d %b %Y')"
      cat "$folder/README.md"; } >"$folder/README.md.tmp" && mv "$folder/README.md.tmp" "$folder/README.md"
    workspace_commit_push "$dir" "docs: archive division $slug"
  fi
  body="$(jq -n --arg p "${protected:+$protected;}divisions/$slug/**" '{protected_file_patterns:$p}')"
  api PATCH "/repos/$VX_ORG/$VX_HUB_REPO/branch_protections/main" "$body" >/dev/null
  id="$(team_id "$VX_ORG" "div-$slug")"
  [[ -n "$id" ]] && api PATCH "/teams/$id" "$(division_team_body "div-$slug" \
    "[Archived] divisions/$slug/ is read-only." read)" >/dev/null
  vx_info "divisions/$slug/ is now read-only; the team keeps read access"
}
