#!/bin/sh
# One-line installer for Solvarium on macOS and Linux.
# Zero Docker, zero Node.js, zero Rust required.
#
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/yravg/Solvarium/main/install.sh | sh
#   curl -fsSL https://raw.githubusercontent.com/yravg/Solvarium/main/install.sh | sh -s -- --no-launch
set -eu

REPO="yravg/Solvarium"
VERSION="latest"
NO_LAUNCH=0

while [ $# -gt 0 ]; do
  case "$1" in
    --version) VERSION="$2"; shift 2 ;;
    --no-launch) NO_LAUNCH=1; shift ;;
    -h|--help)
      echo "Usage: install.sh [--version <tag>] [--no-launch]"
      exit 0
      ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done

OS="$(uname -s)"
ARCH="$(uname -m)"

case "$OS" in
  Linux)
    case "$ARCH" in
      x86_64|amd64) ASSET="Solvarium-Linux-x86_64.tar.gz" ;;
      *) echo "Unsupported Linux architecture: $ARCH (currently x86_64 is published)" >&2; exit 1 ;;
    esac
    ;;
  Darwin)
    case "$ARCH" in
      arm64|aarch64) ASSET="Solvarium-macOS-arm64.tar.gz" ;;
      *) echo "Unsupported macOS architecture: $ARCH (Apple Silicon arm64 is published; Intel Macs can build from source)" >&2; exit 1 ;;
    esac
    ;;
  *)
    echo "Unsupported OS: $OS (on Windows, run: irm https://raw.githubusercontent.com/yravg/Solvarium/main/install.ps1 | iex)" >&2
    exit 1
    ;;
esac

if [ "$VERSION" = "latest" ]; then
  BASE_URL="https://github.com/${REPO}/releases/latest/download"
else
  case "$VERSION" in
    v*) TAG="$VERSION" ;;
    *)  TAG="v$VERSION" ;;
  esac
  BASE_URL="https://github.com/${REPO}/releases/download/${TAG}"
fi

INSTALL_ROOT="${XDG_DATA_HOME:-$HOME/.local/share}/solvarium/app"
BIN_DIR="$HOME/.local/bin"

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/solvarium-install.XXXXXX")"
trap 'rm -rf "$TMP_DIR"' EXIT

echo "Installing Solvarium (${VERSION}) for ${OS}/${ARCH} ..."
curl -fsSL "${BASE_URL}/${ASSET}" -o "${TMP_DIR}/${ASSET}"
curl -fsSL "${BASE_URL}/SHA256SUMS.txt" -o "${TMP_DIR}/SHA256SUMS.txt"

EXPECTED_HASH="$(awk -v f="$ASSET" '$2 == f || $2 == "*" f { print $1; exit }' "${TMP_DIR}/SHA256SUMS.txt")"
if [ -z "$EXPECTED_HASH" ]; then
  echo "Could not find ${ASSET} in SHA256SUMS.txt" >&2
  exit 1
fi

if command -v sha256sum >/dev/null 2>&1; then
  ACTUAL_HASH="$(sha256sum "${TMP_DIR}/${ASSET}" | awk '{print $1}')"
elif command -v shasum >/dev/null 2>&1; then
  ACTUAL_HASH="$(shasum -a 256 "${TMP_DIR}/${ASSET}" | awk '{print $1}')"
else
  echo "Neither sha256sum nor shasum found to verify download" >&2
  exit 1
fi

if [ "$ACTUAL_HASH" != "$EXPECTED_HASH" ]; then
  echo "SHA-256 verification failed for ${ASSET}: expected ${EXPECTED_HASH}, got ${ACTUAL_HASH}" >&2
  exit 1
fi
echo "SHA-256 verified: ${ACTUAL_HASH}"

if [ -x "${INSTALL_ROOT}/solvarium-ctl.sh" ]; then
  "${INSTALL_ROOT}/solvarium-ctl.sh" stop >/dev/null 2>&1 || true
fi

rm -rf "$INSTALL_ROOT"
mkdir -p "$INSTALL_ROOT" "$BIN_DIR"
tar -xzf "${TMP_DIR}/${ASSET}" -C "$INSTALL_ROOT" --strip-components=1

chmod +x "${INSTALL_ROOT}/solvarium-ctl.sh"
if [ -f "${INSTALL_ROOT}/bin/solvarium-server" ]; then
  chmod +x "${INSTALL_ROOT}/bin/solvarium-server"
fi
if [ -f "${INSTALL_ROOT}/bin/solvarium-mcp" ]; then
  chmod +x "${INSTALL_ROOT}/bin/solvarium-mcp"
  ln -sf "${INSTALL_ROOT}/bin/solvarium-mcp" "${BIN_DIR}/solvarium-mcp"
fi
ln -sf "${INSTALL_ROOT}/solvarium-ctl.sh" "${BIN_DIR}/solvarium"

echo ""
echo "Solvarium installed to ${INSTALL_ROOT}"
echo "Command installed at ${BIN_DIR}/solvarium (start | stop | status | open | update | uninstall)"

case ":${PATH}:" in
  *":${BIN_DIR}:"*) ;;
  *)
    echo ""
    echo "Add ${BIN_DIR} to your PATH to run 'solvarium' from any terminal:"
    echo "  export PATH=\"\$HOME/.local/bin:\$PATH\""
    ;;
esac

if [ "$NO_LAUNCH" -eq 0 ]; then
  "${BIN_DIR}/solvarium" start
fi
