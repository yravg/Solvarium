// PlanLab wave 2 (pl2-shell): proofs for the workspace rows (WS, SHR, HCK-008: project page in window F05), schedule generation (GEN),
// import (IMP) and the schedule view (GNT). Node, no browser.
// Usage: node scripts/test-pl2-shell.mjs
import assert from 'node:assert/strict';
import { scheduleApi } from '../src/agent/scheduleApi.ts';
import { readFileSync } from 'node:fs';
import { compileFunction } from 'node:vm';
import ts from 'typescript';
import * as E from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.ts';
import { createAuditLog } from '../src/projects/auditLog.ts';
import * as V from '../src/workspace/logic/versions.ts';
import * as S from '../src/workspace/logic/schedulePage.ts';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const src = (p) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8');

console.log('WS-010 Editors and Last Update, WS-003 Schedules table, WS-006 Baseline column');
const store = createStore({ E, storage: mem(), fetchText: async () => '' });
const prj = await store.createProject({ project: E.buildConstruction(), code: 'BLD', name: 'Building' });
const c1 = prj.cutoffs[0];
const c2 = await store.saveVersion(c1.id, {});
const row = (await store.projects()).find(p => p.id === prj.id);
{
  const log = createAuditLog({ storage: mem(), clock: () => 1000 });
  log.append({ action: 'edit', user: 'ana@x', project: 'BLD', version: c2.label, text: 'Duration', at: 5000 });
  log.append({ action: 'accept', user: 'budi@x', project: 'BLD', version: c2.label, text: 'Agent', at: 9000 });
  log.append({ action: 'edit', user: 'ana@x', project: 'BLD', version: c2.label, text: 'Lag', at: 7000 });
  log.append({ action: 'export', user: 'cici@x', project: 'BLD', version: c2.label, at: 9900 });
  log.append({ action: 'edit', user: 'dedi@x', project: 'OTHER', version: c2.label, at: 9950 });
  const audit = log.list();
  eq(S.editorsOf(audit, 'BLD', c2.label), { editors: ['ana@x', 'budi@x'], last: 9000 }, 'WS-010: every editor once, the newest edit is Last Update; an export or another project is not an edit');
  eq(S.editorsOf(audit, 'BLD', c1.label), { editors: [], last: null }, 'a schedule nobody edited has no editor');

  const open = V.withBaseline((await store.loadVersion(c2.id)).project, { code: 'BLD', version: c1.ver });
  const scenarios = [{ id: 'a', name: 'Crash', parent: null, createdAt: 50, creator: 'user' }, { id: 'b', name: 'Crash + night shift', parent: 'a', createdAt: 60, creator: 'agent' }];
  S.saveTag(store, c2.id, 'Issued for review', { project: open, by: 'ana@x', at: 8000 });
  const rows = S.scheduleRows(row, { audit, projects: [row], baselines: { [c2.id]: V.baselineOf(open) }, openCid: c2.id, scenarios, tags: { [c2.id]: S.listTags(store, c2.id) } });
  eq(rows.map(r => [r.kind, r.depth, r.name]), [['schedule', 0, c1.label], ['schedule', 1, c2.label], ['tag', 2, 'Issued for review'], ['clone', 2, 'Crash'], ['clone', 3, 'Crash + night shift']],
    'WS-003: scenarios and tags as a tree under their schedule, a cloned version under its source');
  const r2 = rows[1];
  eq([r2.baseline, r2.editors, r2.last, r2.date, r2.isOpen], ['BLD · ' + c1.label, ['ana@x', 'budi@x'], 9000, c2.cutoff_date, true], 'WS-006 / WS-010: the row carries Baseline, Editors, Last Update and the data date');
  eq(c2.from, { id: c1.id, label: c1.label }, 'WS-003: a cloned version stores the id and name of its source at clone time');
  const treeRows = S.scheduleRows(row, { projects: [row], openCid: c2.id, scenarios, tags: {} });
  eq(treeRows.map(r => [r.kind, r.depth, r.name]), [['schedule', 0, c1.label], ['schedule', 1, c2.label], ['clone', 2, 'Crash'], ['clone', 3, 'Crash + night shift']], 'WS-003: a clone shows under its source from the stored id');
  const legacy = { ...row, cutoffs: row.cutoffs.map(({ from, ...c }) => c) };
  eq(S.scheduleRows(legacy, { openCid: c2.id }).map(r => [r.kind, r.depth, r.name]), [['schedule', 0, c2.label], ['schedule', 0, c1.label]], 'WS-003: versions saved before the field stay top-level, newest first');
  eq(S.scheduleRows({ ...row, cutoffs: [{ ...c2, from: { id: 9999, label: 'gone' } }] }, {}).map(r => r.depth), [0], 'a clone whose source is deleted stays top-level');
  eq(rows[0].baseline, '', 'a schedule without a baseline has an empty Baseline cell');
  eq(S.baselineName({ code: 'BLD', version: 9 }, [row], 'BLD'), 'BLD · 9 ?', 'a baseline that no longer exists is flagged');
  eq(V.baselineStatus(V.baselineOf(open), [row], 'BLD').cutoff.id, c1.id, 'WS-006: the reference resolves to the stored schedule (any version of any project can be the baseline)');
  eq(V.baselineOf(V.withBaseline(open, null)), null, 'clearing the baseline empties the cell');
}

console.log('WS-004 the Open caret');
{
  const ids = (m) => m.filter(i => !i.disabled).map(i => i.id);
  const other = { kind: 'schedule', isOpen: false }, opened = { kind: 'schedule', isOpen: true };
  eq(S.openMenu(other, { versions: 2 }).map(i => i.id), ['newtab', 'clone', 'baseline', 'rename', 'delete'], 'the caret offers open in new tab, clone, set baseline, rename, delete');
  eq(ids(S.openMenu(other, { versions: 2 })), ['newtab', 'clone', 'baseline', 'rename', 'delete'], 'all five work on another schedule');
  eq(S.openMenu(opened, { versions: 2 }).filter(i => i.disabled).map(i => [i.id, i.reason]), [['baseline', 'self'], ['delete', 'open']], 'the open schedule cannot be its own baseline or be deleted, and says why');
  eq(S.openMenu(other, { versions: 1 }).find(i => i.id === 'delete').reason, 'last', 'the only schedule cannot be deleted');
  eq(S.openMenu(other, { versions: 2, locked: true }).find(i => i.id === 'rename').reason, 'locked', 'a superseded schedule cannot be renamed');
  eq(ids(S.openMenu(other, { versions: 2, role: 'viewer' })), ['newtab'], 'a viewer can only open');
  eq(ids(S.openMenu({ kind: 'tag' }, {})), ['delete'], 'a tag can be deleted, nothing else from the caret');
  // the actions behind the items are the store's own: clone = saveVersion (WS-005), rename = patchCutoff, delete = deleteCutoff
  const c3 = await store.saveVersion(c2.id, {});
  eq((await store.patchCutoff(c3.id, { label: 'Recovery plan' })).label, 'Recovery plan', 'rename');
  ok(await store.deleteCutoff(c3.id) && !(await store.projects()).find(p => p.id === prj.id).cutoffs.some(c => c.id === c3.id), 'delete removes that schedule only');
}

console.log('WS-007 Save as tag');
{
  const live = (await store.loadVersion(c1.id)).project, d0 = live.activities[3].dur;
  const t = S.saveTag(store, c1.id, '  Contract programme ', { project: live, startDate: '2024-07-15', by: 'ana@x', at: 4000 });
  eq([t.name, t.by, t.at, t.activities, 'project' in t], ['Contract programme', 'ana@x', 4000, live.activities.length, false], 'the tag keeps its name, who and when');
  live.activities[3].dur = d0 + 9;
  const frozen = S.tagProject(store, E, c1.id, t.id);
  ok(frozen.project.activities[3].dur === d0 && frozen.startDate === '2024-07-15' && E.solveCPM(frozen.project).ok, 'the tag is frozen: a later edit does not reach it, and it still solves');
  eq(S.listTags(store, c1.id).map(x => x.name), ['Contract programme'], 'tags are listed under Saved tags of their schedule');
  for (const [name, why] of [['', 'empty'], ['contract PROGRAMME', 'duplicate'], ['x'.repeat(61), 'long']])
    assert.throws(() => S.saveTag(store, c1.id, name, { project: live }), e => e.problem === why, why), n++;
  eq(S.listTags(store, c1.id).length, 1, 'a refused name writes nothing');
  const c4 = await store.saveVersion(c1.id, {});
  eq(S.listTags(store, c4.id), [], 'a tag stays on its schedule: a clone starts without tags');
  store.deleteRecord(c1.id, S.TAG, t.id);
  eq(S.listTags(store, c1.id), [], 'a tag can be deleted');
}

console.log('WS-006 a tag as the baseline');
{
  const C = await import('../src/workspace/logic/compare.ts');
  const stored = (await store.loadVersion(c1.id)).project, d0 = stored.activities[3].dur;
  const edited = { ...stored, activities: stored.activities.map((a, i) => (i === 3 ? { ...a, dur: d0 + 6 } : a)) };
  const tag = S.saveTag(store, c1.id, 'Tender', { project: edited, startDate: '2024-07-15', by: 'ana@x', at: 4500 });
  const rows = await store.projects(), tagsOf = (cid) => S.listTags(store, cid);
  const open = V.withBaseline((await store.loadVersion(c2.id)).project, { code: 'BLD', version: c1.ver, tag: tag.id, tagName: tag.name });
  const ref = V.baselineOf(open);
  eq([ref.version, ref.tag, ref.tagName], [String(c1.ver), tag.id, 'Tender'], 'the baseline reference names the tag of a schedule');
  eq(S.baselineName(ref, rows, 'BLD'), 'BLD · ' + c1.label + ' · Tender', 'the Baseline column shows the schedule and the tag');
  ok(V.baselineStatus(ref, rows, 'BLD', tagsOf).ok, 'the tag reference resolves');
  const pick = C.pickCompared('baseline', { rows, active: null, baseline: ref });
  eq([pick.cid, pick.tag, pick.label], [c1.id, tag.id, 'BLD ' + c1.label + ' · Tender'], 'the comparison picks the tag, not the stored version');
  ok(S.tagProject(store, E, pick.cid, pick.tag).project.activities[3].dur === d0 + 6 && stored.activities[3].dur === d0, 'and compares against the frozen tag state, which differs from the stored version');
  eq('tag' in C.pickCompared('baseline', { rows, baseline: V.baselineOf(V.withBaseline(open, { code: 'BLD', version: c1.ver })) }), false, 'a version baseline is unchanged');
  store.deleteRecord(c1.id, S.TAG, tag.id);
  const gone = V.baselineStatus(ref, rows, 'BLD', tagsOf);
  ok(gone.missing && /Tender/.test(gone.reason), 'a deleted tag is reported as a missing baseline (' + gone.reason + ')');
  for (const file of ['F36Window.tsx', 'F46Window.tsx']) ok(/tagProject\(/.test(src('workspace/windows/' + file)), file + ' reads the tag when the baseline is one');
  ok(/f05-tag-setbl-/.test(src('workspace/windows/F05Window.tsx')), 'a saved tag has Set as baseline');
}

console.log('F05 window wiring (WS-003 / 004 / 006 / 007 / 010, HCK-008)');
{
  const w = src('workspace/windows/F05Window.tsx');
  for (const id of ['f05-schedules', 'f05-caret-', 'f05-tag-name', 'f05-tag-save', 'f05-tags', 'f05-checks']) ok(w.includes(id), 'the Versions tab has ' + id);
  ok(/scheduleRows\(/.test(w) && /openMenu\(/.test(w) && /saveTag\(/.test(w), 'the table, the caret and Save as tag come from logic/schedulePage.js');
  ok(/api\.open\('F85', \{ tab: 'all', run: true \}\)/.test(w), 'HCK-008: the Checks button of the project page opens the checks across all schedules and runs them');
  ok(/props\.run/.test(src('workspace/windows/F85Window.tsx')), 'F85 runs the checks when asked to');
}

console.log('SHR-001 Share button in the header');
{
  const h = src('views/Header.tsx');
  eq((h.match(/data-testid="share-toggle"/g) || []).length, 2, 'both header layouts have the Share button');
  ok(/onClick=\{v\.onShare\}/.test(h) && /onShare: \(\) => this\.wsOpen\('F65'\)/.test(src('App.tsx')), 'Share opens the sharing dialog (window F65)');
  ok(/id: 'F65'/.test(src('workspace/features/F65.ts')), 'F65 is a registered window');
  for (const l of ['en', 'id']) ok(new RegExp('"shell\\.share": "\\S').test(src('i18n/' + l + '.json')), 'the button has its ' + l + ' label');
}

console.log('GEN-003 proposal applied only on Accept, GEN-004 source dates, GEN-005 constraints and resource rules, GEN-007 source reference');
{
  const B = await import('../src/agent/scheduleBuilder.js');
  const today = '2026-01-05'; // a Monday
  const spec = (over = {}) => ({ name: 'Pump house', workdays: 7, activities: [
    { id: 'A', name: 'Start', dur: 0, preds: [] },
    { id: 'B', name: 'Excavate', dur: 5, preds: ['A'], resources: [{ name: 'Crew', qty: 1 }], start: '2026-01-05', finish: '2026-01-09', source: { doc: 'Programme.pdf', page: 4, table: '2' } },
    { id: 'C', name: 'Drainage', dur: 5, preds: ['A'], resources: [{ name: 'Crew', qty: 1 }], finish: '2026-01-09' },
    { id: 'D', name: 'Slab', dur: 3, preds: ['B', 'C'], constraint: { type: 'SNET', date: '2026-01-20' }, start: '2026-01-12' },
    { id: 'Z', name: 'Finish', dur: 0, preds: ['D'] },
  ], ...over });
  const gen = (s, tag) => B.generate({ schedule: scheduleApi({ E }), answers: { describe: tag, detail: 'resources' }, lang: 'en', chat: async () => ({ toolArgs: s }), modelId: tag, today });

  const free = await gen(spec(), 'free');
  eq(free.problems, [], 'the spec is clean');
  eq([free.dates.B, free.dates.C, free.dates.D], [{ start: '2026-01-05', finish: '2026-01-09' }, { start: '2026-01-05', finish: '2026-01-09' }, { start: '2026-01-20', finish: '2026-01-22' }],
    'GEN-005: a date constraint of the source is applied (Slab starts no earlier than 20 January, logic alone gives 10 January)');
  eq(free.project.activities.find(a => a.id === 'D').cstr, { type: 'SNET', day: 15 }, 'the constraint is on the engine activity');
  eq(free.finish, '2026-01-22', 'the planned finish follows the constraint');

  const cap = await gen(spec({ caps: { Crew: 1 } }), 'cap');
  ok(cap.dates.B.finish === '2026-01-09' && cap.dates.C.start === '2026-01-10' && cap.dates.C.finish === '2026-01-14', 'GEN-005: a resource limit is applied: one crew, so Drainage waits for Excavate');
  eq(cap.project.resources.map(r => [r.name, r.cap]), [['Crew', 1]], 'the limit is the capacity of the resource');
  eq((await gen(spec({ caps: { Crew: 0 } }), 'cap0')).problems.filter(p => p.kind === 'over_cap').map(p => p.id), ['B', 'C'], 'an activity that needs more than the limit is a named problem');
  const bad = spec(); bad.activities[3].constraint = { type: 'SOON', date: 'next week' };
  eq((await gen(bad, 'bad')).problems, [{ kind: 'bad_constraint', id: 'D' }], 'an unreadable constraint is a named problem, not a silent drop');
  for (const l of ['en', 'id']) for (const k of ['over_cap', 'bad_constraint']) ok(!B.problemText(l, { kind: k, id: 'D', pred: 'Crew' }).startsWith('builder.'), k + ' has its ' + l + ' message');

  eq(cap.diffs.map(d => [d.id, d.field, d.source, d.cpm, d.days]), [['D', 'start', '2026-01-12', '2026-01-20', 8], ['C', 'finish', '2026-01-09', '2026-01-14', 5]],
    'GEN-004: every date of the source that the calculated schedule does not meet, largest first; dates that match are not listed');
  ok(/^2 dates differ from the source:\n- D start: source 2026-01-12, CPM 2026-01-20 \(\+8 d\)\n- C finish/.test(cap.diffText), 'GEN-004: the reply lists the differences');
  eq((await gen(spec({ activities: spec().activities.map(({ start, finish, constraint, ...a }) => (a.id === 'B' ? { ...a, finish: '2026-01-09' } : a)) }), 'same')).diffText, 'CPM dates match the dates in the source.', 'matching dates say so');
  eq((await B.generate({ schedule: scheduleApi({ E }), answers: { describe: 'x' }, lang: 'en', today })).diffText, undefined, 'a source without dates adds nothing to the reply');

  const b = cap.project.activities.find(a => a.id === 'B');
  eq([b.srcRef, b.note], ['Programme.pdf, p. 4, table 2', 'Source: Programme.pdf, p. 4, table 2'], 'GEN-007: the generated activity carries document, page and table in a note');
  ok(!('srcRef' in cap.project.activities.find(a => a.id === 'C')), 'an activity without a reference gets none');
  ok(/"source"/.test(B.builderPrompt({}, 'en').system) && /"constraint"/.test(B.builderPrompt({}, 'en').system) && /"caps"/.test(B.builderPrompt({}, 'en').system), 'the model is asked for source dates, references, constraints and limits');

  // GEN-003: nothing is written until Accept; Accept is one store call; undo removes exactly it
  let writes = 0; const m = mem(), st = { ...m, setItem: (k, v) => { writes++; m.setItem(k, v); } };
  const s2 = createStore({ E, storage: st, fetchText: async () => '' });
  await s2.projects(); const w0 = writes, before = (await s2.projects()).map(p => p.id);
  const prop = await gen(spec({ caps: { Crew: 1 } }), 'accept');
  eq(B.changeCount(prop.project), 5 + 5 + 1, 'the proposal counts its changes: activities, links and resources');
  eq([writes, (await s2.projects()).map(p => p.id)], [w0, before], 'generating writes nothing: the schedule is a proposal');
  const acc = await B.openBuilt(s2, prop, 'new', { today });
  const after = await s2.projects();
  ok(writes > w0 && after.length === before.length + 1 && (await s2.loadVersion(acc.cutoffId)).project.activities.length === 5, 'Accept applies the whole proposal as one project');
  eq((await s2.loadVersion(acc.cutoffId)).project.activities.find(a => a.id === 'B').srcRef, 'Programme.pdf, p. 4, table 2', 'the source reference is stored with the schedule');
  await acc.undo();
  eq((await s2.projects()).map(p => p.id), before, 'undo removes exactly what Accept added');
  await assert.rejects(B.openBuilt(s2, await gen(bad, 'bad'), 'new', { today })); n++;
  const v = src('views/ScheduleBuilder.tsx');
  ok(/builder-edits/.test(v) && /changeCount\(/.test(v) && /builder-diffs/.test(v), 'the preview is headed "Edits — N changes" and shows the date differences');
  for (const l of ['en', 'id']) ok(/"builder\.edits": "[^"]*\{n\}/.test(src('i18n/' + l + '.json')) && /"builder\.open_new": "(Accept|Terima)/.test(src('i18n/' + l + '.json')), 'Edits heading and Accept buttons, ' + l);
}

console.log('IMP-006 "Rescheduling finished" toast after the import re-solve');
{
  const io = src('state/io.js'), fin = io.slice(io.indexOf('  finishImport('), io.indexOf('  buildImportSummary('));
  ok(fin.indexOf("this.initDataset('custom', false)") > 0 && fin.indexOf("this.initDataset('custom', false)") < fin.indexOf("this.toastUndo(tr('import.rescheduled'"), 'the toast follows the re-solve of the imported schedule');
  const source = ts.createSourceFile('io.js', io, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const actions = source.statements.filter(ts.isVariableStatement).flatMap(stmt => [...stmt.declarationList.declarations])
    .find(decl => decl.name.getText(source) === 'ioActions')?.initializer;
  const method = actions?.properties?.find(prop => ts.isMethodDeclaration(prop) && prop.name.getText(source) === 'importFile');
  assert.ok(method, 'find the production import action');
  const makeImport = compileFunction('return ({' + method.getText(source) + '}).importFile;', ['wsJobs', 'engineApi', 'trialExpired']);
  for (const failure of [null, 'read', 'wasm']) {
    const file = { name: 'schedule.ifc', size: 100 }, opts = { preview: true };
    const calls = [], jobs = new Set(), error = new Error(failure || 'unused');
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    const wsJobs = {
      start({ id, kind, label }) { eq([kind, label], ['import', file.name], 'start the import notice'); jobs.add(id); calls.push('start'); },
      done(id) { ok(jobs.delete(id), 'close the same notice'); calls.push('done'); },
    };
    const engineApi = { enabled: () => true, isIoLoaded: () => false, async load() {
      calls.push('wasm'); if (failure === 'wasm') throw error;
    } };
    const importFile = makeImport(wsJobs, engineApi, () => false);
    const run = importFile.call({ state: { tab: 'gantt' }, async importFileCore(input, options) {
      eq([input, options], [file, opts], 'pass the selected file and options');
      calls.push('read'); await pending; if (failure === 'read') throw error;
    } }, file, opts);
    const settled = failure ? assert.rejects(run, e => e === error) : run;
    if (failure !== 'wasm') {
      await new Promise(resolve => setImmediate(resolve));
      eq([...calls, jobs.size], ['start', 'wasm', 'read', 1], 'leave the notice open while the import is pending');
    }
    release();
    await settled;
    eq([...calls, jobs.size], failure === 'wasm' ? ['start', 'wasm', 'done', 0] : ['start', 'wasm', 'read', 'done', 0],
      'close the import notice on completion or rejection, including a failed WASM load');
  }
  const { tr } = await import('../src/i18n/index.js');
  eq(tr('import.rescheduled', { n: 12 }), 'Rescheduling finished · 12 activities', 'the toast says "Rescheduling finished"');
  ok(/"import.rescheduled": "Penjadwalan ulang selesai/.test(src('i18n/id.json')), 'and has its Indonesian twin');
}

console.log('GNT-018 the time-location chart follows and sets the selection');
{
  const w = src('workspace/windows/F72Window.tsx'), api = src('workspace/api.js');
  ok(/const picked(?:: any)? = \(l(?:: any)?\) => l\.kind === 'seg' && api\.selection\(\)\.includes\(l\.id\.slice\(4\)\);/.test(w) && w.includes('strokeWidth={picked(l) ? l.w + 3 : l.w} data-selected={picked(l) || undefined}'), 'the activity selected in the table is the marked line on the chart');
  eq(w.split('onClick={() => api.select([l.id.slice(4)])}').length - 1 + w.split('? () => api.select([l.id.slice(4)]) : undefined}').length - 1, 2, 'a click on a chart line (or its wider hit line) selects that activity');
  ok(w.includes('useAppRev(api)') && /key = \[[^\]]*st\.selection/.test(src('workspace/windows/c03ui.tsx')), 'the chart redraws when the selection changes');
  ok(src('workspace/logic/lob.ts').includes("id: 'seg-' + s.id"), 'a chart line carries the id of its activity');
  // the same selection the table and F84 use: one id, a list, or none
  const { makeApi } = await import('../src/workspace/api.js');
  const app = { state: { selection: null }, setState(p) { Object.assign(this.state, p); } }, a = makeApi(app);
  a.select(['B']); eq([app.state.selection, a.selection()], ['B', ['B']], 'selecting on the chart sets the app selection that the table reads');
  app.state.selection = ['A', 'C']; eq(a.selection(), ['A', 'C'], 'and the chart reads what the table selected');
}

console.log('IMP-001 tables the app does not read are carried through the export');
{
  const X = await import('../src/io/xer.js');
  const p0 = E.buildConstruction(), px = X.parseXER(X.projectToXER(p0, E.solveCPM(p0), { start: '2024-07-15' }));
  // a source file with its own task numbers and three tables SchedMate does not read
  const shift = (v) => String(+v + 5000);
  for (const r of px.tables.TASK.rows) r.task_id = shift(r.task_id);
  for (const r of px.tables.TASKPRED.rows) { r.task_id = shift(r.task_id); r.pred_task_id = shift(r.pred_task_id); }
  for (const r of px.tables.TASKRSRC.rows) r.task_id = shift(r.task_id);
  const pid = px.tables.PROJECT.rows[0].proj_id, t1 = px.tables.TASK.rows[0], t2 = px.tables.TASK.rows[1];
  px.tables.MEMOTYPE = { fields: ['memo_type_id', 'memo_type'], rows: [{ memo_type_id: '7', memo_type: 'Site note' }] };
  px.tables.TASKMEMO = { fields: ['memo_id', 'task_id', 'memo_type_id', 'proj_id', 'task_memo'], rows: [
    { memo_id: '1', task_id: t1.task_id, memo_type_id: '7', proj_id: pid, task_memo: 'Check the survey' },
    { memo_id: '2', task_id: t2.task_id, memo_type_id: '7', proj_id: pid, task_memo: 'Permit pending' },
    { memo_id: '3', task_id: '999999', memo_type_id: '7', proj_id: pid, task_memo: 'orphan' }] };
  px.tables.RSRCROLE = { fields: ['rsrc_id', 'role_id'], rows: [{ rsrc_id: '1', role_id: '2' }] };
  const source = X.writeXER(px), imp = X.xerToProject(source, {});
  const proj = { ...imp.project, activities: imp.project.activities.filter(a => a.id !== t2.task_code).map(a => ({ ...a, preds: a.preds.filter(q => q.id !== t2.task_code) })) };
  const out = X.parseXER(X.projectToXER(proj, E.solveCPM(proj), { start: imp.meta.day0, source, taskIdMap: imp.meta.taskIdMap }));
  eq(out.tables.MEMOTYPE.rows.map(r => [r.memo_type_id, r.memo_type]), [['7', 'Site note']], 'a table without activity ids is carried unchanged');
  const memo = out.tables.TASKMEMO.rows, kept = out.tables.TASK.rows.find(r => r.task_code === t1.task_code);
  eq(memo.map(r => [r.memo_id, r.task_id, r.proj_id, r.task_memo]), [['1', kept.task_id, out.tables.PROJECT.rows[0].proj_id, 'Check the survey']],
    'its rows point at the exported activity and project; the row of a removed activity and an orphan row are dropped');
  ok(kept.task_id !== t1.task_id, 'the export renumbers activities, so the carried row was re-pointed, not copied');
  ok(!out.tables.RSRCROLE, 'a table keyed on an id the export renumbers (resource, WBS, calendar) is left out, not written with wrong keys');
  const fresh = X.parseXER(X.projectToXER(proj, E.solveCPM(proj), { start: imp.meta.day0 }));
  eq(fresh.tables.TASKMEMO.rows.map(r => [r.task_id, r.task_memo]),
    [[fresh.tables.TASK.rows.find(r => r.task_code === t1.task_code).task_id, 'Site note Check the survey']],
    'fresh exports retain the surviving activity note from the project');
  ok(X.xerToProject(X.writeXER(out), {}).project.activities.length === proj.activities.length, 'the exported file reads back');
}

console.log('pl2-shell: ' + n + ' checks passed');
