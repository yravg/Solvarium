#!/usr/bin/env bash
# Run the delivery manager unattended until the mandate ends: one call after another, each resuming from its ledger.
#   bash tools/manager-night.sh "2026-10-05 07:00"      (stop: delete .checkpoints/manager-night.pid)
set -uo pipefail
cd "$(dirname "$0")/.."
end=$(date -d "${1:?usage: bash tools/manager-night.sh \"YYYY-MM-DD HH:MM\"}" +%s) || exit 2
pidfile=.checkpoints/manager-night.pid
echo $$ > "$pidfile"
tick() { FROM=night-loop bash tools/manager.sh "$1" >> .checkpoints/manager-night.log 2>&1; }
while [ -f "$pidfile" ] && [ "$(date +%s)" -lt "$end" ]; do
  echo "== tick $(date '+%F %T')" >> .checkpoints/manager-night.log
  tick "Night tick under the owner mandate (.checkpoints/manager-mandate.md). Continue from the ledger 'next' line, do the next unit of work, rewrite the ledger."
  sleep 300
done
[ -f "$pidfile" ] && tick "The mandate time has passed. Close out and write the morning report into the ledger."
rm -f "$pidfile"
