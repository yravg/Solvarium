// Lint for Design-canvas boards (site/canvas/project/*.dc.html). The canvas type forbids render checks,
// so this catches the format slips that fail silently. Usage: node site/canvas/lint.mjs [files…] (default: every board)
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const assets = JSON.parse(readFileSync(join(here, 'shots/assets.json'), 'utf8')).shots;
const known = new Set(Object.values(assets).map((a) => a.url));
// the Before board's two page captures
['/_blob/f7a777b8177b92ca748a4d0bdd5077f5', '/_blob/c375bf5f73b4bd2594d3d494a3c96076'].forEach((u) => known.add(u));
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse', 'stop', 'use']);
const files = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync(join(here, 'project')).filter((f) => f.endsWith('.dc.html')).map((f) => join(here, 'project', f));
let bad = 0;

for (const f of files) {
  const s = readFileSync(f, 'utf8');
  const errs = [];
  const need = (ok, msg) => { if (!ok) errs.push(msg); };
  need(/^<!doctype html>/i.test(s.trim()), 'must start with <!doctype html>');
  need(s.includes('<script src="./support.js"></script>'), 'missing the exact support.js head line');
  need((s.match(/<x-dc>/g) || []).length === 1 && s.includes('</x-dc>'), 'needs exactly one <x-dc>…</x-dc>');
  need(/class Component extends DCLogic/.test(s), 'needs class Component extends DCLogic');
  const props = s.match(/data-dc-script data-props='([^']*)'/);
  if (!props) errs.push("needs data-props='…' on the data-dc-script tag");
  else {
    try {
      const p = JSON.parse(props[1].replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
      need(p.$preview && p.$preview.width && p.$preview.height, 'data-props needs $preview {width,height}');
    } catch (e) { errs.push('data-props is not valid JSON: ' + e.message); }
  }
  need(!/data:[a-z]+\/[a-z0-9.+-]+[;,]/i.test(s), 'no data: URIs');
  need(!/<(iframe|object|embed)\b/i.test(s), 'no iframe / object / embed');
  need(!/innerHTML|appendChild|insertAdjacentHTML|document\.write|window\.[A-Za-z_$]+\s*=/.test(s), 'no script-built DOM or window globals');
  for (const m of s.matchAll(/https?:\/\/[^\s"'()<>]+/g)) if (!/^https:\/\/fonts\.googleapis\.com\/css2\?/.test(m[0]) && !/^http:\/\/www\.w3\.org\//.test(m[0])) errs.push('external url not allowed: ' + m[0].slice(0, 60));
  for (const m of s.matchAll(/\/_blob\/[0-9a-f]{32}/g)) if (!known.has(m[0])) errs.push('unknown asset ' + m[0]);
  for (const m of s.matchAll(/{{\s*([^}]*?)\s*}}/g)) if (!/^([A-Za-z_$][\w$]*(\.[\w$]+)*|true|false|null|-?\d+(\.\d+)?|'[^']*')$/.test(m[1])) errs.push('hole is not a lookup: {{' + m[1] + '}}');
  for (const m of s.matchAll(/<img\b[^>]*>/g)) if (!/\balt="[^"]+"/.test(m[0])) errs.push('img without alt: ' + m[0].slice(0, 70));
  // tag balance inside <x-dc>; scripts, styles and comments skipped
  const body = (s.split('<x-dc>')[1] || '').split('</x-dc>')[0].replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, '');
  const stack = [];
  for (const m of body.matchAll(/<(\/?)([a-zA-Z][\w:-]*)\b[^>]*?(\/?)>/g)) {
    const [, close, tagRaw, self] = m; const tag = tagRaw.toLowerCase();
    if (VOID.has(tag) || self) continue;
    if (!close) { stack.push(tag); continue; }
    const top = stack.pop();
    if (top !== tag) { errs.push(`tag mismatch: </${tag}> closes <${top || 'nothing'}>`); break; }
  }
  if (stack.length) errs.push('unclosed tags: ' + stack.slice(-4).join(', '));
  const unquoted = body.match(/<[a-z][^>]*\s[a-zA-Z-]+=[^"'\s>{][^\s>]*/);
  if (unquoted) errs.push('unquoted attribute near: ' + unquoted[0].slice(0, 70));
  if (errs.length) { bad++; console.log(`✗ ${basename(f)}\n  - ${errs.join('\n  - ')}`); }
  else console.log(`✓ ${basename(f)} (${Math.round(s.length / 1024)} KB)`);
}
process.exit(bad ? 1 : 0);
