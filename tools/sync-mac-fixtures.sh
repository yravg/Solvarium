#!/usr/bin/env bash
# Sync missing private schedule & Acumen Risk fixtures from the Tailscale VPS node
# into the private ../Solvarium-project/fixtures/ repository on macOS, rewrite
# gitignored app/scripts/fixtures.local.json to point at ../Solvarium-project/fixtures/,
# and optionally run local gates and push main -> origin/main.
#
# Usage:
#   bash tools/sync-mac-fixtures.sh [--dry-run] [--run-gates] [--push]
#
# Environment overrides:
#   SOLV_VPS_HOST     Tailscale VPS host or IP (default: 100.108.253.30 / yraverage-hub)
#   SOLV_VPS_USER     SSH user on VPS (default: user)
#   SOLV_VPS_DATA     Remote client-data root (default: /home/user/dev/Solvarium/client-data)
#   SOLV_VPS_MAP      Remote fixtures.local.json (default: /home/user/dev/Solvarium/yravgSolvarium/app/scripts/fixtures.local.json)
#   SOLV_PRIVATE_DIR  Local private Solvarium-project repo (default: ../Solvarium-project)
set -euo pipefail

HERE="$(cd "$(dirname "$0")/.." && pwd)"
PRIVATE_REPO="${SOLV_PRIVATE_DIR:-$(cd "$HERE/.." && pwd)/Solvarium-project}"
VPS_HOST="${SOLV_VPS_HOST:-100.108.253.30}"
VPS_USER="${SOLV_VPS_USER:-user}"
VPS_DATA="${SOLV_VPS_DATA:-/home/user/dev/Solvarium/client-data}"
VPS_MAP="${SOLV_VPS_MAP:-/home/user/dev/Solvarium/yravgSolvarium/app/scripts/fixtures.local.json}"

DRY_RUN=0
RUN_GATES=0
DO_PUSH=0

while (( $# > 0 )); do
  case "$1" in
    --dry-run) DRY_RUN=1; shift ;;
    --run-gates) RUN_GATES=1; shift ;;
    --push) DO_PUSH=1; shift ;;
    -h|--help)
      sed -n '2,16p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 2
      ;;
  esac
done

if [[ ! -d "$PRIVATE_REPO/.git" ]]; then
  echo "Private repository not found at $PRIVATE_REPO — initializing via tools/init-solvarium-project.sh..."
  bash "$HERE/tools/init-solvarium-project.sh" "$PRIVATE_REPO"
fi

LOCAL_FIXTURES="$PRIVATE_REPO/fixtures"
LOCAL_MAP="$HERE/app/scripts/fixtures.local.json"
PRIVATE_MAP="$LOCAL_FIXTURES/fixtures.local.json"
mkdir -p "$LOCAL_FIXTURES"

if ! git -C "$HERE" check-ignore -q "$LOCAL_MAP"; then
  echo "ABORT: $LOCAL_MAP is not gitignored in yravgSolvarium; refusing to write private fixture map." >&2
  exit 1
fi

RSYNC_FLAGS=(-az --stats)
if (( DRY_RUN == 1 )); then
  RSYNC_FLAGS+=(--dry-run)
fi

echo "==> Syncing private fixtures from ${VPS_USER}@${VPS_HOST}:${VPS_DATA}/ -> ${LOCAL_FIXTURES}/"
if ssh -o BatchMode=yes -o ConnectTimeout=10 "${VPS_USER}@${VPS_HOST}" "test -d '$VPS_DATA'" 2>/dev/null; then
  rsync "${RSYNC_FLAGS[@]}" "${VPS_USER}@${VPS_HOST}:${VPS_DATA}/" "${LOCAL_FIXTURES}/"
else
  echo "WARN: ${VPS_USER}@${VPS_HOST}:${VPS_DATA} not reachable via non-interactive SSH; skipping rsync of client-data." >&2
fi

if (( DRY_RUN == 0 )) && ssh -o BatchMode=yes -o ConnectTimeout=10 "${VPS_USER}@${VPS_HOST}" "test -f '$VPS_MAP'" 2>/dev/null; then
  echo "==> Syncing and rewriting fixture map -> $PRIVATE_MAP (and gitignored $LOCAL_MAP)"
  scp -q "${VPS_USER}@${VPS_HOST}:${VPS_MAP}" "$PRIVATE_MAP.raw"
  python3 - "$PRIVATE_MAP.raw" "$VPS_DATA" "$LOCAL_FIXTURES" "$PRIVATE_MAP" "$LOCAL_MAP" <<'PY'
import json, os, sys

raw_path, remote_base, local_base, priv_out, local_out = sys.argv[1:6]
remote_norm = remote_base.rstrip('/')
local_norm = local_base.rstrip('/')

def rewrite(val):
    if isinstance(val, str):
        s = val.replace('\\', '/')
        if s == remote_norm or s.startswith(remote_norm + '/'):
            return local_norm + s[len(remote_norm):]
        return val
    if isinstance(val, dict):
        return {k: rewrite(v) for k, v in val.items()}
    if isinstance(val, list):
        return [rewrite(v) for v in val]
    return val

data = rewrite(json.load(open(raw_path, encoding='utf-8')))
if 'acumen-dir' not in data and os.path.isdir(os.path.join(local_norm, 'acumen')):
    data['acumen-dir'] = os.path.join(local_norm, 'acumen') + '/'

for dst in (priv_out, local_out):
    with open(dst, 'w', encoding='utf-8') as f:
        json.dump(data, f, indent=2)
        f.write('\n')
os.remove(raw_path)
print(f"wrote {len(data)} fixture keys to private store and gitignored local map")
PY
fi

if (( RUN_GATES == 1 )); then
  echo "==> Running client-code and Acumen Risk gates"
  (
    cd "$HERE/app"
    AIRL_P6_DIR="$LOCAL_FIXTURES/p6" \
    AIRL_SPIDER_DIR="$LOCAL_FIXTURES/spider" \
    node scripts/test-no-client-codes.mjs
    node scripts/test-acumen-risk.mjs
    node scripts/test-acumen-risk-golden.mjs
  )
fi

if (( DO_PUSH == 1 )); then
  echo "==> Fast-forward pushing yravgSolvarium main -> origin/main"
  bash "$HERE/tools/daily-push-main.sh"
  if [[ -x "$PRIVATE_REPO/tools/store-backup.sh" ]]; then
    echo "==> Snapshotting private Solvarium-project store"
    bash "$PRIVATE_REPO/tools/store-backup.sh"
  fi
fi

echo "==> Done."
