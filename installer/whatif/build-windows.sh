#!/bin/bash
set -euo pipefail
[[ $# == 2 ]] || { echo 'Usage: build-windows.sh DIST OUTPUT_DIRECTORY' >&2; exit 2; }
export PATH="$HOME/.cargo/bin:/opt/homebrew/opt/lld/bin:/opt/homebrew/opt/llvm/bin:$PATH"
export SOLVARIUM_WHATIF_DIST="$(cd "$1" && pwd -P)"
mkdir -p "$2"
pack="$(cd "$2" && pwd -P)/Solvarium What-If"
[[ ! -e "$pack" && ! -L "$pack" ]] || { echo 'Choose a fresh output directory.' >&2; exit 2; }
cd "$(dirname "$0")"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$PWD/target}"
export RUSTFLAGS='-C target-feature=+crt-static -C link-arg=/DEBUG:NONE'
target=x86_64-pc-windows-msvc
cargo xwin build --release --locked --target "$target"
mkdir "$pack"
cp "$CARGO_TARGET_DIR/$target/release/solv-whatif.exe" "$pack/Solvarium What-If.exe"
cp Explorer.ps1 "$pack/"
./notices.sh "$pack/Notices"
echo 'Built Solvarium What-If. Explorer menu not installed.'
