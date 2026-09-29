// Project setup (F42 / T-37-05, T-37-12): schema, validation, completeness and the setup screen.
// Usage: npm run test:project-setup
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { solveCPM } from '../src/engine/engine.js';
import { DEMO, demoInputs } from '../src/analysis/timecost/demo.js';
import * as C from '../src/analysis/timecost/costs.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const withMoney = (m, extra = {}) => ({ ...C.emptyInputs(), ...extra, money: { ...C.emptyInputs().money, ...m } });

console.log('T-37-05 setup schema');
ok(C.SETUP_SCHEMA.every(f => f.unit && (f.section === 'contract' || f.section === 'cost')), 'every field has a unit and a section');
ok(C.SETUP_SCHEMA.some(f => f.section === 'contract') && C.SETUP_SCHEMA.some(f => f.section === 'cost'), 'two sections: Contract & time, Cost & crash');
ok(new Set(C.SETUP_SCHEMA.map(f => f.key)).size === C.SETUP_SCHEMA.length, 'field keys are unique');

console.log('T-37-05 validation rules');
ok(Object.keys(C.validateSetup(C.emptyInputs())).length === 0, 'empty inputs are not errors');
ok(Object.keys(C.validateSetup(demoInputs())).length === 0, 'demo inputs pass');
ok(C.validateSetup(withMoney({ ldRate: -5 }))['money.ldRate'] === 'min0', 'negative LD rate is refused');
ok(C.validateSetup(withMoney({ ldCap: -1 }))['money.ldCap'] === 'min0', 'LD cap below zero is refused');
ok(C.validateSetup(withMoney({ ldCap: 0 }))['money.ldCap'] === undefined, 'LD cap of zero is allowed');
ok(C.validateSetup(withMoney({ tdShare: 1.2 }))['money.tdShare'] === 'pct100' && C.validateSetup(withMoney({ tdShare: -0.1 }))['money.tdShare'] === 'pct100', 'time-dependent share outside 0–100 % is refused');
ok(C.validateSetup(withMoney({ tdShare: 1 }))['money.tdShare'] === undefined, 'time-dependent share of 100 % is allowed');
ok(C.validateSetup({ ...C.emptyInputs(), crashLimitPct: 150 }).crashLimitPct === 'pct100', 'a crash limit longer than the activity (over 100 %) is refused');
ok(C.validateSetup(withMoney({ sectional: { M040: -2 } }))['sec:M040'] === 'min0', 'negative sectional LD is refused');

console.log('T-37-05 completeness count');
{
  const e = C.setupCompleteness(C.emptyInputs());
  ok(e.total === C.SETUP_SCHEMA.length && e.filled === 1 && e.missing.length === e.total - 1, `empty inputs: only the default crash limit filled (${e.filled} of ${e.total})`);
  const d = C.setupCompleteness(demoInputs());
  ok(d.filled > e.filled && d.filled + d.missing.length === d.total, `demo inputs: ${d.filled} of ${d.total} filled`);
  ok(C.setupCompleteness(withMoney({ ldRate: 10 })).filled === e.filled + 1, 'entering one field adds one to the count');
}

// ------------------------------------------------------------------ screen (render)
const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(here, '../node_modules/.an-setup-'));
const entry = join(tmp, 'entry.jsx');
const p = (f) => JSON.stringify(join(here, f).split(String.fromCharCode(92)).join('/'));
writeFileSync(entry, `export { default as SetupMoney } from ${p('../src/views/analysis/timecost/SetupMoney.jsx')};
export { makeAnalysisContext } from ${p('../src/analysis/context.js')};
export * as costs from ${p('../src/analysis/timecost/costs.js')};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
const out = join(tmp, 'bundle.mjs');
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
const M = await import(pathToFileURL(out).href);
rmSync(tmp, { recursive: true, force: true });
const P = DEMO.project, cpm = solveCPM(P);
const real = (name) => M.makeAnalysisContext({ tab: 'projects', subState: { projects: 'setup' }, go: () => {}, project: P, cpm, startDate: DEMO.day0, datasetKey: 'custom', realMeta: { name, rev: 'U1' }, an: {}, setAn: () => {} });
const html = (c) => { try { return M.renderToString(M.createElement(M.SetupMoney, { ctx: c })).replace(/<!-- -->/g, ''); } catch (e) { return 'THROW ' + e.stack; } };

console.log('T-37-05 setup screen');
{
  const h = html(real('Setup-empty'));
  ok(/data-testid="tc-completeness"[^>]*>.*?1 of 9 setup fields filled/.test(h), 'banner shows the completeness count');
  ok(!h.includes('tc-field-error'), 'no field errors on an empty setup');
  M.costs.saveInputs('Setup-bad', 'U1', withMoney({ ldRate: -5, tdShare: 1.5 }), { when: '2030-01-01T08:00' });
  const b = html(real('Setup-bad'));
  ok(b.includes('LD rate · per day must be zero or more.') && b.includes('must be between 0 and 100 %.'), 'invalid values show a red message under the field');
  ok(/id="tc-f-ldRate" style="[^"]*border-color:#B3261E/.test(b), 'the invalid field is outlined red');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
