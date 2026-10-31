// T-62-01: the single-file build has a size budget that cannot regress silently.
// Builds dist/ into a temp folder (or reuses one: SINGLE_DIST=dist, as CI does right after `npm run build`),
// bundles it with build-singlefile.mjs and checks:
//   1. the file is under BUDGET_BYTES (and BUDGET_BYTES itself stays under the 4 MiB ceiling of docs/RELEASE.md);
//   2. the gzip payload is exactly the built app: the entry script and every lazy chunk inflate back to the
//      bytes in dist/, so the page runs the same code the web build does (results identical);
//   3. the page still has exactly the two inline scripts that "Export ZIP" (io/offlineHtml.js) relies on.
// Prints the size and where the bytes go. Usage: npm run test:singlefile-size
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, mkdtempSync, readdirSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

// Measured 1,612,494 bytes when this budget was set (Oct 2026). Budget = measured + about 10 %, rounded up.
// Raising it is a decision: change this number and the table in docs/RELEASE.md in the same commit, say why in
// CHANGELOG.md, and keep it under CEILING_BYTES (4 MiB), the hard limit the release checklist states.
// 2026-10-14: raised 3.0 -> 3.6 MB by the owner (measured 3,472,588 after the Spider parity run: windows, 12 locales, mock-conformance).
// 2026-10-16: raised 3.6 -> 3.7 MB (measured 3,604,040 after help waves A-D and the docs restructure).
// 2026-10-17: raised 3.7 -> 3.8 MB (measured 3,710,796 after the Gantt Select fields window, 212 Spider fields, and wave 8).
// 2026-10-18: raised 3.8 -> 3.9 MB (measured 3,800,228 after the commits since 17 Oct, rebuilt to drop client names).
// 2026-10-31: raised 3.9 -> 4.0 MB (measured 3,900,214 with the B1 shell), owner decision: size may grow while the app stays as fast; speed is guarded by test:nfr-gates and test:perf-budget.
export const BUDGET_BYTES = 4_000_000;
export const CEILING_BYTES = 4 * 1024 * 1024;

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
  console.log('== single-file size budget');
  console.log('  single file: ' + size + ' bytes (' + kb(size) + ')   budget: ' + BUDGET_BYTES + ' bytes (' + kb(BUDGET_BYTES) + ')   headroom: ' + ((1 - size / BUDGET_BYTES) * 100).toFixed(1) + ' %');
  ok(BUDGET_BYTES <= CEILING_BYTES, 'the budget is under the 4 MiB ceiling');
  ok(size <= BUDGET_BYTES, 'the single file is under its budget (' + size + ' <= ' + BUDGET_BYTES + ')');

  // 2. what is inside: the payload inflates to exactly the built entry script and chunks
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
    ok(names.length >= 10 && names.every(f => gunzipSync(Buffer.from(payload.chunks[f], 'base64')).toString('utf8') === readFileSync(join(assets, f), 'utf8')), 'all ' + names.length + ' lazy locale chunks inflate to the bytes in dist');
    const cssName = (index.match(/href="\/?assets\/([^"]+\.css)"/) || [])[1];
    ok(gunzipSync(Buffer.from(payload.css, 'base64')).toString('utf8') === readFileSync(join(assets, cssName), 'utf8'), 'the stylesheet inflates to the bytes in dist/assets/' + cssName);
    const cssBytes = payload.css.length, chunkBytes = names.reduce((a, f) => a + payload.chunks[f].length, 0);
    const parts = [
      ['app script (gzip, base64)', payload.main.length],
      ['locale chunks (gzip, base64)', chunkBytes],
      ['stylesheet (gzip, base64)', cssBytes],
      ['loader, embed and wrapper', size - payload.main.length - chunkBytes - cssBytes],
    ];
    console.log('  where the bytes go:');
    for (const [k, n] of parts) console.log('    ' + String(n).padStart(9) + '  ' + (n / size * 100).toFixed(1).padStart(5) + ' %  ' + k);
    const raw = readdirSync(assets).filter(f => f.endsWith('.js') && f !== entry && !/worker/.test(f)).length;
    console.log('  entry script before gzip: ' + kb(readFileSync(join(assets, entry)).length) + ' (' + raw + ' other chunks in dist)');
  }

  // 3. the two inline scripts the ZIP export rebuilds the page from
  const scripts = html.match(/<script\b[^>]*>/g) || [];
  ok(scripts.length === 2 && scripts.every(s => s === '<script>'), 'the page has exactly two inline classic scripts (embed + loader), no src');
  ok(html.includes('window.__AIRL_EMBED__') && html.includes('DecompressionStream'), 'the embed and the DecompressionStream loader are present');
} finally {
  if (tmp) rmSync(tmp, { recursive: true, force: true });
}
console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ single-file size suite passed');
process.exitCode = fails ? 1 : 0;
