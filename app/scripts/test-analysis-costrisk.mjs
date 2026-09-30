// Cost risk determinism and LD separation (F45). Repeat runs give identical cost P-values, joint
// confidence and scatter; changing the LD rate moves LD exposure but never the contingency.
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { datasets, solveCPM } from '../src/engine/engine.js';
import { simulate } from '../src/analysis/risk/mc.js';
import { percentiles } from '../src/analysis/risk/sensitivity.js';
import { detCost, costSummary, jcl, scatterSample } from '../src/analysis/risk/jcl.js';
import { makeAnalysisContext } from '../src/analysis/context.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const P = datasets.construction();
const inputs = Object.fromEntries(P.activities.filter(a => a.dur >= 3).map(a => [a.id, { o: Math.round(a.dur * 0.9), ml: a.dur, p: Math.round(a.dur * 1.4), dist: 'tri' }]));
const events = [{ id: 'R1', acts: [P.activities.find(a => a.dur >= 3).id], prob: 0.4, o: 1, ml: 2, p: 5, cost: 3 }];
const cost = { items: Object.fromEntries(P.activities.filter(a => a.dur >= 3).slice(0, 6).map(a => [a.id, { timeDep: 4, fixed: 2 }])) };
const run = () => simulate(P, { inputs, events, cost }, { iterations: 600, seed: 11 });

console.log('determinism');
const a = run(), b = run();
const budget = detCost(cost), Sa = costSummary(a, budget), Sb = costSummary(b, budget);
const Pf = percentiles(a, 0);
ok(JSON.stringify(Sa) === JSON.stringify(Sb), `repeat run → identical cost P-values and contingency (P80 ${Sa.p80.toFixed(2)})`);
ok(jcl(a, 0, Pf[80] - 1, Sa.p80) === jcl(b, 0, Pf[80] - 1, Sb.p80), 'repeat run → identical joint confidence');
ok(JSON.stringify(scatterSample(a, 0)) === JSON.stringify(scatterSample(b, 0)), 'repeat run → identical scatter');
ok(a.fingerprint === b.fingerprint, 'repeat run → identical fingerprint');
const c = simulate(P, { inputs, events, cost }, { iterations: 600, seed: 12 });
ok(c.fingerprint !== a.fingerprint, 'another seed → another fingerprint');

console.log('LD separation');
const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(here, '../node_modules/.an-costrisk-'));
const entry = join(tmp, 'entry.jsx');
const norm = p => JSON.stringify(p.split(String.fromCharCode(92)).join('/'));
writeFileSync(entry, `export { default as CostRisk } from ${norm(join(here, '../src/views/analysis/risk/CostRisk.jsx'))};
export { saveInputs } from ${norm(join(here, '../src/analysis/timecost/costs.js'))};
export { emptyInputs } from ${norm(join(here, '../src/analysis/timecost/costs.js'))};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
const out = join(tmp, 'bundle.mjs');
let M = null;
try {
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
  M = await import(pathToFileURL(out).href);
} finally { rmSync(tmp, { recursive: true, force: true }); }
const txt = h => h.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const ctx = () => makeAnalysisContext({ tab: 'risk', subState: { risk: 'costrisk' }, go: () => {}, v: {}, E: null, project: P, cpm: solveCPM(P), datasetKey: 'custom', an: { risk: { result: a, cost, contract: { contractDate: '2024-11-29', eotWd: 0, ldDate: '2024-12-05' } } }, setAn: () => {}, toast: () => {} });
const withLd = rate => {
  const x = ctx(), base = M.emptyInputs();
  M.saveInputs(x.meta.name || 'project', x.meta.rev || 'current', { ...base, money: { ...base.money, ldRate: rate }, ldRefs: { main: { exhibit: 'C', clause: '12.4', page: '41' } } });
  const h = M.renderToString(M.createElement(M.CostRisk, { ctx: ctx() }));
  const seg = (id) => { const i = h.indexOf(`data-testid="${id}"`); return i < 0 ? '' : txt(h.slice(h.indexOf('>', i) + 1, h.indexOf('</div>', i))); };
  return { contingency: seg('risk-contingency'), all: txt(h), ld: (txt(h).match(/\d+ × [\d,.]+ = [\d,.]+/) || [''])[0] };
};
const lo = withLd(1000), hi = withLd(50000);
ok(lo.contingency && lo.contingency === hi.contingency, `contingency unchanged when the LD rate changes (${lo.contingency.trim().slice(0, 40)})`);
ok(lo.ld && hi.ld && lo.ld !== hi.ld, `LD exposure moves with the rate (${lo.ld} → ${hi.ld})`);
ok(!/ld/i.test(lo.contingency), 'contingency line carries no LD figure');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
