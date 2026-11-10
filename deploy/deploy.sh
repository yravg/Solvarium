#!/usr/bin/env bash
# Deploy one SchedMate instance on the VPS. Run as the deploy user, never as root. Safe to run again.
#
#   ./deploy.sh <instance> <git-ref>     deploy a branch, tag or commit:   ./deploy.sh main main
#   ./deploy.sh <instance> --rollback    go back to the previous release (the last 3 are kept)
#   ./deploy.sh <instance> --status      what is running, and the release list
#   ./deploy.sh <instance> --logs [svc]  follow the logs (svc: app or caddy)
#
# What a deploy does:  clone or update /opt/schedmate/<instance>/repo -> refuse if its tree is dirty ->
# check out the ref (a branch name means its newest commit on origin) -> check the settings in
# /opt/schedmate/<instance>/.env -> build the image tagged with the short commit (the commit is stamped into
# the app footer) -> swap the containers (caddy waits up to 20 s for the new app, so visitors see a short
# pause, not an error) -> wait until the app reports healthy; if it does not, the previous release is put back
# -> keep the 3 newest images, remove the rest -> print the URL and the deployed commit.
# Run on its own it needs only bash, git, docker with the compose plugin, and curl.
set -euo pipefail

ROOT=${SCHEDMATE_ROOT:-/opt/schedmate}
SELF=$(readlink -f "${BASH_SOURCE[0]}")
CMD_DIR=$ROOT   # where bootstrap.sh installs deploy.sh and set-auth.sh; the hints below name these paths
KEEP=3

die()  { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
info() { printf '==> %s\n' "$*"; }
warn() { printf 'WARNING: %s\n' "$*" >&2; }

usage() { sed -n '2,10p' "$SELF" | sed 's/^# \{0,1\}//'; exit "${1:-2}"; }

[ "${1:-}" ] || usage
[ "$1" = "-h" ] || [ "$1" = "--help" ] && usage 0
INSTANCE=$1; ACTION=${2:-}; EXTRA=${3:-}
[[ $INSTANCE =~ ^[a-z][a-z0-9-]{0,20}$ ]] || die "instance must be lower case letters, digits and - (for example main or preview), got '$INSTANCE'"
[ -n "$ACTION" ] || usage
if [ "$(id -u)" = 0 ] && [ "${ALLOW_ROOT:-}" != 1 ]; then
  die "run this as the deploy user (sudo -iu deploy), not root: files created as root would block the next deploy. ALLOW_ROOT=1 overrides."
fi
command -v git >/dev/null    || die "git is not installed"
command -v docker >/dev/null || die "docker is not installed (run bootstrap.sh once)"
command -v flock >/dev/null  || die "flock is not installed (package util-linux)"
docker compose version >/dev/null 2>&1 || die "the docker compose plugin is missing (run bootstrap.sh once)"

DIR=$ROOT/$INSTANCE
ENVF=$DIR/.env
REPO=$DIR/repo
mkdir -p "$DIR"

# one deploy at a time per instance (CI push + a manual run at once would fight over the containers)
exec 9>"$DIR/.deploy.lock"
flock -n 9 || die "another deploy of '$INSTANCE' is running"

# ---- env file helpers (read the file; it is never sourced as shell) -------------------------------------
envget() { # envget KEY -> value without surrounding quotes
  local l; l=$(grep -E "^$1=" "$ENVF" 2>/dev/null | tail -n 1) || true
  l=${l#*=}; l=${l%\"}; l=${l#\"}; l=${l%\'}; l=${l#\'}
  printf '%s' "$l"
}
envset() { # envset KEY VALUE (writes KEY='VALUE')
  local t; t=$(mktemp "$ENVF.XXXXXX")
  { grep -v "^$1=" "$ENVF" 2>/dev/null || true; printf "%s='%s'\n" "$1" "$2"; } > "$t"
  chmod 600 "$t"; mv "$t" "$ENVF"
}
init_env() { # first run: make the env file from the template
  local tpl
  for tpl in "$REPO/deploy/.env.example" "$ROOT/env.example"; do [ -f "$tpl" ] && break; done
  [ -f "$tpl" ] || die "no .env for '$INSTANCE' and no template (expected $ROOT/env.example, written by bootstrap.sh)"
  install -m 600 "$tpl" "$ENVF"
  envset INSTANCE "$INSTANCE"
  [ "$INSTANCE" = preview ] && { envset HTTP_PORT 8081; envset HTTPS_PORT 8444; }
  true
}

# ---- source: clone / update, dirty check, resolve the ref ------------------------------------------------
sync_repo() {
  local url; url=$(envget REPO_URL)
  if [ ! -d "$REPO/.git" ]; then
    [ -n "$url" ] || die "REPO_URL is empty in $ENVF"
    info "cloning $url"
    git clone --quiet "$url" "$REPO"
  fi
  if [ -n "$(git -C "$REPO" status --porcelain)" ]; then
    git -C "$REPO" status --short >&2
    die "the working tree $REPO has local changes; refusing to deploy. Undo them with:  git -C $REPO checkout -- . && git -C $REPO clean -fd"
  fi
  [ -z "$url" ] || git -C "$REPO" remote set-url origin "$url"
  git -C "$REPO" fetch --quiet --prune --tags origin '+refs/heads/*:refs/remotes/origin/*'
}
resolve_ref() { # branch -> newest origin commit; else tag or commit
  local ref=$1 sha
  sha=$(git -C "$REPO" rev-parse --verify --quiet "refs/remotes/origin/$ref^{commit}") \
    || sha=$(git -C "$REPO" rev-parse --verify --quiet "$ref^{commit}") \
    || die "unknown git ref '$ref' (not a branch, tag or commit of $(envget REPO_URL))"
  printf '%s' "$sha"
}

# ---- compose ---------------------------------------------------------------------------------------------
COMPOSE_FILES=()
compose() { docker compose --project-directory "$REPO/deploy" --env-file "$ENVF" "${COMPOSE_FILES[@]}" "$@"; }
prepare_compose() {
  local d=$REPO/deploy
  COMPOSE_FILES=(-f "$d/docker-compose.yml")
  [ -z "$(envget DOMAIN)" ] || COMPOSE_FILES+=(-f "$d/docker-compose.tls.yml")
  [ -z "$(envget LIBRARY_DIR)" ] || COMPOSE_FILES+=(-f "$d/docker-compose.library.yml")
  [ -z "$(envget POSTGRES_PASSWORD)" ] || COMPOSE_FILES+=(-f "$d/docker-compose.postgres.yml")
  [ "$(envget AUTH_MODE)" != accounts ] || COMPOSE_FILES+=(-f "$d/docker-compose.accounts.yml")
  export INSTANCE
}
check_settings() {
  local mode user hash dom bind
  mode=$(envget AUTH_MODE); mode=${mode:-on}
  user=$(envget BASIC_AUTH_USER); hash=$(envget BASIC_AUTH_HASH)
  dom=$(envget DOMAIN); bind=$(envget HTTP_BIND); bind=${bind:-0.0.0.0}
  case $mode in
    on)
      [ -n "$user" ] || die "BASIC_AUTH_USER is empty in $ENVF. Run:  $ROOT/set-auth.sh $INSTANCE"
      [[ $hash =~ ^\$2[aby]\$[0-9]{2}\$.{53}$ ]] || die "BASIC_AUTH_HASH in $ENVF is missing or not a bcrypt hash. Run:  $ROOT/set-auth.sh $INSTANCE"
      ;;
    off)
      if [ "$bind" != 127.0.0.1 ] && [ "$(envget ALLOW_PUBLIC_NOAUTH)" != yes ]; then
        die "AUTH_MODE=off would open the app (and its model API keys) to everyone who can reach the port. Use HTTP_BIND=127.0.0.1, or set ALLOW_PUBLIC_NOAUTH=yes if you really mean it."
      fi
      warn "AUTH_MODE=off: no password in front of this instance"
      ;;
    accounts)
      [ -n "$(envget SCHEDMATE_ADMIN_EMAILS)" ] || warn "AUTH_MODE=accounts without SCHEDMATE_ADMIN_EMAILS: nobody can change the model setup from the browser"
      [ -n "$(envget MAIL_PROVIDER)" ] || warn "AUTH_MODE=accounts without MAIL_PROVIDER: sign-in codes and links by e-mail fail; a password still works"
      ;;
    *) die "AUTH_MODE must be on, off or accounts, got '$mode'" ;;
  esac
  if [ -n "$dom" ]; then
    [ "$(envget HTTP_PORT)" = 80 ] && [ "$(envget HTTPS_PORT)" = 443 ] || warn "DOMAIN needs HTTP_PORT=80 and HTTPS_PORT=443 for the certificate; the certificate will not be issued otherwise"
  fi
  local lib; lib=$(envget LIBRARY_DIR)
  [ -z "$lib" ] || [ -d "$lib" ] || die "LIBRARY_DIR '$lib' is not a folder on this machine"
  # PostgreSQL (docker-compose.postgres.yml): the password goes into a postgres:// URL, so keep it URL-safe and long enough
  local pgpw; pgpw=$(envget POSTGRES_PASSWORD)
  if [ -n "$pgpw" ]; then
    [[ $pgpw =~ ^[A-Za-z0-9_-]{16,}$ ]] || die "POSTGRES_PASSWORD in $ENVF must be 16+ characters of letters, digits, - and _ (it is used inside a URL). Make one:  openssl rand -hex 24"
  fi
  return 0
}

app_health() { # prints starting|healthy|unhealthy|none|missing
  local id; id=$(compose ps -q app 2>/dev/null | head -n 1)
  [ -n "$id" ] || { echo missing; return; }
  # a container that is restarting or has exited (crash on start) counts as unhealthy at once
  docker inspect -f '{{if ne .State.Status "running"}}unhealthy{{else if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$id" 2>/dev/null || echo missing
}
wait_healthy() {
  local s
  for _ in $(seq 1 60); do
    s=$(app_health)
    [ "$s" = healthy ] && return 0
    [ "$s" = unhealthy ] && return 1
    sleep 2
  done
  return 1
}

# ---- release bookkeeping: "<unix time> <short> <full> <ref>" per deploy, oldest first; `current` = what runs now ------------------------
RELEASES=$DIR/releases
CURRENT=$DIR/current
current_short() { [ -f "$CURRENT" ] && cat "$CURRENT" || true; }
image_exists() { docker image inspect "schedmate-$INSTANCE:$1" >/dev/null 2>&1; }
record_release() { # short full ref
  printf '%s %s %s %s\n' "$(date +%s)" "$1" "$2" "$3" >> "$RELEASES"
  printf '%s' "$1" > "$CURRENT"
}
keep_tags() { # the newest $KEEP distinct releases, newest first
  [ -f "$RELEASES" ] || return 0
  awk '{print $2}' "$RELEASES" | tac | awk '!seen[$0]++' | head -n "$KEEP"
}
prune_images() {
  local keep tag
  keep=$(keep_tags; current_short)
  for tag in $(docker image ls "schedmate-$INSTANCE" --format '{{.Tag}}' 2>/dev/null); do
    [ "$tag" = local ] && continue
    printf '%s\n' "$keep" | grep -qx "$tag" || { info "removing old image schedmate-$INSTANCE:$tag"; docker rmi "schedmate-$INSTANCE:$tag" >/dev/null 2>&1 || true; }
  done
  docker builder prune -f --filter 'until=168h' >/dev/null 2>&1 || true
}

# ---- bring a release up -----------------------------------------------------------------------------------
start_release() { # short full : containers on an image that already exists
  export IMAGE_TAG=$1 COMMIT=$2
  git -C "$REPO" checkout --quiet --detach "$2"
  prepare_compose
  compose up -d --no-build --remove-orphans || return 1
  # caddy reads its files from the checkout; a plain `up` leaves a running caddy alone, so ask it to re-read
  local mode; mode=$(envget AUTH_MODE); mode=${mode:-on}
  compose exec -T caddy caddy reload --config "/etc/caddy/Caddyfile.$mode" --adapter caddyfile >/dev/null 2>&1 || true
}
public_url() {
  local dom port ip
  dom=$(envget DOMAIN); port=$(envget HTTP_PORT); port=${port:-80}
  if [ -n "$dom" ]; then printf 'https://%s' "$dom"; return; fi
  if [ "$(envget HTTP_BIND)" = 127.0.0.1 ]; then ip=127.0.0.1
  else ip=$(curl -4fsS --max-time 3 https://ifconfig.me 2>/dev/null || hostname -I 2>/dev/null | awk '{print $1}')
  fi
  [ "$port" = 80 ] && printf 'http://%s' "${ip:-YOUR_VPS_IP}" || printf 'http://%s:%s' "${ip:-YOUR_VPS_IP}" "$port"
}
front_door_check() { # the proxy answers: 401 (password asked), 200 or a redirect
  local port code dom; port=$(envget HTTP_PORT); port=${port:-80}; dom=$(envget DOMAIN)
  local -a hdr=(); [ -z "$dom" ] || hdr=(-H "Host: $dom")
  code=$(curl -s -o /dev/null -m 10 -w '%{http_code}' "${hdr[@]}" "http://127.0.0.1:$port/" 2>/dev/null || true)
  case $code in 200|302|401|301|308) info "front door answers HTTP $code on port $port";; *) warn "front door answered '$code' on port $port; check:  $CMD_DIR/deploy.sh $INSTANCE --logs caddy";; esac
}
summary() { # short full
  local ver; ver=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$REPO/app/package.json" | head -n 1)
  printf '\n'
  info "Solvarium '$INSTANCE' is live"
  printf '    URL      %s\n' "$(public_url)"
  printf '    commit   %s  %s\n' "$2" "$(git -C "$REPO" log -1 --format=%s "$2" 2>/dev/null)"
  printf '    footer   shows "%s" and "%s" (bottom line of the app)\n' "$ver" "${1}"
  case $(envget AUTH_MODE) in
    off) ;;
    accounts) printf '    login    %s/login (the app accounts; admins: SCHEDMATE_ADMIN_EMAILS)\n' "$(public_url)" ;;
    *) printf '    login    user "%s" and the password you set with set-auth.sh\n' "$(envget BASIC_AUTH_USER)" ;;
  esac
  printf '    rollback %s/deploy.sh %s --rollback\n' "$CMD_DIR" "$INSTANCE"
}

gridcraft_output() { # F182: copy the prebuilt GridCraft web output into the build context; the server never compiles it
  local src=${GRIDCRAFT_DIR:-$ROOT/gridcraft} dst=$REPO/app/public/gridcraft
  rm -rf "$dst"
  if [ -f "$src/index.html" ] && [ -f "$src/gridcraft.build.json" ]; then
    mkdir -p "$dst" && cp -R "$src/." "$dst/"
    info "GridCraft output: $(sed -n 's/.*"commit": *"\([0-9a-f]\{12\}\).*/\1/p' "$dst/gridcraft.build.json" | head -n 1) from $src"
  else
    warn "no stamped GridCraft output in $src: the GridCraft window will say it is missing. Put the app/public/gridcraft folder that app/scripts/build-gridcraft.mjs makes (or the CI artifact) there."
  fi
}
cadcraft_output() { # IFC / BIM 3D: copy the prebuilt CadCraft IFC engine (app/scripts/build-cadcraft.mjs) into the build context; never compiled here
  local src=${CADCRAFT_DIR:-$ROOT/cadcraft} dst=$REPO/app/public/cadcraft
  rm -rf "$dst"
  if [ -f "$src/ifc/api.js" ] && [ -f "$src/cadcraft.build.json" ]; then
    mkdir -p "$dst" && cp -R "$src/." "$dst/"
    info "CadCraft engine: $(sed -n 's/.*"commit": *"\([0-9a-f]\{12\}\).*/\1/p' "$dst/cadcraft.build.json" | head -n 1) from $src"
  else
    warn "no stamped CadCraft engine in $src: the BIM workspace will say the IFC engine did not load. Put the app/public/cadcraft folder that app/scripts/build-cadcraft.mjs makes there."
  fi
}
pdfcraft_output() { # F199: copy the pinned PdfCraft web build (app/scripts/build-pdfcraft.mjs) into the build context; never downloaded here
  local src=${PDFCRAFT_DIR:-$ROOT/pdfcraft} dst=$REPO/app/public/pdfcraft
  rm -rf "$dst"
  if [ -f "$src/index.html" ] && [ -f "$src/pdfcraft.build.json" ]; then
    mkdir -p "$dst" && cp -R "$src/." "$dst/"
    info "PdfCraft: $(sed -n 's/.*"tag": *"\([^"]*\)".*/\1/p' "$dst/pdfcraft.build.json" | head -n 1) from $src"
  else
    warn "no stamped PdfCraft build in $src: the PDF editor window will say it is not built. Put the app/public/pdfcraft folder that app/scripts/build-pdfcraft.mjs makes there."
  fi
}
do_deploy() {
  local ref=$1 sha short
  [[ $ref =~ ^[A-Za-z0-9._][A-Za-z0-9._/@-]*$ ]] || die "odd git ref '$ref'"
  [ -f "$ENVF" ] || { init_env; die "created $ENVF from the template. Set the login first:  $CMD_DIR/set-auth.sh $INSTANCE   then run this again."; }
  sync_repo
  sha=$(resolve_ref "$ref"); short=${sha:0:7}

  # Use the deploy.sh of the commit being deployed (so a change to this script takes effect). Once only.
  if [ "${SCHEDMATE_REEXEC:-}" != 1 ]; then
    local fresh; fresh=$(mktemp)
    if git -C "$REPO" show "$sha:deploy/deploy.sh" > "$fresh" 2>/dev/null && ! cmp -s "$fresh" "$SELF" && bash -n "$fresh" 2>/dev/null; then
      info "using the deploy.sh of $short"
      if [ "$SELF" = "$ROOT/deploy.sh" ]; then install -m 755 "$fresh" "$SELF"; rm -f "$fresh"; fresh=$SELF; fi
      exec env SCHEDMATE_REEXEC=1 bash "$fresh" "$INSTANCE" "$ref"
    fi
    rm -f "$fresh"
  fi

  info "deploying $INSTANCE: $ref = $short"
  git -C "$REPO" checkout --quiet --detach "$sha"
  prepare_compose
  check_settings

  local prev; prev=$(current_short)
  export IMAGE_TAG=$short COMMIT=$sha BUILD_DATE; BUILD_DATE=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  local ca net; ca=$(envget BUILD_CA_FILE); net=$(envget BUILD_NETWORK)
  export BUILD_CA_FILE=${ca:-/dev/null} BUILD_NETWORK=${net:-default}
  gridcraft_output
  cadcraft_output
  pdfcraft_output # the OCR engine files need no copy: npm run build makes them in the image (prebuild, app/scripts/ocr-assets.mjs)
  info "building image schedmate-$INSTANCE:$short (first build takes a few minutes, later ones reuse the cache)"
  compose build --pull

  info "starting containers"
  local ok=1
  # `up` itself fails when the new app never gets healthy (caddy waits for it), so both steps count
  start_release "$short" "$sha" || ok=0
  if [ $ok = 1 ]; then
    info "waiting for the app to report healthy"
    wait_healthy || ok=0
  fi
  if [ $ok = 0 ]; then
    compose logs --tail 40 app >&2 || true
    if [ -n "$prev" ] && [ "$prev" != "$short" ] && image_exists "$prev"; then
      local prevfull; prevfull=$(awk -v s="$prev" '$2==s {f=$3} END {print f}' "$RELEASES")
      warn "release $short is not healthy; putting $prev back"
      if start_release "$prev" "$prevfull" && wait_healthy; then warn "rolled back to $prev: the site is up on the old release"; else warn "the rollback to $prev did not come up either; see logs"; fi
    fi
    [ "$short" = "$prev" ] || docker rmi "schedmate-$INSTANCE:$short" >/dev/null 2>&1 || true
    die "deploy of $short failed (nothing was recorded as current)"
  fi
  front_door_check
  record_release "$short" "$sha" "$ref"
  prune_images
  summary "$short" "$sha"
}

do_rollback() {
  [ -f "$RELEASES" ] || die "no releases recorded for '$INSTANCE' yet"
  sync_repo_offline
  local cur; cur=$(current_short)
  local target="" full="" short sha
  # the newest earlier release (before the last entry that is the current one) whose image still exists
  local lines; lines=$(cat "$RELEASES")
  local n; n=$(printf '%s\n' "$lines" | awk -v c="$cur" '$2==c {i=NR} END {print i+0}')
  [ "$n" -gt 1 ] || die "no earlier release to go back to"
  while read -r _ short sha _; do
    if [ "$short" != "$cur" ] && image_exists "$short"; then target=$short; full=$sha; fi
  done < <(printf '%s\n' "$lines" | head -n $((n - 1)))
  [ -n "$target" ] || die "no earlier release has its image any more (only the last $KEEP are kept)"
  info "rolling $INSTANCE back from $cur to $target"
  [ -f "$ENVF" ] || die "no $ENVF"
  git -C "$REPO" cat-file -e "$full^{commit}" 2>/dev/null || die "commit $full is not in $REPO"
  git -C "$REPO" checkout --quiet --detach "$full"
  prepare_compose
  check_settings
  start_release "$target" "$full"
  wait_healthy || { compose logs --tail 40 app >&2 || true; die "release $target did not become healthy"; }
  front_door_check
  printf '%s' "$target" > "$CURRENT"   # the release list stays as it is, so the next --rollback goes one step further back
  summary "$target" "$full"
}
sync_repo_offline() { # rollback needs the checkout, not the network
  [ -d "$REPO/.git" ] || die "no checkout at $REPO"
  [ -z "$(git -C "$REPO" status --porcelain)" ] || die "the working tree $REPO has local changes; refusing"
}

case $ACTION in
  --rollback) do_rollback ;;
  --status)
    [ -f "$ENVF" ] || die "instance '$INSTANCE' has no $ENVF yet"
    [ -d "$REPO/.git" ] || die "instance '$INSTANCE' was never deployed"
    prepare_compose
    printf 'current release: %s\n' "$(current_short)"
    printf 'releases (oldest first, time short commit ref):\n'; tail -n 10 "$RELEASES" 2>/dev/null | sed 's/^/  /' || true
    compose ps ;;
  --logs)
    [ -d "$REPO/.git" ] || die "instance '$INSTANCE' was never deployed"
    prepare_compose
    compose logs -f --tail 100 ${EXTRA:+"$EXTRA"} ;;
  -*) usage ;;
  *) do_deploy "$ACTION" ;;
esac
