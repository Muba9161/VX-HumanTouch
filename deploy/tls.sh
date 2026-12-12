#!/usr/bin/env bash
#
# Issue the Let's Encrypt certificate and switch nginx from the HTTP-only
# bootstrap site to the TLS one. Idempotent; safe to re-run.
#
#   CERTBOT_EMAIL='you@example.com' bash deploy/tls.sh
#
# Run it only once DNS points at this server: the HTTP-01 challenge is answered
# by this machine, and failed attempts count against Let's Encrypt's limits.
# www is included only if it resolves here too.
set -euo pipefail
# shellcheck source=lib/common.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

vx_require_root
# No apostrophe in this message: bash would read it as an opening quote.
: "${CERTBOT_EMAIL:?CERTBOT_EMAIL must be set - Lets Encrypt sends expiry warnings there}"

vx_log "Checking DNS before asking Let's Encrypt for anything"
# The public IP as the internet sees it: on a NATed host it differs from the
# interface address, and it is the one the ACME server connects to.
SERVER_IP="$(curl -fsS --max-time 10 https://api.ipify.org)"
echo "this server : $SERVER_IP"
resolves_here() {
  local resolved
  resolved="$(getent ahostsv4 "$1" | awk '{print $1}' | sort -u | tr '\n' ' ' | sed 's/ $//')"
  echo "$1 -> ${resolved:-<unresolved>}"
  [[ " $resolved " == *" $SERVER_IP "* ]]
}
resolves_here "$VX_DOMAIN" \
  || vx_fail "$VX_DOMAIN does not resolve to $SERVER_IP yet. Wait for DNS: issuing now would burn a rate-limit slot."
DOMAINS=(-d "$VX_DOMAIN")
if resolves_here "www.$VX_DOMAIN"; then
  DOMAINS+=(-d "www.$VX_DOMAIN")
else
  vx_warn "www.$VX_DOMAIN does not resolve here: certificate for the apex only."
fi

vx_log "Confirming the ACME challenge path is reachable"
mkdir -p /var/www/certbot/.well-known/acme-challenge
token="preflight-$(date +%s)"
echo "$token" >"/var/www/certbot/.well-known/acme-challenge/$token"
got="$(curl -fsS --max-time 10 "http://${VX_DOMAIN}/.well-known/acme-challenge/${token}" || true)"
rm -f "/var/www/certbot/.well-known/acme-challenge/$token"
[[ "$got" == "$token" ]] || vx_fail "The challenge path is not served over HTTP. Run deploy/deploy.sh first (bootstrap site)."
echo "challenge path OK"

vx_log "Requesting the certificate"
certbot certonly \
  --webroot -w /var/www/certbot \
  "${DOMAINS[@]}" \
  --agree-tos -m "$CERTBOT_EMAIL" --no-eff-email \
  --keep-until-expiring --expand --non-interactive

[[ -f "/etc/letsencrypt/live/${VX_DOMAIN}/fullchain.pem" ]] || vx_fail "certbot reported success but no certificate is present"

vx_log "Wiring renewal to reload nginx"
# certbot's timer renews, but nginx serves the old certificate until reloaded.
mkdir -p /etc/letsencrypt/renewal-hooks/deploy
cat >/etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh <<'HOOK'
#!/bin/sh
systemctl reload nginx
HOOK
chmod +x /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
systemctl enable --now certbot.timer 2>/dev/null || true

vx_log "Switching nginx to the TLS site"
bash "$VX_REPO_DIR/deploy/nginx-install.sh"
certbot renew --dry-run

vx_log "TLS live"
curl -fsS -o /dev/null -w "https://${VX_DOMAIN} -> HTTP %{http_code}\n" "https://${VX_DOMAIN}/" || true
openssl s_client -connect "${VX_DOMAIN}:443" -servername "$VX_DOMAIN" </dev/null 2>/dev/null \
  | openssl x509 -noout -subject -issuer -dates
