#!/usr/bin/env bash
#
# vorldx-hub: the VorldX Human Touch admin command line.
#
#   vorldx-hub help                 every command, grouped
#   vorldx-hub help <command>       usage and an example
#   vorldx-hub <command> [args...]
#
# Installed as /usr/local/bin/vorldx-hub (a symlink to this file) by
# deploy/deploy.sh. Runs as root on the server. Every command validates its
# arguments, explains errors plainly and is safe to run twice.
set -euo pipefail

SELF="$(readlink -f "${BASH_SOURCE[0]}")"
SCRIPTS_DIR="$(dirname "$SELF")"
# shellcheck source=../deploy/lib/common.sh
. "$SCRIPTS_DIR/../deploy/lib/common.sh"
# shellcheck source=lib/api.sh
. "$SCRIPTS_DIR/lib/api.sh"
# shellcheck source=lib/hubgit.sh
. "$SCRIPTS_DIR/lib/hubgit.sh"
# shellcheck source=lib/kit.sh
. "$SCRIPTS_DIR/lib/kit.sh"
# shellcheck source=lib/hub/help.sh
. "$SCRIPTS_DIR/lib/hub/help.sh"
# shellcheck source=lib/hub/companion.sh
. "$SCRIPTS_DIR/lib/hub/companion.sh"
# shellcheck source=lib/hub/people.sh
. "$SCRIPTS_DIR/lib/hub/people.sh"
# shellcheck source=lib/hub/divisions.sh
. "$SCRIPTS_DIR/lib/hub/divisions.sh"
# shellcheck source=lib/hub/projects.sh
. "$SCRIPTS_DIR/lib/hub/projects.sh"
# shellcheck source=lib/hub/versions.sh
. "$SCRIPTS_DIR/lib/hub/versions.sh"
# shellcheck source=lib/hub/system.sh
. "$SCRIPTS_DIR/lib/hub/system.sh"

# Argument helpers shared by the command modules.
need_args() { # count usage-command "$@"
  local n="$1" cmd="$2"
  shift 2
  if (($# < n)); then
    hub_help "$cmd" >&2
    exit 64
  fi
}

main() {
  local cmd="${1:-help}"
  [[ $# -gt 0 ]] && shift
  case "$cmd" in
    help | -h | --help) hub_help "${1:-}" ;;
    version | --version) echo "vorldx-hub (VorldX Human Touch) · Forgejo ${FORGEJO_VERSION} · $VX_DOMAIN" ;;
    *)
      local fn="cmd_${cmd//-/_}"
      if ! declare -F "$fn" >/dev/null || ! hub_known "$cmd"; then
        echo "Unknown command: $cmd" >&2
        echo "Run 'vorldx-hub help' for the list." >&2
        exit 64
      fi
      if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
        hub_help "$cmd"
        return 0
      fi
      # Everything except help needs root: the .env and the service users.
      vx_require_root
      "$fn" "$@"
      ;;
  esac
}

main "$@"
