#!/usr/bin/env bash
# Build Solvarium.app and package Solvarium-<ver>-mac.dmg + Solvarium-Mac.dmg.
# Usage:
#   installer/mac/build-dmg.sh [--server <path>] [--mcp <path>] [--dist <dir>] [--out <dir>] [--version <ver>]
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SERVER_BIN="${ROOT_DIR}/engine-rs/target/release/solvarium-server"
MCP_BIN="${ROOT_DIR}/engine-rs/target/release/solvarium-mcp"
DIST_DIR="${ROOT_DIR}/app/dist"
OUT_DIR="${ROOT_DIR}/dist"
VERSION=""

while [ $# -gt 0 ]; do
  case "$1" in
    --server) SERVER_BIN="$2"; shift 2 ;;
    --mcp) MCP_BIN="$2"; shift 2 ;;
    --dist) DIST_DIR="$2"; shift 2 ;;
    --out) OUT_DIR="$2"; shift 2 ;;
    --version) VERSION="$2"; shift 2 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done

if [ -z "$VERSION" ]; then
  VERSION="$(node -p "JSON.parse(require('fs').readFileSync('${ROOT_DIR}/app/package.json','utf8')).version")"
fi

if [ ! -x "$SERVER_BIN" ]; then
  echo "build-dmg: missing executable solvarium-server at $SERVER_BIN" >&2
  exit 1
fi
if [ ! -f "$DIST_DIR/index.html" ]; then
  echo "build-dmg: missing built frontend at $DIST_DIR/index.html" >&2
  exit 1
fi

ICON_SRC="${ROOT_DIR}/engine-rs/crates/solvarium-desktop/icons/icon.icns"
if [ ! -f "$ICON_SRC" ]; then
  echo "build-dmg: missing icon at $ICON_SRC" >&2
  exit 1
fi

STAGE_DIR="$(mktemp -d "${TMPDIR:-/tmp}/solvarium-dmg.XXXXXX")"
trap 'rm -rf "$STAGE_DIR"' EXIT

APP_BUNDLE="${STAGE_DIR}/Solvarium.app"
mkdir -p \
  "${APP_BUNDLE}/Contents/MacOS" \
  "${APP_BUNDLE}/Contents/Resources/bin" \
  "${APP_BUNDLE}/Contents/Resources/dist"

sed "s/@VERSION@/${VERSION}/g" "${ROOT_DIR}/installer/mac/Info.plist" > "${APP_BUNDLE}/Contents/Info.plist"
cp "$ICON_SRC" "${APP_BUNDLE}/Contents/Resources/Solvarium.icns"
cp "$SERVER_BIN" "${APP_BUNDLE}/Contents/Resources/bin/solvarium-server"
chmod +x "${APP_BUNDLE}/Contents/Resources/bin/solvarium-server"
if [ -x "$MCP_BIN" ]; then
  cp "$MCP_BIN" "${APP_BUNDLE}/Contents/Resources/bin/solvarium-mcp"
  chmod +x "${APP_BUNDLE}/Contents/Resources/bin/solvarium-mcp"
fi
cp -R "${DIST_DIR}/." "${APP_BUNDLE}/Contents/Resources/dist/"
if [ -f "${ROOT_DIR}/site/docs-dist/index.html" ]; then
  mkdir -p "${APP_BUNDLE}/Contents/Resources/docs"
  cp -R "${ROOT_DIR}/site/docs-dist/." "${APP_BUNDLE}/Contents/Resources/docs/"
fi
cp "${ROOT_DIR}/installer/unix/solvarium-ctl.sh" "${APP_BUNDLE}/Contents/Resources/solvarium-ctl.sh"
chmod +x "${APP_BUNDLE}/Contents/Resources/solvarium-ctl.sh"
printf '%s\n' "$VERSION" > "${APP_BUNDLE}/Contents/Resources/VERSION"
cp "${ROOT_DIR}/LICENSE" "${APP_BUNDLE}/Contents/Resources/LICENSE"
cp "${ROOT_DIR}/LICENSE-BRAND.md" "${APP_BUNDLE}/Contents/Resources/LICENSE-BRAND.md"
cp "${ROOT_DIR}/THIRD-PARTY-NOTICES.md" "${APP_BUNDLE}/Contents/Resources/THIRD-PARTY-NOTICES.md"

cat > "${APP_BUNDLE}/Contents/MacOS/Solvarium" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
exec "$HERE/Resources/solvarium-ctl.sh" start
EOF
chmod +x "${APP_BUNDLE}/Contents/MacOS/Solvarium"

# Ad-hoc sign so macOS Gatekeeper sees a coherent bundle signature.
if command -v codesign >/dev/null 2>&1; then
  codesign --force --deep --sign - "${APP_BUNDLE}"
fi

# Helper script inside DMG for users who want a 1-click Stop icon.
cat > "${STAGE_DIR}/Stop Solvarium.command" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
if [ -x "/Applications/Solvarium.app/Contents/Resources/solvarium-ctl.sh" ]; then
  "/Applications/Solvarium.app/Contents/Resources/solvarium-ctl.sh" stop
else
  pkill -f "solvarium-server --dist" 2>/dev/null || true
  echo "Solvarium stopped."
fi
EOF
chmod +x "${STAGE_DIR}/Stop Solvarium.command"

ln -s /Applications "${STAGE_DIR}/Applications"

mkdir -p "$OUT_DIR"
VERSIONED_DMG="${OUT_DIR}/Solvarium-${VERSION}-mac.dmg"
ALIAS_DMG="${OUT_DIR}/Solvarium-Mac.dmg"
rm -f "$VERSIONED_DMG" "$ALIAS_DMG"

hdiutil create \
  -volname "Solvarium ${VERSION}" \
  -srcfolder "$STAGE_DIR" \
  -ov \
  -format UDZO \
  "$VERSIONED_DMG"

cp "$VERSIONED_DMG" "$ALIAS_DMG"

# Also keep an unpacked Solvarium.app copy in OUT_DIR for local verification / CI smoke tests.
rm -rf "${OUT_DIR}/Solvarium.app"
cp -R "$APP_BUNDLE" "${OUT_DIR}/Solvarium.app"

echo "Built:"
echo "  $VERSIONED_DMG"
echo "  $ALIAS_DMG"
echo "  ${OUT_DIR}/Solvarium.app"
