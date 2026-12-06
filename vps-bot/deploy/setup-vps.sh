#!/usr/bin/env bash
# One-shot VPS setup & hardening script for affiliate-bot on Ubuntu 24.04 (vps-edu).
# Usage: sudo bash setup-vps.sh [--email you@example.com]
#
# Performs 3 idempotent tasks:
#   1. Hardens PostgreSQL 16 (listen_addresses = 'localhost' + closes UFW port 5432 + ss verify)
#   2. Installs /srv/affiliate-bot (deploy:app) and enables systemd affiliate-bot.service
#   3. Checks DNS for aff.vukay.cloud -> issues Certbot SSL & enables Nginx site if pointed,
#      or prints clear DNS instructions while keeping the bot running in Polling mode.

set -euo pipefail

DOMAIN="aff.vukay.cloud"
INSTALL_DIR="/srv/affiliate-bot"
SERVICE_NAME="affiliate-bot.service"
NGINX_AVAIL="/etc/nginx/sites-available/${DOMAIN}.conf"
NGINX_ENABLED="/etc/nginx/sites-enabled/${DOMAIN}.conf"
WEBROOT="/var/www/certbot"
PG_CONF_DIR="/etc/postgresql/16/main"
CERTBOT_EMAIL=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --email)
      CERTBOT_EMAIL="${2:-}"
      shift 2
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

if [[ "${EUID}" -ne 0 ]]; then
  echo "ERROR: Please run this script with sudo: sudo bash $0" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SOURCE_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

echo "============================================================"
echo "  affiliate-bot VPS Setup & Hardening (${DOMAIN})"
echo "============================================================"

# ---------------------------------------------------------------------------
# 1. Harden PostgreSQL 16: bind localhost only & close UFW port 5432
# ---------------------------------------------------------------------------
echo ""
echo "[1/3] Hardening PostgreSQL 16..."

if [[ -d "${PG_CONF_DIR}" ]]; then
  PG_MAIN_CONF="${PG_CONF_DIR}/postgresql.conf"
  TIMESTAMP="$(date +%Y%m%d%H%M%S)"

  # Update main postgresql.conf
  if [[ -f "${PG_MAIN_CONF}" ]]; then
    cp -a "${PG_MAIN_CONF}" "${PG_MAIN_CONF}.bak.${TIMESTAMP}"
    if grep -Eq '^[[:space:]]*#?[[:space:]]*listen_addresses[[:space:]]*=' "${PG_MAIN_CONF}"; then
      sed -i -E "s|^[[:space:]]*#?[[:space:]]*listen_addresses[[:space:]]*=.*|listen_addresses = 'localhost'|" "${PG_MAIN_CONF}"
    else
      printf "\nlisten_addresses = 'localhost'\n" >> "${PG_MAIN_CONF}"
    fi
    echo "  -> Set listen_addresses = 'localhost' in ${PG_MAIN_CONF}"
  fi

  # Audit conf.d/*.conf so no override re-exposes '*' or '0.0.0.0'
  if [[ -d "${PG_CONF_DIR}/conf.d" ]]; then
    shopt -s nullglob
    for cfg in "${PG_CONF_DIR}"/conf.d/*.conf; do
      if grep -Eq '^[[:space:]]*listen_addresses[[:space:]]*=' "${cfg}"; then
        cp -a "${cfg}" "${cfg}.bak.${TIMESTAMP}"
        sed -i -E "s|^[[:space:]]*listen_addresses[[:space:]]*=.*|listen_addresses = 'localhost'|" "${cfg}"
        echo "  -> Enforced listen_addresses = 'localhost' in override ${cfg}"
      fi
    done
    shopt -u nullglob
  fi

  # Also check postgresql.auto.conf (ALTER SYSTEM overrides)
  PG_AUTO_CONF="/var/lib/postgresql/16/main/postgresql.auto.conf"
  if [[ -f "${PG_AUTO_CONF}" ]] && grep -Eq '^[[:space:]]*listen_addresses[[:space:]]*=' "${PG_AUTO_CONF}"; then
    cp -a "${PG_AUTO_CONF}" "${PG_AUTO_CONF}.bak.${TIMESTAMP}"
    sed -i -E "s|^[[:space:]]*listen_addresses[[:space:]]*=.*|listen_addresses = 'localhost'|" "${PG_AUTO_CONF}"
    echo "  -> Enforced listen_addresses = 'localhost' in ${PG_AUTO_CONF}"
  fi

  if systemctl list-unit-files | grep -q '^postgresql\.service'; then
    systemctl restart postgresql
    echo "  -> Restarted postgresql service."
  fi
else
  echo "  -> ${PG_CONF_DIR} not found; skipping PostgreSQL 16 config edits."
fi

# Close port 5432 in UFW if UFW is active
if command -v ufw >/dev/null 2>&1; then
  if ufw status | grep -qi 'Status: active'; then
    echo "  -> Closing external port 5432 on UFW..."
    # Remove any explicit ALLOW rules for 5432 (loop until none remain)
    while ufw status numbered | grep -E '5432(/tcp)?[[:space:]]+ALLOW' >/dev/null 2>&1; do
      RULE_NUM="$(ufw status numbered | grep -E '5432(/tcp)?[[:space:]]+ALLOW' | head -n 1 | sed -E 's/^\[[[:space:]]*([0-9]+)\].*/\1/')"
      [[ -n "${RULE_NUM}" ]] || break
      ufw --force delete "${RULE_NUM}" >/dev/null
    done
    ufw deny 5432/tcp >/dev/null 2>&1 || true
    echo "  -> UFW port 5432/tcp denied."
  else
    echo "  -> UFW is installed but inactive; skipped UFW rule edits."
  fi
fi

# Verify listening sockets for port 5432
echo "  -> Checking ss -tulpn | grep 5432:"
PG_SOCKETS="$(ss -tulpn 2>/dev/null | grep ':5432' || true)"
if [[ -z "${PG_SOCKETS}" ]]; then
  echo "     (no process listening on port 5432)"
else
  echo "${PG_SOCKETS}" | sed 's/^/     /'
  if echo "${PG_SOCKETS}" | grep -Ev '(127\.0\.0\.1:5432|\[::1\]:5432)' | grep -q ':5432'; then
    echo "  WARNING: PostgreSQL is STILL bound to a non-localhost address! Check /etc/postgresql configs!" >&2
    exit 1
  else
    echo "  -> Verified: PostgreSQL 5432 is bound to localhost only."
  fi
fi

# ---------------------------------------------------------------------------
# 2. Install /srv/affiliate-bot (deploy:app) & systemd service
# ---------------------------------------------------------------------------
echo ""
echo "[2/3] Installing ${INSTALL_DIR} and ${SERVICE_NAME}..."

NODE_BIN="$(command -v node || true)"
if [[ -z "${NODE_BIN}" ]]; then
  echo "ERROR: node is not installed. Please install Node.js >= 22 (e.g. Node 24 LTS)." >&2
  exit 1
fi
NODE_MAJOR="$("${NODE_BIN}" -p 'process.versions.node.split(".")[0]')"
if [[ "${NODE_MAJOR}" -lt 22 ]]; then
  echo "ERROR: Node.js >= 22 is required for built-in node:sqlite (found $("${NODE_BIN}" -v))." >&2
  exit 1
fi
echo "  -> Found Node.js $("${NODE_BIN}" -v) at ${NODE_BIN}"

# Ensure deploy user and app group exist
if ! getent group app >/dev/null 2>&1; then
  groupadd --system app
fi
if ! id -u deploy >/dev/null 2>&1; then
  useradd --system --gid app --home-dir /home/deploy --create-home --shell /usr/sbin/nologin deploy
fi

mkdir -p "${INSTALL_DIR}/src" "${INSTALL_DIR}/deploy" "${INSTALL_DIR}/data"

# Stop any temporary user-mode bot running from SOURCE_DIR before migrating to systemd
if [[ "${SOURCE_DIR}" != "${INSTALL_DIR}" && -f "${SOURCE_DIR}/data/bot.pid" ]]; then
  TMP_PID="$(cat "${SOURCE_DIR}/data/bot.pid" 2>/dev/null || true)"
  if [[ -n "${TMP_PID}" ]] && kill -0 "${TMP_PID}" 2>/dev/null; then
    echo "  -> Stopping temporary affiliate-bot process (PID ${TMP_PID})..."
    kill "${TMP_PID}" 2>/dev/null || true
    sleep 1
  fi
  rm -f "${SOURCE_DIR}/data/bot.pid"
fi

# Sync application files without touching existing .env or data/
if [[ "${SOURCE_DIR}" != "${INSTALL_DIR}" ]]; then
  cp -a "${SOURCE_DIR}/package.json" "${INSTALL_DIR}/package.json"
  cp -a "${SOURCE_DIR}/.env.example" "${INSTALL_DIR}/.env.example"
  cp -a "${SOURCE_DIR}/src/." "${INSTALL_DIR}/src/"
  cp -a "${SOURCE_DIR}/deploy/." "${INSTALL_DIR}/deploy/"
  if [[ ! -f "${INSTALL_DIR}/data/queue.sqlite" && -f "${SOURCE_DIR}/data/queue.sqlite" ]]; then
    cp -a "${SOURCE_DIR}/data/." "${INSTALL_DIR}/data/"
    echo "  -> Migrated existing SQLite queue data from ${SOURCE_DIR}/data/."
  fi
fi

# Preserve pre-configured SOURCE_DIR/.env if present, else generate strong local secrets
if [[ ! -f "${INSTALL_DIR}/.env" ]]; then
  if [[ "${SOURCE_DIR}" != "${INSTALL_DIR}" && -f "${SOURCE_DIR}/.env" ]]; then
    cp -a "${SOURCE_DIR}/.env" "${INSTALL_DIR}/.env"
    chmod 600 "${INSTALL_DIR}/.env"
    echo "  -> Migrated pre-configured .env from ${SOURCE_DIR}/.env."
  else
    cp "${INSTALL_DIR}/.env.example" "${INSTALL_DIR}/.env"
    GEN_WORKER_SECRET="$(openssl rand -hex 32)"
    GEN_PAIR_CODE="$(openssl rand -hex 12)"
    sed -i "s|^WORKER_SHARED_SECRET=.*|WORKER_SHARED_SECRET=${GEN_WORKER_SECRET}|" "${INSTALL_DIR}/.env"
    sed -i "s|^TELEGRAM_PAIR_CODE=.*|TELEGRAM_PAIR_CODE=${GEN_PAIR_CODE}|" "${INSTALL_DIR}/.env"
    chmod 600 "${INSTALL_DIR}/.env"
    echo "  -> Created ${INSTALL_DIR}/.env with generated WORKER_SHARED_SECRET & TELEGRAM_PAIR_CODE."
    echo "  -> ACTION NEEDED: Put your TELEGRAM_BOT_TOKEN in ${INSTALL_DIR}/.env, then run:"
    echo "     sudo systemctl restart affiliate-bot"
  fi
fi

chown -R deploy:app "${INSTALL_DIR}"
chmod 600 "${INSTALL_DIR}/.env"

# Install systemd unit (adjust ExecStart if node is not at /usr/bin/node)
UNIT_TARGET="/etc/systemd/system/${SERVICE_NAME}"
cp "${INSTALL_DIR}/deploy/${SERVICE_NAME}" "${UNIT_TARGET}"
if [[ "${NODE_BIN}" != "/usr/bin/node" ]]; then
  sed -i "s|^ExecStart=/usr/bin/node |ExecStart=${NODE_BIN} |" "${UNIT_TARGET}"
fi

systemctl daemon-reload
systemctl enable "${SERVICE_NAME}" >/dev/null

BOT_TOKEN_VAL="$(grep -E '^TELEGRAM_BOT_TOKEN=' "${INSTALL_DIR}/.env" | cut -d= -f2- | tr -d '[:space:]"'\''' || true)"
if [[ -n "${BOT_TOKEN_VAL}" ]]; then
  systemctl restart "${SERVICE_NAME}"
  sleep 1
  if systemctl is-active --quiet "${SERVICE_NAME}"; then
    echo "  -> ${SERVICE_NAME} is active and running."
  else
    echo "  WARNING: ${SERVICE_NAME} failed to start. Check: journalctl -u ${SERVICE_NAME} -n 50" >&2
  fi
else
  echo "  -> ${SERVICE_NAME} enabled (waiting for TELEGRAM_BOT_TOKEN in ${INSTALL_DIR}/.env before start)."
fi

# ---------------------------------------------------------------------------
# 3. Check DNS for aff.vukay.cloud -> SSL (Certbot) & Nginx reverse proxy
# ---------------------------------------------------------------------------
echo ""
echo "[3/3] Checking DNS & Nginx SSL for ${DOMAIN}..."

SERVER_IP="$(curl -4 -fsS --max-time 5 https://ifconfig.me 2>/dev/null || curl -4 -fsS --max-time 5 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')"
DNS_IPS=""
if command -v dig >/dev/null 2>&1; then
  DNS_IPS="$(dig +short A "${DOMAIN}" @1.1.1.1 2>/dev/null || true)"
fi
if [[ -z "${DNS_IPS}" ]] && command -v getent >/dev/null 2>&1; then
  DNS_IPS="$(getent ahostsv4 "${DOMAIN}" 2>/dev/null | awk '{print $1}' | sort -u || true)"
fi

echo "  -> Server public IPv4 : ${SERVER_IP:-unknown}"
echo "  -> DNS A (${DOMAIN})  : ${DNS_IPS:-not resolved}"

DNS_MATCH=0
if [[ -n "${SERVER_IP}" ]] && echo "${DNS_IPS}" | grep -Fxq "${SERVER_IP}"; then
  DNS_MATCH=1
fi

if [[ "${DNS_MATCH}" -eq 1 ]]; then
  mkdir -p "${WEBROOT}"
  CERT_PATH="/etc/letsencrypt/live/${DOMAIN}/fullchain.pem"

  if [[ ! -f "${CERT_PATH}" ]]; then
    echo "  -> Issuing Let's Encrypt certificate for ${DOMAIN}..."
    EMAIL_ARGS=(--register-unsafely-without-email)
    if [[ -n "${CERTBOT_EMAIL}" ]]; then
      EMAIL_ARGS=(--email "${CERTBOT_EMAIL}")
    fi

    # Install temporary HTTP-only server block for webroot validation
    cat > "${NGINX_AVAIL}" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN};
    location ^~ /.well-known/acme-challenge/ {
        root ${WEBROOT};
    }
    location / {
        proxy_pass http://127.0.0.1:4174;
    }
}
EOF
    ln -sf "${NGINX_AVAIL}" "${NGINX_ENABLED}"
    nginx -t && systemctl reload nginx

    if ! certbot certonly --webroot -w "${WEBROOT}" -d "${DOMAIN}" --non-interactive --agree-tos "${EMAIL_ARGS[@]}"; then
      echo "  -> Webroot challenge failed, trying --nginx plugin..."
      certbot certonly --nginx -d "${DOMAIN}" --non-interactive --agree-tos "${EMAIL_ARGS[@]}"
    fi
  else
    echo "  -> Existing SSL certificate found at ${CERT_PATH}"
  fi

  cp "${INSTALL_DIR}/deploy/${DOMAIN}.conf" "${NGINX_AVAIL}"
  ln -sf "${NGINX_AVAIL}" "${NGINX_ENABLED}"
  nginx -t
  systemctl reload nginx
  echo "  -> Nginx HTTPS reverse proxy enabled for https://${DOMAIN}"
else
  echo ""
  echo "  ℹ️  DNS for ${DOMAIN} does NOT point to ${SERVER_IP:-this server} yet."
  echo "     - The bot already works fine in TELEGRAM_MODE=polling mode without HTTPS!"
  echo "     - To enable HTTPS (and Laptop Worker access via https://${DOMAIN}):"
  echo "       1. Add an A record:  ${DOMAIN}  ->  ${SERVER_IP:-<YOUR_VPS_IP>}"
  echo "       2. Wait 1–5 minutes for DNS propagation, then re-run:"
  echo "          sudo bash ${INSTALL_DIR}/deploy/setup-vps.sh"
fi

echo ""
echo "============================================================"
echo "  Setup complete!"
echo "  Health check (local): curl -s http://127.0.0.1:4174/health"
echo "  Logs                : journalctl -u affiliate-bot -f"
echo "============================================================"
