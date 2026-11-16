#!/usr/bin/env bash
# usage: tools/new-post.sh <YYYY-MM-DD-slug> [om template]   e.g. tools/new-post.sh 2026-11-16-proof-312 kinetic-type
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
id="$1"; tpl="${2:-}"
[ -e "$here/posts/$id" ] && { echo "posts/$id exists" >&2; exit 1; }
if [ -n "$tpl" ]; then bash "$here/tools/om.sh" new "$here/posts/$id" --template "$tpl"; else bash "$here/tools/om.sh" new "$here/posts/$id"; fi
echo "${tpl:-blank}" > "$here/posts/$id/template.txt"
bash "$here/tools/prep.sh" "$here/posts/$id"
printf '# %s\n\nSee ../../SKILL.md flow. Fill POST.md (captions) and treatment.md before the full build.\n' "$id" > "$here/posts/$id/README.md"
