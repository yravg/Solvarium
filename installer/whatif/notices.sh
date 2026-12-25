#!/bin/bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
root="$here/../.."
mkdir -p "$1"
cp "$root/"{LICENSE,LICENSE-BRAND.md,THIRD-PARTY-NOTICES.md} "$1/"
cp "$root/app/THIRD-PARTY-NOTICES.md" "$1/Application.md"
for doc in LICENSE-APACHE LICENSE-MIT NOTICE; do
  src="$root/app/.gridcraft/src/$doc"
  if [[ -f "$src" ]]; then cp "$src" "$1/GridCraft-$doc"; fi
done
cp "$here/Cargo.lock" "$1/Launcher-dependencies.txt"
while read -r package; do
  for dir in "${CARGO_HOME:-$HOME/.cargo}/registry/src/"*/"$package"; do
    for license in "$dir"/LICENSE* "$dir"/NOTICE*; do
      if [[ -f "$license" ]]; then mkdir -p "$1/Launcher/$package"; cp "$license" "$1/Launcher/$package/"; fi
    done
  done
done < <(awk -F '"' '/^name = /{p=$2} /^version = "/{if(p!="") print p"-"$2}' "$here/Cargo.lock")
