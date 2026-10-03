#!/usr/bin/env bash
# SSH "forced command" for the GitHub Actions key. bootstrap.sh installs the CI public key like this:
#
#   command="/opt/schedmate/ssh-gate.sh",no-pty,no-port-forwarding,no-agent-forwarding,no-X11-forwarding ssh-ed25519 AAAA... github-actions
#
# so that key can do exactly two things and nothing else (no shell, no file access):
#   /opt/schedmate/deploy.sh <main|preview> <git-ref>
#   /opt/schedmate/deploy.sh <main|preview> --rollback
# Anything else is refused. The ref may only contain letters, digits and . _ / - @ and must not start with "-".
set -euo pipefail
cmd=${SSH_ORIGINAL_COMMAND:-}
root=${SCHEDMATE_ROOT:-/opt/schedmate}

if [[ $cmd =~ ^/opt/schedmate/deploy\.sh\ (main|preview)\ --rollback$ ]]; then
  exec "$root/deploy.sh" "${BASH_REMATCH[1]}" --rollback
elif [[ $cmd =~ ^/opt/schedmate/deploy\.sh\ (main|preview)\ ([A-Za-z0-9._@][A-Za-z0-9._@/-]{0,200})$ ]]; then
  exec "$root/deploy.sh" "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}"
fi
echo "refused: this key may only run /opt/schedmate/deploy.sh <main|preview> <git-ref|--rollback>" >&2
exit 126
