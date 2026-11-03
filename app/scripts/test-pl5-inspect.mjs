// PlanLab PRD wave 5, inspector (pl5-inspect): GNT-013, the eleven detail tabs in one strip of the U04 inspector and editable activity codes.
// The strip is rendered from the lazy inspector body against the app's own state code on a headless stand-in (scripts/agent-harness.mjs);
// the code edit goes through the real commit path (state/workspace.js wsCommit), the real undo, the projects store and the XER writers.
// Every file is built in the test; no fixture is read. Usage: npm run test:pl5-inspect
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadKit } from './agent-harness.mjs';
import * as D from '../src/workspace/logic/inspectorDetail.js';
import * as X from '../src/io/xer.js';
import { addUserFields } from '../src/io/xerUdf.js';
import { exportVersionXER } from '../src/io/xerExport.js';
import { xerUserData } from '../src/workspace/logic/importWizard.js';
import { saveField, setUserValue } from '../src/workspace/logic/userFields.js';
import { applyProps } from '../src/workspace/logic/activityProps.js';
import { createStore } from '../src/projects/store.js';
import wsStrings from '../src/i18n/ws/index.js';
import { rawPlugin } from './lib-esbuild-raw.mjs';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const NAMES = ['General', 'Status', 'Resources', 'Predecessors', 'Successors', 'Trace Logic', 'Notebooks', 'Codes', 'UDFs', 'Tags', 'Expectations'];

console.log('GNT-013 the strip: eleven tabs, keyboard order');
eq(D.DETAIL.length, 11, 'eleven detail tabs');
eq([D.nextDetail('general', 'ArrowRight'), D.nextDetail('general', 'ArrowLeft'), D.nextDetail('expect', 'ArrowRight'), D.nextDetail('codes', 'Home'), D.nextDetail('codes', 'End'), D.nextDetail('codes', 'Enter')],
  ['status', 'expect', 'general', 'general', 'expect', null], 'arrow keys move along the row and wrap, Home / End jump to the ends, any other key is left alone');
{
  let cur = 'general'; const seen = [cur];
  for (let i = 0; i < 10; i++) seen.push(cur = D.nextDetail(cur, 'ArrowRight'));
  eq(seen, D.DETAIL, 'ArrowRight from General reaches every tab in strip order');
}
eq(D.DETAIL.map(k => wsStrings.en['ws.insp.d_' + k]), NAMES, 'the tabs carry the eleven names of the requirement');
ok(D.DETAIL.every(k => wsStrings.id['ws.insp.d_' + k]), 'and an Indonesian name each');

// the headless app: the app's own state groups, the real commit path and the real one-step undo
const kit = await loadKit(), E = kit.E;
const here = dirname(fileURLToPath(import.meta.url)), tmp = mkdtempSync(join(here, '../node_modules/.sm-pl5i-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const src = (p) => JSON.stringify(join(here, p).replace(/\\/g, '/'));
writeFileSync(join(tmp, 'body.jsx'), `import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import W from ${src('../src/workspace/shell/InspectorBody.jsx')};
export { workspaceActions } from ${src('../src/state/workspace.js')};
export { whyActions } from ${src('../src/state/whyView.js')};
export { makeApi } from ${src('../src/workspace/api.js')};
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

console.log('GNT-013 the eleven tabs on the construction demo');
{
  const demo = E.buildConstruction(), cpm0 = E.solveCPM(demo);
  const A = demo.activities.find(a => (a.preds || []).length && Object.keys(a.req || {}).length && (a.codes || []).length && demo.activities.some(b => (b.preds || []).some(l => l.id === a.id)) && cpm0.S[a.id] > 0);
  ok(A, 'the demo has an activity with predecessors, successors, resources and a code');
  const app = headless(demo); app.state.selection = A.id;
  app.whyModel(A.id, 'start'); await new Promise(r => setTimeout(r, 50)); // the trace maths loads on first use
  const general = B.render(app);
  const tabs = [...general.matchAll(/<button[^>]*role="tab"[^>]*>([^<]*)<\/button>/g)];
  eq(tabs.map(m => m[1]), NAMES, 'one strip holds the eleven tabs under their names, in order');
  eq((general.match(/role="tablist"/g) || []).length, 1, 'in a single tab list');
  ok(/role="tablist"[^>]*aria-label="Activity details"/.test(general), 'the tab list is named for a screen reader');
  eq(tabs.map(m => /aria-selected="true"/.test(m[0])), NAMES.map((_, i) => i === 0), 'General is the selected tab of the Properties view');
  eq(tabs.map(m => (/tabindex="(-?\d)"/i.exec(m[0]) || [])[1]), NAMES.map((_, i) => (i === 0 ? '0' : '-1')), 'only the selected tab is in the Tab order (the arrow keys reach the others)');
  ok(/role="tabpanel" id="([^"]*)insp-dpanel" aria-labelledby="\1insp-d-general"/.test(general) && /id="([^"]*)insp-d-general"[^>]*aria-controls="\1insp-dpanel"/.test(general), 'the panel is tied to its tab');
  const pred = demo.activities.find(x => x.id === A.preds[0].id), succ = demo.activities.find(b => (b.preds || []).some(l => l.id === A.id)), rid = Object.keys(A.req)[0];
  const want = {
    general: (h) => h.includes('data-testid="insp-props"') && h.includes('value="' + A.name.replace(/&/g, '&amp;') + '"') && h.includes('data-testid="insp-tf"'),
    status: (h) => h.includes('data-testid="insp-status"') && h.includes('Not started') && h.includes('data-testid="insp-st-factStart"') && h.includes('data-testid="insp-st-remain"') && h.includes('0 %'),
    resources: (h) => h.includes('data-testid="insp-res"') && h.includes('data-testid="insp-req-' + rid + '"') && !h.includes('insp-props'),
    preds: (h) => h.includes('data-testid="insp-preds"') && h.includes('>' + pred.id + '<') && h.includes('data-testid="insp-lag-0"') && !h.includes('insp-props'),
    succs: (h) => h.includes('data-testid="insp-succs"') && h.includes('>' + succ.id + '<') && h.includes(succ.name.replace(/&/g, '&amp;')),
    trace: (h) => h.includes('data-testid="insp-why"') && h.includes('Read from the CPM plan on screen.'),
    notes: (h) => h.includes('data-testid="insp-notes"') && h.includes('data-testid="insp-note-input"'),
    codes: (h) => h.includes('data-testid="insp-codes"') && h.includes('data-testid="insp-code-"') && new RegExp('<option value="' + A.codes[1] + '" selected="">').test(h),
    udfs: (h) => h.includes('data-testid="insp-udfs"') && h.includes('No user fields are defined.'),
    tags: (h) => h.includes('data-testid="insp-tags-none"'),
    expect: (h) => h.includes('data-testid="insp-expect"') && h.includes('data-testid="insp-exp-start"'),
  };
  for (const k of D.DETAIL) {
    const h = B.render(app, k);
    ok(new RegExp('id="[^"]*insp-d-' + k + '"[^>]*aria-selected="true"').test(h) && h.includes('data-detail="' + k + '"') && want[k](h), NAMES[D.DETAIL.indexOf(k)] + ' shows its content for ' + A.id);
  }
  eq([['why', 'trace'], ['notes', 'notes'], ['tags', 'tags'], ['expect', 'expect']].map(([tab, d]) => B.render(app, undefined, tab).includes('data-detail="' + d + '"')), [true, true, true, true],
    'the panel tabs Why?, Notes, Tags and Expectations open the strip on their detail tab');
  ok(!B.render(app, undefined, 'agent').includes('role="tablist"') && B.render({ ...app, state: { ...app.state, selection: null } }).includes('data-testid="insp-empty"'), 'no strip on the agent thread or with nothing selected');

  // Status and UDFs are the F01 page logic: an actual start entered on the Status tab's model, a user field value on the UDFs tab
  const B0 = demo.activities.find(a => a.dur > 2 && cpm0.S[a.id] === 0), dated = { ...demo, dataDate: 2 }, ctx = { E, day0: Date.UTC(2024, 6, 15) };
  const started = applyProps(dated, B0.id, { factStart: '2024-07-15', factFin: '', remain: String(B0.dur) }, ctx);
  eq(started.errors, [], 'an actual start before the data date is accepted by the F01 model the Status tab edits through');
  const sApp = headless(started.project); sApp.state.selection = B0.id;
  const sh = B.render(sApp, 'status');
  ok(sh.includes('data-state="inProgress"') && sh.includes('In progress') && sh.includes('value="2024-07-15"') && !/disabled=""[^>]*data-testid="insp-st-remain"|data-testid="insp-st-remain"[^>]*disabled=""/.test(sh), 'Status of a started activity: In progress, its actual start, the remaining duration open for edit');
  ok(/data-testid="insp-st-remain"[^>]*disabled=""/.test(B.render(app, 'status')), 'the remaining duration of an activity not started is closed');
  const withUf = setUserValue(saveField(demo, { code: 'Zone', name: 'Zone', type: 'enum', options: [{ value: 'N', label: 'North' }, { value: 'S', label: 'South' }] }), A.id, 'Zone', 'S');
  const uApp = headless(withUf); uApp.state.selection = A.id;
  ok(/data-testid="insp-uf-Zone"/.test(B.render(uApp, 'udfs')) && B.render(uApp, 'udfs').includes('<option value="S" selected="">South</option>'), 'UDFs lists the user fields of the project with the value of the activity');
}

console.log('GNT-013 Codes: assign, change and clear a value of its code type');
// a P6 file with activity codes, built from the demo: Discipline (CIV, MEC, ELE) and Area (N); ELE is in the dictionary and on no activity
function codedXer(project) {
  const px = X.parseXER(X.projectToXER(project, E.solveCPM(project), { start: '2024-07-15' })), T = px.tables, pid = T.PROJECT.rows[0].proj_id, t = T.TASK.rows;
  const tbl = (name, fields, rows) => { T[name] = { fields, rows: rows.map(v => Object.fromEntries(fields.map((f, i) => [f, String(v[i])]))) }; };
  tbl('ACTVTYPE', ['actv_code_type_id', 'actv_short_len', 'seq_num', 'actv_code_type', 'proj_id', 'wbs_id', 'actv_code_type_scope'], [[11, 4, 1, 'Discipline', '', '', 'AS_Global'], [12, 4, 2, 'Area', pid, '', 'AS_Project']]);
  tbl('ACTVCODE', ['actv_code_id', 'parent_actv_code_id', 'actv_code_type_id', 'actv_code_name', 'short_name', 'seq_num'], [[21, '', 11, 'Civil works', 'CIV', 1], [22, '', 11, 'Mechanical', 'MEC', 2], [23, '', 12, 'North yard', 'N', 1], [24, '', 11, 'Electrical', 'ELE', 3]]);
  tbl('TASKACTV', ['task_id', 'actv_code_type_id', 'actv_code_id', 'proj_id'], [[t[0].task_id, 11, 21, pid], [t[0].task_id, 12, 23, pid], [t[1].task_id, 11, 22, pid]]);
  return { text: X.writeXER(px), ids: t.slice(0, 3).map(r => r.task_code) };
}
const codesOf = (text) => { const u = xerUserData(X.parseXER(text), X.xerToProject(text, {}).meta.taskIdMap); return u ? u.codes : {}; };
{
  const S = codedXer(E.buildConstruction()), imp = X.xerToProject(S.text, {}), ud = xerUserData(X.parseXER(S.text), imp.meta.taskIdMap), [a0, a1, a2] = S.ids;
  eq(ud.codeTypes.map(t => [t.name, t.values]), [['Discipline', ['CIV', 'MEC', 'ELE']], ['Area', ['N']]], 'the import keeps the values of every code type, the unassigned one too');
  const p0 = { ...imp.project, ext: { F16: ud } };
  const types = (p, id) => D.codeRows(p, id).filter(r => r.type);
  eq(types(p0, a0), [{ type: 'Discipline', value: 'CIV', options: ['CIV', 'ELE', 'MEC'] }, { type: 'Area', value: 'N', options: ['N'] }], 'one row per code type with the value of the activity and the values to pick from');
  eq(types(p0, a2).map(r => r.value), ['', ''], 'an activity without codes shows every type unassigned');
  eq(types({ ...p0, ext: { F16: { ...ud, codeTypes: [] } } }, a0).map(r => [r.type, r.options]), [['Discipline', ['CIV', 'MEC']], ['Area', ['N']]], 'a version saved before the dictionary was kept offers the values in use');
  eq([D.setCode(p0, a0, 'Discipline', 'XXX').error, D.setCode(p0, a0, 'Nope', 'CIV').error, D.setCode(p0, 'no-such', 'Discipline', 'CIV').error, D.setCode(p0, a0, 'Area', 'CIV').error], ['code', 'code', 'code', 'code'],
    'a value outside its code type, an unknown type and an unknown activity are refused');
  ok(D.setCode(p0, a0, 'Discipline', 'CIV').same, 'the same value again is no edit');

  const app = headless(p0), api = app.wsApi(), cpmBefore = JSON.stringify([app.baseline.S, app.baseline.F]);
  // change
  let r = D.commitCode(api, a0, 'Discipline', 'ELE');
  ok(r.ok && !r.same && app.project.ext.F16.codes[a0].Discipline === 'ELE' && p0.ext.F16.codes[a0].Discipline === 'CIV', 'change: the project on screen holds the new value, the project before the edit is untouched');
  eq([app.updates.at(-1).title, app.state.editRev, JSON.stringify([app.baseline.S, app.baseline.F]) === cpmBefore], [a0 + ' code Discipline CIV to ELE', 1, true], 'the edit is one commit: named in the updates feed, a new edit revision, the dates unchanged');
  app.undoOnce();
  ok(app.project === p0 && app.updates.at(-1).title.startsWith('Undo'), 'Undo puts the project before the edit back');
  // assign, clear
  D.commitCode(api, a0, 'Discipline', 'ELE'); D.commitCode(api, a2, 'Discipline', 'MEC'); r = D.commitCode(api, a1, 'Discipline', '');
  eq([r.ok, app.project.ext.F16.codes], [true, { [a0]: { Discipline: 'ELE', Area: 'N' }, [a2]: { Discipline: 'MEC' } }], 'assign on an activity without codes, clear the only code of another: its entry goes');
  eq(D.commitCode(api, a0, 'Discipline', 'XXX').error, 'code', 'a refused value commits nothing');
  eq(app.state.editRev, 5, 'four edits and one undo: five revisions, the refused value none');
  // a read-only role
  const viewer = headless(p0, 'viewer');
  eq([D.commitCode(viewer.wsApi(), a0, 'Discipline', 'ELE'), viewer.project === p0, viewer.state.editRev], [{ ok: false, error: 'role' }, true, 0], 'a read-only role cannot edit a code');
  viewer.state.selection = a0;
  const ro = B.render(viewer, 'codes'), rw = B.render(Object.assign(headless(p0), { state: { ...headless(p0).state, selection: a0 } }), 'codes');
  ok(/<select[^>]*disabled=""[^>]*data-testid="insp-code-Discipline"|<select[^>]*data-testid="insp-code-Discipline"[^>]*disabled=""/.test(ro) && !/disabled=""/.test(rw), 'and its Codes tab shows the values with the pickers disabled');
  ok(rw.includes('data-testid="insp-code-Discipline"') && rw.includes('data-testid="insp-code-Area"') && /<option value="CIV" selected="">CIV<\/option><option value="ELE">ELE<\/option><option value="MEC">MEC<\/option>/.test(rw), 'the Codes tab has one picker per code type, filled with the values of that type');

  // version save: the edited codes are part of the stored version
  const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
  const store = createStore({ E, storage: mem(), fetchText: async () => '' });
  const made = await store.createProject({ name: 'Coded', from_template: 'blank', project: app.project, cutoff_date: '2024-07-15' });
  const cid = ((made.cutoffs || [])[0] || made.cutoff || made).id, back = (await store.loadVersion(cid)).project;
  eq(back.ext.F16.codes, app.project.ext.F16.codes, 'a saved version holds the edited codes');

  // export: the saved version (no source file), and the open imported file (the source file's code tables carried)
  const want = app.project.ext.F16.codes;
  eq(codesOf((await exportVersionXER(E, store, cid)).text), want, 'Export to P6 of the saved version writes the edited codes (ACTVTYPE / ACTVCODE / TASKACTV)');
  const plain = X.projectToXER(app.project, E.solveCPM(app.project), { start: imp.meta.day0 });
  ok(X.parseXER(addUserFields(plain, app.project)).tables.ACTVCODE.rows.some(c => c.short_name === 'CIV'), 'with the code value no activity carries any more (CIV) still in the dictionary');
  const withSrc = X.projectToXER(app.project, E.solveCPM(app.project), { start: imp.meta.day0, source: S.text, taskIdMap: imp.meta.taskIdMap });
  eq(codesOf(withSrc), want, 'the export of the open file, which carries the source file\'s code tables, follows the edit too');
  const px = X.parseXER(withSrc);
  eq(px.tables.ACTVCODE.rows.map(c => [c.actv_code_id, c.actv_code_name, c.short_name]), [['21', 'Civil works', 'CIV'], ['22', 'Mechanical', 'MEC'], ['23', 'North yard', 'N'], ['24', 'Electrical', 'ELE']], 'with the source file\'s own code ids and descriptions');
  const same = X.projectToXER(p0, E.solveCPM(p0), { start: imp.meta.day0, source: S.text, taskIdMap: imp.meta.taskIdMap });
  eq(X.parseXER(same).tables.TASKACTV.rows.map(r => r.actv_code_id), ['21', '23', '22'], 'an unedited project exports the source assignments as they were');
}

console.log('GNT-013 the soft code of a built-in project');
{
  const demo = E.buildConstruction(), a = demo.activities.find(x => (x.codes || []).length), other = demo.activities.find(x => (x.codes || []).length && x.codes[1] !== a.codes[1]);
  const app = headless(demo), row = D.codeRows(demo, a.id)[0];
  eq([row.type, row.value, row.options.includes(other.codes[1])], ['', a.codes[1], true], 'the demo has no P6 code types: its Codes tab lists the activity code and the codes in use');
  ok(D.commitCode(app.wsApi(), a.id, '', other.codes[1]).ok, 'changed through the same commit');
  eq(app.project.activities.find(x => x.id === a.id).codes, other.codes, 'the activity takes the code pair of the picked value');
  D.commitCode(app.wsApi(), a.id, '', '');
  eq(app.project.activities.find(x => x.id === a.id).codes, [], 'and cleared');
  app.undoOnce();
  eq(app.project.activities.find(x => x.id === a.id).codes, other.codes, 'Undo brings the code back');
}

console.log('pl5-inspect: ' + n + ' checks passed');
