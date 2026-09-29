// Analysis shell: every sub-tab in AREAS resolves to a registry component that renders with the demo context.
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
    ok(html.includes('data-testid="analysis-strip"') && html.includes('Parity passed'), `${tab}/${sub.key} renders with demo ctx`);
  }
}

console.log('context');
const real = makeAnalysisContext({ tab: 'risk', subState: {}, go: () => {}, v: {}, project: { activities: [] }, datasetKey: 'custom', realMeta: { name: 'X', rev: 'Update 2' }, an: {}, setAn: () => {} });
ok(!real.isDemo && real.parity.state === 'unknown' && real.sub === 'inputs', 'real project: not demo, parity unknown, first sub-tab');
const pub = makeAnalysisContext({ tab: 'risk', subState: {}, project: { activities: [] }, datasetKey: 'custom', an: { parity: { result: { state: 'failed', mismatches: 4 } } } });
ok(pub.parity.state === 'failed' && pub.parity.mismatches === 4, 'parity result from an.parity drives the badge');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
