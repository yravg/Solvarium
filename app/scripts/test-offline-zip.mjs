// Offline index.html for the ZIP export (T-07-02): a served build gets its script and stylesheet inlined, the
// single-file build rebuilds itself from its own inline tags, the dev server gets an explanatory page.
// When dist/ exists it also inlines the real build. Usage: npm run test:offline-zip
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { offlineIndexHtml } from '../src/io/offlineHtml.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const site = (files) => async (u) => { const k = u.replace(/^\.?\//, ''); if (!(k in files)) throw new Error('404 ' + u); return files[k]; };

console.log('served build');
const built = `<!DOCTYPE html><html><head><title>SchedMate</title>
<script type="module" crossorigin src="/assets/index-abc123.js"></script>
<link rel="modulepreload" href="/assets/vendor-x.js">
<link rel="stylesheet" crossorigin href="/assets/index-def456.css">
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono" rel="stylesheet" />
</head><body><div id="root"></div></body></html>`;
const r = await offlineIndexHtml({ fetchText: site({ '': built, 'assets/index-abc123.js': 'const a = "</script>"; console.log("$&", a);', 'assets/index-def456.css': 'body{color:#123}' }) });
ok(r.inlined && r.reason === 'served-build', 'a served build is inlined');
ok(!/src="\/assets\//.test(r.html) && !/href="\/assets\//.test(r.html), 'no reference to /assets/ is left, so the page opens from disk');
ok(r.html.includes('console.log("$&", a)') && r.html.includes('<\\/script>"') && r.html.includes('body{color:#123}'), 'the script and stylesheet are inside, "$&" kept literally and "</script" escaped');
ok(r.html.includes('fonts.googleapis.com'), 'remote font links are left alone (the page falls back to system fonts offline)');

console.log('single-file build');
const el = (tag, attrs, text) => ({ tag, textContent: text, getAttribute: (n) => attrs[n] ?? null });
const doc = { title: 'AIRL Scheduling Engine', querySelectorAll: (sel) => sel === 'script' ? [el('script', {}, 'window.__AIRL_EMBED__ = { sm: "x" };'), el('script', { type: 'module' }, 'boot()')] : sel === 'style' ? [el('style', {}, '#root{height:100vh}')] : [] };
const s = await offlineIndexHtml({ fetchText: async () => { throw new TypeError('Failed to fetch'); }, doc });
ok(s.inlined && s.reason === 'single-file' && s.html.includes('window.__AIRL_EMBED__') && s.html.includes('<script type="module">\nboot()') && s.html.includes('#root{height:100vh}') && s.html.includes('<div id="root"></div>'), 'under file:// the page is rebuilt from its own inline scripts and styles');

console.log('dev server');
const d = await offlineIndexHtml({ fetchText: site({ '': readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8') }) });
ok(!d.inlined && d.reason === 'dev-server' && d.html.includes('npm run build') && d.html.includes('data/project.json'), 'the dev server gets a page that says how to get a full offline build');

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
if (existsSync(dist + 'index.html')) {
  console.log('real dist/');
  const real = await offlineIndexHtml({ fetchText: async (u) => readFileSync(dist + (u.replace(/^\.?\//, '') || 'index.html'), 'utf8') });
  ok(real.inlined && !/(src|href)="\/assets\//.test(real.html) && real.html.length > 100000, 'the real build inlines to one page (' + Math.round(real.html.length / 1024) + ' KB)');
} else console.log('  - dist/ not built: real-build check skipped');

console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ offline zip suite passed');
process.exitCode = fails ? 1 : 0;
