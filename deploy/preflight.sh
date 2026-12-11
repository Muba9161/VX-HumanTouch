#!/usr/bin/env bash
#
# Phase 1: pre-flight audit, and safe archival of any legacy app.
#
#   bash deploy/preflight.sh                 audit only (changes nothing)
#   bash deploy/preflight.sh --archive       audit, then archive what is bound
#                                            to the domain or ports 80/443/3000
#   bash deploy/preflight.sh --archive --stop
#                                            archive, then stop those services
#
# The archive is written to /opt/backups/legacy-project-archive-<timestamp>/
# *before* anything is stopped: code, .env files, nginx/Caddy configs, PM2 and
# Docker definitions, and database dumps. Nothing is ever deleted.
set -euo pipefail
# shellcheck source=lib/common.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

ARCHIVE=0
STOP=0
for arg in "$@"; do
  case "$arg" in
    --archive) ARCHIVE=1 ;;
    --stop) STOP=1 ;;
    -h | --help) sed -n '2,15p' "$0"; exit 0 ;;
    *) vx_fail "Unknown option: $arg" ;;
  esac
done
((STOP == 0 || ARCHIVE == 1)) || vx_fail "--stop needs --archive: nothing is stopped before it is archived."

vx_require_root
WATCH_PORTS=(22 80 443 3000 2222)

vx_log "System"
. /etc/os-release
echo "$PRETTY_NAME | $(nproc) vCPU | kernel $(uname -r)"
free -h
df -h / /opt /var 2>/dev/null | awk '!seen[$0]++'
timedatectl 2>/dev/null | grep -E 'Time zone|NTP' || true

vx_log "Listening on ${WATCH_PORTS[*]}"
ss -ltnpH 2>/dev/null | awk -v ports=" ${WATCH_PORTS[*]} " '{
  n = split($4, a, ":"); p = a[n];
  if (index(ports, " " p " ")) print
}' || true

vx_log "Firewall"
if command -v ufw >/dev/null; then ufw status verbose || true; else echo "ufw not installed"; fi

vx_log "Docker"
if command -v docker >/dev/null && docker info >/dev/null 2>&1; then
  docker ps -a --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'
else
  echo "docker not running"
fi

vx_log "PM2"
if command -v pm2 >/dev/null; then pm2 ls || true; else echo "pm2 not installed"; fi

vx_log "Running services (excluding the system's own)"
systemctl list-units --type=service --state=running --no-legend --plain \
  | awk '{print $1}' \
  | grep -vE '^(systemd-|dbus|cron|ssh|rsyslog|snapd|polkit|udisks|unattended|multipathd|networkd|getty|serial-getty|user@|irqbalance|ModemManager|qemu-guest|cloud-|chrony|ntp|packagekit|fwupd|thermald|accounts-daemon)' \
  || true

# Process ids bound to the web ports, other than our own services.
legacy_pids() {
  ss -ltnpH 2>/dev/null | awk '{
    n = split($4, a, ":"); p = a[n];
    if (p == 80 || p == 443 || p == 3000) print $0
  }' | grep -oE 'pid=[0-9]+' | cut -d= -f2 | sort -u
}

nginx_legacy_sites() {
  [[ -d /etc/nginx/sites-enabled ]] || return 0
  find /etc/nginx/sites-enabled -maxdepth 1 \( -type f -o -type l \) \
    ! -name "${VX_DOMAIN}.conf" ! -name default -printf '%f\n'
}

vx_log "Legacy check"
mapfile -t PIDS < <(legacy_pids)
mapfile -t SITES < <(nginx_legacy_sites)
FOUND=0
for pid in "${PIDS[@]}"; do
  comm="$(ps -o comm= -p "$pid" 2>/dev/null || true)"
  [[ "$comm" == nginx* || "$comm" == forgejo* ]] && continue
  echo "process $pid ($comm) holds a web port"
  FOUND=1
done
for site in "${SITES[@]}"; do
  echo "nginx site enabled: $site"
  FOUND=1
done
if ((FOUND == 0)); then
  echo "No legacy app found on the web ports. Nothing to archive."
  exit 0
fi
((ARCHIVE == 1)) || {
  vx_warn "A legacy app is present. Re-run with --archive to save it before provisioning."
  exit 2
}

TS="$(date +%Y%m%d-%H%M%S)"
DEST="/opt/backups/legacy-project-archive-${TS}"
vx_log "Archiving to $DEST"
install -d -m 700 "$DEST"/{code,configs,databases,services}

for pid in "${PIDS[@]}"; do
  comm="$(ps -o comm= -p "$pid" 2>/dev/null || true)"
  [[ "$comm" == nginx* || "$comm" == forgejo* ]] && continue
  cwd="$(readlink -f "/proc/$pid/cwd" 2>/dev/null || true)"
  ps -o pid,user,etime,args -p "$pid" >>"$DEST/services/processes.txt" 2>/dev/null || true
  if [[ -n "$cwd" && "$cwd" != "/" && -d "$cwd" ]]; then
    name="$(echo "$cwd" | tr '/' '_' | sed 's/^_//')"
    vx_info "code: $cwd"
    # node_modules and build caches are reproducible and only bloat the archive.
    tar -C / --exclude='node_modules' --exclude='.next/cache' --exclude='.cache' \
      -czf "$DEST/code/${name}.tar.gz" "${cwd#/}" || vx_warn "could not archive $cwd"
    find "$cwd" -maxdepth 3 -name '.env*' -type f -exec cp --parents -p {} "$DEST/configs/" \; 2>/dev/null || true
  fi
done

for d in /etc/nginx /etc/caddy /etc/apache2 /etc/letsencrypt/renewal; do
  [[ -d "$d" ]] && tar -C / -czf "$DEST/configs/$(basename "$d").tar.gz" "${d#/}" && vx_info "config: $d"
done

if command -v pm2 >/dev/null; then
  pm2 jlist >"$DEST/services/pm2.json" 2>/dev/null || true
fi
systemctl list-units --type=service --all --no-legend --plain >"$DEST/services/systemd-units.txt" || true

if command -v docker >/dev/null && docker info >/dev/null 2>&1; then
  docker ps -a --no-trunc >"$DEST/services/docker-ps.txt"
  for c in $(docker ps -aq); do docker inspect "$c" >"$DEST/services/docker-inspect-${c}.json"; done
  # Compose files of running projects, located through their labels.
  docker ps -a --format '{{.Label "com.docker.compose.project.working_dir"}}' | sort -u | while read -r dir; do
    [[ -n "$dir" && -d "$dir" ]] && tar -C / -czf "$DEST/configs/compose_$(basename "$dir").tar.gz" "${dir#/}" 2>/dev/null || true
  done
  # Databases running in containers.
  for c in $(docker ps --format '{{.Names}}'); do
    img="$(docker inspect -f '{{.Config.Image}}' "$c")"
    case "$img" in
      *postgres*) docker exec "$c" sh -c 'pg_dumpall -U "${POSTGRES_USER:-postgres}"' | gzip >"$DEST/databases/${c}.pg.sql.gz" && vx_info "dumped $c" ;;
      *mysql* | *mariadb*) docker exec "$c" sh -c 'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --all-databases' | gzip >"$DEST/databases/${c}.mysql.sql.gz" && vx_info "dumped $c" ;;
    esac
  done
fi

# Databases installed on the host.
if systemctl is-active --quiet postgresql 2>/dev/null; then
  sudo -u postgres pg_dumpall | gzip >"$DEST/databases/host-postgresql.sql.gz" && vx_info "dumped host PostgreSQL"
fi
if systemctl is-active --quiet mysql 2>/dev/null || systemctl is-active --quiet mariadb 2>/dev/null; then
  mysqldump --all-databases | gzip >"$DEST/databases/host-mysql.sql.gz" && vx_info "dumped host MySQL"
fi

( cd "$DEST" && find . -type f -print0 | xargs -0 sha256sum >SHA256SUMS )
echo "archived $(du -sh "$DEST" | cut -f1) on $(date -Is)" >"$DEST/ARCHIVE-COMPLETE"
chmod -R go-rwx "$DEST"
vx_info "archive complete: $DEST"

if ((STOP == 1)); then
  vx_log "Stopping the legacy app"
  for pid in "${PIDS[@]}"; do
    comm="$(ps -o comm= -p "$pid" 2>/dev/null || true)"
    [[ "$comm" == nginx* || "$comm" == forgejo* ]] && continue
    unit="$(ps -o unit= -p "$pid" 2>/dev/null | tr -d ' ' || true)"
    if [[ -n "$unit" && "$unit" == *.service && "$unit" != "-" ]]; then
      vx_info "systemctl disable --now $unit"
      systemctl disable --now "$unit" || true
    elif command -v pm2 >/dev/null && pm2 jlist 2>/dev/null | grep -q "\"pid\":$pid"; then
      vx_info "pm2 stop all (pid $pid)"
      pm2 stop all || true
      pm2 save --force || true
    elif [[ "$comm" == docker-proxy ]] && command -v docker >/dev/null; then
      for c in $(docker ps -q); do
        if docker port "$c" 2>/dev/null | grep -qE ':(80|443|3000)$'; then
          vx_info "docker update --restart=no + stop $c"
          docker update --restart=no "$c" >/dev/null && docker stop "$c" >/dev/null
        fi
      done
    else
      vx_warn "pid $pid ($comm) is not a service, PM2 app or container: stop it by hand."
    fi
  done
  for site in "${SITES[@]}"; do
    vx_info "disabling nginx site $site (kept in sites-available and the archive)"
    rm -f "/etc/nginx/sites-enabled/$site"
  done
  if command -v nginx >/dev/null && nginx -t 2>/dev/null; then systemctl reload nginx || true; fi
fi
