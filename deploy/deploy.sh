#!/usr/bin/env bash
#
# Build and release VorldX Human Touch. Idempotent; safe to re-run.
#
#   bash deploy/deploy.sh            release what is in /opt/vorldx-human-touch
#   bash deploy/deploy.sh --pull     fetch origin/main first, then release
#
# Steps: Forgejo (binary, config, branding) -> companion build and database
# migrations -> admin CLI -> systemd units and timers -> nginx.
set -euo pipefail
# shellcheck source=lib/common.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

vx_require_root
cd "$VX_REPO_DIR"
[[ -f "$VX_ENV_FILE" ]] || vx_fail "$VX_ENV_FILE is missing: run deploy/provision.sh first."

if [[ "${1:-}" == "--pull" ]]; then
  vx_log "Fetching origin/main"
  git fetch --prune origin
  git reset --hard origin/main
fi
echo "HEAD: $(git log --oneline -1 2>/dev/null || echo 'not a git checkout')"

vx_log "Forgejo"
bash "$VX_REPO_DIR/deploy/install-forgejo.sh"

vx_log "Companion: dependencies"
# Root-owned on purpose: the service only reads them, so a compromised process
# cannot rewrite its own dependency tree.
npm ci --no-audit --fund=false

vx_log "Companion: build"
NODE_OPTIONS="--max-old-space-size=2048" npm run build
[[ -f companion/.next/BUILD_ID ]] || vx_fail "The companion build produced no .next/BUILD_ID"
install -d -o "$VX_USER" -g "$VX_USER" companion/.next/cache

vx_log "Companion: database migrations"
# Applies only committed migrations from companion/drizzle; never generates one.
DATABASE_URL="$(vx_env_get DATABASE_URL)" npm run db:migrate

vx_log "Admin CLI"
chmod 755 scripts/vorldx-hub.sh scripts/host-helper.sh scripts/kit/vorldx scripts/kit/vorldx-hub-sync scripts/kit/connect.sh
ln -sfn "$VX_REPO_DIR/scripts/vorldx-hub.sh" /usr/local/bin/vorldx-hub
vx_info "vorldx-hub -> $(readlink -f /usr/local/bin/vorldx-hub)"

vx_log "Companion settings"
bash "$VX_REPO_DIR/deploy/companion-env.sh"

vx_log "systemd units and timers"
for unit in vorldx-companion.service vorldx-host.socket vorldx-host@.service \
  vorldx-backup.service vorldx-backup.timer vorldx-status.service vorldx-status.timer \
  vorldx-digest.service vorldx-digest.timer; do
  install -m 644 "deploy/systemd/$unit" "/etc/systemd/system/$unit"
done
systemctl daemon-reload
systemctl enable --now vorldx-host.socket >/dev/null
systemctl enable --now vorldx-backup.timer vorldx-status.timer vorldx-digest.timer >/dev/null
systemctl enable vorldx-companion >/dev/null
systemctl restart vorldx-companion
vx_wait_http "$VX_COMPANION_HTTP/vorldx/api/health" vorldx-companion 60
systemctl start vorldx-status.service || vx_warn "first health snapshot failed (see journalctl -u vorldx-status)"

vx_log "nginx"
bash "$VX_REPO_DIR/deploy/nginx-install.sh"

vx_log "Deployed"
systemctl --no-pager --lines=0 status forgejo vorldx-companion | grep -E '●|Active:' || true
systemctl list-timers 'vorldx-*' --no-pager || true
