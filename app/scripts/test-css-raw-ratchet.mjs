// Raw hex colours and `font-size: Npx` in app/src/**/*.css, outside the token sheets
// (src/styles.css, src/site/tokens.css) and any vendor path. A file's counts may only fall.
//   node scripts/test-css-raw-ratchet.mjs
//   node scripts/test-css-raw-ratchet.mjs --write
// Also checks the dark-mode colour keepers: one counter-filter class in the theme CSS,
// paper / 3D surfaces that use it, F203 left on the page filter, and the c06 series
// keyed on html[data-theme="dark"] as the filter's preimage.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { darkFilter, themeCss, KEEP_COLOURS, KEEP_RULE } from '../src/workspace/logic/a11y.js';
import { themeCssNamed } from '../src/workspace/logic/themes.js';
import { tokensOf } from '../src/dashboard/styles.js';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(APP, 'src');
const BASE = path.join(APP, 'scripts', 'css-raw-ratchet.json');
const TOKEN = new Set(['styles.css', 'site/tokens.css']);
const HEX = /#[0-9a-fA-F]{3,8}(?![0-9a-fA-F-])/g;
const PX = /font-size\s*:\s*\d+(?:\.\d+)?px\b/gi;
const SHOWN = { s1: '#A3A3A3', s2: '#2DC4C3', s3: '#E2B055', s4: '#C9A0DC', s5: '#8A9A92' };

const rel = (f) => path.relative(SRC, f).split(path.sep).join('/');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(d, e.name);
  if (e.isDirectory()) return e.name === 'vendor' || e.name === 'node_modules' ? [] : walk(p);
  return e.name.endsWith('.css') ? [p] : [];
});
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
export function countsOf(css) {
  const s = strip(css);
  return { hex: (s.match(HEX) || []).length, px: (s.match(PX) || []).length };
}
export function treeCounts() {
  const files = {};
  for (const f of walk(SRC)) {
    const r = rel(f);
    if (TOKEN.has(r) || r.split('/').includes('vendor')) continue;
    const c = countsOf(fs.readFileSync(f, 'utf8'));
    if (c.hex || c.px) files[r] = c;
  }
  return files;
}

let fail = 0;
const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fail++; };
const read = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');

const dark = themeCss('dark'), lightNamed = themeCssNamed('quiet-light'), darkNamed = themeCssNamed('monokai');
ok(KEEP_COLOURS === 'solv-keep-colours' && dark.includes('.' + KEEP_COLOURS) && dark.includes(KEEP_RULE), 'dark theme CSS defines .solv-keep-colours with the root filter');
ok(themeCss('system').includes('.' + KEEP_COLOURS) && themeCss('light') === '', 'system dark carries the class; light adds no CSS');
ok(darkNamed.includes('.' + KEEP_COLOURS) && !lightNamed.includes(KEEP_COLOURS), 'a named dark theme carries the class; a named light theme does not');
ok(dark.includes('[data-dmode="dark"]') && dark.includes('.dshb-present') && dark.includes('.dshb-print'), 'a dashboard that authors dark colours, its present overlay and its print sheet are counter-filtered');
const dashDark = tokensOf({ name: 'classic', skin: 'sol', mode: 'dark' })['--canvas'];
const dashLight = tokensOf({ name: 'classic', skin: 'sol', mode: 'light' })['--canvas'];
ok(dashDark !== dashLight && /^#[0-3]/i.test(dashDark), 'dashboard dark mode authors a dark canvas, so the page filter would invert it to light');

const keep = (file) => read(file).includes(KEEP_COLOURS);
ok(keep('workspace/windows/F116Window.jsx'), 'F116 report preview keeps authored colours');
ok(keep('workspace/windows/F198Window.jsx'), 'F198 draft preview keeps authored colours');
ok(keep('views/analysis/reports/Reports.jsx'), 'Reports print preview keeps authored colours');
ok(keep('workspace/windows/Bim3dView.jsx'), 'BIM 3D canvas keeps model colours');
ok(keep('workspace/windows/F12Ifc3d.jsx'), 'IFC 3D canvas keeps model colours');
ok(!keep('workspace/windows/F203Window.jsx'), 'F203 web preview follows the page filter');

const c06 = read('workspace/windows/c06.css');
ok(!/prefers-color-scheme\s*:\s*dark/.test(c06) && !/:root\[data-theme="dark"\]/.test(c06), 'c06 series no longer follow the OS dark scheme');
const rule = c06.match(/html\[data-theme="dark"\]\s+\.c6\s*\{([^}]*)\}/);
const got = rule ? Object.fromEntries([...rule[1].matchAll(/--(s\d)\s*:\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2].toUpperCase()])) : {};
const want = Object.fromEntries(Object.entries(SHOWN).map(([k, v]) => [k, darkFilter(v)]));
ok(!!rule && JSON.stringify(got) === JSON.stringify(want), 'c06 dark series are the preimage of the lighter palette, keyed on html[data-theme="dark"]');

const styles = read('styles.css');
ok(/html\[data-theme="dark"\] #tl-svg g\[data-tl-bar\]:hover rect,\s*html\[data-theme="dark"\] #tl-svg g\[data-tl-bar\]:hover path \{ filter: brightness\(calc\(1 \/ 1\.12\)\); \}/.test(styles), 'timeline bar hover brightens the shown colour under the root filter');
const bar = read('workspace/shell/shell-common.css').split('\n').find((l) => l.includes('.ws-act .bar span'));
ok(!!bar && !/#fff\b/i.test(bar) && bar.includes('var(--on-accent)') && !/rgba?\(/.test(bar), 'activity-bar label uses tokens, not raw white');

const current = treeCounts();
if (process.argv.includes('--write')) {
  const body = { about: 'Per-file raw hex colours and font-size: Npx in app/src/**/*.css, excluding src/styles.css, src/site/tokens.css and any vendor path. Counts may only fall. Lower with: node scripts/test-css-raw-ratchet.mjs --write', files: current };
  fs.writeFileSync(BASE, JSON.stringify(body, null, 2) + '\n');
  console.log('wrote ' + path.relative(APP, BASE) + ' (' + Object.keys(current).length + ' files)');
} else if (!fs.existsSync(BASE)) {
  ok(false, 'missing scripts/css-raw-ratchet.json — generate it with: node scripts/test-css-raw-ratchet.mjs --write');
} else {
  const base = JSON.parse(fs.readFileSync(BASE, 'utf8')).files || {};
  const names = [...new Set([...Object.keys(base), ...Object.keys(current)])].sort();
  const up = [], down = [];
  for (const n of names) {
    for (const k of ['hex', 'px']) {
      const a = (base[n] && base[n][k]) || 0, b = (current[n] && current[n][k]) || 0;
      if (b > a) up.push(n + ' ' + k + ' ' + a + ' -> ' + b);
      else if (b < a) down.push(n + ' ' + k + ' ' + a + ' -> ' + b);
    }
  }
  ok(!up.length, 'no file raw-hex or font-size px count rose' + (up.length ? ': ' + up.join('; ') : ''));
  if (down.length) console.log('under baseline (' + down.length + '): ' + down.join('; ') + '\nTo lower the baseline: node scripts/test-css-raw-ratchet.mjs --write');
}
console.log(fail ? fail + ' failed' : 'all passed');
process.exit(fail ? 1 : 0);
