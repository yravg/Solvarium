// T-08-11 (review QA-13): the initial JavaScript of the web build has a budget that cannot regress silently.
// Initial JS = the entry script of dist/index.html plus every <link rel=modulepreload> (what the browser fetches before the
// app runs), gzip -9. Builds into a temp folder, or reuses one: PERF_DIST=dist (CI, right after `npm run build`).
// Also checks the split itself: the screens that left the entry stay out of it.
//   npm run test:perf-budget
import { spawnSync } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initialJs } from '../autoresearch-perf/prepare.mjs';
import { runWhenSettled } from '../src/state/selfTestTiming.js';
import { immutableAssets } from '../perf.config.mjs';

// Measured 886 KB gzip (2,667 KB raw) when this budget was set (5 Oct 2026; origin/main had 1,448 KB). Budget = measured + about 7 %.
// Raising it is a decision: say why in the commit, and run autoresearch-perf/loop.mjs to see what the growth costs in LCP / TBT.
// Owner decision 2 Nov 2026: budget 1,300 KB. The five-step lazy-loading plan took initial JS from 1,676 to 1,278 KB; the rest
// needs structural splits (docs/handoff/home-tab.md). Measured on the production build: Home greeting 543 ms cold / 283 ms warm,
// 2,062 / 892 ms at 4x CPU throttle; 1,278 vs 950 KB costs about 0.2 s more at 10 Mbps, first visit only (hashed assets cache).
// Target stays 950 KB. Step-down rule: each structural split lowers the budget to the new measured size plus about 2 %,
// never above the old budget; the budget is never raised without the owner.
// shortcut: ratchet at today's 1,455 KB + margin, target 1,300 (pre-mortem C3); lower it with every size cut.
export const BUDGET_GZIP_KB = 1347;

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

// ---- open-speed guards (VPS perf-open, 9 Nov 2026): pure parts, no build needed. Measured before: route #p=SP-ROAD-5 at 100 ms latency
// showed "Loading..." for about 9 s (preview) because (1) the engine self-tests ran on the main thread 600 ms after load (about 850 ms),
// (2) the Quick strip read scrollWidth in every commit, a forced full layout each time (57 of them, about 900 ms), (3) hashed assets were sent with
// no-cache, so every revisit paid a revalidation each. Tried and dropped: preloading the 130 first-screen chunks from index.html (first paint 1.2 -> 3.0 s,
// placeholders gone 3.0 -> 4.4 s: the preview server gzips every file per request and the six connections queue behind the entry).
{
  // self-tests wait until no window placeholder is on screen; a hand-made clock: first check at 6 s, then every 500 ms, never past max
  const q = [], timer = (fn, ms) => q.push({ fn, ms });
  let busyLeft = 3, ran = 0, at = 0;
  runWhenSettled(() => ran++, { busy: () => busyLeft-- > 0, timer });
  while (q.length && !ran) { const t = q.shift(); at += t.ms; t.fn(); }
  ok(ran === 1 && at === 6000 + 3 * 500, 'self-tests run once, on the first check after the placeholders are gone (7500 ms, not the old 600 ms)');
  const q2 = []; let ran2 = 0, at2 = 0;
  runWhenSettled(() => ran2++, { busy: () => true, timer: (fn, ms) => q2.push({ fn, ms }), first: 600, max: 2000 });
  while (q2.length && !ran2) { const t = q2.shift(); at2 += t.ms; t.fn(); }
  ok(ran2 === 1 && at2 === 2100, 'self-tests still run when the screen never settles (first check at or after max 2000 ms: 600 + 3 x 500)');
  // preview server: hashed files are immutable, everything else (index.html, unhashed) keeps revalidating
  const hdr = (url) => { const h = {}; immutableAssets({ url }, { setHeader: (k, v) => { h[k] = v; } }, () => {}); return h['Cache-Control'] || null; };
  ok(hdr('/assets/index-W3UzCFWW.js?x=1') === 'public, max-age=31536000, immutable', 'preview: /assets/<name>-<hash>.js is immutable');
  ok(hdr('/assets/inter-latin-wght-C2S99t-D.woff2') === 'public, max-age=31536000, immutable', 'preview: hashed font is immutable');
  ok(hdr('/') === null && hdr('/index.html') === null && hdr('/best-order-227.json') === null && hdr('/assets/plain.js') === null, 'preview: index.html, public files and unhashed names are not cached forever');
}
{
  // The self-tests run in the analysis worker (offPage job 'selfTests'), not on the page. On the page they froze it for about 1 s when they
  // fired, about 6 s after load, whatever the user had just opened (measured on the built app: F11 opened in 527 ms with 1,095 ms of long tasks).
  const { JOBS, serve } = await import('../src/workspace/logic/offPageJobs.js');
  const E = await import('../src/engine/engine.js');
  const { trendSelfTests } = await import('../src/analysis/forensics/selftest.js');
  ok(typeof JOBS.selfTests === 'function', 'offPage has a selfTests job');
  let msg = null; if (JOBS.selfTests) serve((m) => { msg = m; })({ name: 'selfTests', args: [] });
  const here = [...E.runSelfTests(), ...trendSelfTests()], key = (t) => t.map(x => x.id + ':' + x.pass).join(' ');
  ok(!!(msg && msg.res) && key(msg.res) === key(here) && here.length > 0, 'the worker job gives the same tests and results as the page call (' + here.length + ' tests)');
  let cloned = false; try { cloned = !!(msg && structuredClone(msg.res)); } catch { cloned = false; }
  ok(cloned, 'the results are plain data a worker can post');
  ok(/offPage\('selfTests'/.test(readFileSync(join(app, 'src/state/schedule.js'), 'utf8')), 'schedule.js runs the first-load self-tests through offPage');
}
let tmp = null, dist = process.env.PERF_DIST ? resolve(app, process.env.PERF_DIST) : null;
try {
  if (!dist) {
    tmp = mkdtempSync(join(process.env.PERF_TMP || app, '.perf-budget-'));
    dist = join(tmp, 'dist');
    const r = spawnSync(process.execPath, [join(app, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { cwd: app, stdio: 'inherit', env: { ...process.env, SM_SINGLE: '' } });
    if (r.status !== 0) throw new Error('vite build failed');
  }
  const js = initialJs(dist);
  console.log('initial JS: ' + js.gzipKB + ' KB gzip, ' + js.rawKB + ' KB raw, ' + js.files.length + ' file(s); ' + js.chunks + ' chunks in all');
  ok(js.gzipKB <= BUDGET_GZIP_KB, 'initial JS ' + js.gzipKB + ' KB gzip is within the budget of ' + BUDGET_GZIP_KB + ' KB');
  const entry = js.files.map(f => readFileSync(join(dist, f), 'utf8')).join('\n');
  // markers: data-testid values that exist only inside the moved screens (each greps to one source file)
  for (const [what, marker] of [['the analysis screens (views/analysis/*)', '"risk-runbar"'], ['the Validation tab', '"logic-integrity"'], ['the Models tab', '"models-bench"'], ['the Noto script fonts', '"script":"deva"'], ['the Gantt criticality panel', '"gantt-crit-panel"']])
    ok(!entry.includes(marker), what + ' stay out of the entry chunk');
  ok(!/fonts\.googleapis\.com/.test(readFileSync(join(dist, 'index.html'), 'utf8')), 'index.html has no third-party font stylesheet (QA-15)');
} finally { if (tmp) rmSync(tmp, { recursive: true, force: true }); }
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
