#!/usr/bin/env bash
# Ask the delivery manager (.claude/agents/solvarium-manager.md) from any shell, Claude Code session or Hermes bot.
#   bash tools/manager.sh "what is ready to ship?"
#   FROM=pl6-scale bash tools/manager.sh "IMP-007 committed as abc1234, suites green"
# One call at a time: the manager keeps its memory in .checkpoints/manager.md.
#   bash tools/manager.sh --brief      the Friday status brief (template: docs/roadmap/friday-brief.md), also saved to .checkpoints/last-brief.md
set -euo pipefail
[ $# -gt 0 ] || { echo "usage: bash tools/manager.sh \"<message>\" | --brief   (FROM=<caller name> optional)" >&2; exit 2; }
cd "$(dirname "$0")/.."
if [ "$1" = "--brief" ]; then
  set -- "Produce the Friday status brief. Fill the template in docs/roadmap/friday-brief.md from the Hub board (node \"\$HOME/.yraverage/hub.mjs\" status), the PRD coverage table, STATE.md and the last gate run. Leave a bracket open when the number is not known; never estimate. Print the brief only, no preamble."
  tee_brief=1
fi
lock=.checkpoints/locks/manager
mkdir -p .checkpoints/locks
got=
# a killed call leaves its lock behind: a lock older than 20 minutes is stale (a call never runs that long), drop it
[ -n "$(find "$lock" -maxdepth 0 -mmin +20 2>/dev/null)" ] && rmdir "$lock" 2>/dev/null || true
for _ in $(seq 150); do if mkdir "$lock" 2>/dev/null; then got=1; break; fi; sleep 2; done
[ -n "$got" ] || { echo "manager is busy (lock $lock); retry later" >&2; exit 1; }
trap 'rmdir "$lock" 2>/dev/null || true' EXIT INT TERM HUP
# MANAGER_FLAGS: permission flags of the headless run (the manager runs git and the test suites).
claude -p --agent solvarium-manager ${MANAGER_FLAGS:---dangerously-skip-permissions} \
  "From: ${FROM:-unknown caller} (headless call, no owner approval attached). $*" | if [ -n "${tee_brief:-}" ]; then tee .checkpoints/last-brief.md; else cat; fi
