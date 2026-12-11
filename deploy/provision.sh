#!/usr/bin/env bash
#
# One-time server provisioning for VorldX Human Touch on Ubuntu 22.04 / 24.04.
# Idempotent: safe to re-run. Run deploy/preflight.sh first.
#
#   bash deploy/provision.sh
#
# Installs natively (no containers for the platform itself): PostgreSQL, Node.js,
# nginx, certbot, Git LFS, and Docker, which the Actions runner uses only to
# sandbox CI jobs. Creates the service users, directories, databases and the
# root-only .env with generated secrets.
set -euo pipefail
# shellcheck source=lib/common.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

vx_require_root

[[ "$VX_REPO_DIR" == "$VX_APP_DIR" ]] \
  || vx_warn "This checkout is at $VX_REPO_DIR; the services expect $VX_APP_DIR."

if ! bash "$VX_REPO_DIR/deploy/preflight.sh" >/tmp/vx-preflight.log 2>&1; then
  cat /tmp/vx-preflight.log
  vx_fail "A legacy app is still bound to the web ports. Archive it first: bash deploy/preflight.sh --archive --stop"
fi

RAM_MB="$(awk '/^MemTotal:/{print int($2/1024)}' /proc/meminfo)"
vx_log "Memory: ${RAM_MB} MB"

vx_log "Swap"
# Forgejo, PostgreSQL, the companion build and CI jobs share this machine.
# Under 4 GB, a 2 GB swap file is cheap protection against the OOM killer.
if ((RAM_MB < 4096)) && ! swapon --show --noheadings | grep -q .; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
  vx_info "2G /swapfile created"
else
  vx_info "not needed or already present"
fi

vx_log "Firewall (before any web service starts)"
apt-get install -y -qq ufw >/dev/null
ufw allow 22/tcp >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw allow "${FORGEJO_SSH_PORT}/tcp" >/dev/null
ufw --force enable >/dev/null
ufw status numbered

vx_log "Time zone"
# The system clock stays on UTC so logs and backups sort unambiguously. Every
# schedule names Asia/Kolkata itself (systemd OnCalendar ... Asia/Kolkata), so
# 03:00 and 19:00 IST are right whatever the server's zone is.
apt-get install -y -qq tzdata >/dev/null
timedatectl set-ntp true 2>/dev/null || true
vx_info "system zone: $(timedatectl show -p Timezone --value 2>/dev/null || cat /etc/timezone)"
vx_info "IST now: $(TZ=$VX_TZ date '+%Y-%m-%d %H:%M %Z')"

vx_log "Base packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq \
  ca-certificates curl gnupg git git-lfs jq rsync unzip openssl acl sqlite3 \
  nginx certbot build-essential >/dev/null
# The companion's "Undo this change" uses `git merge-tree --write-tree`, which
# needs Git 2.40+. Ubuntu 22.04 ships 2.34: take Git from the git-core PPA there.
git_ok() { local v; v="$(git --version | awk '{print $3}')"; [[ "$(printf '%s\n2.40\n' "$v" | sort -V | head -n1)" == 2.40 ]]; }
if ! git_ok; then
  apt-get install -y -qq software-properties-common >/dev/null
  add-apt-repository -y ppa:git-core/ppa >/dev/null
  apt-get update -qq
  apt-get install -y -qq git >/dev/null
  git_ok || vx_fail "Git 2.40 or newer is required; found $(git --version)."
fi
git lfs install --system >/dev/null
git --version
git lfs version

CODENAME="$(. /etc/os-release && echo "$VERSION_CODENAME")"

vx_log "PostgreSQL ${PG_VERSION} (PGDG)"
if [[ ! -f /etc/apt/sources.list.d/pgdg.list ]]; then
  install -d /usr/share/postgresql-common/pgdg
  curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc \
    -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc
  echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt ${CODENAME}-pgdg main" \
    >/etc/apt/sources.list.d/pgdg.list
  apt-get update -qq
fi
apt-get install -y -qq "postgresql-${PG_VERSION}" "postgresql-client-${PG_VERSION}" >/dev/null
systemctl enable --now postgresql
psql --version

if ((RAM_MB < 2048)); then
  # Small machine: Forgejo uses SQLite and PostgreSQL (companion only) stays lean.
  conf="/etc/postgresql/${PG_VERSION}/main/conf.d/vorldx-small.conf"
  printf 'shared_buffers = 64MB\nwork_mem = 2MB\nmax_connections = 30\n' >"$conf"
  systemctl restart postgresql
fi

vx_log "Node.js ${NODE_MAJOR}.x"
if ! command -v node >/dev/null || [[ "$(node -v)" != v${NODE_MAJOR}.* ]]; then
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
vx_info "node $(node -v), npm $(npm -v)"

vx_log "Docker (sandbox for CI jobs only)"
if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${CODENAME} stable" \
    >/etc/apt/sources.list.d/docker.list
  apt-get update -qq
  apt-get install -y -qq docker-ce docker-ce-cli containerd.io >/dev/null
fi
systemctl enable --now docker
docker --version

vx_log "Service users"
id -u "$FORGEJO_USER" >/dev/null 2>&1 \
  || adduser --system --shell /usr/sbin/nologin --gecos 'Forgejo' --group \
    --disabled-password --home "$FORGEJO_HOME" "$FORGEJO_USER"
id -u "$VX_USER" >/dev/null 2>&1 \
  || adduser --system --shell /usr/sbin/nologin --gecos 'VorldX companion' --group \
    --disabled-password --home "$VX_DATA_DIR" "$VX_USER"
id -u "$RUNNER_USER" >/dev/null 2>&1 \
  || adduser --system --shell /usr/sbin/nologin --gecos 'Forgejo runner' --group \
    --disabled-password --home "$RUNNER_HOME" "$RUNNER_USER"
# The runner starts job containers; nothing else gets the Docker socket.
usermod -aG docker "$RUNNER_USER"

vx_log "Directories"
install -d -m 750 -o "$FORGEJO_USER" -g "$FORGEJO_USER" "$FORGEJO_WORK" "$FORGEJO_WORK"/{custom,data,log}
install -d -m 750 -o root -g "$FORGEJO_USER" "$FORGEJO_CONF_DIR"
install -d -m 750 -o "$VX_USER" -g "$VX_USER" "$VX_DATA_DIR" "$VX_DATA_DIR"/{work,digests,sync-log}
install -d -m 750 -o "$RUNNER_USER" -g "$RUNNER_USER" "$RUNNER_HOME"
install -d -m 700 -o root -g root "$VX_BACKUP_DIR" "$VX_ADMIN_WORKSPACE" /opt/backups
install -d -m 755 /var/www/certbot

vx_log "Secrets (.env, root-only)"
touch "$VX_ENV_FILE"
chmod 600 "$VX_ENV_FILE"
chown root:root "$VX_ENV_FILE"
if ((RAM_MB < 2048)); then FORGEJO_DB=sqlite3; else FORGEJO_DB=postgres; fi
[[ -n "$(vx_env_get FORGEJO_DB_TYPE || true)" ]] || vx_env_set FORGEJO_DB_TYPE "$FORGEJO_DB"
vx_env_set VX_DOMAIN "$VX_DOMAIN"
vx_env_set VX_PUBLIC_URL "$VX_URL"
vx_env_set FORGEJO_INTERNAL_URL "$FORGEJO_HTTP"
FORGEJO_DB_PASSWORD="$(vx_env_secret FORGEJO_DB_PASSWORD)"
VORLDX_DB_PASSWORD="$(vx_env_secret VORLDX_DB_PASSWORD)"
vx_env_secret SESSION_SECRET >/dev/null
vx_env_set DATABASE_URL "postgresql://vorldx:${VORLDX_DB_PASSWORD}@127.0.0.1:5432/vorldx"
vx_info "FORGEJO_DB_TYPE=$(vx_env_get FORGEJO_DB_TYPE)"

vx_log "Databases"
vx_pg_role vorldx "$VORLDX_DB_PASSWORD"
vx_pg_db vorldx vorldx
if [[ "$(vx_env_get FORGEJO_DB_TYPE)" == postgres ]]; then
  vx_pg_role forgejo "$FORGEJO_DB_PASSWORD"
  vx_pg_db forgejo forgejo
fi
vx_info "databases ready"

vx_log "nginx"
systemctl enable --now nginx
rm -f /etc/nginx/sites-enabled/default
vx_info "site config is installed by deploy.sh"

vx_log "Provisioning complete"
cat <<EOF
Next:
  bash deploy/install-forgejo.sh     # Forgejo ${FORGEJO_VERSION}, natively
  bash deploy/deploy.sh              # branding, companion, nginx, timers
  CERTBOT_EMAIL=... bash deploy/tls.sh
  bash deploy/bootstrap.sh           # accounts, org, teams, repositories
  bash deploy/runner.sh              # Actions runner ${RUNNER_VERSION}
EOF
