#!/usr/bin/env bash
# Make a post folder render-ready on this machine: brand files, the Inter font, and any captures it lists.
# usage: tools/prep.sh posts/<id>        (idempotent; run before check / still / render in a fresh session)
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"; post="$(cd "$1" && pwd)"
# upstream runtime (GSAP, om.js, template runtimes), rebuilt from the pin; never committed
tpl="$(cat "$post/template.txt" 2>/dev/null || echo blank)"
node -e '
const fs=require("fs"),p=require("path");const [pkg,tpl,post]=process.argv.slice(1);const t=p.join(pkg,"templates",tpl);
if(fs.existsSync(p.join(t,"vendor")))fs.cpSync(p.join(t,"vendor"),p.join(post,"vendor"),{recursive:true});
let m={};try{m=JSON.parse(fs.readFileSync(p.join(t,"template.json"),"utf8"))}catch{}
for(const [a,b] of Object.entries(m.copy||{}))fs.cpSync(p.join(pkg,a),p.join(post,b),{recursive:true});
fs.mkdirSync(p.join(post,"vendor"),{recursive:true});fs.copyFileSync(p.join(pkg,"runtime","om.js"),p.join(post,"vendor","om.js"));
' "$here/.vendor/huashu-motion" "$tpl" "$post"
mkdir -p "$post/assets/brand"
cp "$here/brand/brand.css" "$post/assets/brand/brand.css"
cp "$here/brand/logo/solvarium-mark.svg" "$post/assets/brand/solvarium-mark.svg"
[ -f "$post/assets/fonts/Inter-400.woff2" ] || [ -n "$(ls "$post/assets/fonts" 2>/dev/null | grep -i inter)" ] || bash "$here/tools/om.sh" fonts add Inter "$post" >/dev/null
# captures: one file name per line in <post>/captures.txt, copied from materials/
if [ -f "$post/captures.txt" ]; then
  mkdir -p "$post/assets/captures"
  while read -r f; do [ -n "$f" ] && cp "$here/materials/$f" "$post/assets/captures/$f"; done < "$post/captures.txt"
fi
echo "ready: ${post#$here/}"
