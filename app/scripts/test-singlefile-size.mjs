// T-62-01: the single-file build is the built app, whole. No byte limit since 2026-11-01 (owner: size may grow while the app stays as fast; speed is guarded by test:nfr-gates and test:perf-budget). The size is still printed, so growth stays visible.
// Builds dist/ into a temp folder (or reuses one: SINGLE_DIST=dist, as CI does right after `npm run build`),
// bundles it with build-singlefile.mjs and checks:
//   1. the gzip payload is exactly the built app: the entry script and every lazy chunk inflate back to the
//      bytes in dist/, so the page runs the same code the web build does (results identical);
//   2. the page still has exactly the two inline scripts that "Export ZIP" (io/offlineHtml.js) relies on.
// Prints the size and where the bytes go. Usage: npm run test:singlefile-size
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, mkdtempSync, readdirSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const kb = (n) => (n / 1024).toFixed(1) + ' KB';

let tmp = null, dist;
try {
  if (process.env.SINGLE_DIST) dist = resolve(app, process.env.SINGLE_DIST);
  else {
    tmp = mkdtempSync(join(tmpdir(), 'schedmate-size-'));
    dist = join(tmp, 'dist');
    execFileSync(process.execPath, [join(app, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { cwd: app, stdio: 'inherit', env: { ...process.env, SM_SINGLE: '1' } }); // T-08-11: the one-entry edition (perf.config.mjs)
  }
  const outDir = tmp || mkdtempSync(join(tmpdir(), 'schedmate-size-'));
  tmp = outDir;
  const out = join(tmp, 'single.html');
  execFileSync(process.execPath, [join(app, 'scripts/build-singlefile.mjs'), out, dist], { stdio: 'ignore' });

  const html = readFileSync(out, 'utf8'), size = statSync(out).size;
  console.log('== single-file size');
  console.log('  single file: ' + size + ' bytes (' + kb(size) + ')');

  // 1. what is inside: the payload inflates to exactly the built entry script and chunks
  const m = /var __SM_PAYLOAD__ = (\{.*?\});\n/s.exec(html);
  ok(!!m, 'the page carries one gzip payload');
  if (m) {
    const payload = JSON.parse(m[1]);
    const assets = join(dist, 'assets');
    const index = readFileSync(join(dist, 'index.html'), 'utf8');
    const entry = (index.match(/src="\/?assets\/([^"]+\.js)"/) || [])[1];
    let src = gunzipSync(Buffer.from(payload.main, 'base64')).toString('utf8');
    const names = Object.keys(payload.chunks);
    for (const f of names) src = src.split('__SM_CHUNK__(' + JSON.stringify(f) + ')').join('import("./' + f + '")');
    ok(src === readFileSync(join(assets, entry), 'utf8'), 'the app script inflates to the bytes in dist/assets/' + entry);
    // owner 2026-11-03: the single file inlines every import() (perf.config.mjs inlineDynamicImports), the locale tables included, so 0 chunks ride apart
    ok(names.every(f => gunzipSync(Buffer.from(payload.chunks[f], 'base64')).toString('utf8') === readFileSync(join(assets, f), 'utf8')), 'all ' + names.length + ' lazy locale chunks inflate to the bytes in dist');
    const cssName = (index.match(/href="\/?assets\/([^"]+\.css)"/) || [])[1];
    ok(gunzipSync(Buffer.from(payload.css, 'base64')).toString('utf8') === readFileSync(join(assets, cssName), 'utf8'), 'the stylesheet inflates to the bytes in dist/assets/' + cssName);
    const wasmName = readdirSync(assets).find(name => /^solvarium_wasm_bg[^/]*\.wasm$/.test(name));
    ok(wasmName ? Boolean(payload.wasm) && gunzipSync(Buffer.from(payload.wasm, 'base64')).equals(readFileSync(join(assets, wasmName)))
      : payload.wasm === null, 'the built Rust engine WASM is embedded byte for byte when present');
    const wasmBytes = payload.wasm?.length ?? 0;
    const cssBytes = payload.css.length, chunkBytes = names.reduce((a, f) => a + payload.chunks[f].length, 0);
    const parts = [
      ['app script (gzip, base64)', payload.main.length],
      ['locale chunks (gzip, base64)', chunkBytes],
      ['stylesheet (gzip, base64)', cssBytes],
      ['Rust engine WASM (gzip, base64)', wasmBytes],
      ['loader, embed and wrapper', size - payload.main.length - chunkBytes - cssBytes - wasmBytes],
    ];
    console.log('  where the bytes go:');
    for (const [k, n] of parts) console.log('    ' + String(n).padStart(9) + '  ' + (n / size * 100).toFixed(1).padStart(5) + ' %  ' + k);
    const raw = readdirSync(assets).filter(f => f.endsWith('.js') && f !== entry && !/worker/.test(f)).length;
    console.log('  entry script before gzip: ' + kb(readFileSync(join(assets, entry)).length) + ' (' + raw + ' other chunks in dist)');
  }

  // 2. the two inline scripts the ZIP export rebuilds the page from
  const scripts = html.match(/<script\b[^>]*>/g) || [];
  ok(scripts.length === 2 && scripts.every(s => s === '<script>'), 'the page has exactly two inline classic scripts (embed + loader), no src');
  ok(html.includes('window.__AIRL_EMBED__') && html.includes('DecompressionStream'), 'the embed and the DecompressionStream loader are present');
} finally {
  if (tmp) rmSync(tmp, { recursive: true, force: true });
}
console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ single-file size suite passed');
process.exitCode = fails ? 1 : 0;
