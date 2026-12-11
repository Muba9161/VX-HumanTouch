#!/usr/bin/env bash
#
# Install (or upgrade to) the pinned Forgejo release as a native binary and
# (re)write its configuration. Idempotent; safe to re-run.
#
#   bash deploy/install-forgejo.sh
#
# The binary comes from Codeberg and must match the published SHA-256 before it
# is installed. Each version is kept as /usr/local/bin/forgejo-<version> and
# /usr/local/bin/forgejo points at the active one, so a rollback is one symlink.
# Optional SMTP settings are read from .env: SMTP_HOST, SMTP_PORT, SMTP_USER,
# SMTP_PASSWORD, SMTP_FROM. Without SMTP_HOST, mail stays off.
set -euo pipefail
# shellcheck source=lib/common.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

vx_require_root
vx_require_cmd curl sha256sum systemctl
[[ -f "$VX_ENV_FILE" ]] || vx_fail "$VX_ENV_FILE is missing: run deploy/provision.sh first."

case "$(uname -m)" in
  x86_64) ARCH=amd64 ;;
  aarch64 | arm64) ARCH=arm64 ;;
  *) vx_fail "Unsupported CPU: $(uname -m)" ;;
esac

TARGET="/usr/local/bin/forgejo-${FORGEJO_VERSION}"
BASE_URL="https://codeberg.org/forgejo/forgejo/releases/download/v${FORGEJO_VERSION}"
ASSET="forgejo-${FORGEJO_VERSION}-linux-${ARCH}"

vx_log "Forgejo ${FORGEJO_VERSION} (${ARCH})"
if [[ -x "$TARGET" ]]; then
  vx_info "already downloaded: $TARGET"
else
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  curl -fsSL --retry 3 -o "$tmp/$ASSET" "$BASE_URL/$ASSET"
  curl -fsSL --retry 3 -o "$tmp/$ASSET.sha256" "$BASE_URL/$ASSET.sha256"
  expected="$(awk '{print $1}' "$tmp/$ASSET.sha256")"
  actual="$(sha256sum "$tmp/$ASSET" | awk '{print $1}')"
  [[ -n "$expected" && "$expected" == "$actual" ]] \
    || vx_fail "Checksum mismatch for $ASSET (expected $expected, got $actual). Not installing."
  vx_info "sha256 verified: $actual"
  install -m 755 "$tmp/$ASSET" "$TARGET"
fi
ln -sfn "$TARGET" "$FORGEJO_BIN"
"$FORGEJO_BIN" --version

vx_log "Secrets"
# Generated once with Forgejo's own generator and kept in .env, so the rendered
# app.ini is reproducible and Forgejo never needs to write to /etc/forgejo.
forgejo_secret() { # env-key forgejo-secret-name
  local v
  v="$(vx_env_get "$1" || true)"
  if [[ -z "$v" ]]; then
    v="$("$FORGEJO_BIN" generate secret "$2")"
    vx_env_set "$1" "$v"
  fi
  printf '%s' "$v"
}
SECRET_KEY="$(forgejo_secret FORGEJO_SECRET_KEY SECRET_KEY)"
INTERNAL_TOKEN="$(forgejo_secret FORGEJO_INTERNAL_TOKEN INTERNAL_TOKEN)"
JWT_SECRET="$(forgejo_secret FORGEJO_JWT_SECRET JWT_SECRET)"
LFS_JWT_SECRET="$(forgejo_secret FORGEJO_LFS_JWT_SECRET LFS_JWT_SECRET)"
DB_TYPE="$(vx_env_get FORGEJO_DB_TYPE)"
DB_PASSWORD="$(vx_env_get FORGEJO_DB_PASSWORD)"
[[ -n "$DB_TYPE" && -n "$DB_PASSWORD" ]] || vx_fail "FORGEJO_DB_TYPE / FORGEJO_DB_PASSWORD missing from .env"

vx_log "Mail"
SMTP_HOST="$(vx_env_get SMTP_HOST || true)"
if [[ -n "$SMTP_HOST" ]]; then
  SMTP_PASSWORD="$(vx_env_get SMTP_PASSWORD || true)"
  [[ "$SMTP_PASSWORD" != *'`'* ]] || vx_fail "SMTP_PASSWORD may not contain a backtick"
  MAIL_ENABLED=true
  MAILER_SECTION="[mailer]
ENABLED = true
PROTOCOL = smtp+starttls
SMTP_ADDR = ${SMTP_HOST}
SMTP_PORT = $(vx_env_get SMTP_PORT || echo 587)
USER = $(vx_env_get SMTP_USER || true)
PASSWD = \`${SMTP_PASSWORD}\`
FROM = $(vx_env_get SMTP_FROM || echo "VorldX Human Touch <noreply@${VX_DOMAIN}>")"
  vx_info "SMTP on via $SMTP_HOST"
else
  MAIL_ENABLED=false
  MAILER_SECTION="[mailer]
ENABLED = false"
  vx_info "no SMTP_HOST in .env: mail off, logins are shared by hand"
fi

vx_log "Rendering $FORGEJO_CONF"
render() {
  local tpl
  tpl="$(<"$VX_REPO_DIR/deploy/forgejo/app.ini.template")"
  # Quoted replacements: taken literally, whatever characters the value holds.
  tpl="${tpl//"@@DOMAIN@@"/"$VX_DOMAIN"}"
  tpl="${tpl//"@@DB_TYPE@@"/"$DB_TYPE"}"
  tpl="${tpl//"@@DB_PASSWORD@@"/"$DB_PASSWORD"}"
  tpl="${tpl//"@@SECRET_KEY@@"/"$SECRET_KEY"}"
  tpl="${tpl//"@@INTERNAL_TOKEN@@"/"$INTERNAL_TOKEN"}"
  tpl="${tpl//"@@JWT_SECRET@@"/"$JWT_SECRET"}"
  tpl="${tpl//"@@LFS_JWT_SECRET@@"/"$LFS_JWT_SECRET"}"
  tpl="${tpl//"@@MAIL_ENABLED@@"/"$MAIL_ENABLED"}"
  tpl="${tpl//"@@MAILER_SECTION@@"/"$MAILER_SECTION"}"
  [[ "$tpl" != *"@@"* ]] || vx_fail "Unfilled placeholder in app.ini.template"
  printf '%s\n' "$tpl"
}
new="$(mktemp "${FORGEJO_CONF_DIR}/.app.ini.XXXXXX")"
render >"$new"
chown root:"$FORGEJO_USER" "$new"
chmod 640 "$new"
CHANGED=1
if [[ -f "$FORGEJO_CONF" ]] && cmp -s "$new" "$FORGEJO_CONF"; then CHANGED=0; fi
mv "$new" "$FORGEJO_CONF"
if ((CHANGED)); then vx_info "configuration updated"; else vx_info "configuration unchanged"; fi

vx_log "Branding files"
# Rendered templates are cached in production, so changes need a restart; the
# stamp below restarts Forgejo only when the binary, config or branding changed.
VERSION_TMPL="$VX_REPO_DIR/forgejo/custom/templates/custom/vorldx_version.tmpl"
rsync -a --delete --exclude=custom/vorldx_version.tmpl \
  "$VX_REPO_DIR/forgejo/custom/templates/" "$FORGEJO_CUSTOM/templates/"
rsync -a --delete "$VX_REPO_DIR/forgejo/custom/public/" "$FORGEJO_CUSTOM/public/"
# Cache-buster for the CSS and JavaScript links: the commit, or the file in the repo.
{ git -C "$VX_REPO_DIR" rev-parse --short HEAD 2>/dev/null || cat "$VERSION_TMPL"; } \
  | tr -d '\n' >"$FORGEJO_CUSTOM/templates/custom/vorldx_version.tmpl"
chown -R "$FORGEJO_USER:$FORGEJO_USER" "$FORGEJO_CUSTOM"

STAMP_FILE="$FORGEJO_WORK/.vorldx-deploy-stamp"
STAMP="$( {
  readlink -f "$FORGEJO_BIN"
  cat "$FORGEJO_CONF"
  (cd "$FORGEJO_CUSTOM" && find templates public -type f -print0 | sort -z | xargs -0 sha256sum)
} | sha256sum | awk '{print $1}')"

vx_log "systemd unit"
install -m 644 "$VX_REPO_DIR/deploy/systemd/forgejo.service" /etc/systemd/system/forgejo.service
systemctl daemon-reload
systemctl enable forgejo >/dev/null

if systemctl is-active --quiet forgejo && [[ -f "$STAMP_FILE" && "$(cat "$STAMP_FILE")" == "$STAMP" ]]; then
  vx_log "Forgejo unchanged and running: no restart"
else
  vx_log "Database migrations and (re)start"
  # 'forgejo migrate' applies schema changes before the new binary serves traffic.
  systemctl stop forgejo 2>/dev/null || true
  vx_forgejo migrate
  systemctl start forgejo
  printf '%s' "$STAMP" >"$STAMP_FILE"
fi
vx_wait_http "$FORGEJO_HTTP/api/healthz" forgejo 90

vx_forgejo doctor check --run check-db-version,check-db-consistency 2>/dev/null | tail -n 5 || true
vx_info "Forgejo $("$FORGEJO_BIN" --version | awk '{print $3}') is up on $FORGEJO_HTTP (SSH on :$FORGEJO_SSH_PORT)"
