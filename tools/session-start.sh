#!/usr/bin/env bash
# Run at the start of every session: shows the repo's shared memory (STATE.md), where this checkout stands against origin,
# the last commits, and builds the Graft code graph in the background when it is missing (graft/ is gitignored).
cd "$(git rev-parse --show-toplevel 2>/dev/null || echo .)" || exit 0
b=$(git branch --show-current)
echo "== SchedMate session sync =="
echo "branch: $b  head: $(git rev-parse --short HEAD)"
if [ -n "$b" ] && git fetch -q origin "$b" 2>/dev/null; then
  echo "vs origin/$b: ahead $(git rev-list --count "origin/$b..HEAD") / behind $(git rev-list --count "HEAD..origin/$b")"
fi
git status --short | head -5
echo "-- last commits"; git log --oneline -8
echo "-- STATE.md"; [ -f STATE.md ] && cat STATE.md || echo "(no STATE.md)"
if [ ! -d graft ] && command -v npx >/dev/null 2>&1; then
  (npx -y @nanonets/graft telemetry disable && npx -y @nanonets/graft build) >/tmp/graft-build.log 2>&1 &
  echo "-- graft: building the code graph in the background (about 1 min, log /tmp/graft-build.log)"
fi
