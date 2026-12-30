#!/usr/bin/env bash
# Build the native Tauri 2 macOS Solvarium.app (and DMG) from source.
# Usage:
#   installer/mac/build-desktop-app.sh [--universal] [--install] [--skip-web] [--skip-dmg]
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
APP_DIR="${ROOT_DIR}/app"
CRATE_DIR="${ROOT_DIR}/engine-rs/crates/solvarium-desktop"
INSTALL_APP=0
SKIP_WEB=0
SKIP_DMG=0
UNIVERSAL=0

while [ $# -gt 0 ]; do
  case "$1" in
    --universal) UNIVERSAL=1; shift ;;
    --install) INSTALL_APP=1; shift ;;
    --skip-web) SKIP_WEB=1; shift ;;
    --skip-dmg) SKIP_DMG=1; shift ;;
    -h|--help)
      echo "Usage: installer/mac/build-desktop-app.sh [--universal] [--install] [--skip-web] [--skip-dmg]"
      exit 0
      ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done

if [ "$(uname -s)" != "Darwin" ]; then
  echo "build-desktop-app: macOS (Darwin) only" >&2
  exit 1
fi

if [ "$SKIP_WEB" -eq 0 ]; then
  (
    cd "$APP_DIR"
    node scripts/build-engine-wasm.mjs
    npm run build:cadcraft
    NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=4096}" npm run build
  )
fi

if [ ! -f "${APP_DIR}/dist/index.html" ]; then
  echo "build-desktop-app: missing ${APP_DIR}/dist/index.html (run without --skip-web)" >&2
  exit 1
fi
(cd "$APP_DIR" && node scripts/build-cadcraft.mjs --check-dist)
if [ ! -f "${ROOT_DIR}/site/docs-dist/index.html" ]; then
  node "${ROOT_DIR}/site/build-docs.mjs"
fi

if [ "$UNIVERSAL" -eq 1 ]; then
  if command -v rustup >/dev/null 2>&1; then
    installed="$(rustup target list --installed)"
    for t in aarch64-apple-darwin x86_64-apple-darwin; do
      if ! echo "$installed" | grep -qx "$t"; then
        rustup target add "$t"
      fi
    done
  fi
  node "${CRATE_DIR}/sidecar/build.mjs" --target universal-apple-darwin
  TRIPLE="universal-apple-darwin"
else
  node "${CRATE_DIR}/sidecar/build.mjs"
  TRIPLE="aarch64-apple-darwin"
  if [ "$(uname -m)" = "x86_64" ]; then
    TRIPLE="x86_64-apple-darwin"
  fi
fi

for bin in solvarium-server solvarium-mcp; do
  if [ ! -x "${CRATE_DIR}/binaries/${bin}-${TRIPLE}" ]; then
    echo "build-desktop-app: missing staged ${bin} sidecar at ${CRATE_DIR}/binaries/${bin}-${TRIPLE}" >&2
    exit 1
  fi
done

BUNDLES="app,dmg"
if [ "$SKIP_DMG" -eq 1 ]; then
  BUNDLES="app"
fi

TAURI_TARGET_ARGS=()
TARGET_SUBDIR="release"
if [ "$UNIVERSAL" -eq 1 ]; then
  TAURI_TARGET_ARGS=(--target universal-apple-darwin)
  TARGET_SUBDIR="universal-apple-darwin/release"
fi

SIGN_ID="${APPLE_SIGNING_IDENTITY:--}"
(
  cd "$CRATE_DIR"
  if command -v cargo-tauri >/dev/null 2>&1; then
    APPLE_SIGNING_IDENTITY="$SIGN_ID" cargo tauri build "${TAURI_TARGET_ARGS[@]}" --bundles "$BUNDLES"
  else
    APPLE_SIGNING_IDENTITY="$SIGN_ID" npx -y "@tauri-apps/cli@2.12.3" build "${TAURI_TARGET_ARGS[@]}" --bundles "$BUNDLES"
  fi
)

APP_BUNDLE="${CRATE_DIR}/target/${TARGET_SUBDIR}/bundle/macos/Solvarium.app"
if [ ! -d "$APP_BUNDLE" ]; then
  echo "build-desktop-app: expected bundle missing at ${APP_BUNDLE}" >&2
  exit 1
fi
for bin in solvarium-desktop solvarium-server solvarium-mcp; do
  if [ ! -x "${APP_BUNDLE}/Contents/MacOS/${bin}" ]; then
    echo "build-desktop-app: expected bundled binary missing at ${APP_BUNDLE}/Contents/MacOS/${bin}" >&2
    exit 1
  fi
  if [ "$UNIVERSAL" -eq 1 ]; then
    archs="$(lipo -archs "${APP_BUNDLE}/Contents/MacOS/${bin}")"
    if [[ "$archs" != *"arm64"* || "$archs" != *"x86_64"* ]]; then
      echo "build-desktop-app: expected universal (arm64 + x86_64) Mach-O for ${bin}, got: ${archs}" >&2
      exit 1
    fi
  fi
done

"${APP_BUNDLE}/Contents/MacOS/solvarium-mcp" --help >/dev/null
printf '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}\n' | "${APP_BUNDLE}/Contents/MacOS/solvarium-mcp" --mode read-only | grep -q '"solvarium-mcp"'

if [ "$INSTALL_APP" -eq 1 ]; then
  rm -rf /Applications/Solvarium.app
  ditto "$APP_BUNDLE" /Applications/Solvarium.app
  echo "Installed: /Applications/Solvarium.app"
fi

echo "Built:"
echo "  ${APP_BUNDLE}"
if [ "$SKIP_DMG" -eq 0 ]; then
  ls -1 "${CRATE_DIR}/target/${TARGET_SUBDIR}/bundle/dmg/"*.dmg 2>/dev/null | sed 's/^/  /' || true
fi
