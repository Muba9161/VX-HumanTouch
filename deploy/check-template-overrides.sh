#!/usr/bin/env bash
#
# Before a Forgejo upgrade: has any template VorldX overrides changed upstream?
#
#   bash deploy/check-template-overrides.sh            check FORGEJO_VERSION
#   bash deploy/check-template-overrides.sh 15.0.14    check another release
#
# For each line of forgejo/overrides.lock it downloads the upstream file at the
# given release and compares its SHA-256. A difference means: read the upstream
# diff, carry it into forgejo/custom/templates/<path>, then update the lock.
# Runs anywhere with bash, curl and sha256sum; needs no root.
set -euo pipefail
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=versions.env
. "$REPO_DIR/deploy/versions.env"
VERSION="${1:-$FORGEJO_VERSION}"
LOCK="$REPO_DIR/forgejo/overrides.lock"

changed=0
while read -r locked path sum; do
  [[ -z "$locked" || "$locked" == \#* ]] && continue
  url="https://codeberg.org/forgejo/forgejo/raw/tag/v${VERSION}/${path}"
  if ! body="$(curl -fsSL --retry 2 "$url")"; then
    echo "MISSING  $path (not in v${VERSION}: the override may now be dead)"
    changed=1
    continue
  fi
  now="$(printf '%s\n' "$body" | sha256sum | awk '{print $1}')"
  if [[ "$now" == "$sum" ]]; then
    echo "same     $path"
  else
    echo "CHANGED  $path (locked at v${locked}; compare with $url)"
    changed=1
  fi
done <"$LOCK"

if ((changed)); then
  echo "Review the files above before upgrading to v${VERSION}."
  exit 1
fi
echo "All overrides match v${VERSION}."
