// Analysis shell: every sub-tab in AREAS resolves to a registry component that renders with the demo context.
import { appSource } from './appSource.mjs';
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'fs';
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
writeFileSync(entry, `export { REGISTRY, loadAllAreas, default as Shell } from ${JSON.stringify(join(here, '../src/views/analysis/Shell.jsx').split(String.fromCharCode(92)).join('/'))};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
const out = join(tmp, 'bundle.mjs');
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
const M = await import(pathToFileURL(out).href);
await M.loadAllAreas(); // T-08-11: the screens are lazy per area in the app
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
    ok(html.includes('data-testid="analysis-strip"') && html.includes('Parity not checked') && !html.includes('Parity passed ·') && html.includes('Score 78.0 · L3'), `${tab}/${sub.key} renders with demo ctx (parity not checked, demo score in the header)`);
  }
}
{
  // the Model ribbon draws its own sub-tab strip (Ribbon.jsx ModelSubs): the screen's strip stays out so only one shows
  const ctx = makeAnalysisContext({ tab: 'forensics', subState: { forensics: 'compare' }, go: () => {}, v: {}, E: null, project: null, datasetKey: 'construction', an: {}, setAn: () => {}, toast: () => {} });
  const h = M.renderToString(M.createElement(M.Shell, { ctx, noStrip: true }));
  ok(!h.includes('data-testid="analysis-strip"') && h.includes('an-body'), 'noStrip (Model ribbon open) drops the screen sub-tab strip, the screen still renders');
  // ADR 0009 / NAV-005: the Model ribbon is now Schedule > Generate (ribbon.js generateActive)
  ok(/noStrip=\{generateActive\(this\.state\)\}/.test(appSource()), 'App passes noStrip while Schedule > Generate shows the Model steps');
  // the sub-tabs sit in their own row under the ribbon (Ribbon.jsx AreaSubs), as the Model tab draws its views; the screen strip keeps caption and tags
  const s = M.renderToString(M.createElement(M.Shell, { ctx }));
  ok(s.includes('data-testid="analysis-strip"') && !s.includes('data-testid="sub-compare"'), 'the screen strip no longer draws the sub-tab pills');
  const { areaSubs } = await import('../src/workspace/logic/ribbon.js');
  const tabs = Object.fromEntries([...ANALYSIS_TABS, 'projects'].map(k => [k, { label: k }]));
  const items = areaSubs({ tab: 'forensics', sub: { forensics: 'tia' } }, tabs, k => k) || [];
  ok(items.map(x => x.key).join() === AREAS.forensics.subs.map(x => 'sub:forensics:' + x.key).join() && items.every(x => x.icon && x.act.do === 'sub') && items.filter(x => x.on).map(x => x.act.sub).join() === 'tia', 'areaSubs: one pill per Forensics sub-tab, each with an icon, TIA on');
  ok(areaSubs({ tab: 'gantt', sub: {} }, tabs, k => k) === null, 'areaSubs: none on a screen without sub-tabs');
  const rb = readFileSync(join(here, '../src/workspace/shell/Ribbon.jsx'), 'utf8');
  ok(/function AreaSubs\(/.test(rb) && /data-testid=\{'sub-' \+/.test(rb) && /\{area \? <AreaSubs /.test(rb), 'Ribbon draws the sub-tab row under the ribbon, keeping the sub-<key> test ids');
}

console.log('context');
const real = makeAnalysisContext({ tab: 'risk', subState: {}, go: () => {}, v: {}, project: { activities: [] }, datasetKey: 'custom', realMeta: { name: 'X', rev: 'Update 2' }, an: {}, setAn: () => {} });
ok(!real.isDemo && real.parity.state === 'unknown' && real.sub === 'inputs', 'real project: not demo, parity unknown, first sub-tab');
const pub = makeAnalysisContext({ tab: 'risk', subState: {}, project: { activities: [] }, datasetKey: 'custom', an: { parity: { result: { state: 'failed', mismatches: 4 } } } });
ok(pub.parity.state === 'failed' && pub.parity.mismatches === 4, 'parity result from an.parity drives the badge');
{
  const at = (tab, sub, an) => M.renderToString(M.createElement(M.Shell, { ctx: makeAnalysisContext({ tab, subState: { [tab]: sub }, go: () => {}, v: {}, project: { activities: [] }, datasetKey: 'custom', realMeta: { name: 'X', rev: 'Update 2' }, an, setAn: () => {}, toast: () => {} }) })).replace(/<!-- -->/g, '');
  const f = at('risk', 'results', { parity: { result: { state: 'failed', mismatches: 4 } } });
  ok(f.includes('data-testid="parity-banner"') && f.includes('P6 date check (parity) found 4 mismatches on Update 2') && f.includes('Open P6 date check'), 'failed parity: amber banner on an analysis screen');
  ok(at('forensics', 'compare', {}).includes('P6 date check (parity) is not checked yet on Update 2'), 'not checked: banner names the state');
  ok(!at('assurance', 'parity', { parity: { result: { state: 'failed', mismatches: 4 } } }).includes('parity-banner'), 'no banner on the P6 parity screen itself');
  ok(!at('risk', 'results', { parity: { result: { state: 'passed', mismatches: 0 } } }).includes('parity-banner'), 'passed parity: no banner');
}

console.log('demo inputs (T-22-10, T-22-03)');
{
  const { generateDemoInputs, DEMO_TAG } = await import('../src/analysis/reports/demoInputs.js');
  const { toRecords, kindOf, INPUT_KINDS } = await import('../src/analysis/reports/demoStore.js');
  const base = { tab: 'forensics', subState: {}, go: () => {}, v: {}, an: {}, toast: () => {} };
  const demo = makeAnalysisContext({ ...base, project: null, datasetKey: 'construction', setAn: () => {} });
  ok(demo.demoInputs.state === 'ok' && demo.demoInputs.inputs.revisions.length === 7 && demo.demoInputs.inputs.revisions[6].rev === 'rev 07', 'demo: seven revisions rev 01..rev 07 from the seeded generator');
  ok(demo.meta.rev === demo.demoInputs.inputs.rev && demo.meta.dataDate === demo.demoInputs.inputs.dataDate, 'demo header rev and data date come from the demo inputs');
  const real = makeAnalysisContext({ ...base, project: { activities: [] }, datasetKey: 'custom', setAn: () => {} });
  ok(real.demoInputs.state === 'real' && real.demoInputs.inputs.real && real.demoInputs.inputs.riskRegister.length === 0 && real.demoInputs.inputs.money.ldRatePerWd.setup, 'real project: empty inputs marked set in project setup');
  const recs = toRecords(generateDemoInputs(7));
  const api = { loadRecords: (cid, kind) => (cid === 'v1' ? recs[INPUT_KINDS.find(k => kindOf(k) === kind)] || [] : []) };
  const clone = makeAnalysisContext({ ...base, project: { activities: [] }, datasetKey: 'custom', setAn: () => {}, store: { api, rows: [], openCutoffId: 'v1' } });
  ok(clone.demoInputs.state === 'ok' && clone.demoInputs.stored && clone.demoInputs.inputs.seed === 7, 'open Riverside clone reads the demo inputs stored on its version in the Projects store');
  const other = makeAnalysisContext({ ...base, project: { activities: [] }, datasetKey: 'custom', setAn: () => {}, store: { api, rows: [], openCutoffId: 'v2' } });
  ok(other.demoInputs.state === 'real', 'a version with no demo rows stays a real project');
  ok(JSON.stringify(clone.demoInputs.inputs.money).includes('"demo":true') && DEMO_TAG === 'demo value', 'stored money keeps the demo value tag');
  let patched = null;
  const bad = (tab, sub) => makeAnalysisContext({ ...base, tab, subState: { [tab]: sub }, project: null, datasetKey: 'construction', setAn: (a, fn) => { patched = [a, fn({})]; }, loadDemoInputs: () => { throw new Error('seed file missing'); } });
  const fc = bad('forensics', 'compare');
  ok(fc.demoInputs.state === 'error' && fc.demoInputs.reason === 'seed file missing', 'a failing seed gives state error with the reason');
  fc.retryDemoInputs();
  ok(patched && patched[0] === 'demoInputs' && patched[1].retry === 1, 'Retry bumps an.demoInputs.retry so the next render regenerates');
  let all = true, n = 0;
  for (const tab of ANALYSIS_TABS) for (const sub of AREAS[tab].subs) {
    const h = M.renderToString(M.createElement(M.Shell, { ctx: bad(tab, sub.key) })).replace(/<!-- -->/g, '');
    n++;
    if (!(h.includes('data-testid="demo-inputs-error"') && h.includes('Demo inputs could not be generated') && h.includes('seed file missing') && h.includes('data-testid="demo-inputs-retry"') && h.includes('data-testid="analysis-strip"'))) { all = false; console.log('    missing on ' + tab + '/' + sub.key); }
  }
  ok(all && n > 20, 'every analysis screen (' + n + ') shows the error with Retry instead of a half-filled screen');
  const setup = M.renderToString(M.createElement(M.Shell, { ctx: bad('projects', 'setup') }));
  ok(!setup.includes('demo-inputs-error'), 'Projects · Setup still opens when the demo inputs fail');
}

console.log('show in Gantt');
{
  const calls = [];
  const c = makeAnalysisContext({ tab: 'forensics', subState: {}, project: { activities: [] }, datasetKey: 'custom', an: {}, setAn: () => {}, showInGantt: (ids, label) => calls.push([ids, label]) });
  c.showInGantt(['A1', 'A2'], 'rev 1 → rev 2');
  ok(calls.length === 1 && calls[0][0].length === 2 && calls[0][1] === 'rev 1 → rev 2', 'ctx.showInGantt passes ids and label through');
  const app = appSource(), gt = readFileSync(join(here, '../src/views/GanttTab.jsx'), 'utf8');
  ok(/showInGantt: this\.showInGantt/.test(app) && /focusIds \? p\.activities\.filter/.test(app) && /const \{ all: gtActs0, kept: gtKept, selSet \} = rowsInView\(\)/.test(app), 'App wires showInGantt and filters the activity rows');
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
