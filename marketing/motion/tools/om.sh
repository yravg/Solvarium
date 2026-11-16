#!/usr/bin/env bash
# huashu-motion's `om`, from the pinned copy, with a Chrome found on this machine.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
if [ -z "${OM_CHROME:-}" ]; then
  for c in /opt/pw-browsers/chromium-*/chrome-linux64/chrome /usr/bin/google-chrome /usr/bin/chromium "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" "/c/Program Files/Google/Chrome/Application/chrome.exe"; do
    [ -x "$c" ] && { export OM_CHROME="$c"; break; }
  done
fi
[ -f "$here/.vendor/huashu-motion/cli/om.js" ] || { echo "run marketing/motion/tools/setup.sh first" >&2; exit 1; }
exec node "$here/.vendor/huashu-motion/cli/om.js" "$@"
