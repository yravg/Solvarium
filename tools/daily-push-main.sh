#!/usr/bin/env bash
# Daily (00:00) push of local main → origin/main when nothing says to hold.
# Hold: create file .checkpoints/hold-push-main (any content) or set HOLD_PUSH_MAIN=1.
# Log: .checkpoints/daily-push-main.log
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO"
mkdir -p .checkpoints
LOG="$REPO/.checkpoints/daily-push-main.log"
stamp() { date -u +'%Y-%m-%dT%H:%M:%SZ'; }
say() { printf '%s %s\n' "$(stamp)" "$*" | tee -a "$LOG"; }

if [[ "${HOLD_PUSH_MAIN:-}" == "1" ]] || [[ -f "$REPO/.checkpoints/hold-push-main" ]]; then
  say "skip: hold-push-main present (or HOLD_PUSH_MAIN=1)"
  exit 0
fi

branch="$(git rev-parse --abbrev-ref HEAD)"
if [[ "$branch" != "main" ]]; then
  say "skip: not on main (on $branch)"
  exit 0
fi

git fetch origin main --quiet 2>/dev/null || true
ahead="$(git rev-list --count origin/main..HEAD 2>/dev/null || echo 0)"
behind="$(git rev-list --count HEAD..origin/main 2>/dev/null || echo 0)"

if [[ "$behind" != "0" ]]; then
  say "skip: local main is behind origin/main by $behind (refusing force)"
  exit 0
fi
if [[ "$ahead" == "0" ]]; then
  say "ok: already in sync with origin/main"
  exit 0
fi

say "push: $ahead commit(s) origin/main..HEAD"
if git push origin main >>"$LOG" 2>&1; then
  say "pushed $(git rev-parse --short HEAD)"
else
  say "FAIL: git push origin main"
  exit 1
fi
