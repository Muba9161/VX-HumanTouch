#!/usr/bin/env bash
#
# VorldX Human Touch: connect an existing project to the Knowledge Hub.
#
# Your personal command from the hub (Connect a project) runs this script:
#
#   curl -fsSL https://vorldxhumantouch.com/c/<CODE> | bash
#
# The hub puts your name, the project, its division and two fresh tokens in
# front of this script (the code works once and expires in 15 minutes), so it
# asks nothing. Run from /connect.sh without a code, it asks for one.
#
# What it does, inside the project folder you run it in:
#   - creates shared-knowledge-hub/ (Docs, Decks, Media, SOPs) and
#     project-development-log/ (weekly/), each with a README
#   - adds Git LFS rules to .gitattributes for decks, PDFs, images and videos
#   - writes .vorldx/config.json (hub, project, division; no secrets)
#   - keeps your personal token in ~/.config/vorldx/credentials (600, never committed)
#   - adds the sync and daily-log workflows (.github/ or .forgejo/workflows/)
#   - saves the repository secret KNOWLEDGE_HUB_TOKEN (gh, the Forgejo API, or steps to do it)
#   - adds the hub rules to CLAUDE.md and AGENTS.md
#   - installs the vorldx command in ~/.local/bin and the 19:00 daily-log job
#   - registers the project in the hub (a pull request adding projects/<project>/)
#
# It only adds files. It never commits, never changes your code and never
# uploads anything except through the two folders above.
set -euo pipefail

: "${VX_HUB_URL:=https://vorldxhumantouch.com}"
: "${VX_HUB_REPO:=VorldX/vorldx-knowledge-hub}"

if [[ -t 1 && -z "${NO_COLOR:-}" ]]; then
  G=$'\033[32m' Y=$'\033[33m' R=$'\033[31m' B=$'\033[1m' DIM=$'\033[2m' N=$'\033[0m'
else
  G="" Y="" R="" B="" DIM="" N=""
fi
ok() { printf '%s✓%s %s\n' "$G" "$N" "$*"; }
warn() { printf '%s!%s %s\n' "$Y" "$N" "$*"; }
note() { printf '  %s%s%s\n' "$DIM" "$*" "$N"; }
die() {
  printf '%s✗%s %s\n' "$R" "$N" "$*" >&2
  exit 1
}

MARK_BEGIN="<!-- >>> VorldX Knowledge Hub >>> -->"
MARK_END="<!-- <<< VorldX Knowledge Hub <<< -->"
LFS_BEGIN="# >>> VorldX Knowledge Hub: large files in Git LFS >>>"
LFS_END="# <<< VorldX Knowledge Hub <<<"

# Without a personal code: ask for one and run the personal script.
ask_for_code() {
  local code=""
  [[ -r /dev/tty ]] || die "Get your personal command in the hub: $VX_HUB_URL/connect"
  printf 'One-time code from %s/connect: ' "$VX_HUB_URL" >/dev/tty
  read -r code </dev/tty || true
  code="$(printf '%s' "$code" | tr '[:lower:]' '[:upper:]' | tr -d '[:space:]')"
  [[ "$code" =~ ^[A-Z0-9]{4}-?[A-Z0-9]{4}$ ]] || die "That is not a code like K7Q2-M9XP."
  curl -fsSL "$VX_HUB_URL/c/$code" | bash
  exit "${PIPESTATUS[1]}"
}

kit() { # path-in-project-kit dest
  curl -fsSL --retry 2 -o "$2" "$VX_HUB_URL/vorldx/kit/project-kit/$1" \
    || die "Could not download $1 from $VX_HUB_URL. Check the internet connection and run the command again (get a new code first)."
}

# Replace the block between BEGIN and END markers in FILE with the block in
# SRC (which carries the same markers), or append it.
upsert_block() { # file src begin end
  local file="$1" tmp
  tmp="$(mktemp)"
  if [[ -f "$file" ]]; then
    awk -v b="$3" -v e="$4" '$0 == b {skip = 1; next} $0 == e {skip = 0; next} !skip' "$file" >"$tmp"
    # Keep one blank line between the file's own content and the block.
    if [[ -s "$tmp" && -n "$(tail -c 1 "$tmp")" ]]; then printf '\n' >>"$tmp"; fi
    if [[ -s "$tmp" && -n "$(tail -n 1 "$tmp")" ]]; then printf '\n' >>"$tmp"; fi
  fi
  cat "$2" >>"$tmp"
  mv "$tmp" "$file"
}

# owner/repo from a remote URL on HOST (https, scp-style or ssh:// with a port).
repo_path() { # url host
  local u="${1%/}"
  u="${u%.git}"
  u="${u#*"$2"}"
  u="${u#:}"
  u="${u#/}"
  [[ "$u" =~ ^[0-9]+/ ]] && u="${u#*/}"
  printf '%s' "$u"
}

main() {
  [[ -n "${VX_USER_TOKEN:-}" ]] || ask_for_code
  local hub_host="${VX_HUB_URL#*://}"
  for v in VX_USER VX_PROJECT VX_USER_TOKEN; do
    [[ -n "${!v:-}" ]] || die "This script is incomplete ($v missing). Get a new command at $VX_HUB_URL/connect"
  done
  [[ "$VX_PROJECT" =~ ^[a-z0-9][a-z0-9-]*$ ]] || die "Bad project name: $VX_PROJECT"
  command -v curl >/dev/null || die "curl is required."

  # Where we are: the Git repository's top, or this folder.
  local root in_git=0 remote="" host owner_repo="" repo_url=""
  if command -v git >/dev/null && root="$(git rev-parse --show-toplevel 2>/dev/null)"; then
    in_git=1
    remote="$(git -C "$root" remote get-url origin 2>/dev/null || true)"
  else
    root="$PWD"
  fi
  [[ "$root" != "$HOME" && "$root" != / ]] || die "Run this inside your project's folder, not in $root."
  cd "$root"

  case "$remote" in
    *github.com[:/]*) host=github owner_repo="$(repo_path "$remote" github.com)" ;;
    *"$hub_host"[:/]*) host=forgejo owner_repo="$(repo_path "$remote" "$hub_host")" ;;
    *) host=folder ;;
  esac
  if [[ "$host" != folder && ! "$owner_repo" =~ ^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$ ]]; then
    warn "Could not read the repository from the remote ($remote); treating it as a folder."
    host=folder
  fi
  case "$host" in
    github) repo_url="https://github.com/$owner_repo" ;;
    forgejo) repo_url="$VX_HUB_URL/$owner_repo" ;;
  esac
  local where
  case "$host" in github) where=GitHub ;; forgejo) where=Forgejo ;; *) where="a folder" ;; esac

  printf '%sVorldX Human Touch · connecting %s%s\n' "$B" "$VX_PROJECT" "$N"
  printf '%sSigned in as %s%s · %s (from your one-time code)%s\n\n' "$DIM" "$VX_USER" \
    "${VX_DIVISION:+ · division $VX_DIVISION}" "$where" "$N"
  if [[ -n "${VX_HOST:-}" && "$VX_HOST" != "$host" ]]; then
    note "The hub form said ${VX_HOST}; this folder is on ${where}, so that is used."
  fi
  if ((in_git == 0)) && [[ -n "$(find . -maxdepth 1 -name .git -print -quit)" ]]; then
    die "Git is not installed, but this is a Git project. Install Git, then run the command again."
  fi

  local tmp
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT

  # 1. The shared folder.
  local d
  for d in Docs Decks Media SOPs; do
    mkdir -p "shared-knowledge-hub/$d"
    [[ -n "$(ls -A "shared-knowledge-hub/$d")" ]] || : >"shared-knowledge-hub/$d/.gitkeep"
  done
  [[ -f shared-knowledge-hub/README.md ]] || kit shared-knowledge-hub/README.md shared-knowledge-hub/README.md
  ok "Created shared-knowledge-hub/  Docs/  Decks/  Media/  SOPs/  README.md"

  # 2. The daily log folder.
  mkdir -p project-development-log/weekly
  [[ -n "$(ls -A project-development-log/weekly)" ]] || : >project-development-log/weekly/.gitkeep
  [[ -f project-development-log/README.md ]] || kit project-development-log/README.md project-development-log/README.md
  ok "Created project-development-log/  (daily report at 19:00)"

  # 3. Git LFS for decks, PDFs, images and videos in the shared folder.
  kit gitattributes-lfs.txt "$tmp/lfs.txt"
  upsert_block .gitattributes "$tmp/lfs.txt" "$LFS_BEGIN" "$LFS_END"
  if command -v git >/dev/null && git lfs version >/dev/null 2>&1; then
    git lfs install >/dev/null
    ok "Added Git LFS rules for pptx, pdf, docx, xlsx, mp4, mov, png, jpg …"
  else
    warn "Added Git LFS rules, but Git LFS is not installed. Install it from https://git-lfs.com, then run: git lfs install"
  fi

  # 4. Project settings (no secrets) and your personal token (outside the project).
  mkdir -p .vorldx
  cat >.vorldx/config.json <<EOF
{
  "hub_url": "$VX_HUB_URL",
  "hub_repo": "$VX_HUB_REPO",
  "project": "$VX_PROJECT",
  "division": "${VX_DIVISION:-}",
  "host": "$host",
  "repo_url": "$repo_url",
  "daily_log_time": "19:00",
  "timezone": "Asia/Kolkata"
}
EOF
  local conf="${XDG_CONFIG_HOME:-$HOME/.config}/vorldx" cred
  cred="$conf/credentials"
  mkdir -p "$conf"
  chmod 700 "$conf"
  umask 077
  { [[ -f "$cred" ]] && awk -v h="$hub_host" -v p="$VX_PROJECT" '!($1 == h && $2 == p)' "$cred"
    printf '%s %s %s %s\n' "$hub_host" "$VX_PROJECT" "$VX_USER" "$VX_USER_TOKEN"; } >"$cred.tmp"
  mv "$cred.tmp" "$cred"
  chmod 600 "$cred"
  umask 022

  # 5. Workflows: sync on push, and the 19:00 fallback report.
  local wf="" secret=none
  case "$host" in
    github) wf=.github/workflows ;;
    forgejo) wf=.forgejo/workflows ;;
  esac
  if [[ -n "$wf" ]]; then
    mkdir -p "$wf"
    kit "workflows/$host/push-knowledge-to-hub.yml" "$wf/push-knowledge-to-hub.yml"
    kit "workflows/$host/daily-development-log.yml" "$wf/daily-development-log.yml"
    ok "Added $wf/push-knowledge-to-hub.yml"
  fi

  # 6. The repository secret the workflows use.
  local token_file="$conf/$VX_PROJECT-KNOWLEDGE_HUB_TOKEN.txt"
  if [[ "$host" != folder && -z "${VX_PROJECT_TOKEN:-}" ]]; then
    # The code was made for "just a folder", but this is a repository.
    warn "Automatic sync is not set up: your code was made for a folder, and this project is on $where."
    note "Get a new code at $VX_HUB_URL/connect choosing $where, and run it here. Until then, use: vorldx sync"
  elif [[ "$host" == github ]]; then
    if [[ -n "${VX_PROJECT_TOKEN:-}" ]] && command -v gh >/dev/null && gh auth status -h github.com >/dev/null 2>&1 \
      && printf '%s' "$VX_PROJECT_TOKEN" | gh secret set KNOWLEDGE_HUB_TOKEN --repo "$owner_repo" >/dev/null 2>&1; then
      secret=saved
      ok "Saved secret KNOWLEDGE_HUB_TOKEN to github.com/$owner_repo"
    else
      secret=manual
    fi
  elif [[ "$host" == forgejo && -n "${VX_PROJECT_TOKEN:-}" ]]; then
    local code
    code="$(printf 'header = "Authorization: token %s"\n' "$VX_USER_TOKEN" | curl -sS -o /dev/null -w '%{http_code}' \
      --config - -X PUT -H 'Content-Type: application/json' --data-binary "{\"data\":\"$VX_PROJECT_TOKEN\"}" \
      "$VX_HUB_URL/api/v1/repos/$owner_repo/actions/secrets/KNOWLEDGE_HUB_TOKEN" || true)"
    if [[ "$code" =~ ^20[14]$ ]]; then
      secret=saved
      ok "Saved secret KNOWLEDGE_HUB_TOKEN to $hub_host/$owner_repo"
    elif [[ "${owner_repo%%/*}" == "${VX_HUB_REPO%%/*}" ]]; then
      secret=org
      ok "Using the organisation's secret KNOWLEDGE_HUB_TOKEN for $owner_repo"
    else
      secret=manual
    fi
  fi
  if [[ "$secret" == manual ]]; then
    printf '%s\n' "$VX_PROJECT_TOKEN" >"$token_file"
    chmod 600 "$token_file"
    warn "Add the repository secret by hand (the sync needs it):"
    if [[ "$host" == github ]]; then
      note "GitHub → $owner_repo → Settings → Secrets and variables → Actions → New repository secret"
    else
      note "$hub_host → $owner_repo → Settings → Actions → Secrets → Add secret"
    fi
    note "Name: KNOWLEDGE_HUB_TOKEN    Value: the contents of $token_file (then delete that file)"
  fi

  # 7. Rules for Claude Code and Codex.
  kit ai-rules.md "$tmp/rules.md"
  upsert_block CLAUDE.md "$tmp/rules.md" "$MARK_BEGIN" "$MARK_END"
  upsert_block AGENTS.md "$tmp/rules.md" "$MARK_BEGIN" "$MARK_END"
  ok "Added hub rules to CLAUDE.md and AGENTS.md"

  # 8. The vorldx command.
  local bin="$HOME/.local/bin"
  mkdir -p "$bin"
  curl -fsSL -o "$bin/vorldx.tmp" "$VX_HUB_URL/vorldx/kit/vorldx" || die "Could not download the vorldx command."
  chmod 755 "$bin/vorldx.tmp"
  mv "$bin/vorldx.tmp" "$bin/vorldx"
  case ":$PATH:" in
    *":$bin:"*) ;;
    *)
      local rc="$HOME/.bashrc"
      [[ "${SHELL:-}" == */zsh ]] && rc="$HOME/.zshrc"
      if ! grep -qs 'VorldX: the vorldx command' "$rc"; then
        printf '\n# VorldX: the vorldx command\nexport PATH="$HOME/.local/bin:$PATH"\n' >>"$rc"
      fi
      note "Open a new terminal for the vorldx command (added ~/.local/bin to your PATH in $(basename "$rc"))."
      ;;
  esac

  # 9. The 19:00 daily-log job on this computer.
  local scheduler=on
  "$bin/vorldx" schedule on >/dev/null 2>"$tmp/sched.err" || {
    scheduler=off
    warn "The daily-log job could not be installed here: $(tail -n1 "$tmp/sched.err")"
    [[ "$host" == folder ]] || note "The CI workflow still writes a plain report at 19:00 on working days."
  }

  # 10. Register in the hub: projects/<project>/ and project-repo-map.json.
  local out http
  out="$(printf 'header = "Authorization: token %s"\n' "$VX_USER_TOKEN" | curl -sS --config - -X POST -w '\n%{http_code}' \
    -H 'Accept: text/plain' --form-string "host=$host" --form-string "repo_url=$repo_url" \
    --form-string "division=${VX_DIVISION:-}" --form-string "secret=$secret" --form-string "scheduler=$scheduler" \
    "$VX_HUB_URL/vorldx/api/projects/$VX_PROJECT/register")" || die "Could not reach $hub_host to register the project."
  http="${out##*$'\n'}"
  out="${out%$'\n'*}"
  if ((http >= 400)); then
    die "The hub did not register $VX_PROJECT: $(printf '%s\n' "$out" | sed -n 's/^error=//p' | head -n1)"
  fi
  local pr
  pr="$(printf '%s\n' "$out" | sed -n 's/^pr_number=//p' | head -n1)"
  ok "Registered $VX_PROJECT in the hub  → projects/$VX_PROJECT/${pr:+  (PR #$pr)}"

  printf '\n%sDone.%s Share files in shared-knowledge-hub/; your daily log writes itself.\n' "$B" "$N"
  if ((in_git)); then
    note "Commit and push the new files once to switch on automatic sync:"
    note "shared-knowledge-hub/ project-development-log/ .vorldx/ .gitattributes ${wf:+$wf/ }CLAUDE.md AGENTS.md"
  else
    note "This folder is not in Git: run 'vorldx sync' to send shared-knowledge-hub/ to the hub."
  fi
}

main "$@"
