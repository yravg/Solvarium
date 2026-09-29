// Forensics area (F12–F18, F43): logic checks on revisions built from the Riverside demo network.
import * as E from '../src/engine/engine.js';
import { RIVERSIDE } from '../src/analysis/demo/riverside.js';
import { prep, cloneProject, finishIso, tfWd } from '../src/analysis/forensics/rev.js';
import { diffRevisions } from '../src/analysis/forensics/diff.js';
import { milestoneGrid, finishMovements, snapshotMatrix } from '../src/analysis/forensics/history.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

// Riverside as an engine project: Std 5d, Site 6d, Curing 7d; day 0 = Mon 15/07/2024.
const H = 320;
function riverside() {
  const cal = (id, week) => E.makeCalendar(id, id, week, 0, H);
  return {
    key: 'riverside', name: 'Riverside · 30', unit: 'd', horizon: H, defaultCal: 'Std',
    calendars: { Std: cal('Std', [1, 1, 1, 1, 1, 0, 0]), Site: cal('Site', [1, 1, 1, 1, 1, 1, 0]), Curing: cal('Curing', [1, 1, 1, 1, 1, 1, 1]) },
    resources: [], activities: RIVERSIDE.activities.map(a => ({ id: a.id, name: a.name, wbs: a.wbs, dur: a.dur, cal: a.cal, preds: a.preds.map(p => ({ ...p })), req: {} })),
    dataDate: 0,
  };
}
const rev = (label, project, options) => ({ label, project, startDate: '2024-07-15', options });
const edit = (p, fn) => { const q = cloneProject(p); fn(q, id => q.activities.find(a => a.id === id)); return q; };

console.log('F12 forensic diff');
const base = riverside();
const r1 = rev('rev 01', base, { retainedLogic: true });
const renum = edit(base, (q, A) => {
  A('A1210').id = 'A1215';
  for (const a of q.activities) for (const p of a.preds) if (p.id === 'A1210') p.id = 'A1215';
});
const d1 = diffRevisions(r1, rev('rev 02', renum, { retainedLogic: true }));
const acts = d1.changes.filter(c => c.cat === 'activities');
ok(acts.length === 1 && acts[0].flag === 'renumbered' && acts[0].a === 'A1210' && acts[0].b === 'A1215', 'one code change → one renumber, not delete + add');
ok(d1.changes.filter(c => c.cat === 'relationships').length === 0, 'links follow the renumber (no link delete/add)');
const d2 = diffRevisions(r1, rev('rev 02', base, { progressOverride: true }));
const red = d2.changes.find(c => c.flag === 'red');
ok(red && red.a === 'Retained logic' && red.b === 'Progress override' && d2.changes[0] === red, 'retained logic → progress override is a red-flag row, first');
const q3 = edit(base, (q, A) => { A('A1200').dur = 14; A('A1270').preds.find(p => p.id === 'A1240').type = 'SS'; A('A1220').preds[0].lag = 3; });
const d3 = diffRevisions(r1, rev('rev 02', q3, { retainedLogic: true }));
ok(d3.changes.some(c => c.cat === 'inputs' && c.field === 'Original duration' && c.a === '9 d' && c.b === '14 d'), 'duration change in Inputs');
ok(d3.changes.some(c => c.cat === 'relationships' && c.field === 'Type' && c.a === 'FS' && c.b === 'SS'), 'relationship type change');
ok(d3.changes.some(c => c.cat === 'lags' && c.b === '3 d'), 'lag change in Leads & lags');
ok(d3.changedIds.includes('A1200') && d3.changes.every(c => c.cat), 'changed activity ids feed "show in Gantt"');
ok(d3.total === Object.values(d3.counts).reduce((a, b) => a + b, 0), 'category counts add up to the total');
const hid = diffRevisions(r1, rev('rev 02', q3, { retainedLogic: true }), { ...Object.fromEntries(['dur'].map(k => [k, { shown: true, compared: false }])) });
ok(!hid.changes.some(c => c.field === 'Original duration'), 'a field set to "not compared" is not diffed');

console.log('F13 milestone history + snapshot matrix');
const revs = [r1, rev('rev 02', q3, { retainedLogic: true }), rev('rev 03', edit(q3, (q, A) => { A('A1250').dur = 8; }), { retainedLogic: true })];
const g = milestoneGrid(revs, ['A1010', 'A1300']);
ok(g.cols.length === 3 && g.rows.every(r => r.cells.length === 3), 'one column per revision');
const P = revs.map(prep);
const hand = () => { const f = finishIso(P[1], 'A1300'), t = finishIso(P[2], 'A1300'); return f !== t; };
ok(g.rows[1].cells[2].moved === hand(), 'moved flag = finish differs from previous revision');
const mv = finishMovements(revs[0], revs[1]);
ok(mv.length > 0 && mv.every((r, i) => i === 0 || Math.abs(mv[i - 1].dF) >= Math.abs(r.dF)), 'movements sorted by |Δ finish|');
const sm = snapshotMatrix(revs, 'critical', 0);
let exact = true;
for (const row of sm.rows) row.cells.forEach((c, i) => { const t = P[i].byId.has(row.id) ? tfWd(P[i], row.id) : null; if ((c === 'present') !== (t != null && t <= 0)) exact = false; });
ok(sm.rows.length > 0 && exact, 'snapshot "critical" = present exactly where TF ≤ threshold');
const sm5 = snapshotMatrix(revs, 'critical', 5);
ok(sm5.rows.length >= sm.rows.length, 'a higher threshold never marks fewer activities');

// ---- screens: demo ctx and a real ctx (revisions primed) both render
console.log('screens');
const { build } = await import('esbuild');
const { mkdtempSync, writeFileSync, rmSync } = await import('fs');
const { join, dirname } = await import('path');
const { fileURLToPath, pathToFileURL } = await import('url');
const { makeAnalysisContext } = await import('../src/analysis/context.js');
const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(here, '../node_modules/.an-fx-'));
const src = (f) => JSON.stringify(join(here, '../src/views/analysis/forensics/', f).split(String.fromCharCode(92)).join('/'));
writeFileSync(join(tmp, 'entry.jsx'), `export { default as registry } from ${src('index.js')};
export { primeRevisions } from ${src('useRevisions.js')};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
await build({ entryPoints: [join(tmp, 'entry.jsx')], bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'b.mjs'), jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
const V = await import(pathToFileURL(join(tmp, 'b.mjs')).href);
rmSync(tmp, { recursive: true, force: true });
const realProject = revs[2].project;
V.primeRevisions(realProject, revs);
for (const [key, C] of Object.entries(V.registry)) {
  for (const demo of [true, false]) {
    const ctx = makeAnalysisContext({ tab: key === 'monthly' ? 'reports' : 'forensics', subState: {}, go: () => {}, v: {}, E, project: demo ? null : realProject, startDate: '2024-07-15', datasetKey: demo ? 'construction' : 'custom', realMeta: { name: 'Riverside', rev: 'rev 03', dataDate: '2024-07-15' }, an: {}, setAn: () => {}, toast: () => {} });
    let html = '';
    try { html = V.renderToString(V.createElement(C, { ctx })); } catch (e) { html = 'THROW ' + e.stack; }
    ok(!html.startsWith('THROW') && html.length > 200, `${key} renders (${demo ? 'demo' : 'real'})` + (html.startsWith('THROW') ? ' ' + html.slice(0, 300) : ''));
  }
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
