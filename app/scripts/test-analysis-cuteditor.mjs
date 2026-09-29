// Acceleration cut editor (T-42-02): near-critical filter, 20 % cap, row picks and invalid input.
// Runs under npm run test:analysis.
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { solveCPM, wdBetween } from '../src/engine/engine.js';
import { DEMO } from '../src/analysis/timecost/demo.js';
import { accelCandidates, editorCuts, seedPicks, accelPlan, ACCEL_PCT, NEAR_CRITICAL_WD } from '../src/analysis/timecost/accel.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const P = DEMO.project, cpm = solveCPM(P), byId = new Map(P.activities.map(a => [a.id, a]));

console.log('T-42-02 near-critical candidates');
const c5 = accelCandidates(P, cpm, NEAR_CRITICAL_WD);
ok(c5.length > 0 && c5.every(c => c.tf <= NEAR_CRITICAL_WD), `every row has total float at or below ${NEAR_CRITICAL_WD} wd (${c5.length} rows)`);
ok(c5.every(c => { const a = byId.get(c.id); return a.status !== 'Complete' && a.kind !== 'LOE'; }), 'no complete or level-of-effort activity is listed');
ok(c5.every(c => c.cap === Math.floor(c.rem * ACCEL_PCT / 100 + 1e-9) && c.cap <= c.rem * 0.2), 'each row caps its cut at 20 % of the remaining duration');
{
  const a = byId.get(c5[0].id), cal = P.calendars[a.cal || P.defaultCal];
  const [x, y] = a.status === 'Active' ? [cpm.EF[a.id], cpm.LF[a.id]] : [cpm.ES[a.id], cpm.LS[a.id]];
  ok(c5[0].tf === wdBetween(cal, Math.min(x, y), Math.max(x, y)) * (y >= x ? 1 : -1), 'float is counted in working days on the activity calendar');
}
ok(c5.every((c, i) => i === 0 || c5[i - 1].tf <= c.tf), 'most critical rows first');
const c0 = accelCandidates(P, cpm, 0), c99 = accelCandidates(P, cpm, 999);
ok(c0.length <= c5.length && c5.length <= c99.length && c0.every(c => c.tf <= 0), 'a lower threshold never lists more rows; 0 keeps the critical path only');
ok(accelCandidates({ ...P, activities: P.activities.map(a => ({ ...a, status: 'Complete' })) }, cpm, 99).length === 0, 'everything complete: no rows');

console.log('T-42-02 row picks and invalid input');
const cap = c5.find(c => c.cap >= 1), id = cap.id;
ok(JSON.stringify(editorCuts(c5, { [id]: { on: true, cut: '1' } }).cuts) === JSON.stringify({ [id]: 1 }), 'a ticked row with a valid cut enters the plan');
ok(Object.keys(editorCuts(c5, { [id]: { on: false, cut: '1' } }).cuts).length === 0, 'an unticked row cuts nothing');
ok(editorCuts(c5, { [id]: { on: true, cut: String(cap.cap + 1) } }).errors[id] === 'over_cap', 'a cut over the 20 % cap is refused');
ok(editorCuts(c5, { [id]: { on: true, cut: '-1' } }).errors[id] === 'negative', 'a negative cut is refused');
ok(editorCuts(c5, { [id]: { on: true, cut: '1.5' } }).errors[id] === 'whole' && editorCuts(c5, { [id]: { on: true, cut: 'abc' } }).errors[id] === 'whole', 'a fraction or text is refused');
ok(!(id in editorCuts(c5, { [id]: { on: true, cut: '99' } }).cuts), 'a refused row is left out of the cuts');
const seeded = seedPicks(c5, { [id]: 99 });
ok(seeded[id].on && seeded[id].cut === String(cap.cap) && Object.values(seeded).filter(p => p.on).length === 1, 'picks start from the crash cuts, at most the cap');
const rows = accelPlan(P, editorCuts(c5, seeded).cuts);
ok(rows.length === 1 && rows[0].take === cap.cap && rows[0].rem - rows[0].take === cap.rem - cap.cap, 'plan row: remaining, cut and new remaining');

// ------------------------------------------------------------------ screen (render)
const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(here, '../node_modules/.an-cut-'));
const entry = join(tmp, 'entry.jsx');
const p = (f) => JSON.stringify(join(here, f).split(String.fromCharCode(92)).join('/'));
writeFileSync(entry, `export { default as TC } from ${p('../src/views/analysis/timecost/index.js')};
export { makeAnalysisContext } from ${p('../src/analysis/context.js')};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';
export { emptyReason } from ${p('../src/views/analysis/timecost/Crash.jsx')};`);
const out = join(tmp, 'bundle.mjs');
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
const M = await import(pathToFileURL(out).href);
rmSync(tmp, { recursive: true, force: true });
const ctx = M.makeAnalysisContext({ tab: 'timecost', subState: { timecost: 'crash' }, go: () => {}, v: {}, E: null, project: null, datasetKey: 'construction', an: {}, setAn: () => {}, toast: () => {} });
let h = '';
try { h = M.renderToString(M.createElement(M.TC.crash, { ctx })).replace(/<!-- -->/g, ''); } catch (e) { h = 'THROW ' + e.stack; }
console.log('T-42-02 cut editor on the crash screen');
ok(h.includes('data-testid="tc-cut-editor"') && h.includes('data-testid="tc-cut-threshold"'), 'the acceleration box has the cut editor and its threshold');
ok((h.match(/data-testid="tc-cut-row"/g) || []).length === c5.length, `one editor row per near-critical activity (${c5.length})`);
ok(!h.includes('tc-cut-error'), 'no input errors at first');

console.log('T-41-05 empty state, log end and save dialog');
const ER = M.emptyReason;
ok(ER({ coverage: 'none', applied: 1, projected: 5 }) === 'cost' && ER({ coverage: 'full', applied: 1, projected: 1 }) === 'limits', 'no cost data or no crash limits: empty state with the reason');
ok(ER({ coverage: 'full', applied: 1, projected: 4 }) === null && ER({ coverage: 'none', applied: 1, projected: 4, demo: true }) === null && ER({ coverage: 'none', applied: 3, projected: 4 }) === null && ER({ coverage: 'full', applied: 1, projected: 1, hard: true }) === null, 'curve drawn when priced, on the demo, after applied steps, or when a hard constraint blocks (own message)');
ok(!h.includes('data-testid="tc-empty"') && h.includes('data-testid="tc-log-end"'), 'the demo draws the curve and the log ends with the no-further-crashing line');
ok(h.includes('data-testid="tc-save-scenario"') && !h.includes('tc-save-dialog'), 'Save as scenario opens a dialog on click (closed at first)');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
