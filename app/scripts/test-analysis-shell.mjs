// Analysis shell: every sub-tab in AREAS resolves to a registry component that renders with the demo context.
import { appSource } from './appSource.mjs';
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { AREAS, ANALYSIS_TABS, makeAnalysisContext } from '../src/analysis/context.js';
import { RIVERSIDE } from '../src/analysis/demo/riverside.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

console.log('demo dataset');
ok(RIVERSIDE.activities.length === 30, '30 activities');
const ids = new Set(RIVERSIDE.activities.map(a => a.id));
ok(RIVERSIDE.activities.every(a => a.preds.every(p => ids.has(p.id))), 'every predecessor exists');
ok(RIVERSIDE.rev === 'rev 07' && RIVERSIDE.dataDate === '15/10/2024 08:00', 'rev 07 · 15/10/2024 08:00');

// Bundle the JSX registries to a temp module under node_modules (react stays external) so node can import them.
const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(here, '../node_modules/.an-shell-')); // inside app/ so externals resolve
const entry = join(tmp, 'entry.jsx');
writeFileSync(entry, `export { REGISTRY, default as Shell } from ${JSON.stringify(join(here, '../src/views/analysis/Shell.jsx').split(String.fromCharCode(92)).join('/'))};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
const out = join(tmp, 'bundle.mjs');
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
const M = await import(pathToFileURL(out).href);
rmSync(tmp, { recursive: true, force: true });

console.log('registries');
const tabs = [...ANALYSIS_TABS, 'projects'];
for (const tab of tabs) {
  for (const sub of AREAS[tab].subs) {
    if (!sub.area) continue; // Projects home = existing ProjectsTab
    const C = M.REGISTRY[sub.area] && M.REGISTRY[sub.area][sub.key];
    ok(typeof C === 'function', `${tab}/${sub.key} → ${sub.area}/index.js`);
    if (typeof C !== 'function') continue;
    const ctx = makeAnalysisContext({ tab, subState: { [tab]: sub.key }, go: () => {}, v: {}, E: null, project: null, datasetKey: 'construction', an: {}, setAn: () => {}, toast: () => {} });
    let html = '';
    try { html = M.renderToString(M.createElement(M.Shell, { ctx })); } catch (e) { html = 'THROW ' + e.message; }
    ok(html.includes('data-testid="analysis-strip"') && html.includes('Parity passed') && html.includes('Score 78.0 · L3'), `${tab}/${sub.key} renders with demo ctx (parity and score in the header)`);
  }
}

console.log('context');
const real = makeAnalysisContext({ tab: 'risk', subState: {}, go: () => {}, v: {}, project: { activities: [] }, datasetKey: 'custom', realMeta: { name: 'X', rev: 'Update 2' }, an: {}, setAn: () => {} });
ok(!real.isDemo && real.parity.state === 'unknown' && real.sub === 'inputs', 'real project: not demo, parity unknown, first sub-tab');
const pub = makeAnalysisContext({ tab: 'risk', subState: {}, project: { activities: [] }, datasetKey: 'custom', an: { parity: { result: { state: 'failed', mismatches: 4 } } } });
ok(pub.parity.state === 'failed' && pub.parity.mismatches === 4, 'parity result from an.parity drives the badge');
{
  const at = (tab, sub, an) => M.renderToString(M.createElement(M.Shell, { ctx: makeAnalysisContext({ tab, subState: { [tab]: sub }, go: () => {}, v: {}, project: { activities: [] }, datasetKey: 'custom', realMeta: { name: 'X', rev: 'Update 2' }, an, setAn: () => {}, toast: () => {} }) })).replace(/<!-- -->/g, '');
  const f = at('risk', 'results', { parity: { result: { state: 'failed', mismatches: 4 } } });
  ok(f.includes('data-testid="parity-banner"') && f.includes('Parity failed on Update 2 (4 mismatches)') && f.includes('Open P6 parity'), 'failed parity: amber banner on an analysis screen');
  ok(at('forensics', 'compare', {}).includes('Parity not passed on Update 2 (not checked)'), 'not checked: banner names the state');
  ok(!at('assurance', 'parity', { parity: { result: { state: 'failed', mismatches: 4 } } }).includes('parity-banner'), 'no banner on the P6 parity screen itself');
  ok(!at('risk', 'results', { parity: { result: { state: 'passed', mismatches: 0 } } }).includes('parity-banner'), 'passed parity: no banner');
}

console.log('show in Gantt');
{
  const calls = [];
  const c = makeAnalysisContext({ tab: 'forensics', subState: {}, project: { activities: [] }, datasetKey: 'custom', an: {}, setAn: () => {}, showInGantt: (ids, label) => calls.push([ids, label]) });
  c.showInGantt(['A1', 'A2'], 'rev 1 → rev 2');
  ok(calls.length === 1 && calls[0][0].length === 2 && calls[0][1] === 'rev 1 → rev 2', 'ctx.showInGantt passes ids and label through');
  const { readFileSync } = await import('fs');
  const app = appSource(), gt = readFileSync(join(here, '../src/views/GanttTab.jsx'), 'utf8');
  ok(/showInGantt: this\.showInGantt/.test(app) && /gtActs = focusIds \? p\.activities\.filter/.test(app), 'App wires showInGantt and filters the activity rows');
  ok(/gantt-focus-chip/.test(gt) && /gtFocus\.onClear/.test(gt), 'Gantt shows a clear-filter chip');
  ok(/from: ANALYSIS_TABS\.includes\(s\.tab\)/.test(app) && /gantt-back-chip/.test(gt) && /from\.sub === 'quality' \? 'DCMA'/.test(app), "Gantt drill-down from an analysis screen shows a 'Back to DCMA' return chip");
  ok(/ctx\.setAn\('quality', \{ openRow:/.test(readFileSync(join(here, '../src/views/analysis/quality/Quality.jsx'), 'utf8')), 'the expanded DCMA row survives the trip to the Gantt');
  const src = f => readFileSync(join(here, '../src/views/analysis/' + f), 'utf8');
  for (const f of ['forensics/Compare.jsx', 'forensics/Windows.jsx', 'forensics/Monthly.jsx', 'quality/Quality.jsx', 'quality/Ribbon.jsx', 'risk/Results.jsx'])
    ok(/showInGantt/.test(src(f)) && !/onAgMatchFocus/.test(src(f)), f + ' drills into the filtered Gantt');
  console.log('revision store');
  ok(/useRevisions\(ctx\)/.test(src('quality/Ribbon.jsx')) && /revs: revCols/.test(src('quality/Ribbon.jsx')), 'Ribbon revision axis reads the saved versions');
  ok(/store\.api\.saveVersion\(c\.id, \{ project,/.test(src('quality/Cleanse.jsx')) && /forgetRevisions/.test(src('quality/Cleanse.jsx')), 'Cleanse Write draft saves a new version');
  ok(/revisionCards\(row, openCid/.test(src('parity/Parity.jsx')) && /patchCutoff\(openCid, \{ parity/.test(src('parity/Parity.jsx')), 'Parity cards list the saved versions and record the open one');
  ok(/useRevisions\(ctx\)/.test(src('forensics/Compare.jsx')), 'Forensics compare picks from the saved versions');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
