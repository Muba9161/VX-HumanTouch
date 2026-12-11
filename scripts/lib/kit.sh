#!/usr/bin/env bash
# Assembles content from seeds/ for the admin tools. Source after
# deploy/lib/common.sh.
#
# seeds/project-kit is the single source for what a project receives: the
# project-starter-template is built from it here, and the companion serves the
# same files to the connect command.

VX_SEEDS="$VX_REPO_DIR/seeds"

# Copy SRC into DEST (merge), then give every CLAUDE.md an identical AGENTS.md
# beside it: one set of rules for Claude Code and Codex.
seed_copy() {
  local src="$1" dest="$2" f
  install -d "$dest"
  cp -R "$src/." "$dest/"
  while IFS= read -r -d '' f; do
    cp "$f" "$(dirname "$f")/AGENTS.md"
  done < <(find "$dest" -name CLAUDE.md -not -path '*/.git/*' -print0)
}

# Build the project-starter-template tree in DEST.
kit_assemble_template() {
  local dest="$1" kit="$VX_SEEDS/project-kit"
  install -d "$dest/.vorldx" "$dest/.forgejo/workflows" "$dest/.github/workflows"
  cp "$VX_SEEDS/project-starter-template/README.md" "$dest/README.md"
  cp -R "$kit/shared-knowledge-hub" "$kit/project-development-log" "$dest/"
  cp "$kit/config.example.json" "$dest/.vorldx/config.example.json"
  cp "$kit/workflows/forgejo/"*.yml "$dest/.forgejo/workflows/"
  cp "$kit/workflows/github/"*.yml "$dest/.github/workflows/"
  cp "$kit/gitattributes-lfs.txt" "$dest/.gitattributes"
  { printf '# Project rules for AI assistants\n\n'; cat "$kit/ai-rules.md"; } >"$dest/CLAUDE.md"
  cp "$dest/CLAUDE.md" "$dest/AGENTS.md"
}

# Replace {{KEY}} placeholders in every text file under DIR.
seed_fill() { # dir key value [key value ...]
  local dir="$1" f content
  shift
  while IFS= read -r -d '' f; do
    content="$(<"$f")"
    local -a kv=("$@")
    local i
    for ((i = 0; i < ${#kv[@]}; i += 2)); do
      content="${content//"{{${kv[i]}}}"/"${kv[i + 1]}"}"
    done
    printf '%s\n' "$content" >"$f"
  done < <(find "$dir" -type f \( -name '*.md' -o -name '*.json' \) -print0)
}
