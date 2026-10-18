#!/bin/sh
# Installs the repo's git hooks into the common git dir (every worktree shares them). Run once per clone: bash tools/install-hooks.sh
set -e
hooks="$(git rev-parse --git-common-dir)/hooks"
for h in tools/hooks/*; do cp "$h" "$hooks/"; chmod +x "$hooks/$(basename "$h")"; echo "installed $(basename "$h")"; done
