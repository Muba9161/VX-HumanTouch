#!/usr/bin/env bash
#
# Install the nginx snippets and site for VorldX Human Touch, then test and
# reload. Uses the TLS site once the certificate exists, the HTTP-only
# bootstrap site before that. Called by deploy.sh and tls.sh.
set -euo pipefail
# shellcheck source=lib/common.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

vx_require_root
SRC="$VX_REPO_DIR/deploy/nginx"

# Snippets first: both sites include them, so nginx -t fails without them.
install -d /etc/nginx/snippets /etc/nginx/conf.d
install -m 644 "$SRC/upstreams.conf" /etc/nginx/conf.d/vorldx-upstreams.conf
install -m 644 "$SRC/routes.conf" /etc/nginx/snippets/vorldx-routes.conf
install -m 644 "$SRC/companion.conf" /etc/nginx/snippets/vorldx-companion.conf
install -m 644 "$SRC/proxy-headers.conf" /etc/nginx/snippets/vorldx-proxy-headers.conf
install -m 644 "$SRC/security-headers.conf" /etc/nginx/snippets/vorldx-security-headers.conf
install -m 644 "$SRC/ssl-params.conf" /etc/nginx/snippets/vorldx-ssl.conf

if [[ -f "/etc/letsencrypt/live/${VX_DOMAIN}/fullchain.pem" ]]; then
  vx_info "certificate present: TLS site"
  SITE="$SRC/${VX_DOMAIN}.conf"
else
  vx_info "no certificate yet: HTTP-only bootstrap site"
  SITE="$SRC/bootstrap.conf"
fi
[[ -f "$SITE" ]] || vx_fail "No nginx site for $VX_DOMAIN at $SITE"
install -m 644 "$SITE" "/etc/nginx/sites-available/${VX_DOMAIN}.conf"
ln -sfn "/etc/nginx/sites-available/${VX_DOMAIN}.conf" "/etc/nginx/sites-enabled/${VX_DOMAIN}.conf"
rm -f /etc/nginx/sites-enabled/default

nginx -t
systemctl reload nginx
