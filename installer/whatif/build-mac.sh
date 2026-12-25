#!/bin/bash
set -euo pipefail
[[ $# == 2 ]] || { echo 'Usage: build-mac.sh DIST OUTPUT_DIRECTORY' >&2; exit 2; }
export PATH="$HOME/.cargo/bin:$PATH"
export SOLVARIUM_WHATIF_DIST="$(cd "$1" && pwd -P)"
mkdir -p "$2"
app="$(cd "$2" && pwd -P)/Solvarium What-If.app"
[[ ! -e "$app" && ! -L "$app" ]] || { echo 'Choose a fresh output directory.' >&2; exit 2; }
cd "$(dirname "$0")"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$PWD/target}"
plutil -lint Info.plist
cargo build --release --locked
stage=$(mktemp -d "$(dirname "$app")/.whatif-build.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
bundle="$stage/Solvarium What-If.app"
mac="$bundle/Contents/MacOS"
mkdir -p "$mac" "$bundle/Contents/Resources"
cp ../../engine-rs/crates/solvarium-desktop/icons/icon.icns "$bundle/Contents/Resources/Solvarium.icns"
./notices.sh "$bundle/Contents/Resources/Notices"
cp Info.plist "$bundle/Contents/"
cp "$CARGO_TARGET_DIR/release/solv-whatif" "$mac/"
xcrun swiftc -O -target "$(uname -m)-apple-macosx13.0" Finder.swift -o "$mac/Solvarium What-If"
codesign --force --sign - "$mac/solv-whatif"
codesign --force --sign - "$bundle"
codesign --verify --deep --strict "$bundle"
mv "$bundle" "$app"
echo 'Built Solvarium What-If.app. Not installed.'
