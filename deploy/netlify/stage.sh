#!/usr/bin/env bash
# Stage the Netlify preview folder: app/dist (run `npm run build` in app/ first) + the login edge function. Prints the folder.
# Deploy that folder only (never the repo root): it holds no client data, no local config.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); root=$(cd "$here/../.." && pwd)
[ -f "$root/app/dist/index.html" ] || { echo "run: cd app && npm run build" >&2; exit 1; }
out=${1:-$(mktemp -d)}
mkdir -p "$out/netlify/edge-functions" "$out/netlify/lib"
cp -r "$root/app/dist/." "$out/"
cp "$here/netlify.toml" "$out/netlify.toml"
cp "$here/edge-functions/auth.js" "$out/netlify/edge-functions/"
cp "$here/lib/authCore.js" "$out/netlify/lib/"  # outside edge-functions/: every file in that folder is deployed as a function
echo "$out"
