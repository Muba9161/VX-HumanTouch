#!/usr/bin/env bash
#
# Install the pinned Forgejo Runner natively and register it at instance level.
# Idempotent; safe to re-run.
#
#   bash deploy/runner.sh
#
# The runner itself is a native systemd service; Docker is used only to run
# each CI job in a throwaway container. Jobs reach the portal by its public name,
# mapped to the Docker host so TLS still matches.
set -euo pipefail
# shellcheck source=lib/common.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

vx_require_root
vx_require_cmd curl sha256sum docker openssl

case "$(uname -m)" in
  x86_64) ARCH=amd64 ;;
  aarch64 | arm64) ARCH=arm64 ;;
  *) vx_fail "Unsupported CPU: $(uname -m)" ;;
esac

TARGET="/usr/local/bin/forgejo-runner-${RUNNER_VERSION}"
BASE_URL="https://code.forgejo.org/forgejo/runner/releases/download/v${RUNNER_VERSION}"
ASSET="forgejo-runner-${RUNNER_VERSION}-linux-${ARCH}"
NAME="vorldx-human-touch-runner"
# Job images: GitHub-style labels map to a Debian image with Node, Git and curl.
LABELS="docker:docker://node:${NODE_MAJOR}-bookworm,ubuntu-latest:docker://node:${NODE_MAJOR}-bookworm"

vx_log "Forgejo Runner ${RUNNER_VERSION} (${ARCH})"
if [[ ! -x "$TARGET" ]]; then
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  curl -fsSL --retry 3 -o "$tmp/$ASSET" "$BASE_URL/$ASSET"
  curl -fsSL --retry 3 -o "$tmp/$ASSET.sha256" "$BASE_URL/$ASSET.sha256"
  expected="$(awk '{print $1}' "$tmp/$ASSET.sha256")"
  actual="$(sha256sum "$tmp/$ASSET" | awk '{print $1}')"
  [[ -n "$expected" && "$expected" == "$actual" ]] || vx_fail "Checksum mismatch for $ASSET. Not installing."
  vx_info "sha256 verified: $actual"
  install -m 755 "$tmp/$ASSET" "$TARGET"
fi
ln -sfn "$TARGET" "$RUNNER_BIN"
"$RUNNER_BIN" --version

vx_log "Registration (instance level, offline)"
# Forgejo's recommended registration: the server records the runner under a
# secret we generate and keep in .env; re-running with the same secret returns
# the same runner, so this step is idempotent. (`forgejo-runner register` is
# deprecated in runner v13.)
systemctl is-active --quiet forgejo || vx_fail "Forgejo is not running: run deploy/install-forgejo.sh first."
SECRET="$(vx_env_get RUNNER_SECRET || true)"
if [[ -z "$SECRET" ]]; then
  SECRET="$(openssl rand -hex 20)"
  vx_env_set RUNNER_SECRET "$SECRET"
fi
UUID="$(vx_forgejo forgejo-cli actions register --name "$NAME" --secret "$SECRET" | tail -n1 | tr -d '[:space:]')"
[[ "$UUID" =~ ^[0-9a-f-]{36}$ ]] || vx_fail "Runner registration did not return a UUID (got: $UUID)"
vx_info "runner $NAME registered as $UUID"

vx_log "Configuration"
# Written whole, from the v${RUNNER_VERSION} schema (config.example.yaml), so
# no generated default is patched in place. It holds the runner token: 600.
CONFIG="$RUNNER_HOME/config.yml"
umask 077
cat >"$CONFIG" <<YAML
# Managed by deploy/runner.sh. Edit the script, not this file.
log:
  level: info
runner:
  capacity: 2
  timeout: 3h
  fetch_interval: 2s
  labels:
$(tr ',' '\n' <<<"$LABELS" | sed 's/^/    - /')
cache:
  enabled: true
container:
  network: ""
  privileged: false
  # The portal's name resolves to the Docker host inside job containers, so
  # jobs reach nginx on 443 with a certificate that matches.
  options: --add-host=${VX_DOMAIN}:host-gateway
  valid_volumes: []
  docker_host: "-"
server:
  connections:
    vorldx:
      # The runner talks to Forgejo over loopback; jobs use the public URL.
      url: ${FORGEJO_HTTP}/
      uuid: ${UUID}
      token: ${SECRET}
YAML
umask 022
chown "$RUNNER_USER:$RUNNER_USER" "$CONFIG"
chmod 600 "$CONFIG"

vx_log "systemd unit"
install -m 644 "$VX_REPO_DIR/deploy/systemd/forgejo-runner.service" /etc/systemd/system/forgejo-runner.service
systemctl daemon-reload
systemctl enable forgejo-runner >/dev/null
systemctl restart forgejo-runner
sleep 3
systemctl is-active --quiet forgejo-runner || { journalctl -u forgejo-runner -n 40 --no-pager; vx_fail "runner did not start"; }
vx_info "runner $NAME is running; check Site administration -> Actions -> Runners"
