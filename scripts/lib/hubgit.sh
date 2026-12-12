#!/usr/bin/env bash
# Git working copies the admin tools use, under admin-workspace/. Source after
# deploy/lib/common.sh and scripts/lib/api.sh.
#
# Pushes go over loopback as the super admin, who is on the push whitelist of
# protected branches (Executive-Admins). The token reaches git through the
# environment of a one-line credential helper, never the command line.

# hub_git REPO-DIR git-args...
hub_git() {
  local dir="$1"
  shift
  VX_GIT_TOKEN="$(_vx_api_token)" git -C "$dir" \
    -c credential.helper= \
    -c "credential.helper=!f() { echo username=${VX_ADMIN_USER}; echo \"password=\$VX_GIT_TOKEN\"; }; f" \
    -c user.name="VorldX Hub Admin" -c user.email="$VX_ADMIN_EMAIL" \
    -c commit.gpgsign=false "$@"
}

# workspace_repo NAME -> path of an up-to-date clone of VorldX/NAME on main.
workspace_repo() {
  local name="$1" dir="$VX_ADMIN_WORKSPACE/$1"
  local url="$FORGEJO_HTTP/$VX_ORG/$name.git"
  install -d -m 700 "$VX_ADMIN_WORKSPACE"
  if [[ ! -d "$dir/.git" ]]; then
    hub_git "$VX_ADMIN_WORKSPACE" clone --quiet "$url" "$name" >&2
  fi
  hub_git "$dir" fetch --quiet --prune origin >&2
  if hub_git "$dir" rev-parse --verify --quiet origin/main >/dev/null; then
    hub_git "$dir" checkout --quiet -B main origin/main >&2
    hub_git "$dir" reset --quiet --hard origin/main >&2
    hub_git "$dir" clean -qfdx >&2
  else
    # Empty repository: start main locally.
    hub_git "$dir" checkout --quiet --orphan main 2>/dev/null || true
  fi
  hub_git "$dir" lfs install --local >/dev/null 2>&1 || true
  printf '%s' "$dir"
}

# workspace_commit_push DIR MESSAGE -> commits everything staged or changed and
# pushes main. Prints "no changes" and succeeds when there is nothing to commit.
workspace_commit_push() {
  local dir="$1" message="$2"
  hub_git "$dir" add -A
  if hub_git "$dir" diff --cached --quiet; then
    vx_info "no changes"
    return 0
  fi
  hub_git "$dir" commit --quiet -m "$message"
  hub_git "$dir" push --quiet origin HEAD:main
  vx_ok "Pushed to main  $message"
}
