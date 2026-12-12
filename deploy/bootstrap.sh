#!/usr/bin/env bash
#
# Phases 6 and 7: accounts, organisation, teams, repositories, protection,
# secrets, labels, the Knowledge Hub skeleton, and the companion's sign-in app.
# Idempotent: every step checks before it creates, and re-running repairs
# settings without touching content people have added.
#
#   bash deploy/bootstrap.sh
#   GITHUB_SYNC_TOKEN=ghp_... bash deploy/bootstrap.sh   # also hub -> GitHub sync
#
# Prints the super-admin credentials at the end (they are also in .env).
set -euo pipefail
# shellcheck source=lib/common.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"
# shellcheck source=../scripts/lib/api.sh
. "$VX_REPO_DIR/scripts/lib/api.sh"
# shellcheck source=../scripts/lib/hubgit.sh
. "$VX_REPO_DIR/scripts/lib/hubgit.sh"
# shellcheck source=../scripts/lib/kit.sh
. "$VX_REPO_DIR/scripts/lib/kit.sh"

vx_require_root
vx_require_cmd jq curl git git-lfs openssl
systemctl is-active --quiet forgejo || vx_fail "Forgejo is not running: run deploy/install-forgejo.sh first."

UNITS='["repo.code","repo.issues","repo.pulls","repo.releases","repo.wiki","repo.projects","repo.packages","repo.actions"]'

forgejo_user_exists() {
  vx_forgejo admin user list 2>/dev/null | awk 'NR > 1 {print $2}' | grep -qxF "$1"
}

# Token for USER, minted once and kept in .env under KEY.
mint_token() { # user env-key token-name scopes
  local v
  v="$(vx_env_get "$2" || true)"
  if [[ -z "$v" ]]; then
    v="$(vx_mint_token "$1" "$3" "$4")"
    vx_env_set "$2" "$v"
  fi
  printf '%s' "$v"
}

# ---------------------------------------------------------------------------
vx_log "1. Super admin: $VX_ADMIN_USER <$VX_ADMIN_EMAIL>"
ADMIN_PASSWORD="$(vx_env_get ADMIN_PASSWORD || true)"
if ! forgejo_user_exists "$VX_ADMIN_USER"; then
  [[ -n "$ADMIN_PASSWORD" ]] || { ADMIN_PASSWORD="$(openssl rand -base64 24 | tr -d '/+=' | cut -c1-24)Vx9"; vx_env_set ADMIN_PASSWORD "$ADMIN_PASSWORD"; }
  vx_forgejo admin user create --admin --username "$VX_ADMIN_USER" --email "$VX_ADMIN_EMAIL" \
    --password "$ADMIN_PASSWORD" --must-change-password=false >/dev/null
  vx_info "created"
else
  vx_info "exists"
fi
mint_token "$VX_ADMIN_USER" HUB_ADMIN_TOKEN vorldx-hub all >/dev/null
vx_info "admin API token in .env (HUB_ADMIN_TOKEN, server-only)"

vx_log "2. Sync bot: $VX_BOT_USER (not an admin)"
if ! forgejo_user_exists "$VX_BOT_USER"; then
  vx_forgejo admin user create --username "$VX_BOT_USER" --email "$VX_BOT_EMAIL" \
    --random-password --must-change-password=false >/dev/null
  vx_info "created"
else
  vx_info "exists"
fi
api PATCH "/admin/users/$(uri "$VX_BOT_USER")" "$(jq -n --arg l "$VX_BOT_USER" \
  '{login_name:$l, source_id:0, full_name:"VorldX Sync Bot", admin:false, visibility:"limited", prohibit_login:false}')" >/dev/null
KNOWLEDGE_HUB_TOKEN="$(mint_token "$VX_BOT_USER" KNOWLEDGE_HUB_TOKEN knowledge-hub "$VX_WORK_SCOPES")"
SYNC_BOT_TOKEN="$(mint_token "$VX_BOT_USER" SYNC_BOT_TOKEN hub-to-projects "$VX_WORK_SCOPES")"
vx_info "bot tokens in .env (KNOWLEDGE_HUB_TOKEN, SYNC_BOT_TOKEN)"

vx_log "3. Organisation: $VX_ORG"
if ! api_exists "/orgs/$VX_ORG"; then
  api POST /orgs "$(jq -n --arg o "$VX_ORG" \
    '{username:$o, full_name:"VorldX Industries Private Limited", visibility:"private",
      repo_admin_change_team_access:false, website:""}')" >/dev/null
  vx_info "created"
fi
api PATCH "/orgs/$VX_ORG" '{"full_name":"VorldX Industries Private Limited","visibility":"private"}' >/dev/null
vx_info "private, full name set"

vx_log "4. Teams"
ensure_team() { # name permission all-repos description
  local id body
  body="$(jq -n --arg n "$1" --arg p "$2" --argjson all "$3" --arg d "$4" --argjson units "$UNITS" '
    {name:$n, description:$d, permission:$p, includes_all_repositories:$all,
     can_create_org_repo:($p == "admin"),
     units_map: ($units | map({(.): (if $p == "admin" then "admin" else "write" end)}) | add)}')"
  id="$(team_id "$VX_ORG" "$1")"
  if [[ -z "$id" ]]; then
    id="$(api POST "/orgs/$VX_ORG/teams" "$body" | jq -r .id)"
    vx_info "$1: created ($2)"
  else
    api PATCH "/teams/$id" "$body" >/dev/null
    vx_info "$1: updated ($2)"
  fi
}
ensure_team Executive-Admins admin true \
  "Full control of the organisation. Only team that can open the Executive Vault and push straight to main."
ensure_team Knowledge-Maintainers write false \
  "Review and merge pull requests into the Knowledge Hub."
ensure_team General-Contributors write false \
  "Everyone. Can upload and propose changes, which need approval."
EXEC_ID="$(team_id "$VX_ORG" Executive-Admins)"
api PUT "/teams/$EXEC_ID/members/$(uri "$VX_ADMIN_USER")" >/dev/null
vx_info "$VX_ADMIN_USER is in Executive-Admins"

vx_log "5. Repositories"
ensure_repo() { # name description
  if ! api_exists "/repos/$VX_ORG/$1"; then
    api POST "/orgs/$VX_ORG/repos" "$(jq -n --arg n "$1" --arg d "$2" \
      '{name:$n, description:$d, private:true, auto_init:false, default_branch:"main"}')" >/dev/null
    vx_info "$1: created"
  else
    vx_info "$1: exists"
  fi
  api PATCH "/repos/$VX_ORG/$1" "$(jq -n --arg d "$2" '{description:$d, private:true,
    default_branch:"main", default_merge_style:"squash", default_delete_branch_after_merge:true,
    allow_squash_merge:true, allow_merge_commits:true, allow_rebase:false, allow_rebase_explicit:false,
    has_pull_requests:true}')" >/dev/null
}
ensure_repo "$VX_HUB_REPO" "VorldX Knowledge Hub: company knowledge, division workspaces and connected projects"
ensure_repo "$VX_VAULT_REPO" "Executive Vault: Executive-Admins only"
ensure_repo "$VX_TEMPLATE_REPO" "Start every new project here: AI rules, shared-knowledge-hub/, daily log and sync workflows"
api PATCH "/repos/$VX_ORG/$VX_TEMPLATE_REPO" '{"template":true}' >/dev/null

for team in Knowledge-Maintainers General-Contributors; do
  tid="$(team_id "$VX_ORG" "$team")"
  api PUT "/teams/$tid/repos/$VX_ORG/$VX_HUB_REPO" >/dev/null
done
api PUT "/teams/$(team_id "$VX_ORG" General-Contributors)/repos/$VX_ORG/$VX_TEMPLATE_REPO" >/dev/null
# The bot writes to the hub only (sync branches, daily logs); never the vault.
api PUT "/repos/$VX_ORG/$VX_HUB_REPO/collaborators/$(uri "$VX_BOT_USER")" '{"permission":"write"}' >/dev/null
vx_info "team access: maintainers -> hub; contributors -> hub, template; bot -> hub; vault -> Executive-Admins only"

vx_log "6. Content (first run only; existing content is never overwritten)"
seed_if_empty() { # repo builder-function message
  local dir stage
  dir="$(workspace_repo "$1")"
  if hub_git "$dir" rev-parse --verify --quiet HEAD >/dev/null; then
    vx_info "$1: already has content"
    return 0
  fi
  stage="$(mktemp -d)"
  "$2" "$stage"
  cp -R "$stage/." "$dir/"
  rm -rf "$stage"
  workspace_commit_push "$dir" "$3"
}
build_hub() { seed_copy "$VX_SEEDS/knowledge-hub" "$1"; }
build_vault() { seed_copy "$VX_SEEDS/executive-vault" "$1"; }
build_template() { kit_assemble_template "$1"; }
seed_if_empty "$VX_HUB_REPO" build_hub "chore: knowledge hub skeleton, AI rules and quickstart"
seed_if_empty "$VX_VAULT_REPO" build_vault "chore: executive vault structure"
seed_if_empty "$VX_TEMPLATE_REPO" build_template "chore: project starter template"

vx_log "7. Branch protection on main"
protect() { # repo json
  local body="$2"
  if VX_API_QUIET=1 api GET "/repos/$VX_ORG/$1/branch_protections/main" >/dev/null; then
    api PATCH "/repos/$VX_ORG/$1/branch_protections/main" "$body" >/dev/null
    vx_info "$1: updated"
  else
    api POST "/repos/$VX_ORG/$1/branch_protections" "$(jq '. + {rule_name:"main"}' <<<"$body")" >/dev/null
    vx_info "$1: created"
  fi
}
REVIEWED="$(jq -n '{
  enable_push:true, enable_push_whitelist:true, push_whitelist_teams:["Executive-Admins"],
  push_whitelist_deploy_keys:false,
  enable_merge_whitelist:true, merge_whitelist_teams:["Knowledge-Maintainers","Executive-Admins"],
  required_approvals:1, enable_approvals_whitelist:true,
  approvals_whitelist_teams:["Knowledge-Maintainers","Executive-Admins"],
  block_on_rejected_reviews:true, block_on_outdated_branch:true, dismiss_stale_approvals:false,
  require_signed_commits:false}')"
# Daily logs reach main without review so they arrive on time.
protect "$VX_HUB_REPO" "$(jq '. + {unprotected_file_patterns:"projects/*/project-development-log/**"}' <<<"$REVIEWED")"
protect "$VX_VAULT_REPO" "$(jq '. + {merge_whitelist_teams:["Executive-Admins"], approvals_whitelist_teams:["Executive-Admins"]}' <<<"$REVIEWED")"

vx_log "8. Labels on the hub"
ensure_label() { # name color description
  local existing
  existing="$(api_all "/repos/$VX_ORG/$VX_HUB_REPO/labels" | jq -r --arg n "$1" '.[] | select(.name == $n) | .id')"
  local body
  body="$(jq -n --arg n "$1" --arg c "$2" --arg d "$3" '{name:$n, color:$c, description:$d}')"
  if [[ -z "$existing" ]]; then
    api POST "/repos/$VX_ORG/$VX_HUB_REPO/labels" "$body" >/dev/null
  else
    api PATCH "/repos/$VX_ORG/$VX_HUB_REPO/labels/$existing" "$body" >/dev/null
  fi
  vx_info "$1"
}
ensure_label "Needs review" "#1d4fd8" "Waiting for a maintainer to look at it."
ensure_label "Changes requested" "#8a5a00" "The reviewer asked for edits. The author updates the same pull request."
ensure_label "Conflict" "#a3123a" "Someone else changed the same lines first. It must be fixed before merging."
ensure_label "Approved" "#1a7f5a" "Ready. A maintainer can merge it."
ensure_label "Sync" "#5b3fc4" "Opened automatically from a connected project."
ensure_label "Merged" "#4a5874" "Live on main. The branch is cleaned up."

vx_log "9. Actions secrets (never the super-admin token)"
put_secret() { # path name value
  api PUT "$1/$2" "$(jq -n --arg v "$3" '{data:$v}')" >/dev/null
  vx_info "$2 -> $1"
}
put_secret "/orgs/$VX_ORG/actions/secrets" KNOWLEDGE_HUB_TOKEN "$KNOWLEDGE_HUB_TOKEN"
put_secret "/repos/$VX_ORG/$VX_HUB_REPO/actions/secrets" SYNC_BOT_TOKEN "$SYNC_BOT_TOKEN"
GH_TOKEN_VALUE="${GITHUB_SYNC_TOKEN:-$(vx_env_get GITHUB_SYNC_TOKEN || true)}"
if [[ -n "$GH_TOKEN_VALUE" ]]; then
  vx_env_set GITHUB_SYNC_TOKEN "$GH_TOKEN_VALUE"
  put_secret "/repos/$VX_ORG/$VX_HUB_REPO/actions/secrets" GITHUB_SYNC_TOKEN "$GH_TOKEN_VALUE"
else
  vx_info "GITHUB_SYNC_TOKEN not given: hub -> GitHub sync stays off until it is"
fi

vx_log "10. Pull request label webhook -> companion"
HOOK_SECRET="$(vx_env_secret WEBHOOK_SECRET)"
HOOK_URL="$VX_COMPANION_HTTP/vorldx/api/webhooks/forgejo"
HOOK_BODY="$(jq -n --arg u "$HOOK_URL" --arg s "$HOOK_SECRET" '{type:"forgejo", active:true,
  branch_filter:"*",
  config:{url:$u, content_type:"json", secret:$s},
  events:["push","pull_request","pull_request_sync","pull_request_review_approved","pull_request_review_rejected"]}')"
HOOK_ID="$(api GET "/orgs/$VX_ORG/hooks" | jq -r --arg u "$HOOK_URL" '.[] | select(.config.url == $u) | .id' | head -n1)"
if [[ -z "$HOOK_ID" ]]; then
  api POST "/orgs/$VX_ORG/hooks" "$HOOK_BODY" >/dev/null
  vx_info "created"
else
  api PATCH "/orgs/$VX_ORG/hooks/$HOOK_ID" "$(jq 'del(.type)' <<<"$HOOK_BODY")" >/dev/null
  vx_info "updated"
fi

vx_log "11. Sign-in app for the companion (Forgejo OAuth2)"
REDIRECT="$VX_URL/vorldx/auth/callback"
APPS="$(api GET /user/applications/oauth2)"
APP_ID="$(jq -r '.[] | select(.name == "VorldX companion") | .id' <<<"$APPS" | head -n1)"
APP_CLIENT="$(jq -r '.[] | select(.name == "VorldX companion") | .client_id' <<<"$APPS" | head -n1)"
if [[ -n "$APP_ID" && "$APP_CLIENT" == "$(vx_env_get OAUTH_CLIENT_ID || true)" && -n "$(vx_env_get OAUTH_CLIENT_SECRET || true)" ]]; then
  APP="$(api PATCH "/user/applications/oauth2/$APP_ID" "$(jq -n --arg r "$REDIRECT" \
    '{name:"VorldX companion", redirect_uris:[$r], confidential_client:true, skip_secondary_authorization:true}')")"
  # Forgejo issues a new client secret whenever the app is updated: keep it, or sign-in breaks.
  NEW_SECRET="$(jq -r '.client_secret // empty' <<<"$APP")"
  [[ -z "$NEW_SECRET" ]] || vx_env_set OAUTH_CLIENT_SECRET "$NEW_SECRET"
  vx_info "exists (client $APP_CLIENT)"
else
  # The secret is shown only at creation, so an app without a stored secret is replaced.
  [[ -n "$APP_ID" ]] && api DELETE "/user/applications/oauth2/$APP_ID" >/dev/null
  APP="$(api POST /user/applications/oauth2 "$(jq -n --arg r "$REDIRECT" \
    '{name:"VorldX companion", redirect_uris:[$r], confidential_client:true, skip_secondary_authorization:true}')")"
  vx_env_set OAUTH_CLIENT_ID "$(jq -r .client_id <<<"$APP")"
  vx_env_set OAUTH_CLIENT_SECRET "$(jq -r .client_secret <<<"$APP")"
  vx_info "created (client $(jq -r .client_id <<<"$APP"))"
fi

vx_log "12. Companion settings"
bash "$VX_REPO_DIR/deploy/companion-env.sh"
if systemctl is-enabled --quiet vorldx-companion 2>/dev/null; then
  systemctl restart vorldx-companion
  vx_wait_http "$VX_COMPANION_HTTP/vorldx/api/health" vorldx-companion 60
else
  vx_info "companion not installed yet: deploy/deploy.sh starts it"
fi

vx_log "Bootstrap complete"
cat <<EOF

  Portal         $VX_URL
  Super admin    $VX_ADMIN_USER / $(vx_env_get ADMIN_PASSWORD)   (email $VX_ADMIN_EMAIL)
  Sync bot       $VX_BOT_USER (not an admin; tokens in .env only)
  Repositories   $VX_URL/$VX_ORG/$VX_HUB_REPO
                 $VX_URL/$VX_ORG/$VX_VAULT_REPO   (Executive-Admins only)
                 $VX_URL/$VX_ORG/$VX_TEMPLATE_REPO   (template)
  Clone (SSH)    ssh://git@$VX_DOMAIN:$FORGEJO_SSH_PORT/$VX_ORG/$VX_HUB_REPO.git

Store the admin password in the company password manager, then remove
ADMIN_PASSWORD from $VX_ENV_FILE if you prefer it not kept on the server.
EOF
