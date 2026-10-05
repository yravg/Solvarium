// autoresearch-perf/prepare.mjs — the FIXED evaluator of the load-speed loop (T-08-11). Do not edit during a run.
//
//   node autoresearch-perf/prepare.mjs [--json] [--runs 3] [--no-suites] [--no-build] [--port 33131]
//
// 1. builds the web edition (vite build into autoresearch-perf/.dist; the knobs come from perf.config.mjs);
// 2. initial JS = the entry script of index.html plus every <link rel=modulepreload> (what the browser fetches before the app runs),
//    measured as gzip -9 bytes;
// 3. serves the build with `vite preview` and loads it --runs times (fresh context each, 1440x900, CPU throttled 4x), taking the
//    median LCP and the median TBT (long tasks after FCP, sum of the part over 50 ms) until the app is ready and the page quiet;
// 4. runs test:engine, test:agent and test:shell (any failure = the experiment is invalid);
// 5. score = initialGzipKB + medianLCP/10 + medianTBT/10   (lower is better; each term is in "about 1 per 10 ms" units).
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, openPage, settle, loadMetrics, grabApp, median } from './perf-lib.mjs';

const here = dirname(fileURLToPath(import.meta.url)), app = join(here, '..');
const argv = process.argv.slice(2), has = (k) => argv.includes(k), arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const RUNS = Number(arg('--runs', '3')), PORT = Number(arg('--port', '33131')), DIST = join(here, '.dist');
const SUITES = ['test:engine', 'test:agent', 'test:shell'];
const say = (...a) => { if (!has('--json')) console.log(...a); else console.error(...a); };

export function initialJs(dist) {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const files = [...html.matchAll(/<script[^>]+src="\/?([^"]+\.js)"/g), ...html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="\/?([^"]+\.js)"/g)].map(m => m[1]);
  let raw = 0, gz = 0;
  for (const f of new Set(files)) { const b = readFileSync(join(dist, f)); raw += b.length; gz += gzipSync(b, { level: 9 }).length; }
  const all = readdirSync(join(dist, 'assets')).filter(f => f.endsWith('.js')).length;
  return { files: [...new Set(files)], rawKB: Math.round(raw / 1024), gzipKB: Math.round(gz / 1024), chunks: all };
}

async function waitUp(url, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { const r = await fetch(url); if (r.ok) return true; } catch { /* not yet */ } await new Promise(r => setTimeout(r, 250)); }
  return false;
}

export async function evaluate() {
  const t0 = Date.now();
  if (!has('--no-build')) {
    const b = spawnSync(process.execPath, [join(app, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', DIST, '--emptyOutDir', '--logLevel', 'error'], { cwd: app, encoding: 'utf8', env: { ...process.env, SM_SINGLE: '' } });
    if (b.status !== 0) return { crash: 'build failed: ' + (b.stderr || b.stdout).slice(-800) };
  }
  const js = initialJs(DIST);
  say('initial JS', js.gzipKB, 'KB gzip (' + js.rawKB + ' KB raw) in', js.files.length, 'files;', js.chunks, 'chunks in all');

  const srv = spawn(process.execPath, [join(app, 'node_modules/vite/bin/vite.js'), 'preview', '--outDir', DIST, '--port', String(PORT), '--strictPort'], { cwd: app, stdio: 'ignore' });
  const url = 'http://localhost:' + PORT + '/';
  const runs = [];
  try {
    if (!(await waitUp(url))) return { crash: 'preview did not start on ' + PORT };
    const browser = await launch();
    try {
      for (let i = 0; i < RUNS; i++) {
        const { ctx, page, cdp, net } = await openPage(browser, { width: 1440, height: 900, throttle: 4 });
        const w0 = Date.now();
        await page.goto(url);
        await grabApp(page, 120000);
        const ready = Date.now() - w0;
        await settle(page, 1000, 60000);
        const m = await loadMetrics(page, cdp, net);
        if ((page.__errors || []).length) return { crash: 'page error: ' + page.__errors[0] };
        runs.push({ ...m, readyMs: ready });
        say(`  run ${i + 1}: LCP ${m.lcp} FCP ${m.fcp} TBT ${m.tbt} ready ${ready} heap ${m.heapMB} MB JS ${m.jsKB} KB`);
        await ctx.close();
      }
    } finally { await browser.close(); }
  } finally { srv.kill(); }
  const lcp = median(runs.map(r => r.lcp)), tbt = median(runs.map(r => r.tbt)), ready = median(runs.map(r => r.readyMs)), heap = median(runs.map(r => r.heapMB));

  const suites = {};
  if (!has('--no-suites')) for (const s of SUITES) {
    const r = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', '-s', s], { cwd: app, encoding: 'utf8', shell: process.platform === 'win32', maxBuffer: 64 * 1024 * 1024 });
    suites[s] = r.status === 0;
    say('  ' + s + ': ' + (r.status === 0 ? 'pass' : 'FAIL ' + (r.stdout + r.stderr).split('\n').filter(l => /✗|FAIL|Error/.test(l)).slice(0, 3).join(' | ')));
  }
  const score = Math.round((js.gzipKB + lcp / 10 + tbt / 10) * 10) / 10;
  return { score, gzipKB: js.gzipKB, rawKB: js.rawKB, chunks: js.chunks, lcp, tbt, ready, heap, runs: runs.length, suites, suitesOk: Object.values(suites).every(Boolean), sec: Math.round((Date.now() - t0) / 1000) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = await evaluate();
  if (has('--json')) console.log(JSON.stringify(r)); else console.log(r);
  process.exit(r.crash ? 1 : 0);
}
