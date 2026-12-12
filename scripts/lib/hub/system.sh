#!/usr/bin/env bash
# vorldx-hub: Backups and system commands.
#
# A backup is one .tar.gz in backups/ holding both databases (Forgejo and the
# companion), Forgejo's data directory (every repository, LFS object, avatar,
# attachment and the branding), the rendered Forgejo config, the server .env
# and the saved digests. The newest 7 are kept. Backups contain secrets: the
# folder and every file in it are root-only.

BACKUP_KEEP=7
PRE_RESTORE_KEEP=3
STATUS_FILE="$VX_DATA_DIR/status.json"
LAST_BACKUP_FILE="$VX_DATA_DIR/last-backup.json"
BACKUP_LOCK=/run/lock/vorldx-backup.lock
SYS_TMP=()

human_size() { numfmt --to=iec --suffix=B "$1" 2>/dev/null || echo "${1}B"; }

# Only one backup or restore at a time (the nightly timer may fire mid-restore).
backup_lock() {
  exec 9>"$BACKUP_LOCK"
  flock -n 9 || vx_fail "Another backup or restore is running. Try again in a few minutes."
}

# sys_tmpdir VAR NAME: a scratch directory inside backups/ (same disk, root-only),
# removed when the command exits, however it exits.
sys_tmpdir() {
  local dir
  dir="$(mktemp -d "$VX_BACKUP_DIR/.$2-XXXXXX")"
  SYS_TMP+=("$dir")
  trap 'rm -rf "${SYS_TMP[@]}"' EXIT
  printf -v "$1" '%s' "$dir"
}

# Newest first: "<mtime>\t<bytes>\t<file>" for regular (not pre-restore) backups.
backup_rows() {
  find "$VX_BACKUP_DIR" -maxdepth 1 -name 'vorldx-backup-*.tar.gz' -printf '%T@\t%s\t%f\n' 2>/dev/null | sort -rn
}

prune_backups() { # glob keep
  find "$VX_BACKUP_DIR" -maxdepth 1 -name "$1" -printf '%T@ %p\n' | sort -rn \
    | tail -n +$(($2 + 1)) | cut -d' ' -f2- | while read -r old; do
      rm -f "$old" && vx_info "removed old $(basename "$old")"
    done
}

db_dump() { # database dest-prefix
  if [[ "$1" == forgejo && "$(vx_env_get FORGEJO_DB_TYPE)" == sqlite3 ]]; then
    sqlite3 "$FORGEJO_WORK/data/forgejo.db" ".backup '$2.sqlite'"
  else
    # The dump streams out as postgres; root writes it into the root-only staging folder.
    # shellcheck disable=SC2024
    sudo -u postgres pg_dump --format=custom --no-owner --dbname="$1" >"$2.pgdump"
  fi
}

# backup_write NAME: write backups/NAME.tar.gz; sets BACKUP_OUT and BACKUP_SIZE.
backup_write() {
  local stage
  install -d -m 700 "$VX_BACKUP_DIR"
  sys_tmpdir stage backup
  BACKUP_OUT="$VX_BACKUP_DIR/$1.tar.gz"

  vx_log "Backing up to $BACKUP_OUT"
  install -d "$stage/db" "$stage/config"
  db_dump forgejo "$stage/db/forgejo"
  db_dump vorldx "$stage/db/vorldx"
  vx_info "databases dumped"
  cp -p "$FORGEJO_CONF" "$stage/config/app.ini"
  cp -p "$VX_ENV_FILE" "$stage/config/env"
  jq -n --arg t "$(date -Is)" --arg v "$FORGEJO_VERSION" --arg db "$(vx_env_get FORGEJO_DB_TYPE)" \
    --arg d "$VX_DOMAIN" '{created_at:$t, forgejo_version:$v, forgejo_db:$db, domain:$d}' >"$stage/manifest.json"

  # Search indexes are rebuilt, temp files and logs are not needed, and the
  # SQLite file (if used) is already in db/ as a consistent copy.
  local -a extra=()
  [[ -d "$VX_DATA_DIR/digests" ]] && extra+=("${VX_DATA_DIR#/}/digests")
  local w="${FORGEJO_WORK#/}"
  tar -czf "$BACKUP_OUT" \
    --exclude="$w/data/indexers" --exclude="$w/data/tmp" --exclude="$w/log" --exclude="$w/data/forgejo.db" \
    -C "$stage" manifest.json db config \
    -C / "$w" "${extra[@]}"
  chmod 600 "$BACKUP_OUT"
  BACKUP_SIZE="$(stat -c %s "$BACKUP_OUT")"
}

# backup
cmd_backup() {
  backup_lock
  backup_write "vorldx-backup-$(TZ=$VX_TZ date +%Y-%m-%d_%H%M)"
  prune_backups 'vorldx-backup-*.tar.gz' "$BACKUP_KEEP"
  jq -n --arg f "$(basename "$BACKUP_OUT")" --arg t "$(date -Is)" --argjson s "$BACKUP_SIZE" \
    '{file:$f, finished_at:$t, size:$s, ok:true}' >"$LAST_BACKUP_FILE"
  chown "$VX_USER:$VX_USER" "$LAST_BACKUP_FILE" 2>/dev/null || true
  vx_ok "$(basename "$BACKUP_OUT") ($(human_size "$BACKUP_SIZE")) · keeping $BACKUP_KEEP · next run 03:00 IST"

  # Off-site copy (Cloudflare R2 or any S3 store). Set up `rclone config` with a
  # remote named vorldx-offsite, then uncomment:
  # rclone copy "$BACKUP_OUT" vorldx-offsite:vorldx-human-touch-backups/ --s3-no-check-bucket
  # rclone delete vorldx-offsite:vorldx-human-touch-backups/ --min-age 30d
}

# list-backups [--json]
cmd_list_backups() {
  local rows
  rows="$(backup_rows)"
  if [[ "${1:-}" == "--json" ]]; then
    jq -Rn '[inputs | select(length > 0) | split("\t")
      | {file:.[2], size:(.[1]|tonumber), created_at:(.[0]|tonumber|floor|todate),
         date:(.[2] | capture("vorldx-backup-(?<d>[0-9-]{10})").d),
         stamp:(.[2] | capture("vorldx-backup-(?<s>[0-9-]{10}(_[0-9]{4})?)").s)}]' <<<"$rows"
    return 0
  fi
  [[ -n "$rows" ]] || { vx_info "No backups yet: run vorldx-hub backup"; return 0; }
  printf '%-40s %10s  %s\n' FILE SIZE CREATED
  while IFS=$'\t' read -r t s f; do
    printf '%-40s %10s  %s\n' "$f" "$(human_size "$s")" "$(TZ=$VX_TZ date -d "@${t%.*}" '+%Y-%m-%d %H:%M')"
  done <<<"$rows"
}

restore_pg() { # database owner dump
  sudo -u postgres dropdb --if-exists --force "$1"
  vx_pg_db "$1" "$2"
  sudo -u postgres pg_restore --no-owner --role="$2" --dbname="$1" "$3"
}

# restore-backup <date> [--yes]
cmd_restore_backup() {
  need_args 1 restore-backup "$@"
  local want="$1" yes=0 file stage answer=""
  [[ "${2:-}" == "--yes" ]] && yes=1
  [[ "$want" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}(_[0-9]{4})?$ ]] \
    || vx_fail "Give a date from 'vorldx-hub list-backups', e.g. 2026-12-10."
  file="$(backup_rows | cut -f3 | grep -m1 "^vorldx-backup-${want}" || true)"
  [[ -n "$file" ]] || vx_fail "No backup from $want. See: vorldx-hub list-backups"
  file="$VX_BACKUP_DIR/$file"
  backup_lock

  echo "This rolls the WHOLE portal back to $(basename "$file"): every repository,"
  echo "account, token and setting. Work saved since then is lost (a safety backup"
  echo "of the current state is taken first). To bring back one file, use its history."
  if ((yes == 0)); then
    read -r -p "Type the date ($want) to continue: " answer || true
    [[ "$answer" == "$want" ]] || vx_fail "Not confirmed. Nothing changed."
  fi

  vx_log "Checking the backup"
  sys_tmpdir stage restore
  tar -C "$stage" -xzf "$file"
  [[ -f "$stage/manifest.json" && -f "$stage/config/env" && -f "$stage/db/vorldx.pgdump" ]] \
    || vx_fail "$(basename "$file") is not a complete VorldX backup. Nothing changed."
  local dbtype
  dbtype="$(vx_env_get FORGEJO_DB_TYPE "$stage/config/env" || true)"
  case "$dbtype" in
    sqlite3) [[ -f "$stage/db/forgejo.sqlite" ]] ;;
    *) [[ -f "$stage/db/forgejo.pgdump" ]] ;;
  esac || vx_fail "$(basename "$file") has no Forgejo database dump. Nothing changed."

  local safety
  safety="pre-restore-$(TZ=$VX_TZ date +%Y-%m-%d_%H%M)"
  backup_write "$safety"
  vx_ok "Safety backup of today's state: $safety.tar.gz ($(human_size "$BACKUP_SIZE"))"
  prune_backups 'pre-restore-*.tar.gz' "$PRE_RESTORE_KEEP"

  vx_log "Stopping services"
  systemctl stop vorldx-companion forgejo-runner forgejo 2>/dev/null || true

  # Secrets and tokens must match the databases they were issued with, so the
  # .env and Forgejo config come back too; the safety backup holds today's.
  vx_log "Restoring settings"
  install -m 600 "$stage/config/env" "$VX_ENV_FILE"
  install -o root -g "$FORGEJO_USER" -m 640 "$stage/config/app.ini" "$FORGEJO_CONF"
  bash "$VX_REPO_DIR/deploy/companion-env.sh" >/dev/null

  vx_log "Restoring databases"
  vx_pg_role vorldx "$(vx_env_get VORLDX_DB_PASSWORD)"
  restore_pg vorldx vorldx "$stage/db/vorldx.pgdump"
  if [[ "$dbtype" == sqlite3 ]]; then
    install -o "$FORGEJO_USER" -g "$FORGEJO_USER" -m 640 "$stage/db/forgejo.sqlite" "$FORGEJO_WORK/data/forgejo.db"
  else
    vx_pg_role forgejo "$(vx_env_get FORGEJO_DB_PASSWORD)"
    restore_pg forgejo forgejo "$stage/db/forgejo.pgdump"
  fi

  vx_log "Restoring repositories, LFS files and branding"
  rsync -a --delete --exclude=/data/indexers --exclude=/log --exclude=/data/forgejo.db \
    "$stage/${FORGEJO_WORK#/}/" "$FORGEJO_WORK/"
  rm -rf "$FORGEJO_WORK/data/indexers" # rebuilt from the restored repositories
  chown -R "$FORGEJO_USER:$FORGEJO_USER" "$FORGEJO_WORK"
  if [[ -d "$stage/${VX_DATA_DIR#/}/digests" ]]; then
    rsync -a "$stage/${VX_DATA_DIR#/}/digests/" "$VX_DATA_DIR/digests/"
    chown -R "$VX_USER:$VX_USER" "$VX_DATA_DIR/digests"
  fi

  vx_log "Starting services"
  systemctl start forgejo
  vx_wait_http "$FORGEJO_HTTP/api/healthz" forgejo 120
  systemctl start vorldx-companion
  vx_wait_http "$VX_COMPANION_HTTP/vorldx/api/health" vorldx-companion 60
  # Re-register the runner: the restored database may predate its registration.
  if [[ -x "$RUNNER_BIN" ]]; then bash "$VX_REPO_DIR/deploy/runner.sh" >/dev/null; fi
  vx_log "Restored $(basename "$file")"
  vx_info "Today's state was kept as $safety.tar.gz"
}

status_mark() { if [[ "$1" == ok ]]; then printf '\033[32m✓\033[0m'; else printf '\033[33m!\033[0m'; fi; }
status_line() { printf '%s %-20s %s\n' "$(status_mark "$1")" "$2" "$3"; }

# status [--json] [--write]
cmd_status() {
  local json=0 write=0 a
  for a in "$@"; do
    case "$a" in
      --json) json=1 ;;
      --write) write=1 ;;
      *) vx_fail "Unknown option: $a" ;;
    esac
  done
  local code cert_days="" fstate since dbtype db_size disk_total disk_used mem_total mem_used
  local last smtp runner companion count cert="/etc/letsencrypt/live/$VX_DOMAIN/cert.pem"
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$VX_URL/" || true)"
  [[ "$code" =~ ^[0-9]{3}$ ]] || code=000
  [[ -f "$cert" ]] && cert_days=$((($(date -d "$(openssl x509 -enddate -noout -in "$cert" | cut -d= -f2)" +%s) - $(date +%s)) / 86400))
  fstate="$(systemctl is-active forgejo 2>/dev/null || true)"
  since="$(systemctl show forgejo -p ActiveEnterTimestamp --value 2>/dev/null || true)"
  dbtype="$(vx_env_get FORGEJO_DB_TYPE || true)"
  db_size="$(sudo -u postgres psql -tAc "SELECT coalesce(sum(pg_database_size(datname)),0) FROM pg_database WHERE datname IN ('forgejo','vorldx')" 2>/dev/null || true)"
  [[ "$db_size" =~ ^[0-9]+$ ]] || db_size=0
  [[ "$dbtype" == sqlite3 && -f "$FORGEJO_WORK/data/forgejo.db" ]] && db_size=$((db_size + $(stat -c %s "$FORGEJO_WORK/data/forgejo.db")))
  read -r disk_total disk_used < <(df -B1 --output=size,used / | tail -n1)
  read -r mem_total mem_used < <(free -b | awk '/^Mem:/{print $2, $3}')
  last="$(jq -c . "$LAST_BACKUP_FILE" 2>/dev/null || echo null)"
  smtp="$(vx_env_get SMTP_HOST || true)"
  runner="$(systemctl is-active forgejo-runner 2>/dev/null || true)"
  companion="$(systemctl is-active vorldx-companion 2>/dev/null || true)"
  count="$(backup_rows | grep -c . || true)"

  local doc
  doc="$(jq -n --arg checked "$(date -Is)" --arg code "$code" --arg cert "$cert_days" \
    --arg fv "$FORGEJO_VERSION" --arg fstate "$fstate" --arg since "$since" \
    --arg dbtype "$dbtype" --argjson dbsize "$db_size" --arg pg "$PG_VERSION" \
    --arg runner "$runner" --arg comp "$companion" --argjson dt "$disk_total" --argjson du "$disk_used" \
    --argjson mt "$mem_total" --argjson mu "$mem_used" --argjson last "$last" --arg smtp "$smtp" \
    --argjson count "${count:-0}" '
    {checked_at:$checked,
     site:{http_status:($code|tonumber), ok:($code == "200" or $code == "302"),
           cert_days_left:(if $cert == "" then null else ($cert|tonumber) end)},
     forgejo:{version:$fv, state:$fstate, since:$since},
     database:{forgejo:$dbtype, postgres_version:$pg, size:$dbsize},
     runner:{state:$runner}, companion:{state:$comp},
     disk:{total:$dt, used:$du}, memory:{total:$mt, used:$mu},
     smtp:{enabled:($smtp != ""), host:$smtp},
     backups:{count:$count, last:$last}}')"

  if ((write)); then
    install -d -o "$VX_USER" -g "$VX_USER" -m 750 "$VX_DATA_DIR"
    printf '%s\n' "$doc" >"$STATUS_FILE.tmp"
    chown "$VX_USER:$VX_USER" "$STATUS_FILE.tmp"
    mv "$STATUS_FILE.tmp" "$STATUS_FILE"
  fi
  if ((json)); then
    printf '%s\n' "$doc"
    return 0
  fi
  ((write)) && return 0

  local ok
  ok=$([[ "$code" =~ ^(200|302)$ ]] && [[ -z "$cert_days" || "$cert_days" -gt 14 ]] && echo ok || echo warn)
  status_line "$ok" "Website and SSL" "HTTP $code${cert_days:+ · certificate valid $cert_days more days}"
  status_line "$([[ $fstate == active ]] && echo ok)" Forgejo "v$FORGEJO_VERSION · $fstate since $since"
  status_line ok Database "${dbtype:-postgres} · PostgreSQL $PG_VERSION · $(human_size "$db_size")"
  status_line "$([[ $runner == active ]] && echo ok)" "Automation runner" "$runner"
  status_line "$([[ $companion == active ]] && echo ok)" Companion "$companion"
  status_line "$( ((disk_used * 100 / disk_total < 85)) && echo ok)" Disk "$(human_size "$disk_used") of $(human_size "$disk_total")"
  status_line ok Memory "$(human_size "$mem_used") of $(human_size "$mem_total")"
  status_line "$([[ -n $smtp ]] && echo ok)" "Email (SMTP)" "${smtp:-off · share logins by hand}"
  status_line "$([[ $last != null ]] && echo ok)" "Last backup" \
    "$(jq -r 'if . == null then "none yet" else "\(.finished_at[0:16] | sub("T"; " ")) · \(.file)" end' <<<"$last")"
}

# logs <forgejo|runner|sync|companion> [lines]
cmd_logs() {
  need_args 1 logs "$@"
  local lines="${2:-60}"
  [[ "$lines" =~ ^[0-9]+$ ]] || vx_fail "Lines must be a number."
  case "$1" in
    forgejo) journalctl -u forgejo -n "$lines" --no-pager ;;
    runner) journalctl -u forgejo-runner -n "$lines" --no-pager ;;
    companion) journalctl -u vorldx-companion -n "$lines" --no-pager ;;
    sync) companion_api GET "/vorldx/api/sync/events?limit=$lines&format=text" && echo ;;
    *) vx_fail "Choose forgejo, runner, sync or companion." ;;
  esac
}
