// Design tokens guard (src/design/DESIGN.md): the legacy cream palette may only shrink, and the B1 skin holds no raw colour, so a look change stays a token edit.
//   node scripts/test-design-tokens.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
// the old palette; a11y.js keeps it on purpose as the original palette of the contrast table, analysis/xlg is pinned by the Rust goldens
const LEGACY = /#(8A8264|5C6B60|3E4B41|14332C|16261F|1F2A24|FBF7EE|EFE6D4|E0D6C2|D8CDB8|F6F0E2|B3A88C|6F684F|EAE0CC|F2EBDD|6A634B|CFC6B2|9A9078|EFE8D6|C9BDA3|2F5347|D9482B)\b/gi;
const SKIP_DIR = new Set(['vendor', 'i18n', 'engine', 'xlg']), SKIP_FILE = new Set(['a11y.js', 'themes.js']);
const MAX_LEGACY = 0;

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => {
  if (e.isDirectory()) return SKIP_DIR.has(e.name) ? [] : walk(path.join(d, e.name));
  return /\.(js|jsx|css)$/.test(e.name) && !SKIP_FILE.has(e.name) ? [path.join(d, e.name)] : [];
});
const hits = [];
for (const f of walk(SRC)) {
  const n = (fs.readFileSync(f, 'latin1').match(LEGACY) || []).length;
  if (n) hits.push(path.relative(SRC, f) + ': ' + n);
}
const total = hits.reduce((s, h) => s + +h.split(': ')[1], 0);
let fail = 0;
const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fail++; };
ok(total <= MAX_LEGACY, `legacy cream colours ${total}, allowed ${MAX_LEGACY}${total ? ' (' + hits.slice(0, 8).join(', ') + ')' : ''}`);

const skin = ['b1.css', 'b1-screens.css', 'ui/ui.css'].map(f => fs.readFileSync(path.join(SRC, 'design', f), 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
const raw = skin.match(/#[0-9a-f]{3,8}\b/gi) || [];
ok(!raw.length, 'b1.css holds no raw hex colour' + (raw.length ? ': ' + raw.slice(0, 5).join(' ') : ''));
ok(/\.ribbon\.icons/.test(skin) && /\.ribbon:not\(\.icons\)/.test(skin), 'b1.css styles both ribbon modes');
console.log(fail ? fail + ' failed' : 'all passed');
process.exit(fail ? 1 : 0);
