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

// Measured 886 KB gzip (2,667 KB raw) when this budget was set (5 Oct 2026; origin/main had 1,448 KB). Budget = measured + about 7 %.
// Raising it is a decision: say why in the commit, and run autoresearch-perf/loop.mjs to see what the growth costs in LCP / TBT.
// Owner decision 2 Nov 2026: budget 1,300 KB. The five-step lazy-loading plan took initial JS from 1,676 to 1,278 KB; the rest
// needs structural splits (docs/handoff/home-tab.md). Measured on the production build: Home greeting 543 ms cold / 283 ms warm,
// 2,062 / 892 ms at 4x CPU throttle; 1,278 vs 950 KB costs about 0.2 s more at 10 Mbps, first visit only (hashed assets cache).
// Target stays 950 KB. Step-down rule: each structural split lowers the budget to the new measured size plus about 2 %,
// never above the old budget; the budget is never raised without the owner.
export const BUDGET_GZIP_KB = 1300;

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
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
