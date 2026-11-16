#!/usr/bin/env bash
# One-time per machine or cloud session: pinned upstream tools into .vendor/, then `om doctor`.
set -euo pipefail
cd "$(dirname "$0")/.."
pin() { node -e "const p=require('./pins.json')['$1'];console.log(p.repo+' '+p.commit)"; }
for name in huashu-motion take-one; do
  read -r repo commit <<<"$(pin "$name")"
  dir=".vendor/$name"
  if [ ! -d "$dir/.git" ]; then GIT_LFS_SKIP_SMUDGE=1 git clone -q --filter=blob:none "$repo" "$dir"; fi
  git -C "$dir" fetch -q origin "$commit" 2>/dev/null || true
  git -C "$dir" checkout -q "$commit"
  echo "pinned $name @ ${commit:0:9}"
done
bash tools/om.sh doctor
