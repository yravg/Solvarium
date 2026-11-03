// PlanLab wave 6, findings of wave 5 (pl6-fix): the role guard on the one commit path of the workspace API, activity codes that follow a rename / delete,
// the footer Play / Pause hold of a worker search. Runs the app's own state code on a headless stand-in (scripts/agent-harness.mjs).
// Every project is built in the test; no fixture is read. Usage: npm run test:pl6-fix
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadKit } from './agent-harness.mjs';
import * as D from '../src/workspace/logic/inspectorDetail.js';
import * as X from '../src/io/xer.js';
import { xerUserData } from '../src/workspace/logic/importWizard.js';
import { applyProps, propsOf } from '../src/workspace/logic/activityProps.js';
import { removeSelected } from '../src/workspace/logic/selectionOps.js';
import { deleteRows } from '../src/workspace/logic/bulkEdit.js';
import { applyStructural } from '../src/agent/agent.js';
import { rawPlugin } from './lib-esbuild-raw.mjs';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

const kit = await loadKit(), E = kit.E;
const here = dirname(fileURLToPath(import.meta.url)), tmp = mkdtempSync(join(here, '../node_modules/.sm-pl6f-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const src = (p) => JSON.stringify(join(here, p).replace(/\\/g, '/'));
writeFileSync(join(tmp, 'body.jsx'), `import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import W from ${src('../src/workspace/shell/InspectorBody.jsx')};
export { workspaceActions } from ${src('../src/state/workspace.js')};
export { whyActions } from ${src('../src/state/whyView.js')};
export { makeApi } from ${src('../src/workspace/api.js')};
export { setRole } from ${src('../src/projects/role.js')};
export * as I from ${src('../src/workspace/logic/inspector.js')};
export const render = (app, detail, tab = 'props') => renderToStaticMarkup(React.createElement(W, { app, tab, detail }));`);
await build({ entryPoints: [join(tmp, 'body.jsx')], bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'body.mjs'), jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'silent',
  plugins: [rawPlugin, { name: 'css', setup(b) { b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' })); } }] });
const B = await import(pathToFileURL(join(tmp, 'body.mjs')).href);
const headless = (project, role = 'planner') => {
  const app = kit.makeApp(project, { startDate: '2024-07-15' });
  for (const g of [B.workspaceActions, B.whyActions]) for (const [k, f] of Object.entries(g)) app[k] = f.bind(app);
  const api = B.makeApi(app);
  Object.assign(app, { snapUndo(label) { this.snapOnce(label); }, wsApi: () => api, wsFeature: () => null, wsUser: () => 'local', projActive: () => null });
  Object.assign(app.state, { role, selection: null });
  return app;
};

console.log('1 role guard: a read-only role changes nothing through the workspace API');
{
  const demo = E.buildConstruction(), A = demo.activities.find(a => (a.preds || []).length && Object.keys(a.req || {}).length);
  const edits = [['name', 'Renamed'], ['dur', String(A.dur + 3)], ['lag:0', '4'], ['req:' + Object.keys(A.req)[0], '1']].map(([f, v]) => B.I.editActivity(demo, A.id, f, v));
  ok(edits.every(r => r.ok && !r.same), 'name, duration, lag and resource edits of the inspector are valid edits');
  const viewer = headless(demo, 'viewer'), api = viewer.wsApi();
  const res = edits.map(r => api.commit(r.project, r.label));
  eq([res.map(r => r.ok), viewer.project === demo, viewer.state.editRev, viewer.updates.length], [[false, false, false, false], true, 0, 0], 'a viewer: every inspector edit is refused on the commit path, nothing changes');
  ok(res[0].error && viewer.toasts.includes(res[0].error), 'with the reason returned and shown');
  eq([api.setExt('U04', B.I.setExpect(null, A.id, 'start', '2024-08-01').ext, 'Expectation').ok, viewer.project === demo], [false, true], 'an Expectation (project data, api.setExt) is refused too');
  const pl = headless(demo), r1 = pl.wsApi().commit(edits[0].project, edits[0].label);
  ok(r1.ok && pl.project.activities.find(a => a.id === A.id).name === 'Renamed' && pl.wsApi().setExt('U04', { x: 1 }, 'x').ok, 'a planner edits as before');
  // the project role (signed in as a viewer of the organisation, or F74 "View as") counts like the workspace role
  B.setRole('viewer');
  const org = headless(demo);
  eq([org.wsApi().role(), org.wsApi().commit(edits[0].project, 'x').ok, org.project === demo], ['viewer', false, true], 'the project role viewer is a viewer for every window that asks api.role(), and cannot commit');
  ok(org.wsCommit(edits[0].project, 'Edit by a colleague').ok, 'a colleague\'s edit still reaches a viewer\'s screen (projects/live.js installs it through app.wsCommit)');
  B.setRole('owner');
  // the inputs are closed for a viewer
  viewer.state.selection = A.id; pl.state.selection = A.id;
  const off = (h, id) => new RegExp('<(input|select|textarea|button)(?=[^>]*data-testid="' + id + '")[^>]*disabled=""').test(h);
  const rid = Object.keys(A.req)[0], closed = (app) => [off(B.render(app, 'general'), 'insp-name'), off(B.render(app, 'general'), 'insp-dur'), off(B.render(app, 'general'), 'insp-req-' + rid), off(B.render(app, 'preds'), 'insp-lag-0'),
    off(B.render(app, 'expect'), 'insp-exp-start'), off(B.render(app, 'expect'), 'insp-exp-note'), off(B.render(app, 'notes'), 'insp-note-input')];
  eq(closed(viewer), [true, true, true, true, true, true, true], 'a viewer sees name, duration, resources, lag, Expectations and the note box disabled');
  eq(closed(pl), [false, false, false, false, false, false, false], 'a planner sees them open');
  ok(['general', 'expect'].every(k => B.render(viewer, k).includes('Viewer role: read-only.') && !B.render(pl, k).includes('Viewer role: read-only.')), 'and the tab says why');
}

console.log('2 activity codes follow the activity');
// a P6 file built from the demo: code types Discipline (CIV, MEC, ELE) and Area (N), one text user field; assign = false leaves TASKACTV out
function codedXer(project, assign = true) {
  const px = X.parseXER(X.projectToXER(project, E.solveCPM(project), { start: '2024-07-15' })), T = px.tables, pid = T.PROJECT.rows[0].proj_id, t = T.TASK.rows;
  const tbl = (name, fields, rows) => { T[name] = { fields, rows: rows.map(v => Object.fromEntries(fields.map((f, i) => [f, String(v[i])]))) }; };
  tbl('ACTVTYPE', ['actv_code_type_id', 'actv_short_len', 'seq_num', 'actv_code_type', 'proj_id', 'wbs_id', 'actv_code_type_scope'], [[11, 4, 1, 'Discipline', '', '', 'AS_Global'], [12, 4, 2, 'Area', pid, '', 'AS_Project']]);
  tbl('ACTVCODE', ['actv_code_id', 'parent_actv_code_id', 'actv_code_type_id', 'actv_code_name', 'short_name', 'seq_num'], [[21, '', 11, 'Civil works', 'CIV', 1], [22, '', 11, 'Mechanical', 'MEC', 2], [23, '', 12, 'North yard', 'N', 1], [24, '', 11, 'Electrical', 'ELE', 3]]);
  if (assign) tbl('TASKACTV', ['task_id', 'actv_code_type_id', 'actv_code_id', 'proj_id'], [[t[0].task_id, 11, 21, pid], [t[0].task_id, 12, 23, pid], [t[1].task_id, 11, 22, pid]]);
  tbl('UDFTYPE', ['udf_type_id', 'table_name', 'udf_type_name', 'udf_type_label', 'logical_data_type', 'super_flag'], [[31, 'TASK', 'user_text01', 'Zone', 'FT_TEXT', 'N']]);
  tbl('UDFVALUE', ['udf_type_id', 'fk_id', 'proj_id', 'udf_date', 'udf_number', 'udf_text', 'udf_code_id'], [[31, t[0].task_id, pid, '', '', 'North', '']]);
  const text = X.writeXER(px), imp = X.xerToProject(text, {});
  return { text, imp, ids: t.slice(0, 3).map(r => r.task_code), project: { ...imp.project, ext: { F16: xerUserData(X.parseXER(text), imp.meta.taskIdMap) } } };
}
const codesOf = (text) => { const u = xerUserData(X.parseXER(text), X.xerToProject(text, {}).meta.taskIdMap); return u ? u.codes : {}; };
{
  const S = codedXer(E.buildConstruction()), p0 = S.project, [a0, a1] = S.ids, ctx = { E, day0: Date.UTC(2024, 6, 15) }, k0 = p0.ext.F16;
  eq([k0.codes[a0], k0.values[a0], k0.counts.activityCodes], [{ Discipline: 'CIV', Area: 'N' }, { Zone: 'North' }, 3], 'the import keeps the codes and user-field values by activity id, and counts them');
  // rename (F01: the Code field)
  const rn = applyProps(p0, a0, { ...propsOf(p0, a0, ctx), code: 'ZZ9' }, ctx);
  eq([rn.errors, rn.project.ext.F16.codes.ZZ9, rn.project.ext.F16.values.ZZ9, a0 in rn.project.ext.F16.codes, a0 in rn.project.ext.F16.values], [[], { Discipline: 'CIV', Area: 'N' }, { Zone: 'North' }, false, false], 'a renamed activity keeps its codes and kept user-field values under the new id');
  eq(D.codeRows(rn.project, 'ZZ9').filter(r => r.type).map(r => r.value), ['CIV', 'N'], 'the Codes tab shows them on the renamed activity');
  eq(codesOf(X.projectToXER(rn.project, E.solveCPM(rn.project), { start: S.imp.meta.day0, source: S.text, taskIdMap: S.imp.meta.taskIdMap })).ZZ9, { Discipline: 'CIV', Area: 'N' }, 'and the export of the open file writes them on the renamed activity');
  // delete: the selection delete, the table delete and the agent removal all go through applyStructural
  for (const [how, del] of [['Delete', (p) => removeSelected(p, [a0]).project], ['table Del', (p) => deleteRows(p, [a0]).project], ['agent removal', (p) => applyStructural(p, { type: 'remove', id: a0 })]]) {
    const d = del(p0).ext.F16;
    eq([a0 in d.codes, a0 in d.values, d.codes[a1], d.counts.activityCodes, d.counts.udfValues], [false, false, { Discipline: 'MEC' }, 1, 0], how + ': the codes and values of the removed activity go, the others stay, the counts follow');
  }
  ok(p0.ext.F16 === k0 && k0.codes[a0].Discipline === 'CIV', 'the project before the edit is untouched');
  const demo = E.buildConstruction(), gone = applyStructural(demo, { type: 'remove', id: demo.activities[3].id });
  eq(Object.keys(gone), Object.keys({ ...demo, activities: [] }), 'a project without kept import data is removed from as before (no ext appears)');
  // counts after a code edit
  eq([D.setCode(p0, a0, 'Area', '').project.ext.F16.counts.activityCodes, D.setCode(p0, S.ids[2], 'Discipline', 'ELE').project.ext.F16.counts.activityCodes], [2, 4], 'clearing or assigning a code keeps the count of assigned codes true');
  // a source file with the dictionary and no TASKACTV table
  const N = codedXer(E.buildConstruction(), false), n0 = N.project, [b0] = N.ids;
  ok(!X.parseXER(N.text).tables.TASKACTV && n0.ext.F16.codeTypes.length === 2, 'a P6 file with code types and no assignment table');
  const set = D.setCode(n0, b0, 'Discipline', 'ELE');
  const out = X.projectToXER(set.project, E.solveCPM(set.project), { start: N.imp.meta.day0, source: N.text, taskIdMap: N.imp.meta.taskIdMap });
  eq(codesOf(out), { [b0]: { Discipline: 'ELE' } }, 'a code assigned in SchedMate is written by the export of the open file (TASKACTV added)');
  eq(X.parseXER(out).tables.TASKACTV.rows.map(r => [r.actv_code_type_id, r.actv_code_id]), [['11', '24']], 'by the code ids of the source file');
  ok(!X.parseXER(X.projectToXER(n0, E.solveCPM(n0), { start: N.imp.meta.day0, source: N.text, taskIdMap: N.imp.meta.taskIdMap })).tables.TASKACTV, 'with no code assigned the export has no TASKACTV table, like its source');
}

console.log('3 the footer Play / Pause holds a search in the worker');
{
  // the hold itself (runOptimize while searching tells the worker to pause) is exercised in test:pl5-worker; here: the footer goes through it
  const read = (p) => readFileSync(join(here, p), 'utf8'), app = read('../src/App.jsx'), at = app.indexOf('onPlayPause: () => {', app.indexOf('// footer'));
  const body = app.slice(at, app.indexOf('onStepOnce', at));
  ok(at > 0 && body.includes("if (phase === 'searching') this.runOptimize();"), 'the footer Play / Pause of a search is the header toggle (runOptimize)');
  const run = read('../src/state/schedule.js'), tg = run.indexOf('{ // toggle pause');
  ok(tg > 0 && run.slice(tg, tg + 120).includes('if (this._opt && this._opt.pause) this._opt.pause(this.state.anim.playing);'), 'which holds the worker');
}

console.log('pl6-fix: ' + n + ' checks passed');
