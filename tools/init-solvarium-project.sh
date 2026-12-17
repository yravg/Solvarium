#!/usr/bin/env bash
# Bootstrap the private Solvarium-project repository (sibling to yravgSolvarium),
# modeled 1:1 on Clausarium-projects: real schedules, client exports, and hourly
# secret-scanned backups stay private while yravgSolvarium can be public.
#
# Usage:
#   bash tools/init-solvarium-project.sh [target_dir] [--create-remote yravg/Solvarium-project]
set -euo pipefail

HERE="$(cd "$(dirname "$0")/.." && pwd)"
TARGET="${1:-$(cd "$HERE/.." && pwd)/Solvarium-project}"
REMOTE_REPO=""

shift_count=$(( $# > 0 ? 1 : 0 ))
if [[ "${1:-}" == --* ]]; then
  TARGET="$(cd "$HERE/.." && pwd)/Solvarium-project"
  shift_count=0
fi
if (( shift_count > 0 )); then shift; fi

while (( $# > 0 )); do
  case "$1" in
    --create-remote)
      REMOTE_REPO="${2:?--create-remote requires owner/name (e.g. yravg/Solvarium-project)}"
      shift 2
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 2
      ;;
  esac
done

mkdir -p "$TARGET/projects" "$TARGET/users" "$TARGET/exports" "$TARGET/fixtures" "$TARGET/tools"

if [[ ! -d "$TARGET/.git" ]]; then
  git -C "$TARGET" init -b main
fi

cat > "$TARGET/.gitignore" <<'EOF'
.DS_Store
._*
*.swp
*~
.env
.env.*
*.pem
*.key
*credentials*.json
*connections.json
oauth*.json
tokens.json
model-setup.local.json
*.last-token
*.sqlite-shm
*.sqlite-wal
EOF

cat > "$TARGET/.gitattributes" <<'EOF'
*.xer filter=lfs diff=lfs merge=lfs -text
*.XER filter=lfs diff=lfs merge=lfs -text
*.sprj filter=lfs diff=lfs merge=lfs -text
*.mpp filter=lfs diff=lfs merge=lfs -text
*.p6xml filter=lfs diff=lfs merge=lfs -text
*.xlsx filter=lfs diff=lfs merge=lfs -text
*.xlsm filter=lfs diff=lfs merge=lfs -text
*.docx filter=lfs diff=lfs merge=lfs -text
*.afw filter=lfs diff=lfs merge=lfs -text
*.riskoutputs filter=lfs diff=lfs merge=lfs -text
*.ifc filter=lfs diff=lfs merge=lfs -text
*.pdf filter=lfs diff=lfs merge=lfs -text
*.zip filter=lfs diff=lfs merge=lfs -text
*.db filter=lfs diff=lfs merge=lfs -text
*.sqlite filter=lfs diff=lfs merge=lfs -text
EOF

cat > "$TARGET/README.md" <<'EOF'
# Solvarium-project (Private Data & Real Schedules)

**PRIVATE REPOSITORY — DO NOT MAKE PUBLIC.**

This repository holds real project schedules (`.xer`, `.sprj`, `.xlsx`, `.xml`, `.ifc`),
live workspace snapshots, and non-demo project libraries for **Solvarium** (`yravg/yravgSolvarium`).

## Access Policy

- Public visitors and ungranted accounts on Solvarium see **Demo / Catalog projects only**.
- Real projects in this repository are mounted via `SCHEDMATE_LIBRARY_DIR` (or synced through
  per-project `project_access` grants under `AUTH_MODE=accounts`) and are accessible **only** to:
  1. Owner / instance admins (`SCHEDMATE_ADMIN_EMAILS`)
  2. Aside / bot agent accounts (`SCHEDMATE_PRIVILEGED_EMAILS` or `SCHEDMATE_ADMIN_TOKEN`)
  3. Explicitly granted organisation members (`People & Access` F205 per-project ticks)

## Layout

- `projects/` — real project folders mounted via `SCHEDMATE_LIBRARY_DIR=/path/to/Solvarium-project/projects`
- `users/` — live server/account store backups (if snapshotting SQLite / JSON exports)
- `exports/` — private schedule review packs & client deliverables
- `tools/store-backup.sh` — hourly secret-scanned snapshot script (never force-pushes, aborts on credential patterns)
EOF

cat > "$TARGET/tools/store-backup.sh" <<'EOF'
#!/bin/bash
# Hourly snapshot of the private Solvarium-project store: commit + push, never force, never delete.
set -u
REPO="$(cd "$(dirname "$0")/.." && pwd)"
LOG="$HOME/.local/share/solvarium/logs/store-backup.log"
mkdir -p "$(dirname "$LOG")"
log() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $*" >> "$LOG"; }
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
cd "$REPO" || { log "ERROR cannot cd $REPO"; exit 1; }
G="$(git rev-parse --git-dir)"
if [ -e "$G/index.lock" ] || [ -d "$G/rebase-merge" ] || [ -d "$G/rebase-apply" ] || [ -e "$G/MERGE_HEAD" ]; then
  log "SKIP git operation in progress"; exit 0
fi
git add -A || { log "ERROR git add failed"; exit 1; }
if git diff --cached --quiet; then
  if [ -n "$(git log '@{u}..HEAD' --oneline 2>/dev/null)" ]; then git push -q && log "pushed earlier commits"; fi
  log "nothing to commit"; echo "nothing to commit"; exit 0
fi
# Secret scan on staged files (paths only are logged, never values)
hits=""
while IFS= read -r -d '' f; do
  case "$f" in
    *.pem|*.key|*connections.json|*credentials*.json|model-setup.local.json|*.last-token) hits="$hits$f"$'\n'; continue;;
  esac
  [ -f "$f" ] || continue
  if git show ":$f" 2>/dev/null | LC_ALL=C grep -IqiE '(api[_-]?key|refresh[_-]?token|access[_-]?token|password|secret)["'"'"']?[[:space:]]*[:=][[:space:]]*["'"'"']?[A-Za-z0-9_./+=-]{8,}'; then
    hits="$hits$f"$'\n'
  fi
done < <(git diff --cached --name-only -z --diff-filter=AM)
if [ -n "$hits" ]; then
  git reset -q
  log "ABORT secret scan hit, no commit. Paths:"; printf '%s' "$hits" | sed 's/^/  /' >> "$LOG"
  echo "ABORT: secret scan hit (see $LOG)"; exit 2
fi
git commit -q -m "store: snapshot $(date -u +%Y-%m-%dT%H:%M:%SZ)" || { log "ERROR commit failed"; exit 1; }
sha=$(git rev-parse --short HEAD)
if git push -q; then log "committed+pushed $sha"; else log "committed $sha, PUSH FAILED (will retry next run)"; fi
echo "$sha"
EOF

chmod +x "$TARGET/tools/store-backup.sh"
touch "$TARGET/projects/.gitkeep" "$TARGET/users/.gitkeep" "$TARGET/exports/.gitkeep"

if [[ -n "$REMOTE_REPO" ]]; then
  if ! command -v gh >/dev/null 2>&1; then
    echo "gh CLI not found; initialized local repo at $TARGET without creating GitHub remote." >&2
    exit 1
  fi
  git -C "$TARGET" add -A
  if ! git -C "$TARGET" diff --cached --quiet; then
    git -C "$TARGET" commit -m "chore: bootstrap private Solvarium-project store"
  fi
  gh repo create "$REMOTE_REPO" --private --source="$TARGET" --remote=origin --push
  echo "Created private GitHub repo $REMOTE_REPO and pushed initial commit from $TARGET"
else
  echo "Initialized private Solvarium-project workspace at: $TARGET"
  echo "Next: gh repo create yravg/Solvarium-project --private --source=\"$TARGET\" --remote=origin --push"
fi
