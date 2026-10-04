// PlanLab wave 3 (pl3-io): import / export, REST and template rows. Every file is built in the test; no fixture is read.
// Usage: node scripts/test-pl3-io.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as X from '../src/io/xer.js';
import { addUserFields } from '../src/io/xerUdf.js';
import { xerUserData } from '../src/workspace/logic/importWizard.js';
import { synthProject } from './synth-fixtures.mjs';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const cl = (x) => JSON.parse(JSON.stringify(x));

// A source file the way P6 writes one: its own id ranges (so a copied id would point at nothing), activity codes (one global type, one of
// this project, one of another project), UDFs on activities / WBS / resources / the project, and tables SchedMate never reads.
function sourceXer(project) {
  const px = X.parseXER(X.projectToXER(project, E.solveCPM(project), { start: '2024-07-15' })), T = px.tables;
  const bump = (tables, f, by) => { for (const t of tables) for (const r of T[t].rows) if (r[f] !== '' && r[f] != null) r[f] = String(+r[f] + by); };
  bump(['TASK', 'TASKPRED', 'TASKRSRC'], 'task_id', 5000); bump(['TASKPRED'], 'pred_task_id', 5000);
  bump(['RSRC', 'RSRCRATE', 'TASKRSRC'], 'rsrc_id', 700);
  bump(['PROJWBS', 'TASK'], 'wbs_id', 800); bump(['PROJWBS'], 'parent_wbs_id', 800);
  bump(['CALENDAR', 'PROJECT', 'RSRC', 'TASK'], 'clndr_id', 90);
  bump(['TASKRSRC'], 'taskrsrc_id', 40);
  const pid = T.PROJECT.rows[0].proj_id, tasks = T.TASK.rows, wbs = T.PROJWBS.rows.find(w => w.proj_node_flag !== 'Y'), rs = T.RSRC.rows[0], tr = T.TASKRSRC.rows.find(r => r.task_id !== tasks[1].task_id);
  const tbl = (name, fields, rows) => { T[name] = { fields, rows: rows.map(v => Object.fromEntries(fields.map((f, i) => [f, String(v[i])]))) }; };
  tbl('ACTVTYPE', ['actv_code_type_id', 'actv_short_len', 'seq_num', 'actv_code_type', 'proj_id', 'wbs_id', 'actv_code_type_scope'],
    [[11, 4, 1, 'Discipline', '', '', 'AS_Global'], [12, 4, 2, 'Area', pid, '', 'AS_Project'], [13, 4, 3, 'Other job', 777, '', 'AS_Project']]);
  tbl('ACTVCODE', ['actv_code_id', 'parent_actv_code_id', 'actv_code_type_id', 'actv_code_name', 'short_name', 'seq_num'],
    [[21, '', 11, 'Civil works', 'CIV', 1], [22, '', 11, 'Mechanical', 'MEC', 2], [23, '', 12, 'North yard', 'N', 1], [24, '', 13, 'Elsewhere', 'X', 1]]);
  tbl('TASKACTV', ['task_id', 'actv_code_type_id', 'actv_code_id', 'proj_id'],
    [[tasks[0].task_id, 11, 21, pid], [tasks[0].task_id, 12, 23, pid], [tasks[1].task_id, 11, 22, pid], [tasks[2].task_id, 11, 21, pid]]);
  tbl('UDFTYPE', ['udf_type_id', 'table_name', 'udf_type_name', 'udf_type_label', 'logical_data_type'],
    [[31, 'TASK', 'user_text_1', 'Zone', 'FT_TEXT'], [32, 'TASK', 'user_number_1', 'Chainage', 'FT_FLOAT'], [33, 'PROJWBS', 'user_text_2', 'Package', 'FT_TEXT'], [34, 'RSRC', 'user_text_3', 'Vendor', 'FT_TEXT'], [35, 'PROJECT', 'user_text_4', 'Sponsor', 'FT_TEXT'], [36, 'TASKRSRC', 'user_text_5', 'Shift', 'FT_TEXT']]);
  tbl('UDFVALUE', ['udf_type_id', 'fk_id', 'proj_id', 'udf_date', 'udf_number', 'udf_text'],
    [[31, tasks[0].task_id, pid, '', '', 'North'], [32, tasks[0].task_id, pid, '', '120.5', ''], [31, tasks[1].task_id, pid, '', '', 'South'],
      [33, wbs.wbs_id, pid, '', '', 'PKG-1'], [34, rs.rsrc_id, '', '', '', 'Acme'], [35, pid, pid, '', '', 'Owner'], [36, tr.taskrsrc_id, pid, '', '', 'Night']]);
  tbl('ROLES', ['role_id', 'role_name'], [[2, 'Foreman']]);
  tbl('RSRCROLE', ['rsrc_id', 'role_id'], [[rs.rsrc_id, 2], [999, 2]]);
  tbl('WBSNOTE', ['note_id', 'wbs_id', 'proj_id', 'note'], [[1, wbs.wbs_id, pid, 'Handover package'], [2, 424242, pid, 'no such node']]);
  tbl('CALNOTE', ['note_id', 'clndr_id', 'note'], [[1, T.CALENDAR.rows[0].clndr_id, 'Site calendar']]);
  tbl('TRSRCFIN', ['fin_dates_id', 'taskrsrc_id', 'task_id', 'proj_id', 'act_qty'], [[1, tr.taskrsrc_id, tr.task_id, pid, 8]]);
  tbl('DOCREF', ['doc_id', 'fk_id'], [[1, tasks[0].task_id]]);
  return { text: X.writeXER(px), px, names: { wbs: wbs.wbs_short_name, rsrc: rs.rsrc_short_name, cal: T.CALENDAR.rows[0].clndr_name, t: tasks.slice(0, 3).map(t => t.task_code), trTask: tasks.find(t => t.task_id === tr.task_id).task_code, trRsrc: T.RSRC.rows.find(r => r.rsrc_id === tr.rsrc_id).rsrc_short_name } };
}
const rowsOf = (px, t) => (px.tables[t] ? px.tables[t].rows : []);
const user = (text) => { const u = xerUserData(X.parseXER(text), X.xerToProject(text, {}).meta.taskIdMap); return u && { codes: u.codes, values: u.values }; };

console.log('IMP-001 source tables keyed on a resource, WBS, calendar, UDF or assignment id are carried through the export');
{
  const S = sourceXer(E.buildConstruction()), imp = X.xerToProject(S.text, {}), gone = S.names.t[1];
  const proj = { ...imp.project, activities: imp.project.activities.filter(a => a.id !== gone).map(a => ({ ...a, preds: a.preds.filter(q => q.id !== gone) })) };
  const text = X.projectToXER(proj, E.solveCPM(proj), { start: imp.meta.day0, source: S.text, taskIdMap: imp.meta.taskIdMap }), out = X.parseXER(text);
  const by = (t, k, f) => Object.fromEntries(rowsOf(out, t).map(r => [r[k], r[f]]));
  const taskCode = by('TASK', 'task_id', 'task_code'), rsName = by('RSRC', 'rsrc_id', 'rsrc_short_name'), wbsName = by('PROJWBS', 'wbs_id', 'wbs_short_name'), calName = by('CALENDAR', 'clndr_id', 'clndr_name'), outPid = out.tables.PROJECT.rows[0].proj_id;
  ok(!rowsOf(S.px, 'TASK').some(t => taskCode[t.task_id] === t.task_code), 'the export renumbers every activity, so a copied id would point at the wrong row');
  eq(rowsOf(out, 'RSRCROLE').map(r => [rsName[r.rsrc_id], r.role_id]), [[S.names.rsrc, '2']], 'a table keyed on a resource points at the exported resource; a row of an unknown resource is dropped');
  eq(rowsOf(out, 'WBSNOTE').map(r => [wbsName[r.wbs_id], r.proj_id, r.note]), [[S.names.wbs, outPid, 'Handover package']], 'a table keyed on a WBS node points at the exported node; a row of an unknown node is dropped');
  eq(rowsOf(out, 'CALNOTE').map(r => [calName[r.clndr_id], r.note]), [[S.names.cal, 'Site calendar']], 'a table keyed on a calendar points at the exported calendar');
  const trOut = Object.fromEntries(rowsOf(out, 'TASKRSRC').map(r => [r.taskrsrc_id, taskCode[r.task_id] + '|' + rsName[r.rsrc_id]]));
  eq(rowsOf(out, 'TRSRCFIN').map(r => [trOut[r.taskrsrc_id], taskCode[r.task_id], r.act_qty]), [[S.names.trTask + '|' + S.names.trRsrc, S.names.trTask, '8']], 'a table keyed on a resource assignment points at the exported assignment');
  eq(rowsOf(out, 'ACTVTYPE').map(r => [r.actv_code_type, r.proj_id]), [['Discipline', ''], ['Area', outPid]], 'activity code types: the global one and the one of this project; the type of another project is dropped');
  eq(rowsOf(out, 'ACTVCODE').map(r => r.short_name), ['CIV', 'MEC', 'N'], 'and so are the code values of the dropped type');
  eq(rowsOf(out, 'TASKACTV').map(r => [taskCode[r.task_id], r.actv_code_id]), [[S.names.t[0], '21'], [S.names.t[0], '23'], [S.names.t[2], '21']], 'code assignments follow their activity; those of the removed activity are dropped');
  const udf = rowsOf(out, 'UDFVALUE').map(r => [r.udf_type_id, r.udf_type_id === '33' ? wbsName[r.fk_id] : r.udf_type_id === '34' ? rsName[r.fk_id] : r.udf_type_id === '35' ? (r.fk_id === outPid ? 'project' : '?') : r.udf_type_id === '36' ? trOut[r.fk_id] : taskCode[r.fk_id], r.udf_text || r.udf_number]);
  eq(udf, [['31', S.names.t[0], 'North'], ['32', S.names.t[0], '120.5'], ['33', S.names.wbs, 'PKG-1'], ['34', S.names.rsrc, 'Acme'], ['35', 'project', 'Owner'], ['36', S.names.trTask + '|' + S.names.trRsrc, 'Night']],
    'UDF values point at the exported activity, WBS node, resource, project or assignment, by the table of their type');
  ok(!out.tables.DOCREF, 'a table with a key of unknown meaning (fk_id outside UDFVALUE) is still left out, not written with wrong keys');
  eq(rowsOf(out, 'ROLES').map(r => r.role_name), ['Foreman'], 'a table without such keys is carried unchanged');
  const want = user(S.text); delete want.codes[gone]; delete want.values[gone];
  eq(user(text), want, 'read back, every remaining activity has the codes and UDF values of the source file');
}

console.log('IMP-003 / NFR-013 round trip gate: activity codes and UDFs');
for (const [label, p] of [['construction', E.buildConstruction()], ['synthetic 60', synthProject(11, 60)]]) {
  const S = sourceXer(p), rt = X.roundTrip(S.text), c1 = E.solveCPM(rt.first.project), c2 = E.solveCPM(rt.second.project), u1 = user(S.text), u2 = user(rt.xer);
  ok(rt.ok, label + ': activities, durations, links, lags and WBS identical after import, export, import');
  eq([c2.S, c2.F, c2.makespan], [c1.S, c1.F, c1.makespan], label + ': identical CPM dates');
  ok(Object.keys(u1.codes).length === 3 && Object.keys(u1.values).length === 2, label + ': the source carries codes on 3 activities and UDFs on 2');
  eq(u2.codes, u1.codes, label + ': identical activity codes (type and value per activity)');
  eq(u2.values, u1.values, label + ': identical UDF values');
}
{
  // a saved version exported without its source file: the codes and UDFs the import kept on the project (ext.F16) are written
  const S = sourceXer(E.buildConstruction()), imp = X.xerToProject(S.text, {}), u = xerUserData(S.px, imp.meta.taskIdMap);
  const proj = { ...imp.project, ext: { F16: cl(u) } };
  proj.activities = proj.activities.map(a => (a.id === S.names.t[2] ? { ...a, uf: { Zone: 'East' } } : a));
  const plain = X.projectToXER(proj, E.solveCPM(proj), { start: imp.meta.day0 }), text = addUserFields(plain, proj), back = user(text);
  ok(!X.parseXER(plain).tables.ACTVTYPE, 'the engine export alone has no code tables');
  eq(back.codes, u.codes, 'no source file: the codes kept on the project are written as ACTVTYPE / ACTVCODE / TASKACTV and read back identical');
  eq(back.values, { ...u.values, [S.names.t[2]]: { Zone: 'East' } }, 'and the UDF values too, with a value edited in SchedMate (a.uf) on top');
  eq(addUserFields(S.text, proj), S.text, 'a file that already carries the tables (export with the source) is left as it is');
}

console.log('GEN-006 template picker: a corporate template filled from project parameters');
{
  const T = await import('../src/workspace/logic/templateLib.js');
  const { openBuilt, trIn } = await import('../src/agent/scheduleBuilder.js');
  const { createStore } = await import('../src/projects/store.js');
  const { readFileSync } = await import('node:fs');
  const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
  const at = [{ start: '2026-03-02' }, '2026-01-01'];
  ok(T.TEMPLATES.length >= 2 && T.TEMPLATES.every(t => T.readTemplate(JSON.stringify(t)).template), 'the built-in templates pass the same check as a template file');
  for (const t of T.TEMPLATES) {
    const r = T.buildTemplate(E, t, {}, ...at);
    eq(r.problems, [], t.name + ' builds with its default parameters without a problem');
    ok(r.project.activities.length > 5 && r.finish > '2026-03-02' && r.source === 'template', t.name + ' has activities and a finish date');
  }
  const tower = T.TEMPLATES[0];
  const a = T.buildTemplate(E, tower, { floors: 3 }, ...at), b = T.buildTemplate(E, tower, { floors: 9 }, ...at);
  ok(b.project.activities.length > a.project.activities.length && b.finish > a.finish, 'more floors: more activities and a later finish');
  ok(/9/.test(b.project.name) && b.project.activities.some(x => / 9$/.test(x.name)), 'the parameter is in the project name and the repeated activity names');
  ok(b.project.resources.length > 0 && b.project.activities.some(x => Object.keys(x.req).length), 'the resource demand of the template is on the activities');
  // link type and lag of the template reach the project
  const own = { name: 'Lagged', params: [{ key: 'n', label: 'Count', type: 'number', default: 2, min: 1, max: 5 }],
    activities: [{ id: 'A', name: 'Start', dur: 2 }, { id: 'B', name: 'Pour', dur: '=n*3', preds: [{ id: 'A', type: 'SS', lag: 1 }] }, { id: 'C', name: 'Cure', dur: 1, preds: [{ id: 'B', type: 'FS', lag: 2 }] }] };
  const o = T.buildTemplate(E, own, { n: 4 }, ...at);
  eq(o.project.activities.map(x => [x.dur, x.preds]), [[2, []], [12, [{ id: 'A', type: 'SS', lag: 1 }]], [1, [{ id: 'B', type: 'FS', lag: 2 }]]], 'formula duration, link type and lag reach the project');
  eq(E.solveCPM(o.project).makespanWd, 1 + 12 + 2 + 1, 'and the engine solves it: 1 (SS lag) + 12 + 2 (lag) + 1');
  // a parameter outside its range and a broken formula block Accept, in words
  const bad = T.buildTemplate(E, own, { n: 99 }, ...at);
  ok(bad.problems.some(p => p.kind === 'max' && p.id === 'Count'), 'a parameter above its maximum is a named problem');
  ok(T.buildTemplate(E, { ...own, activities: [{ id: 'A', name: 'a', dur: '=zzz(' }] }, {}, ...at).problems.some(p => p.kind === 'formula'), 'a formula that cannot be read is a named problem');
  for (const k of ['param', 'min', 'max', 'formula']) for (const l of ['en', 'id']) ok(!trIn(l, 'builder.p_' + k, { id: 'x' }).startsWith('builder.'), 'problem text ' + k + ' (' + l + ')');
  // a template file is checked before it is used
  const A1 = '{"id":"A","name":"a","dur":1}';
  for (const [text, why] of [['{', 'not JSON'], ['[]', 'not an object'], ['{"name":"x","activities":[]}', 'no activities'],
    ['{"name":"x","activities":[{"id":"A","name":"a","dur":"2"}]}', 'a duration that is neither a number nor a formula'],
    ['{"name":"x","activities":[' + A1 + ',' + A1 + ']}', 'an ID used twice'],
    ['{"name":"x","params":[{"key":"a b","type":"number"}],"activities":[' + A1 + ']}', 'a parameter key with a space'],
    ['{"name":"x","activities":[{"id":"A","name":"a","dur":1,"repeat":"floors"}]}', 'repeat on a parameter that does not exist'],
    ['{"name":"x","activities":[{"id":"A","name":"a","dur":1,"preds":[{"id":"A","type":"XX"}]}]}', 'an unknown link type']]) {
    const r = T.readTemplate(text); ok(!r.template && typeof r.error === 'string' && r.error.length > 5, 'a template file is refused with a reason: ' + why);
  }
  ok(T.readTemplate(JSON.stringify({ ...own, activities: Array.from({ length: 2001 }, (_, i) => ({ id: 'A' + i, name: 'a', dur: 1 })) })).error, 'a template above 2000 activities is refused');
  eq(T.readTemplate(JSON.stringify(own)).template.activities.length, 3, 'a valid template file is read');
  // the planner's own templates stay in the browser, after the built-in ones
  const st = mem(); T.saveTemplate(st, T.readTemplate(JSON.stringify(own)).template); T.saveTemplate(st, T.readTemplate(JSON.stringify(own)).template);
  eq(T.listTemplates(st).map(t => t.name), [...T.TEMPLATES.map(t => t.name), 'Lagged'], 'a loaded template is kept once, after the built-in ones');
  st.setItem(T.KEY, '{broken'); eq(T.listTemplates(st).length, T.TEMPLATES.length, 'a damaged store falls back to the built-in templates');
  // Accept: the result opens as a project like any built schedule
  const store = createStore({ E, storage: mem(), fetchText: async () => '' });
  const opened = await openBuilt(store, b, 'new', { today: '2026-01-01' });
  ok((await store.projects()).some(p => p.id === opened.projectId && p.name === b.project.name), 'Accept opens the template result as a new project');
  let refused = false; try { await openBuilt(store, bad, 'new', { today: '2026-01-01' }); } catch { refused = true; } ok(refused, 'a result with problems cannot be opened');
  // the screen: the builder offers the picker and loads it on demand
  const sb = readFileSync(new URL('../src/views/ScheduleBuilder.jsx', import.meta.url), 'utf8'), tp = readFileSync(new URL('../src/views/TemplatePicker.jsx', import.meta.url), 'utf8');
  ok(/lazy\(\(\) => import\('\.\/TemplatePicker\.jsx'\)\)/.test(sb) && sb.includes('data-testid="builder-template"'), 'the builder has a "From a template" button and loads the picker on demand');
  ok(['tpl-select', 'tpl-file', 'tpl-build'].every(k => tp.includes(k)) && tp.includes('buildTemplate') && tp.includes('aria-label'), 'the picker has the template list, the file input, labelled parameter inputs and Build');
}
console.log('pl3-io: ' + n + ' checks passed');
