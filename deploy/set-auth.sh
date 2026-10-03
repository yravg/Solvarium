#!/usr/bin/env bash
# Set (or change) the login in front of one SchedMate instance. Run as the deploy user on the VPS:
#
#   /opt/schedmate/set-auth.sh main            asks for a user name and a password
#   /opt/schedmate/set-auth.sh preview alice   user name given, asks for the password
#
# Only the bcrypt HASH of the password is stored (in /opt/schedmate/<instance>/.env). The hash is made by
# caddy itself (`caddy hash-password`, run in a throw-away container). Then run deploy.sh again, or for a
# running instance:  docker compose ... up -d  (deploy.sh does it for you).
# The password is passed to the container as an argument for a moment, so other users logged in to the
# same VPS could see it in `ps`; on a VPS only you use, that is fine.
set -euo pipefail

ROOT=${SCHEDMATE_ROOT:-/opt/schedmate}
CADDY_IMAGE_DEFAULT=caddy:2-alpine
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

INSTANCE=${1:-}
[[ $INSTANCE =~ ^[a-z][a-z0-9-]{0,20}$ ]] || die "usage: $0 <instance> [user]   (instance: main or preview)"
USER_NAME=${2:-}
[ "$(id -u)" != 0 ] || [ "${ALLOW_ROOT:-}" = 1 ] || die "run this as the deploy user, not root (sudo -iu deploy)"
command -v docker >/dev/null || die "docker is not installed (run bootstrap.sh once)"

DIR=$ROOT/$INSTANCE
ENVF=$DIR/.env
mkdir -p "$DIR"

envget() { local l; l=$(grep -E "^$1=" "$ENVF" 2>/dev/null | tail -n 1) || true; l=${l#*=}; l=${l%\'}; l=${l#\'}; printf '%s' "$l"; }
envset() {
  local t; t=$(mktemp "$ENVF.XXXXXX")
  { grep -v "^$1=" "$ENVF" 2>/dev/null || true; printf "%s='%s'\n" "$1" "$2"; } > "$t"
  chmod 600 "$t"; mv "$t" "$ENVF"
}

if [ ! -f "$ENVF" ]; then
  tpl=$ROOT/env.example
  [ -f "$tpl" ] || tpl=$DIR/repo/deploy/.env.example
  [ -f "$tpl" ] || die "no template: expected $ROOT/env.example (bootstrap.sh installs it)"
  install -m 600 "$tpl" "$ENVF"
  envset INSTANCE "$INSTANCE"
  if [ "$INSTANCE" = preview ]; then envset HTTP_PORT 8081; envset HTTPS_PORT 8444; fi
  echo "created $ENVF"
fi

if [ -z "$USER_NAME" ]; then
  read -r -p "User name for $INSTANCE [owner]: " USER_NAME
  USER_NAME=${USER_NAME:-owner}
fi
[[ $USER_NAME =~ ^[A-Za-z0-9._-]{1,40}$ ]] || die "user name: letters, digits, . _ - only"

read -r -s -p "Password for $USER_NAME (min 12 characters): " PW; echo
read -r -s -p "Again: " PW2; echo
[ "$PW" = "$PW2" ] || die "the two passwords differ"
[ "${#PW}" -ge 12 ] || die "use at least 12 characters (this guards model API keys)"

IMG=$(envget CADDY_IMAGE); IMG=${IMG:-$CADDY_IMAGE_DEFAULT}
HASH=$(docker run --rm "$IMG" caddy hash-password --plaintext "$PW") || die "could not hash the password"
unset PW PW2
[[ $HASH =~ ^\$2[aby]\$[0-9]{2}\$.{53}$ ]] || die "caddy returned something that is not a bcrypt hash"

envset BASIC_AUTH_USER "$USER_NAME"
envset BASIC_AUTH_HASH "$HASH"
envset AUTH_MODE on
echo "saved the login for '$INSTANCE' (user $USER_NAME) in $ENVF"
echo "next: $ROOT/deploy.sh $INSTANCE <branch>   (a running instance picks the new login up on the next deploy)"
