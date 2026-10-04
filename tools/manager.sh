#!/usr/bin/env bash
# Ask the delivery manager (.claude/agents/schedmate-manager.md) from any shell, Claude Code session or Hermes bot.
#   bash tools/manager.sh "what is ready to ship?"
#   FROM=pl6-scale bash tools/manager.sh "IMP-007 committed as abc1234, suites green"
# One call at a time: the manager keeps its memory in .checkpoints/manager.md.
set -euo pipefail
[ $# -gt 0 ] || { echo "usage: bash tools/manager.sh \"<message>\"   (FROM=<caller name> optional)" >&2; exit 2; }
cd "$(dirname "$0")/.."
lock=.checkpoints/locks/manager
mkdir -p .checkpoints/locks
got=
for _ in $(seq 150); do if mkdir "$lock" 2>/dev/null; then got=1; break; fi; sleep 2; done
[ -n "$got" ] || { echo "manager is busy (lock $lock); retry later" >&2; exit 1; }
trap 'rmdir "$lock" 2>/dev/null || true' EXIT
# MANAGER_FLAGS: permission flags of the headless run (the manager runs git and the test suites).
claude -p --agent schedmate-manager ${MANAGER_FLAGS:---dangerously-skip-permissions} \
  "From: ${FROM:-unknown caller} (headless call, no owner approval attached). $*"
