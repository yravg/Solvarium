#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu 22.04 / 24.04 VPS for SchedMate. Run it ONCE as root (or with sudo), from a
# copy of the deploy/ folder:
#
#   scp -r deploy root@YOUR_VPS_IP:/root/schedmate-deploy
#   ssh root@YOUR_VPS_IP
#   bash /root/schedmate-deploy/bootstrap.sh
#
# Optional settings (environment variables, put them in front of the command):
#   DEPLOY_PUBKEY='ssh-ed25519 AAAA... github-actions'   the GitHub Actions public key (can be added later)
#   DEPLOY_USER=deploy      the unprivileged user that owns /opt/schedmate and runs deploy.sh
#   OPEN_PREVIEW_PORT=8081  also open the preview port in ufw (0 = do not)
#   SCHEDMATE_ROOT=/opt/schedmate
# Safe to run again: every step checks first. It installs Docker, creates the user and the folders, turns on
# the firewall (SSH, 80, 443), and prints what to do next. It does not start SchedMate.
set -euo pipefail

ROOT=${SCHEDMATE_ROOT:-/opt/schedmate}
DEPLOY_USER=${DEPLOY_USER:-deploy}
OPEN_PREVIEW_PORT=${OPEN_PREVIEW_PORT:-8081}
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

die()  { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
info() { printf '\n==> %s\n' "$*"; }

[ "$(id -u)" = 0 ] || die "run as root: sudo bash $0"
[ -r /etc/os-release ] || die "cannot tell which Linux this is"
# shellcheck disable=SC1091
. /etc/os-release
case "${ID:-}" in ubuntu|debian) ;; *) die "this script is for Ubuntu or Debian (found: ${ID:-unknown})" ;; esac
for f in deploy.sh set-auth.sh ssh-gate.sh autodeploy.sh schedmate-autodeploy.service schedmate-autodeploy.timer .env.example; do
  [ -f "$HERE/$f" ] || die "$HERE/$f is missing: copy the whole deploy/ folder to the VPS (scp -r deploy root@VPS:/root/schedmate-deploy)"
done
export DEBIAN_FRONTEND=noninteractive

info "1/6 packages"
apt-get update -qq
apt-get install -y -qq ca-certificates curl git ufw openssl util-linux >/dev/null

info "2/6 Docker + compose plugin"
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com -o /tmp/get-docker.sh
  sh /tmp/get-docker.sh
  rm -f /tmp/get-docker.sh
fi
docker compose version >/dev/null 2>&1 || apt-get install -y -qq docker-compose-plugin >/dev/null
systemctl enable --now docker >/dev/null 2>&1 || true
docker compose version

info "3/6 user '$DEPLOY_USER'"
id "$DEPLOY_USER" >/dev/null 2>&1 || useradd --create-home --shell /bin/bash --comment "Solvarium deploy" "$DEPLOY_USER"
getent group docker >/dev/null || groupadd docker   # Docker's installer normally creates it
usermod -aG docker "$DEPLOY_USER"
HOME_DIR=$(getent passwd "$DEPLOY_USER" | cut -d: -f6)
install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$HOME_DIR/.ssh"

# key the VPS uses to read the (private) GitHub repository
KEY=$HOME_DIR/.ssh/schedmate_repo
if [ ! -f "$KEY" ]; then
  runuser -u "$DEPLOY_USER" -- ssh-keygen -q -t ed25519 -N "" -C "schedmate-vps-$(hostname)" -f "$KEY"
fi
CFG=$HOME_DIR/.ssh/config
if ! grep -q 'schedmate_repo' "$CFG" 2>/dev/null; then
  cat >> "$CFG" <<EOF
Host github.com
  IdentityFile $KEY
  IdentitiesOnly yes
  StrictHostKeyChecking accept-new
EOF
  chown "$DEPLOY_USER:$DEPLOY_USER" "$CFG"; chmod 600 "$CFG"
fi

# key GitHub Actions uses to reach the VPS: it may only run deploy.sh (see ssh-gate.sh)
AUTH=$HOME_DIR/.ssh/authorized_keys
touch "$AUTH"; chown "$DEPLOY_USER:$DEPLOY_USER" "$AUTH"; chmod 600 "$AUTH"
if [ -n "${DEPLOY_PUBKEY:-}" ]; then
  case "$DEPLOY_PUBKEY" in ssh-ed25519\ *|ssh-rsa\ *|ecdsa-sha2-*) ;; *) die "DEPLOY_PUBKEY must be a public key line (ssh-ed25519 AAAA...)";; esac
  LINE="command=\"$ROOT/ssh-gate.sh\",no-pty,no-port-forwarding,no-agent-forwarding,no-X11-forwarding $DEPLOY_PUBKEY"
  grep -qF "$DEPLOY_PUBKEY" "$AUTH" || { echo "$LINE" >> "$AUTH"; echo "added the GitHub Actions key (restricted to deploy.sh)"; }
fi

info "4/6 folders and scripts in $ROOT"
install -d -m 755 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$ROOT"
install -m 755 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$HERE/deploy.sh" "$ROOT/deploy.sh"
install -m 755 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$HERE/set-auth.sh" "$ROOT/set-auth.sh"
install -m 755 -o root -g root "$HERE/ssh-gate.sh" "$ROOT/ssh-gate.sh"   # root-owned: the deploy user cannot loosen its own gate
install -m 644 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$HERE/.env.example" "$ROOT/env.example"
install -m 755 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$HERE/autodeploy.sh" "$ROOT/autodeploy.sh"
# auto-deploy of main from this VPS (no GitHub Actions): the timer starts autodeploy.sh as the deploy user every 5 minutes
sed "s/^User=deploy$/User=$DEPLOY_USER/; s/^Group=deploy$/Group=$DEPLOY_USER/; s#/opt/schedmate/#$ROOT/#" "$HERE/schedmate-autodeploy.service" > /etc/systemd/system/schedmate-autodeploy.service
install -m 644 "$HERE/schedmate-autodeploy.timer" /etc/systemd/system/schedmate-autodeploy.timer
systemctl daemon-reload
systemctl enable schedmate-autodeploy.timer >/dev/null 2>&1 || true   # starts on the next boot; step 4 below starts it now

info "5/6 firewall (ufw)"
SSH_PORT=$(sshd -T 2>/dev/null | awk '$1=="port" {print $2; exit}' || true)
SSH_PORT=${SSH_PORT:-22}
ufw allow "$SSH_PORT/tcp" >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw allow 443/udp >/dev/null
[ "$OPEN_PREVIEW_PORT" = 0 ] || ufw allow "$OPEN_PREVIEW_PORT/tcp" >/dev/null
ufw --force enable >/dev/null
ufw status | sed 's/^/    /'
echo "    note: Docker publishes its ports around ufw. What is open is decided by HTTP_PORT / HTTP_BIND in each"
echo "    instance's .env, not by these rules (HTTP_BIND=127.0.0.1 keeps an instance private)."

info "6/6 done"
PUB=$(cat "$KEY.pub")
SELF_IP=$(curl -4fsS --max-time 4 https://ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')
cat <<EOF

Next steps (details: docs/ops/DEPLOY.md)

 1. Let the VPS read the repository. GitHub > the repository > Settings > Deploy keys > Add deploy key
    (title "vps", read-only). Paste this line:

    $PUB

 2. Set the login for the production instance (as the deploy user):

    su - $DEPLOY_USER
    $ROOT/set-auth.sh main

 3. First deploy (still as $DEPLOY_USER):

    $ROOT/deploy.sh main main

    then open http://$SELF_IP and log in.

 4. Automatic deploys of main (gate on this VPS, no GitHub Actions):  systemctl start schedmate-autodeploy.timer
    DEPLOY_PUBKEY (the GitHub Actions key) is only needed for a manual Actions > deploy run.
EOF
