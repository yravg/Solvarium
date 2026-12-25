#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
work=$(mktemp -d "${TMPDIR:-/tmp}/whatif.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
dist="$work/dist"
mkdir -p "$dist/"{assets,gridcraft,samples,uploads}
printf '<html>fixture</html>' > "$dist/index.html"
printf '<html>frame</html>' > "$dist/gridcraft/index.html"
printf 'void 0' > "$dist/assets/test.js"
printf 'body{}' > "$dist/assets/test.css"
printf 'void 0' > "$dist/gridcraft/editor.js"
printf '{}' > "$dist/gridcraft/gridcraft.build.json"
printf '\000asm\001\000\000\000' > "$dist/gridcraft/editor.wasm"
printf 'not public' > "$dist/uploads/test.js"
printf 'not public' > "$dist/samples/name.csv"
printf 'not public' > "$dist/assets/test.js.map"
./build-mac.sh "$dist" "$work"
app="$work/Solvarium What-If.app"
[[ $(plutil -extract CFBundleDocumentTypes.0.LSHandlerRank raw "$app/Contents/Info.plist") == Alternate ]]
[[ $(plutil -extract CFBundleDocumentTypes.0.CFBundleTypeRole raw "$app/Contents/Info.plist") == Viewer ]]
node test-native.mjs "$app/Contents/MacOS/solv-whatif" "$dist"
