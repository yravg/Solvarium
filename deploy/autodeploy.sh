#!/usr/bin/env bash
# Auto-deploy production from the VPS itself, without GitHub Actions. Run as the deploy user by the systemd timer
# schedmate-autodeploy.timer (every 5 minutes), or by hand:  sudo -iu deploy /opt/schedmate/autodeploy.sh
#
# Each run: newest origin/main -> nothing to do when it is already live, already found red, or a hold file exists ->
# check it out in its own gate clone (/opt/schedmate/<instance>/gate, never the deploy repo) -> npm ci when the lock file
# changed -> the fast gate (npm test, no browser, no client fixtures) -> green: deploy.sh <instance> <commit>, which builds,
# health-checks and rolls back on its own; red: the commit is written to autodeploy.red and skipped until main moves.
#
# Hold:   touch /opt/schedmate/main/hold-autodeploy   (rm it to resume)
# Log:    /opt/schedmate/main/autodeploy.log  and  journalctl -u schedmate-autodeploy
# Env:    AUTODEPLOY_INSTANCE (main)  AUTODEPLOY_BRANCH (main)  AUTODEPLOY_GATE_CMD (npm test; 'skip' deploys ungated)
set -euo pipefail

ROOT=${SCHEDMATE_ROOT:-/opt/schedmate}
INSTANCE=${AUTODEPLOY_INSTANCE:-main}
BRANCH=${AUTODEPLOY_BRANCH:-main}
GATE_CMD=${AUTODEPLOY_GATE_CMD:-npm test}
DEPLOY=${AUTODEPLOY_DEPLOY:-$ROOT/deploy.sh}
DIR=$ROOT/$INSTANCE
GATE=$DIR/gate
LOG=$DIR/autodeploy.log
RED=$DIR/autodeploy.red

say() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" | tee -a "$LOG"; }
die() { say "ERROR: $*"; exit 1; }

[ "$(id -u)" != 0 ] || [ "${ALLOW_ROOT:-}" = 1 ] || { echo "run as the deploy user (sudo -iu deploy), not root" >&2; exit 1; }
[ -d "$DIR" ] || { echo "$DIR is missing: deploy '$INSTANCE' once by hand first ($DEPLOY $INSTANCE $BRANCH)" >&2; exit 1; }
[ -f "$DIR/hold-autodeploy" ] && { echo "hold: $DIR/hold-autodeploy exists, nothing done"; exit 0; }

exec 8>"$DIR/.autodeploy.lock"
flock -n 8 || { echo "another autodeploy run is busy"; exit 0; }

url=$(grep -E '^REPO_URL=' "$DIR/.env" 2>/dev/null | tail -n 1 | cut -d= -f2- | tr -d "\"'") || true
[ -n "$url" ] || die "REPO_URL is empty in $DIR/.env"
[ -d "$GATE/.git" ] || { say "cloning the gate checkout"; git clone --quiet "$url" "$GATE"; }
git -C "$GATE" remote set-url origin "$url"
git -C "$GATE" fetch --quiet --prune origin "+refs/heads/$BRANCH:refs/remotes/origin/$BRANCH"
sha=$(git -C "$GATE" rev-parse "refs/remotes/origin/$BRANCH")
live=$(cat "$DIR/current" 2>/dev/null || true)

if [ -n "$live" ] && [[ $sha == "$live"* ]]; then echo "live: ${sha:0:9} is already deployed"; exit 0; fi
if [ "$(cat "$RED" 2>/dev/null || true)" = "$sha" ]; then echo "red: ${sha:0:9} failed the gate before, waiting for a new commit"; exit 0; fi

say "new commit ${sha:0:9} on $BRANCH (live: ${live:-none})"
git -C "$GATE" checkout --quiet --force --detach "$sha"
git -C "$GATE" clean -fdq   # untracked files go; ignored ones (node_modules) stay

if [ "$GATE_CMD" != skip ]; then
  if [ -f "$GATE/app/package-lock.json" ]; then
    lock=$(sha256sum "$GATE/app/package-lock.json" | cut -d' ' -f1)
    if [ "$(cat "$DIR/.gate-lock" 2>/dev/null || true)" != "$lock" ] || [ ! -d "$GATE/app/node_modules" ]; then
      say "npm ci (lock file changed)"
      (cd "$GATE/app" && npm ci --no-audit --no-fund --loglevel=error) >>"$LOG" 2>&1 || die "npm ci failed for ${sha:0:9}"
      echo "$lock" > "$DIR/.gate-lock"
    fi
  fi
  mkdir -p "$GATE/app"
  say "gate: $GATE_CMD"
  if ! (cd "$GATE/app" && AIRL_P6_DIR=/nonexistent SOLV_API_URL=http://127.0.0.1:9 bash -c "$GATE_CMD") > "$DIR/autodeploy.gate.log" 2>&1; then
    echo "$sha" > "$RED"
    say "RED: ${sha:0:9} failed the gate, not deployed ($(grep -E '^✗ [0-9]+ of' "$DIR/autodeploy.gate.log" | tail -n 1 || true)); full log $DIR/autodeploy.gate.log"
    exit 1
  fi
  say "gate green for ${sha:0:9}"
fi

rm -f "$RED"
say "deploying ${sha:0:9}"
if "$DEPLOY" "$INSTANCE" "$sha" >>"$LOG" 2>&1; then say "deployed ${sha:0:9}"; else die "deploy.sh failed for ${sha:0:9} (it rolls back on its own); see $LOG"; fi
