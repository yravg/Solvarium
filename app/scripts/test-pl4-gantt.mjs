// PlanLab wave 4 (pl4-gantt): scale of the main Gantt (GNT-017 / IMP-007 / NFR-001) and the Tags / Expectations tabs (GNT-013).
// Node, no browser, seconds. The big-memory browser proof is scripts/measure-pl4-gantt-mem.mjs (not run by this suite).
// Usage: node scripts/test-pl4-gantt.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { stressProject } from '../src/analysis/risk/benchmark.js';
import { scheduleOf } from '../src/analysis/quality/schedule.js';
import { rowsOf } from '../src/analysis/quality/metrics.js';
import { rawPlugin } from './lib-esbuild-raw.mjs';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
// counts every element an Array.find callback visits on this array: the measure of a scan per activity
const countFinds = (arr) => { const c = { visits: 0 }; arr.find = function (f) { return Array.prototype.find.call(this, (x, i, a) => { c.visits++; return f(x, i, a); }); }; return c; };

console.log('NFR-001 the health rows of a large schedule are built in one pass');
{
  // rowsOf looked every activity up with activities.find, twice: 73 % of the 25 s a 50,000-activity schedule took to open
  const small = E.buildConstruction(), want = rowsOf(scheduleOf(small, E.solveCPM(small)));
  const P = stressProject(small, 3000), c = countFinds(P.activities), s = scheduleOf(P, E.solveCPM(P));
  c.visits = 0;
  const rows = rowsOf(s);
  ok(c.visits <= P.activities.length, 'rowsOf on ' + P.activities.length + ' activities scans the activity list ' + c.visits + ' times an element (was ' + P.activities.length + ' x ' + P.activities.length + ')');
  const one = rows.acts.find(r => r.id === P.activities[0].id), ref = want.acts.find(r => r.id === small.activities[0].id);
  eq({ ...one, id: 0 }, { ...ref, id: 0, tf: one.tf, tf_wd: one.tf_wd, crit: one.crit }, 'the row keeps every field of the single copy (float aside)');
}

console.log('GNT-013 Tags and Expectations tabs of the inspector');
{
  const I = await import('../src/workspace/logic/inspector.js'), P = await import('../src/workspace/logic/panels.js');
  const S = await import('../src/workspace/logic/schedulePage.js'), ws = (await import('../src/i18n/ws/index.js')).default;
  const DAY = 86400000, D = (iso) => I.utcOf(iso);
  eq(P.INSP_TABS, ['props', 'why', 'notes', 'agent', 'loading', 'tags', 'expect'], 'the inspector has a Tags and an Expectations tab after the five it had');
  eq(['tags', 'expect'].flatMap(k => [ws.en['ws.insp.tab_' + k], ws.id['ws.insp.tab_' + k]]), ['Tags', 'Tag', 'Expectations', 'Ekspektasi'], 'both tabs are named in English and Indonesian');
  eq([I.utcOf('2024-07-15'), I.utcOf('2024-02-31'), I.utcOf('15/07/2024'), I.utcOf('')], [Date.UTC(2024, 6, 15), null, null, null], 'a date is YYYY-MM-DD of a real day, anything else is refused');

  // Tags: the activity in each saved tag against the schedule on screen, newest first
  const now = { dur: 12, start: D('2024-08-05'), finish: D('2024-08-20') };
  const rows = I.tagRows([{ id: 1, name: 'Tender', at: 10, by: 'Ana', act: { dur: 10, start: D('2024-08-01'), finish: D('2024-08-14') } }, { id: 2, name: 'Rev B', at: 20, act: null }], now);
  eq(rows.map(r => [r.name, r.dDur, r.dStart, r.dFinish]), [['Rev B', null, null, null], ['Tender', 2, 4, 6]], 'newest first; duration in working days and dates in calendar days against the tag; an activity the tag does not hold has no numbers');
  eq(I.tagRows([{ id: 1, name: 'T', at: 1, act: now }], null)[0].dStart, null, 'no difference without a placed activity on screen');

  // Expectations: stored in ext.U04.expect, validated, never part of the activity
  let r = I.setExpect({ notes: { A1: [] } }, 'A1', 'start', '2024-08-01');
  eq([r.ok, r.same, r.ext.expect, r.ext.notes], [true, false, { A1: { start: '2024-08-01' } }, { A1: [] }], 'an expected start is stored beside the notes');
  eq(I.setExpect(r.ext, 'A1', 'start', '2024-08-01').same, true, 'the same value again is no edit');
  eq([I.setExpect(r.ext, 'A1', 'finish', '2024-13-01').error, I.setExpect(r.ext, 'A1', 'finish', '2024-07-01').error, I.setExpect(r.ext, 'A1', 'x', '1').error, I.setExpect(r.ext, 'A1', 'note', 'n'.repeat(201)).error],
    ['date', 'order', 'field', 'name_long'], 'a wrong date, a finish before the start, an unknown field and a long note are refused');
  eq(I.setExpect(r.ext, 'A1', 'start', '').ext.expect, {}, 'an emptied field clears the expectation');
  r = I.setExpect(r.ext, 'A1', 'finish', '2024-08-20');
  eq(I.expectRows(I.expectOf(r.ext, 'A1'), { start: D('2024-08-05'), finish: D('2024-08-16') }).map(x => [x.k, x.want, x.days]), [['start', '2024-08-01', 4], ['finish', '2024-08-20', -4]], 'scheduled minus expected in calendar days: 4 late, 4 early');
  eq(I.expectRows({}, now).map(x => x.days), [null, null], 'no expectation, no variance');

  // the two tabs rendered: the lazy inspector body against the real engine, a real saved tag and a stub app (no browser)
  const { build } = await import('esbuild');
  const { mkdtempSync, rmSync, writeFileSync } = await import('node:fs');
  const { join, dirname } = await import('node:path');
  const { fileURLToPath, pathToFileURL } = await import('node:url');
  const here = dirname(fileURLToPath(import.meta.url)), tmp = mkdtempSync(join(here, '../node_modules/.sm-pl4g-'));
  process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
  const entry = join(tmp, 'body.jsx'), out = join(tmp, 'body.mjs');
  writeFileSync(entry, `import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import W from ${JSON.stringify(join(here, '../src/workspace/shell/InspectorBody.jsx').replace(/\\/g, '/'))};
export default (app, tab) => renderToStaticMarkup(React.createElement(W, { app, tab }));`);
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'silent',
    plugins: [rawPlugin, { name: 'css', setup(b) { b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' })); } }] });
  const render = (await import(pathToFileURL(out).href)).default;
  const recs = [], store = { loadRecords: () => recs.map(x => ({ ...x })), saveRecord: (cid, kind, rec) => { const row = { ...rec, id: recs.length + 1 }; recs.push(row); return row; } };
  const old = E.buildConstruction(), A = old.activities.find(a => a.dur > 2 && E.solveCPM(old).S[a.id] > 0);
  S.saveTag(store, 7, 'Tender issue', { project: old, startDate: '2024-07-15', by: 'Ana', at: 5 });
  const project = { ...old, activities: old.activities.map(a => (a.id === A.id ? { ...a, dur: a.dur + 3 } : a)) };
  let ext = I.setExpect(null, A.id, 'finish', '2024-07-16').ext;
  const t0 = Date.UTC(2024, 6, 15), cpm = E.solveCPM(project);
  const app = { E, project, baseline: cpm, projApi: store, state: { ready: true, selection: A.id, editRev: 0 }, startUTC: () => t0, unit: () => 'wd', projActive: () => ({ cutoff: { id: 7 } }),
    fmtDate: (d) => new Date(t0 + d * DAY).toISOString().slice(0, 10), wsApi: () => ({ ext: () => ext, setExt: (c, v) => { ext = v; }, select() {}, role: () => 'planner' }), wsFeature: () => null };
  const tags = render(app, 'tags'), late = Math.round((t0 + (cpm.F[A.id] - 1) * DAY - D('2024-07-16')) / DAY);
  ok(tags.includes('data-testid="insp-tags"') && tags.includes('Tender issue') && tags.includes('data-testid="insp-tag-row"'), 'the Tags tab lists the saved tag of the open schedule');
  ok(tags.includes(A.dur + ' wd') && tags.includes('+3 wd'), 'with the duration the activity had in the tag (' + A.dur + ' wd) and the difference to the screen (+3 wd)');
  const exp = render(app, 'expect');
  ok(exp.includes('data-testid="insp-expect"') && exp.includes('data-testid="insp-exp-start"') && exp.includes('value="2024-07-16"'), 'the Expectations tab shows the expected start and finish as date fields');
  ok(late > 0 && exp.includes(late + ' d later than expected'), 'and how far the scheduled finish is from the expected one (' + late + ' d later)');
  ok(render({ ...app, projActive: () => null }, 'tags').includes('data-testid="insp-tags-none"'), 'a schedule that is not stored says where tags come from');
}

console.log('pl4-gantt: ' + n + ' checks passed');
