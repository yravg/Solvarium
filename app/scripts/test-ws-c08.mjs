// Cluster c08 (versions, progress, control): F05 F31 F34 F36 F46 F54 F62 F67. Pure logic + the app mixins on a fake app over the real engine.
// Usage: node scripts/test-ws-c08.mjs   (the Playwright smoke is scripts/test-ws-c08-ui.mjs)
import assert from 'node:assert/strict';
import '../src/i18n/ws/register.ts';
import * as E from '../src/engine/engine.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const store = {}; globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

// ============================================================ F31 undo list and logbook
console.log('F31 undo list and logbook');
{
  const H = await import('../src/workspace/logic/undoHistory.ts');
  const h = H.createHistory(3);
  let live = 'S0'; const cap = () => live;
  const edit = (label, from) => { H.push(h, { label, snap: from }); };
  edit('a', 'S0'); edit('b', 'S1'); live = 'S2';
  ok(H.canUndo(h) && !H.canRedo(h) && h.cursor === 2, 'two steps applied');
  eq(H.moveTo(h, 1, cap), 'S1', 'undo returns the state before step b'); ok(h.tail === 'S2', 'live state kept for redo');
  eq(H.moveTo(h, 2, cap), 'S2', 'redo returns the live state'); ok(h.tail === null, 'tail cleared back on live');
  eq(H.moveTo(h, 0, cap), 'S0', 'jump to before the first step'); eq(H.moveTo(h, 1, cap), 'S1', 'redo one step = state after step a');
  edit('c', 'S1'); ok(h.steps.length === 2 && !H.canRedo(h), 'a new edit after an undo drops the redo steps');
  edit('d', 'S2'); edit('e', 'S3'); ok(h.steps.length === 3 && h.steps[0].label === 'c', 'depth cap drops the oldest step');
  eq(H.rows(h).map(r => r.label), ['e', 'd', 'c'], 'rows newest first');
  eq(H.restoreRows({ display: 'cpm', finish: 93, overloaded: null, logic: 'aa' }, { display: 'airl', finish: 93, overloaded: 4, logic: 'aa' }).map(r => r.key + ':' + r.same).join(), 'display:false,finish:true,overloaded:false,logic:true', 'restore check: display, finish, overloaded days, logic hash against the live state');
  { const g = H.createHistory(50); for (let i = 1; i <= 30; i++) H.push(g, { label: 'step ' + i, snap: 'S' + i }); let lv = 'LIVE';
    const m = H.menuRows(g, 20);
    eq([m.length, m[0].label, m[19].label, m[0].steps, m[19].steps, m[0].target, m[19].target], [20, 'step 30', 'step 11', 1, 20, 29, 10], 'toolbar menu: the last 20 steps, newest first; clicking one undoes back through it');
    H.moveTo(g, 28, () => lv); const m2 = H.menuRows(g, 20);
    eq([m2[0].applied, m2[0].label, m2[0].steps, m2[0].target, m2[2].applied, m2[2].steps, m2[2].target], [false, 'step 30', 2, 30, true, 1, 27], 'steps that were undone are listed too: clicking one redoes up to it');
    eq(H.menuRows(H.createHistory(5), 20), [], 'an empty history gives an empty menu'); }
  ok(H.moveTo(h, h.cursor, cap) === null && H.moveTo(h, 9, cap) === null, 'no-op and out-of-range moves return null');
}
{
  const { changesBetween } = await import('../src/workspace/logic/undoHistory.ts');
  const p0 = E.buildConstruction(), a4 = p0.activities.find(a => a.id === 'A4');
  const p1 = { ...p0, activities: p0.activities.map(a => (a.id === 'A4' ? { ...a, dur: a.dur + 2, name: 'Bulk excavation' } : a)) };
  eq(changesBetween(p0, p1).map(c => [c.obj, c.field, c.before, c.after]), [['A4', 'name', a4.name, 'Bulk excavation'], ['A4', 'duration', String(a4.dur), String(a4.dur + 2)]], 'logbook: object, field, before, after');
  eq(changesBetween(p0, p0), [], 'no change, no rows');
  const p2 = { ...p0, activities: p0.activities.filter(a => a.id !== 'A5') };
  ok(changesBetween(p0, p2).some(c => c.obj === 'A5' && c.after === '(removed)'), 'removed activity is logged');
}

{
  const { mixin } = await import('../src/state/mixin.ts');
  const { workspaceActions } = await import('../src/state/workspace.ts');
  const { historyActions } = await import('../src/state/history.ts');
  const { scheduleActions } = await import('../src/state/schedule.ts');
  const { createAuditLog } = await import('../src/projects/auditLog.ts');
  const p0 = E.buildConstruction();
  const A = { E, project: p0, baseline: E.solveCPM(p0), leveled: null, levelEvents: null, order: E.makeOrder(p0, 'LST'), orderRule: 'LST', conv: [], log: [], _dragCache: {}, _critCache: null, changeBaseline: null,
    _custom: { proj: { id: 1, cutoffId: 1, code: 'RIV', label: 'Update 1' } },
    state: { anim: {}, dragLab: {}, editRev: 0, convRev: 0, display: 'cpm', ready: true }, feed: [],
    setState(fn) { Object.assign(this.state, typeof fn === 'function' ? fn(this.state) : fn); },
    span: r => r.makespanWd, curSchedule() { return this.leveled && this.leveled.ok ? this.leveled : this.baseline; }, unit: () => 'wd', toastUndo() {}, spiderRunOf: () => null, spiderSyncEdit: p => p,
    stopLoop() {}, parityStale() {}, spiderOn: () => false, pushUpdate(k, t, d) { this.feed.push([k, t, d]); } };
  mixin(A, scheduleActions, workspaceActions, historyActions);
  const dur = (p, id, d) => ({ ...p, activities: p.activities.map(a => (a.id === id ? { ...a, dur: d } : a)) });
  const d4 = p0.activities.find(a => a.id === 'A4').dur;
  ok(!A._undo && !A.histInfo().canUndo, 'fresh app: nothing to undo');
  ok(A.wsCommit(dur(A.project, 'A4', d4 + 2), 'Duration A4').ok && A._undo.label === 'Duration A4', 'commit pushes a labelled step and keeps _undo (the undo button)');
  const projAfter1 = A.project;
  const lev = { ok: true, makespanWd: 99, makespan: 99 }; A.snapUndo('Level - AIRL'); A.leveled = lev; // a calculation step
  A.wsCommit(dur(A.project, 'A5', 9), 'Duration A5'); // an edit drops the plan: leveled -> null
  ok(A.leveled === null && A.histInfo().count === 3, 'three steps: edit, calculation, edit');
  eq(A.histRows().map(r => r.label), ['Duration A5', 'Level - AIRL', 'Duration A4'], 'undo list newest first');
  A.undo(); ok(A.leveled === lev && A.project.activities.find(a => a.id === 'A5').dur !== 9, 'undo restores the levelled plan exactly');
  A.undo(); ok(A.leveled === null && A.project === projAfter1, 'second undo: back to the state before the calculation (plan and project as they were)');
  ok(A._undo.label === 'Duration A4' && A.histInfo().canRedo, 'undo button points at the next older step, redo is available');
  A.redo(); ok(A.leveled === lev, 'redo re-applies the calculation with its plan');
  A.redo(); ok(A.project.activities.find(a => a.id === 'A5').dur === 9 && !A.histInfo().canRedo, 'redo to the live state');
  A.undoTo(0); ok(A.project === p0 && A.histInfo().cursor === 0 && !A._undo, 'jump to the oldest row restores the first state and empties the undo button');
  A.redo(); A.redo(); A.redo(); ok(A.project.activities.find(a => a.id === 'A5').dur === 9, 'redo x3 returns to the last state');
  A.undo(); A.wsCommit(dur(A.project, 'A6', 4), 'Duration A6');
  ok(!A.histInfo().canRedo && A.histInfo().count === 3 && A.histRows()[0].label === 'Duration A6', 'a new edit after undo drops the redo branch');
  A.wsSetExt('F31', { depth: 50 }, 'Logbook depth'); ok(A.histDepth() === 50, 'depth read from the project record');
  const log = A.histLogbook();
  ok(log.length > 0 && log.every(r => r.user && r.at && r.field !== undefined), 'logbook rows carry user, time, object and field');
  ok(log.some(r => r.obj === 'A4' && r.field === 'duration' && r.before === String(d4) && r.after === String(d4 + 2)), 'logbook: Duration A4 8 -> 10 style row');
  ok(A.histLogbook(2).length === 2, 'depth N limits the rows');
  ok(createAuditLog().list('RIV').some(r => r.action === 'undo') && createAuditLog().list('RIV').some(r => r.action === 'edit'), 'edits and undos land in the append-only audit log');
  A._undo = { label: 'AI build', run: async () => {} }; ok(A.histInfo().count === 1 && A.histRows()[0].label === 'AI build', 'a foreign one-step undo (AI builder) joins the timeline');
  A._undo = null; A.histSync(); ok(A.histInfo().count === 0, 'cleared elsewhere: the timeline restarts');
  A.wsCommit(dur(A.project, 'A7', 5), 'Duration A7'); A.wsCommit(dur(A.project, 'A8', 5), 'Duration A8');
  A.histReset(); ok(A.histInfo().count === 0 && A.histInfo().unsaved === 0 && A.histInfo().cleared.steps === 2, 'a new project / version clears the timeline and keeps the notice for the unsaved-changes prompt');
}

// ============================================================ F05 storage, Save as and the version manager
console.log('F05 storage, Save as and version manager');
{
  const V = await import('../src/workspace/logic/versions.js');
  const { createStore, serializeProject } = await import('../src/projects/store.ts');
  const rejects = async (f, re) => { try { await f(); } catch (e) { return re.test(e.message); } return false; };
  eq(V.versionFileName('RIV', 5), 'RIV.005', 'version file name .005'); eq(V.parseVersionFileName('RIV.005'), { code: 'RIV', ver: 5 }, 'parse .005');
  ok(V.versionFileName('RIV', 1234) === 'RIV.1234' && V.parseVersionFileName('RIV') === null, 'four digits and no number');
  ok(V.noCostsLabel('Update 3') === 'Update 3 (no costs)' && V.noCostsLabel('Update 3 (no costs)') === 'Update 3 (no costs)', '(no costs) label once');

  const p0 = E.buildConstruction();
  const cf = V.costFields(p0).map(f => f.id).join();
  ok(cf === 'rate,dayCost,penalty,crash', 'cost fields previewed: ' + cf);
  const nc = V.stripCosts(p0);
  ok(V.costFields(nc).length === 0 && nc.resources.every(r => !r.rate) && nc.activities.every(a => a.crash == null) && nc.dayCost === 0, 'strip removes rates, day cost, penalty and crash costs');
  ok(E.solveCPM(nc).makespanWd === E.solveCPM(p0).makespanWd && nc.activities.length === p0.activities.length, 'the schedule is unchanged without costs');
  ok(p0.resources.some(r => r.rate) && p0.activities.some(a => a.crash), 'the source project is not mutated');

  // container
  const c = V.containerOf({ code: 'RIV', name: 'Riverside', ver: 5, label: 'Update 5', cutoff_date: '2024-08-12', startDate: '2024-07-15', project: p0, journal: [{ label: 'Duration A4', at: 1 }] });
  ok(c.format === 1 && c.kind === 'schedmate-version' && c.journal.length === 1 && c.tsv.includes('A4'), 'container: format number, journal, TSV text of activities');
  ok(V.readContainer(V.serializeContainer(c)).code === 'RIV', 'container round trip');
  ok(await rejects(async () => V.readContainer(JSON.stringify({ ...c, format: 2 })), /File format 2 is newer than this build/), 'format 2 refused with the plain message');
  ok(/XER.*Excel.*(Spider|SDPM Layout)/.test((() => { try { V.readContainer(JSON.stringify({ ...c, format: 2 })); } catch (e) { return e.message; } })()), 'the refusal names the exchange routes');
  ok(await rejects(async () => V.readContainer('{"a":1}'), /not a Solvarium version file/) && V.isContainerText(V.serializeContainer(c)) && !V.isContainerText('{"a":1}'), 'other JSON is not a container');

  // Save as, immutability, baseline, lifecycle on a real store
  const store = createStore({ E, storage: mem() });
  const P = await store.createProject({ from_template: 'demo-riv', code: 'DEMO-RIV', cutoff_date: '2024-07-15' });
  const c1 = P.cutoffs[0];
  const edited = { ...p0, activities: p0.activities.map(a => (a.id === 'A4' ? { ...a, dur: 10 } : a)) };
  const r1 = await V.saveAs(store, { code: 'demo-riv', project: edited, startDate: '2024-07-15', label: 'Update 2' });
  ok(!r1.created && r1.cutoff.ver === 2 && r1.cutoff.cutoff_date === '2024-07-22' && r1.cutoff.label === 'Update 2', 'same code: next version, data date +7 d');
  ok(await rejects(() => V.saveAs(store, { code: 'DEMO-RIV', project: edited, date: '2024-07-22' }), /A version already exists for 2024-07-22/), 'refusal: A version already exists for yyyy-mm-dd');
  ok(await rejects(() => V.saveAs(store, { code: 'bad code!', project: edited }), /Code: letters, digits/), 'refusal: invalid code');
  const r2 = await V.saveAs(store, { code: 'RIV-NC', name: 'Riverside no costs', project: p0, noCosts: true, startDate: '2024-07-15' });
  ok(r2.created && r2.cutoff.label === 'Update 1 (no costs)', 'new code: new project, version labelled (no costs)');
  const nc1 = (await store.loadVersion(r2.cutoff.id)).project;
  ok(V.costFields(nc1).length === 0 && nc1.activities.length === p0.activities.length, 'the stored copy has no costs');
  const orig1 = JSON.stringify((await store.loadVersion(c1.id)).project.activities.map(a => a.dur));
  const row = (await store.projects()).find(p => p.code === 'DEMO-RIV');
  ok(V.supersededIds(row).has(c1.id) && !V.supersededIds(row).has(r1.cutoff.id), 'only the newest version is current');
  ok(await rejects(() => V.patchVersionMeta(store, row, c1.id, { label: 'x' }), /superseded and read-only/), 'a superseded version cannot be relabelled');
  ok(JSON.stringify((await store.loadVersion(c1.id)).project.activities.map(a => a.dur)) === orig1, 'saving version 2 left version 1 untouched');
  ok((await V.patchVersionMeta(store, row, r1.cutoff.id, { notes: 'ok' })).notes === 'ok', 'the current version can be edited');
  // baseline
  const withB = V.withBaseline(edited, { code: 'DEMO-RIV', version: 1, storage: 'local' });
  eq(V.baselineOf(withB), { code: 'DEMO-RIV', version: '1', storage: 'local' }, 'baseline stored in the project properties record');
  ok(V.baselineStatus(V.baselineOf(withB), await store.projects(), 'DEMO-RIV').ok, 'baseline resolves to Update 1');
  const miss = V.baselineStatus({ code: 'DEMO-RIV', version: '9', storage: '' }, await store.projects(), 'DEMO-RIV');
  ok(miss.missing && /no longer exists/.test(miss.reason), 'a missing baseline asks to relink');
  ok(V.baselineStatus({ code: 'GONE', version: '1', storage: '' }, await store.projects(), 'X').missing, 'a baseline in a project that is not here is missing');
  ok(V.baselineOf(V.withBaseline(withB, null)) === null, 'clearing the baseline');
  // lifecycle
  eq([V.lifecycleOf({ open: true, dirty: true }).state, V.lifecycleOf({ open: true, dirty: true, calculated: true }).state, V.lifecycleOf({}).state, V.lifecycleOf({ stored: 'Updated' }).state], ['Draft', 'Calculated', 'Saved', 'Updated'], 'lifecycle: Draft, Calculated, Saved, Updated');
  ok(V.lifecycleOf({ superseded: true }).immutable && !V.lifecycleOf({ open: true }).immutable, 'superseded versions are immutable');
  ok((() => { try { V.setState(store, r1.cutoff.id, 'Baseline'); } catch (e) { return /by hand/.test(e.message); } return false; })(), 'Baseline is a designation, not a hand-set state');
  V.setState(store, r1.cutoff.id, 'Truncated'); ok(V.readState(store, r1.cutoff.id) === 'Truncated', 'Truncated state stored on the version');
  eq([...V.exportedSet([{ action: 'export', project: 'DEMO-RIV', version: 'Update 2' }, { action: 'edit', project: 'DEMO-RIV', version: 'Update 1' }], 'DEMO-RIV')], ['Update 2'], 'Exported derives from the audit trail');

  // backups on save, retention, restore, restore test
  const st = mem(), T0 = Date.UTC(2026, 8, 1, 10, 0), D = 86400000;
  const b1 = V.makeBackup(st, { pid: 1, code: 'RIV', cid: 7, ver: 1, label: 'Update 1', project: p0, at: T0 });
  V.makeBackup(st, { pid: 1, code: 'RIV', cid: 8, ver: 2, label: 'Update 2', project: edited, at: T0 + D });
  eq(V.listBackups(st, 1, T0 + 2 * D).map(b => b.label), ['Update 2', 'Update 1'], 'backups newest first with timestamps');
  ok(V.listBackups(st, 1, T0 + 31 * D).length === 1 && V.pruneBackups(st, T0 + 31 * D) === 1 && V.listBackups(st, 1, T0 + 31 * D).length === 1, '30-day retention prunes the old backup');
  for (let i = 0; i < 12; i++) V.makeBackup(st, { pid: 2, code: 'X', cid: 20 + i, ver: i + 1, label: 'v' + i, project: p0, at: T0 + i * 1000 });
  ok(V.listBackups(st, 2, T0 + 5000).length === V.BACKUP_MAX, 'at most ' + V.BACKUP_MAX + ' backups per project');
  const t1 = V.testRestore(st, E, V.listBackups(st, 1, T0 + 2 * D)[0].id, T0);
  ok(t1.ok && t1.activities === p0.activities.length && V.lastRestoreTest(st).ok, 'restore test rebuilds and solves the backup; the result is kept');
  st.setItem('airl.projects.v1.bak.' + V.listBackups(st, 1, T0 + 2 * D)[0].id, '{broken');
  ok(!V.testRestore(st, E, V.listBackups(st, 1, T0 + 2 * D)[0].id, T0).ok && !V.lastRestoreTest(st).ok, 'a damaged backup fails the restore test visibly');
  const st2 = mem(), bb = V.makeBackup(st2, { pid: row.id, code: 'DEMO-RIV', cid: c1.id, ver: 1, label: 'Update 1', project: p0, startDate: '2024-07-15', at: T0 });
  const cr = await V.restoreBackup(store, st2, E, bb.id);
  ok(cr.ver === 3 && /restored/.test(cr.label) && cr.activity_count === p0.activities.length, 'restore makes the backup the NEXT version, never overwrites');
  ok(V.onVersionSaved(store, st2, { row, cutoff: r1.cutoff, project: edited, steps: [{ label: 'Duration A4', kind: 'edit', at: 1, user: 'u' }] }).backup.cid === r1.cutoff.id && V.journalOf(store, r1.cutoff.id).length === 1, 'save leaves a backup and a journal record');

  // ---- canvas alignment: storages on Open, backup trigger, the relink choices
  {
    const rows = await store.projects();
    const demo = rows.filter(p => /^DEMO/.test(p.code)).map(p => p.code), mine = V.rowsIn(rows, 'my').map(p => p.code);
    ok(demo.length > 0 && V.rowsIn(rows, 'demo').map(p => p.code).join() === demo.join() && !mine.some(c => /^DEMO/.test(c)) && mine.includes('RIV-NC'), 'storages: My projects and Demo projects split the stored projects (' + mine.join() + ' | ' + demo.join() + ')');
    eq([V.rowsIn(rows, 'books').length, V.rowsIn(rows, 'reports').length, V.STORAGE_TABS], [0, 0, ['my', 'demo', 'books', 'reports']], 'Reference books and My reports list items, not projects');
    // a book and a user report template kept on the project
    const keep = { ...edited, ext: { F70: { books: [{ code: 'RIV-NORMS', version: '3', name: 'Norms', rules: [{ wbs: 'x', field: 'dur', op: 'mul', value: 1.1 }] }] }, F47: { v: 1, templates: [{ id: 'report:project:mine', kind: 'report', name: 'My weekly', scope: 'project', updatedAt: '2026-10-01T10:00:00Z' }, { id: 'starter:x', kind: 'report', name: 'Starter' }], current: null } } };
    const rk = await V.saveAs(store, { code: 'RIV-KEEP', name: 'Keeps things', project: keep, startDate: '2024-07-15' });
    void rk;
    const items = await V.extItems(store, await store.projects());
    eq([items.books.map(b => b.code + ' v' + b.version + ' ' + b.project.code + ' ' + b.rules), items.reports.map(r => r.name + ' ' + r.kind + ' ' + r.at)], [['RIV-NORMS v3 RIV-KEEP 1'], ['My weekly report 2026-10-01']], 'reference books and report templates found on the projects; built-in starters are not listed');
    // backup trigger and the relink choices
    const sb = mem(), T = Date.UTC(2026, 8, 30, 12, 0);
    const bs = V.makeBackup(sb, { pid: row.id, code: 'DEMO-RIV', cid: c1.id, ver: 1, label: 'Update 1', project: p0, startDate: '2024-07-15', at: T });
    V.makeBackup(sb, { pid: row.id, code: 'DEMO-RIV', cid: c1.id, ver: 1, label: 'Update 1', project: p0, at: T + 1000, trigger: 'before-restore' });
    V.makeBackup(sb, { pid: row.id, code: 'DEMO-RIV', cid: c1.id, ver: 1, label: 'Update 1', project: p0, at: T + 2000, trigger: 'nonsense' });
    eq(V.listBackups(sb, row.id, T + 5000).map(b => b.trigger), ['save', 'before-restore', 'save'], 'every backup says what triggered it (default Save; unknown value becomes Save)');
    const base = { code: 'DEMO-RIV', version: '1', storage: 'local' }, opt = V.relinkOptions(base, V.listBackups(sb, row.id, T + 5000), 'DEMO-RIV');
    ok(opt.backup && opt.backup.ver === 1 && opt.choose && opt.clear && V.BASELINE_USED_BY.join() === 'compare,trend,gantt', 'relink offers the backup of that version, another version, or clearing; says what uses the baseline');
    eq(V.relinkOptions({ code: 'DEMO-RIV', version: '7' }, V.listBackups(sb, row.id, T + 5000), 'DEMO-RIV').backup, null, 'no backup of that version: only choose / clear');
    const rel = await V.relinkFromBackup(store, sb, E, edited, { code: 'DEMO-RIV', version: '1', storage: 'local' }, bs, 'DEMO-RIV');
    ok(rel.cutoff.ver > 2 && V.baselineOf(rel.project).version === String(rel.cutoff.ver) && V.baselineStatus(V.baselineOf(rel.project), await store.projects(), 'DEMO-RIV').ok, 'relink from the backup: restored as the next version and the baseline points at it');
  }

  // autosave, atomic writes, recovery
  const sa = mem();
  ok(V.autoSave(sa, 'p1', { project: edited, edits: 3, labels: ['a', 'b', 'c'], at: Date.UTC(2026, 8, 1, 10, 42) }) && V.readAutoSave(sa, 'p1').edits === 3, 'autosave writes and reads back');
  ok(sa.getItem('airl.ws.F05.auto.p1.tmp') === null, 'no temp key left behind');
  const full = { ...sa, setItem(k, v) { if (k.endsWith('.tmp')) throw new Error('quota'); return sa.setItem(k, v); } };
  ok(V.autoSave(full, 'p1', { project: p0, edits: 9 }) === false && V.readAutoSave(sa, 'p1').edits === 3, 'a refused write keeps the previous autosave (atomic)');
  ok(/^Recovered 3 edits from \d\d:\d\d$/.test(V.recoveryNote(V.readAutoSave(sa, 'p1'))), 'recovery note: Recovered 3 edits from hh:mm');
  ok(V.reviveAutoSave(E, V.readAutoSave(sa, 'p1')).activities.find(a => a.id === 'A4').dur === 10, 'the autosave revives to the edited project');
  V.clearAutoSave(sa, 'p1'); ok(V.readAutoSave(sa, 'p1') === null, 'cleared after a save');
}

// ============================================================ F34 Performance Input
console.log('F34 Performance Input');
const wk7 = [1, 1, 1, 1, 1, 1, 1];
const chain = (extra = {}) => {
  const H = 60, cal = E.makeCalendar('all7', '24/7', wk7, 0, H);
  const mk = (id, dur, preds, more = {}) => ({ id, name: 'Act ' + id, dur, preds, req: {}, crash: null, cal: 'all7', ...more });
  return { key: 'custom', name: 't', unit: 'd', horizon: H, defaultCal: 'all7', calendars: { all7: cal }, resources: [{ id: 'R', name: 'Crew', cap: 5, rate: 800 }],
    activities: [mk('A', 5, [], { req: { R: 1 } }), mk('B', 4, [{ id: 'A', type: 'FS', lag: 0 }]), mk('C', 3, [{ id: 'B', type: 'FS', lag: 0 }]), mk('D', 5, [])], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£', ...extra };
};
{
  const P = await import('../src/workspace/logic/perfInput.js');
  const p0 = chain(), S = '2024-07-15', END = '2024-07-22'; // ddFrom 0, ddTo 7
  eq(E.solveCPM(p0).makespan, 12, 'hand: A5 + B4 + C3 = 12 before progress');
  const rec = (plan, rows, mode = 'cum') => ({ plan, input: { ...P.emptyInput(END), volMode: mode, rows }, archive: [] });
  const run = (project, r, ids) => P.applyInput(project, r, { startDate: S, startIso: S, endIso: END, ids });
  // Duration activity with volume: 240 of 400 m3 = 60 %
  let r = run(p0, rec({ A: { vol: 400, unit: 'm3' } }, { A: { volDone: 240 } }), ['A']);
  const a1 = r.project.activities.find(a => a.id === 'A');
  ok(r.errors.length === 0 && a1.status === 'Active' && a1.p6.phys === 60 && a1.remain === 2 && a1.actStart === 0 && r.project.dataDate === 7, 'A 240/400 m3 = 60 %: Active, remaining round(5 x 0.4) = 2 wd, data date day 7');
  ok(E.solveCPM(r.project).makespan === 16, 'hand CPM: A remaining 2 from day 7 ends 9, B 9-13, C 13-16');
  eq(r.period, { id: 1, start: S, finish: END, fromVer: null, toVer: null, rows: r.period.rows }, 'archive entry of the period'); ok(r.period.rows[0].volDone === 240 && r.period.rows[0].volPeriod === 240, 'fact: cumulative and period volume');
  // period mode adds to Volume Before
  const pAfter = r.project, rec2 = P.readRecord(pAfter);
  ok(P.rowBefore(pAfter.activities[0], rec2.plan, rec2.archive).volBefore === 240, 'Volume Before of the next period = last archived cumulative volume');
  const r2 = P.applyInput(pAfter, { ...rec2, input: { ...P.emptyInput('2024-07-29'), volMode: 'period', rows: { A: { volDone: 100 } } } }, { startDate: S, startIso: END, endIso: '2024-07-29', ids: ['A'] });
  ok(r2.project.activities[0].p6.phys === 85 && r2.project.activities[0].remain === 1, 'period mode: 240 + 100 = 340 of 400 = 85 %, remaining round(5 x 0.15) = 1');
  ok(r2.project.dataDate === 14 && r2.project.ext.F34.archive.length === 2, 'second period: data date day 14, two archive entries');
  // DurDone and Workload ignored and flagged on a Duration activity (AT-064)
  r = run(p0, rec({ A: { vol: 400 } }, { A: { volDone: 240, durSpentH: 16, workload: 5 } }), ['A']);
  eq(r.flags.map(f => f.field).sort(), ['durSpentH', 'workload'], 'AT-064: the ignored inputs are named');
  ok(/Dur\. h Spent is ignored/.test(r.flags[0].text) && r.project.activities[0].p6.phys === 60, 'the ignored input does not change the progress');
  // Productivity activity: remaining duration from volume remaining, Dur. h Remain ignored
  r = run(p0, rec({ B: { vol: 100, productivity: true } }, { B: { volDone: 25, durRemainH: 8 } }), ['B']);
  const b1 = r.project.activities.find(a => a.id === 'B');
  ok(b1.remain === 3 && b1.p6.phys === 25 && r.flags.some(f => f.field === 'durRemainH'), 'Productivity B 25 of 100: remaining ceil(4 x 0.75) = 3 wd, Dur. h Remain ignored and flagged');
  // percent rule
  r = run(p0, rec({ A: { vol: 400 } }, { A: { volDone: 400 } }), ['A']);
  ok(r.project.activities[0].status === 'Complete' && r.project.activities[0].actFinish === 7 && r.project.activities[0].remain === 0, '100 % = Complete, finish at the period end');
  r = run(p0, rec({}, { D: { pct: 0 } }), ['D']);
  ok(r.results.length === 1 && r.project.activities[3].status === 'NotStart', '0 % = NotStart');
  r = run(p0, rec({}, { D: { pct: 0, actStart: '2024-07-17' } }), ['D']);
  ok(r.project.activities[3].status === 'Active' && r.project.activities[3].actStart === 2, '0 % with an actual start = Active');
  r = run(p0, rec({}, { D: { pct: 40 } }), ['D']);
  const { applyProposals } = await import('../src/analysis/reports/portfolio.js');
  const ap = applyProposals(p0, [{ id: 'D', prop: 40 }], 7).activities[3];
  ok(r.project.activities[3].remain === ap.remain && r.project.activities[3].status === ap.status, 'pct-only rule equals the progress rounds rule (applyProposals): remaining 3');
  // actual finish makes it complete; dates validated
  r = run(p0, rec({}, { A: { actFinish: '2024-07-20' } }), ['A']);
  ok(r.project.activities[0].status === 'Complete' && r.project.activities[0].actFinish === 6, 'actual finish 20-Jul = exclusive day 6');
  r = run(p0, rec({}, { A: { actFinish: '2024-07-30', pct: 50 } }), ['A']);
  ok(r.errors.length === 1 && /after the period end/.test(r.errors[0].text) && r.project === p0, 'an actual finish after the period end is refused and nothing changes');
  r = run(p0, rec({ A: { vol: 400 } }, { A: { volDone: 500 } }), ['A']);
  ok(r.errors.some(e => /above the planned volume/.test(e.text)), 'volume done above the plan is refused');
  r = P.applyInput(p0, rec({}, {}), { startDate: S, startIso: END, endIso: S, ids: [] });
  ok(r.errors.length === 1 && /after the period start/.test(r.errors[0].text), 'a period that ends before it starts is refused');
  // remaining hours and costs
  r = run(p0, rec({}, { A: { durRemainH: 20, resHours: 40, matConsumed: 500, matFixed: 100 } }), ['A']);
  const fa = r.period.rows[0];
  ok(r.project.activities[0].remain === 3 && fa.pct === 50, 'Dur. h Remain 20 h = ceil(2.5) = 3 wd; progress = 1 - 20/40 = 50 %');
  ok(fa.actualCost === 4600 && fa.matCost === 600, 'actual cost = 40 h x 800/8 + 600 material = 4,600');
  // auto rows and context
  const cpm = E.solveCPM(p0), per = P.periodOf({ startDate: S, startIso: S, endIso: END });
  eq(P.autoIds(p0, cpm, per), ['A', 'B', 'D'], 'rows planned inside days 0-7 by themselves: A 0-5, B 5-9 and D 0-5 (C 9-12 is outside)');
  ok(P.includedIds(p0, cpm, per, { ids: ['C'] }).includes('C'), 'Add to Performance Input adds a row outside the period');
  ok(P.kindOf(p0.activities[0], {}) === 'duration' && P.kindOf({ ...p0.activities[0], spider: { dph: 'Productivity' } }, {}) === 'productivity', 'activity type from the Spider DPH or the plan record');
  const split = P.assignmentSplit(p0, p0.activities[0], fa);
  ok(split.length === 1 && split[0].hours === 40 && split[0].cost === 4000, 'assignment drill-down: hours and cost');
  eq([...P.archiveTotals(r.project.ext.F34.archive).values()].map(t => [t.id, t.actualCost, t.matCost]), [['A', 4600, 600]], 'archive totals');

  // Apply over the store: next version, data date, lifecycle, stale and duplicate-date refusals
  const { applyPeriod } = await import('../src/workspace/logic/perfApply.js');
  const { createStore } = await import('../src/projects/store.ts');
  const V = await import('../src/workspace/logic/versions.js');
  const store = createStore({ E, storage: mem() });
  const row0 = await store.createProject({ from_template: 'blank', project: p0, name: 'Chain', code: 'CH', cutoff_date: S, startDate: S });
  const cid = row0.cutoffs[0].id;
  const withRec = P.withRecord(p0, rec({ A: { vol: 400, unit: 'm3' } }, { A: { volDone: 240, resHours: 40 } }));
  const app1 = await applyPeriod(store, E, { cid, project: withRec, startDate: S, endIso: END, ids: ['A'] });
  ok(app1.cutoff.ver === 2 && app1.cutoff.cutoff_date === END && app1.cutoff.label === 'Update 2' && app1.file === 'CH.002', 'Apply result is CH.002 at the new data date');
  ok(V.readState(store, app1.cutoff.id) === 'Updated', 'the new version is Updated');
  const saved = (await store.loadVersion(app1.cutoff.id)).project;
  ok(saved.dataDate === 7 && saved.activities[0].p6.phys === 60 && saved.ext.F34.archive.length === 1 && Object.keys(saved.ext.F34.input.rows).length === 0, 'stored: progress, data date 7, archive entry, input cleared');
  ok(E.solveCPM(saved).makespan === 16 && app1.cpm.makespan === 16, 'rescheduled finish 16');
  ok((await store.loadVersion(cid)).project.activities[0].status === undefined, 'the base version is not written');
  // options: Reschedule, level as well, EVA; dry run writes nothing
  const PA = await import('../src/workspace/logic/perfApply.js');
  eq([PA.normalizeApply({ level: true, reschedule: false }), PA.defaultApply()], [{ reschedule: false, level: false, eva: true }, { reschedule: true, level: false, eva: true }], 'level as well needs Reschedule; defaults: reschedule and EVA on, level off');
  const dr = PA.dryRun(E, { project: withRec, rec: P.readRecord(withRec), startDate: S, startIso: S, endIso: END, ids: ['A'] }, {});
  ok(!dr.written && dr.errors.length === 0 && dr.rows === 1 && dr.finishBefore === 12 && dr.finishAfter === 16 && dr.changes[0].id === 'A' && dr.changes[0].pct === 60, 'dry run: A 60 %, finish 12 -> 16, no error');
  ok(dr.eva && dr.eva.ok && dr.eva.bac === 4000 && dr.eva.bcws === 4000 && dr.eva.bcwp === 2400 && dr.eva.acwp === 4000 && dr.eva.spi === 0.6 && dr.eva.cpi === 0.6, 'dry run EVA by hand: BAC 1 x 800 x 5 d = 4000, BCWS 4000 (A is planned done by day 7), BCWP 60 % = 2400, ACWP 40 h x 100 = 4000, SPI = CPI = 0.6 (' + JSON.stringify(dr.eva) + ')');
  eq([PA.dryRun(E, { project: withRec, rec: P.readRecord(withRec), startDate: S, startIso: S, endIso: END, ids: ['A'] }, { eva: false }).eva, PA.dryRun(E, { project: withRec, rec: P.readRecord(withRec), startDate: S, startIso: S, endIso: END, ids: ['A'] }, { reschedule: false }).finishAfter], [null, 12], 'EVA off: not computed; Reschedule off: the finish is not re-solved (stays 12)');
  ok((await store.projects())[0].cutoffs.length === 2, 'the dry run wrote nothing');
  ok(PA.dryRun(E, { project: withRec, rec: P.readRecord(P.withRecord(withRec, rec({ A: { vol: 400 } }, { A: { volDone: 500 } }))), startDate: S, startIso: S, endIso: END, ids: ['A'] }, {}).errors.length > 0, 'a dry run reports the refusals too');
  ok(app1.eva && app1.eva.ok && app1.baseFile === 'CH.001' && app1.options.reschedule === true, 'Apply returns the EVA of the new data date, the base file left untouched and the options used');
  const rej = async (f, re) => { try { await f(); } catch (e) { return re.test(e.message); } return false; };
  ok(await rej(() => applyPeriod(store, E, { cid, project: withRec, startDate: S, endIso: '2024-07-29', ids: ['A'] }), /Stale base version: Update 2 is newer than Update 1/), 'stale base version refused');
  ok(await rej(() => applyPeriod(store, E, { cid: app1.cutoff.id, project: saved, startDate: S, endIso: END, ids: [] }), /A version already exists for 2024-07-22/), 'duplicate data date refused');
  const bad = P.withRecord(saved, { ...P.readRecord(saved), input: { ...P.emptyInput('2024-07-29'), rows: { A: { actFinish: '2024-08-30' } } } });
  ok(await rej(() => applyPeriod(store, E, { cid: app1.cutoff.id, project: bad, startDate: S, endIso: '2024-07-29', ids: ['A'] }), /A: Actual finish is after the period end/), 'invalid input refused with the row named');
  ok((await store.projects())[0].cutoffs.length === 2, 'refusals saved nothing');
}

// ============================================================ F36 Comparison
console.log('F36 Comparison');
{
  const C = await import('../src/workspace/logic/compare.js');
  const S = '2024-07-15';
  const base = chain(), edit = (p, id, d) => ({ ...p, activities: p.activities.map(a => (a.id === id ? { ...a, dur: d } : a)) });
  const cmp = C.sideOf('Update 1', base, S), cur = C.sideOf('Update 3', edit(base, 'A', 8), S);
  let d = C.runCompare(cmp, cur);
  const fin = d.changes.find(r => r.cat === 'rollup' && r.field === 'Finish');
  ok(fin && fin.a === '26/07/2024 17:00' && fin.b === '29/07/2024 17:00' && fin.note === '+3 wd' && d.finishDeltaWd === 3 && d.finishDeltaDays === 3, 'hand: A 5 -> 8 moves the finish from day 11 to day 14 (26-Jul to 29-Jul, +3 wd)');
  const dur = d.changes.find(r => r.fkey === 'dur');
  ok(dur.id === 'A' && dur.a === '5 d' && dur.b === '8 d' && dur.status === 'changed', 'field level: A original duration 5 d -> 8 d, status Changed');
  eq([C.deltaOf(dur), C.deltaOf(fin), C.deltaOf({ a: '20/07/2024 08:00', b: '23/07/2024 08:00' }), C.deltaOf({ a: '8', b: '10' }), C.deltaOf({ a: 'x', b: 'y' }), C.deltaOf({ a: '5 d', b: '5 d' }), C.deltaOf({ a: '9 wd', b: '6 wd' })], ['+3 d', '+3 wd', '+3 d', '+2', '', '', '−3 wd'], 'DELTA column: the numeric difference with its unit, the finish shift, days between dates, nothing for text');
  const bES = d.changes.find(r => r.id === 'B' && r.fkey === 'ES');
  ok(bES && bES.a === '20/07/2024 08:00'.replace('20', '20') && bES.b === '23/07/2024 08:00', 'B early start moves 20-Jul -> 23-Jul');
  ok(d.statusCounts.added === 0 && d.statusCounts.deleted === 0 && d.statusCounts.changed === d.total && d.from === 'Update 1' && d.to === 'Update 3', 'only changes, read from Update 1 to Update 3');
  const sw = C.runCompare(cmp, cur, { swap: true });
  ok(sw.from === 'Update 3' && sw.finishDeltaWd === -3 && sw.changes.find(r => r.cat === 'rollup' && r.field === 'Finish').a === '29/07/2024 17:00', 'swap direction reverses the change list');
  const off = C.defaultFieldSettings(); off.dur.compared = false;
  ok(!C.runCompare(cmp, cur, { settings: off }).changes.some(r => r.fkey === 'dur'), 'a field switched off is not compared');
  // added / deleted / renumbered
  const dropD = { ...base, activities: base.activities.filter(a => a.id !== 'D') };
  const withE = { ...dropD, activities: [...dropD.activities, { id: 'E', name: 'Act E', dur: 2, preds: [{ id: 'C', type: 'FS', lag: 0 }], req: {}, crash: null, cal: 'all7' }] };
  d = C.runCompare(cmp, C.sideOf('Update 3', withE, S));
  ok(d.statusCounts.added === 2 && d.statusCounts.deleted === 1 && d.changes.some(r => r.cat === 'activities' && r.status === 'deleted' && r.id === 'D') && d.changes.some(r => r.cat === 'activities' && r.status === 'added' && r.id === 'E') && d.changes.some(r => r.cat === 'relationships' && r.status === 'added'), 'status chips: activity D Deleted, activity E Added, link C -> E Added');
  const renum = { ...dropD, activities: [...dropD.activities, { id: 'D2', name: 'Act D', dur: 5, preds: [], req: {}, crash: null, cal: 'all7' }] };
  d = C.runCompare(cmp, C.sideOf('Update 3', renum, S));
  ok(d.statusCounts.added === 0 && d.statusCounts.deleted === 0 && d.changes.some(r => r.flag === 'renumbered' && r.id === 'D → D2'), 'a renumbered activity is matched by name and WBS, not delete + add');
  // Gantt rows
  const g = C.ganttRows(cmp, cur);
  const gA = g.find(r => r.id === 'A');
  ok(gA.cmp.f === '2024-07-19' && gA.cur.f === '2024-07-22' && gA.shift === 3 && g.length === 4, 'Gantt: A compared finish 19-Jul, current 22-Jul, shift +3 d');
  const g2 = C.ganttRows(cmp, C.sideOf('x', withE, S));
  ok(g2.find(r => r.id === 'D').only === 'cmp' && g2.find(r => r.id === 'E').only === 'cur', 'Gantt: activities only in the compared / only in the current project');
  // create the missing ones
  const cmpX = C.sideOf('Update 1', { ...base, resources: [...base.resources, { id: 'X', name: 'Extra crew', cap: 1, rate: 100 }], activities: base.activities.map(a => (a.id === 'D' ? { ...a, req: { X: 1 }, preds: [{ id: 'C', type: 'FS', lag: 0 }, { id: 'ZZ', type: 'FS', lag: 0 }] } : a)) }, S);
  const miss = C.createMissing(dropD, cmpX);
  const nd = miss.project.activities.find(a => a.id === 'D');
  ok(miss.created.join() === 'D' && nd.fromCompare.label === 'Update 1' && nd.status === undefined && nd.preds.length === 1 && nd.preds[0].id === 'C', 'created D from the compared project, flagged, links to unknown activities dropped');
  ok(miss.resources.join() === 'X' && miss.project.resources.find(r => r.id === 'X').fromCompare && E.solveCPM(miss.project).ok, 'the resource it needs came along and the schedule solves');
  ok(C.createMissing(miss.project, cmpX).created.length === 0, 'nothing is created twice');
  // W-43: the other reference books the project holds (calendars, cost components, materials with sets and centres, user fields)
  {
    const CM = await import('../src/workspace/logic/costModel.js'), MT = await import('../src/workspace/logic/materials.js');
    const mat = (id, code, price) => ({ id, code, name: 'Mat ' + code, unit: 'm3', type: 'consumable', price, opening: 0, flag: '' });
    const cmpBooks = { ...base, calendars: { ...base.calendars, wd5: { ...base.calendars.all7 }, night: { ...base.calendars.all7 } }, ext: {
      F32: { ...CM.emptyModel(), components: [{ id: 'C1', code: 'SUB', name: 'Subcontract', basis: 'fixed', unitCost: 5 }, { id: 'C2', code: 'FUEL', name: 'Fuel', basis: 'hour', unitCost: 2 }] },
      F59: { ...MT.emptyMaterials(), materials: [mat('M1', 'CEM', 90), mat('M2', 'SAND', 20)], sets: [{ id: 'S1', code: 'KIT', name: 'Kit', members: ['M1', 'M2'] }], centres: [{ id: 'G1', code: 'YARD', name: 'Yard', members: ['M2'] }], seq: 2 },
      F49: { fields: [{ code: 'ZONE', name: 'Zone', type: 'text' }, { code: 'RISK', name: 'Risk', type: 'number' }], values: { A: { ZONE: 'N' } }, renames: {} } } };
    // the current project already holds CEM under another id, FUEL, and the ZONE field; its calendar all7 is kept as it is
    const curBooks = { ...base, ext: {
      F32: { ...CM.emptyModel(), components: [{ id: 'C1', code: 'fuel', name: 'Own fuel', basis: 'fixed', unitCost: 9 }], seq: 1 },
      F59: { ...MT.emptyMaterials(), materials: [mat('M7', 'cem', 100)], seq: 7 },
      F49: { fields: [{ code: 'ZONE', name: 'Own zone', type: 'text' }], values: {}, renames: {} } } };
    const r = C.createMissing(curBooks, C.sideOf('Update 1', cmpBooks, S));
    eq(r.created, [], 'no activity is missing');
    eq(r.books, { calendars: ['wd5', 'night'], components: ['SUB'], materials: ['SAND'], sets: ['KIT'], centres: ['YARD'], costcentres: [], fields: ['RISK'] }, 'only the books the current project lacks are listed (matched by code, case-insensitive)');
    const P2 = r.project, m2 = MT.normalizeMaterials(P2.ext.F59), c2 = CM.normalizeModel(P2.ext.F32, P2);
    eq(Object.keys(P2.calendars), ['all7', 'wd5', 'night'], 'the calendars came along, the existing one is kept');
    eq(c2.components.map(c => c.code), ['fuel', 'SUB'], 'cost component SUB added, the existing fuel kept as it is (not overwritten)');
    ok(c2.components[0].unitCost === 9 && c2.components[1].unitCost === 5 && c2.components[1].fromCompare.label === 'Update 1' && new Set(c2.components.map(c => c.id)).size === 2, 'new component keeps its data, is flagged, gets a free id');
    eq(m2.materials.map(x => x.code), ['cem', 'SAND'], 'material SAND added next to the existing cem');
    const sand = m2.materials[1], kit = m2.sets[0], yard = m2.centres[0];
    ok(sand.id !== 'M7' && sand.price === 20 && sand.fromCompare, 'the new material has a fresh id, its price and the flag');
    eq(kit.members.slice().sort(), [sand.id, 'M7'].sort(), 'set KIT members follow the materials by code (CEM = the existing cem)');
    eq(yard.members, [sand.id], 'material centre YARD members follow too');
    eq(P2.ext.F49.fields.map(f => f.code), ['ZONE', 'RISK'], 'user field RISK added, ZONE kept; the compared project values are not copied');
    ok(Object.keys(P2.ext.F49.values).length === 0, 'no values of the other project came along');
    ok(C.createMissing(P2, C.sideOf('Update 1', cmpBooks, S)).project === P2, 'created once: a second run changes nothing and returns the same project object');
    ok(!('ext' in curBooks && curBooks.ext.F32.components.length === 2) && Object.keys(curBooks.calendars).length === 1, 'the input is not mutated');
    // an activity created from the compared project keeps its calendar when that calendar is a missing book
    const needNight = { ...cmpBooks, activities: cmpBooks.activities.map(a => (a.id === 'D' ? { ...a, cal: 'night' } : a)) };
    const r2 = C.createMissing({ ...curBooks, activities: curBooks.activities.filter(a => a.id !== 'D') }, C.sideOf('Update 1', needNight, S));
    ok(r2.created.join() === 'D' && r2.project.activities.find(a => a.id === 'D').cal === 'night', 'a created activity keeps a calendar that came along');
  }
  ok(C.createMissing(base, cmp).project === base, 'nothing missing: the project object is returned unchanged');
  ok(dropD.activities.length === 3 && !('fromCompare' in dropD.activities[0]), 'the input project is not mutated');
  // which version
  const rows = [{ id: 1, code: 'RIV', cutoffs: [{ id: 11, ver: 1, label: 'Update 1' }, { id: 12, ver: 2, label: 'Update 2' }, { id: 13, ver: 3, label: 'Update 3' }] }, { id: 2, code: 'OTH', cutoffs: [{ id: 21, ver: 1, label: 'Update 1' }] }];
  const active = { project: rows[0], cutoff: rows[0].cutoffs[2] };
  eq(C.pickCompared('baseline', { rows, active, baseline: { code: 'RIV', version: '1' } }), { cid: 11, label: 'RIV Update 1' }, 'baseline: the designated version');
  ok(C.pickCompared('baseline', { rows, active, baseline: null }).reason === 'no-baseline' && C.pickCompared('baseline', { rows, active, baseline: { code: 'RIV', version: '9' } }).reason === 'baseline-missing', 'baseline: none set / missing');
  eq(C.pickCompared('previous', { rows, active }), { cid: 12, label: 'RIV Update 2' }, 'previous version');
  ok(C.pickCompared('previous', { rows, active: { project: rows[0], cutoff: rows[0].cutoffs[0] } }).reason === 'no-previous', 'no previous version of Update 1');
  eq(C.pickCompared('project', { rows, active, otherCode: 'OTH', otherVer: 1 }), { cid: 21, label: 'OTH Update 1' }, 'other project');
  ok(C.pickCompared('project', { rows, active }).reason === 'pick-project', 'other project: pick one');
  // results per kind
  let rec = C.readResults(base);
  rec = C.withResult(rec, 'baseline', C.resultRecord('baseline', C.runCompare(cmp, cur), { at: 1 }));
  rec = C.withResult(rec, 'previous', C.resultRecord('previous', C.runCompare(cmp, cur), { at: 2 }));
  ok(Object.keys(rec.results).join() === 'baseline,previous' && rec.results.baseline.finishDeltaWd === 3 && rec.results.baseline.rows.length > 0, 'results stored per kind');
  ok(Object.keys(C.dropResult(rec, 'baseline').results).join() === 'previous' && Object.keys(rec.results).length === 2, 'deleting one kind keeps the other');
  // CPM against levelled
  const pf = C.planFinishes({ cpm: { makespan: 12, makespanWd: 12 }, lev: { ok: true, makespan: 16, makespanWd: 16 }, startDate: S });
  ok(pf.rows[0].finish === '2024-07-26' && pf.rows[1].finish === '2024-07-30' && pf.rows[1].deltaDays === 4, 'CPM finish 26-Jul against levelled 30-Jul: +4 d');
  ok(C.planFinishes({ cpm: { makespan: 12 }, lev: null, startDate: S }).rows.length === 1, 'no levelled plan: CPM only');
}

// ---- EVA on a cost centre and on a cost component (F46 bases from the F32 cost model and the F58 centres)
console.log('F46 EVA bases: cost centre and cost component');
{
  const X = await import('../src/workspace/logic/eva.js');
  const C = await import('../src/workspace/logic/costModel.js');
  const G = await import('../src/workspace/logic/costCentres.js');
  const P = await import('../src/workspace/logic/perfInput.js');
  const { makeCtx } = await import('../src/workspace/logic/ctx.js');
  const S = '2024-07-15', p0 = chain(), cpm0 = E.solveCPM(p0);
  let m = C.emptyModel(), r = C.addComponent(m, { code: 'FX', name: 'Fixed', basis: 'fixed' }); m = r.model; const fx = r.id;
  r = C.addComponent(m, { code: 'HR', name: 'Hire', basis: 'fixed' }); m = r.model; const hr = r.id;
  for (const e of [{ comp: fx, kind: 'activity', obj: 'A', fix: 1000 }, { comp: fx, kind: 'activity', obj: 'B', fix: 500 }, { comp: hr, kind: 'activity', obj: 'A', fix: 200 }]) { r = C.addEntry(m, e); m = r.model; }
  let cm = G.emptyCentres(), g = G.addCentre(cm, { code: 'FXC', name: 'Fixed centre' }); cm = g.model; const g1 = g.id;
  g = G.addCentre(cm, { code: 'HRC', name: 'Hire centre' }); cm = g.model; const g2 = g.id;
  cm = G.setMember(cm, g1, 'component', fx); cm = G.setMember(cm, g2, 'component', hr);
  g = G.addCentre(cm, { code: 'ALL', name: 'Total', derived: [{ centre: g1, sign: 1 }, { centre: g2, sign: 1 }] }); cm = g.model; const g3 = g.id;
  // A 60 % done at day 7 (A 5 d from day 0, B 4 d from day 5): the cost calculation books what lies before the data date
  const rec = { plan: { A: { vol: 400 } }, input: { ...P.emptyInput('2024-07-22'), rows: { A: { volDone: 240 } } }, archive: [] };
  const done = P.applyInput(p0, rec, { startDate: S, startIso: S, endIso: '2024-07-22', ids: ['A'] }).project;
  const ctx = { ...makeCtx(p0, cpm0, S), dd: 7 }, calc = C.calcModel(m, ctx), cost = { calc, cmodel: cm };
  const run = (param) => X.evaCompute({ project: done, baseline: p0, startDate: S, param, cost });
  const fxr = run({ kind: 'centre', centre: g1 });
  ok(fxr.ok && fxr.project.bac === 1500 && fxr.project.bcwp === 600 && fxr.project.bcws === 1250 && fxr.project.acwp === 1250, 'centre FXC by hand: BAC 1000 + 500, BCWP 60 % of A = 600, BCWS A 1000 + B 2/4 x 500 = 1250, ACWP 1000 + 250 = 1250 (' + JSON.stringify(fxr.project && [fxr.project.bac, fxr.project.bcwp, fxr.project.bcws, fxr.project.acwp]) + ')');
  eq([fxr.project.spi, fxr.project.cpi], [0.48, 0.48], 'SPI = CPI = 600 / 1250');
  const all = run({ kind: 'centre', centre: g3 });
  ok(all.ok && all.project.bac === 1700 && all.project.bcwp === 720 && all.project.bcws === 1450 && all.project.acwp === 1450, 'derived centre ALL = FXC + HRC: BAC 1700, BCWP 720, BCWS 1450, ACWP 1450');
  const hrr = run({ kind: 'component', component: hr });
  ok(hrr.ok && hrr.project.bac === 200 && hrr.project.bcwp === 120 && hrr.project.bcws === 200 && hrr.project.acwp === 200, 'component HR: BAC 200, BCWP 120, BCWS 200, ACWP 200');
  eq(run({ kind: 'component', component: fx }).project.bac, fxr.project.bac, 'the one component of a centre gives the same budget as the centre');
  eq(run({ kind: 'centre', centre: 'nope' }).reason, 'no-basis-cost', 'a centre with no cost: named, not zeros');
  eq(X.evaCompute({ project: done, baseline: p0, startDate: S, param: { kind: 'centre', centre: g1 } }).reason, 'no-cost-model', 'without a cost calculation the basis says so');
  eq(fxr.activities.map(a => a.id), ['A', 'B'], 'the activity rows are the activities with cost in the centre');
  eq(X.PARAM_KINDS.slice(0, 5), ['cost', 'resource', 'hours', 'volume', 'materials'], 'the five existing bases are unchanged');
  const byC = X.evaByCost({ project: done, baseline: p0, startDate: S, cost }, 'centre');
  eq(byC.map(x => x.code + ':' + (x.ok ? x.bac + '/' + x.acwp : x.reason)), ['FXC:1500/1250', 'HRC:200/200', 'ALL:1700/1450'], 'report by cost centre: one row per centre, derived centres included');
  eq(X.evaByCost({ project: done, baseline: p0, startDate: S, cost }, 'component').map(x => x.code + ':' + x.bac), ['FX:1500', 'HR:200'], 'report by cost component: one row per component');
  eq(X.evaByCost({ project: done, baseline: p0, startDate: S }, 'centre'), [], 'no cost calculation: no rows');
}

// ============================================================ F46 Earned value
console.log('F46 Earned value');
{
  const X = await import('../src/workspace/logic/eva.js');
  const P = await import('../src/workspace/logic/perfInput.js');
  const S = '2024-07-15';
  const H = 60, cal = E.makeCalendar('all7', '24/7', wk7, 0, H);
  const mk = (id, dur, preds, wbs) => ({ id, name: 'Act ' + id, dur, preds, req: { R1: 1 }, crash: null, cal: 'all7', wbs });
  const base = { key: 'custom', name: 't', unit: 'd', horizon: H, defaultCal: 'all7', calendars: { all7: cal }, resources: [{ id: 'R1', name: 'Crew', cap: 5, rate: 100 }],
    activities: [mk('A', 4, [], 'Phase 1'), mk('B', 6, [{ id: 'A', type: 'FS', lag: 0 }], 'Phase 2')], dayCost: 50, deadlineWd: null, penaltyPerDay: 0, currency: '£' };
  // progress to day 5: A complete (33.6 res-hours = 420), B 10 % (4 res-hours = 50)
  const rec0 = { plan: {}, input: { ...P.emptyInput('2024-07-20'), rows: { A: { pct: 100, resHours: 33.6 }, B: { pct: 10, resHours: 4 } } }, archive: [] };
  const prog = P.applyInput(base, rec0, { startDate: S, startIso: S, endIso: '2024-07-20', ids: ['A', 'B'] }).project;
  const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
  const r = X.evaCompute({ project: prog, baseline: base, startDate: S });
  const pj = r.project;
  ok(r.ok && pj.bac === 1000 && pj.bcws === 500 && pj.bcwp === 460 && pj.acwp === 470, 'hand: BAC 1,000, BCWS 400 + 100 = 500, BCWP 400 + 60 = 460, ACWP 420 + 50 = 470');
  ok(pj.sv === -40 && pj.cv === -10 && near(pj.spi, 0.92) && near(pj.cpi, 460 / 470), 'SV -40, CV -10, SPI 0.920, CPI 0.979');
  ok(near(pj.svPct, -0.08) && near(pj.cvPct, -10 / 460), 'SV% -8 %, CV% -2.17 %');
  ok(near(pj.pf, 470 / 460) && near(pj.eac, 1000 * 470 / 460, 1e-4) && near(pj.vac, 1000 - 1000 * 470 / 460, 1e-4), 'PF = 1 / CPI, EAC = ACWP + (BAC - BCWP) x PF = BAC / CPI = 1,021.74, VAC -21.74');
  ok(near(pj.tcpi, 460 / 470) && near(pj.psc, 0.5) && near(pj.psp, 0.46), 'TCPI 540 / (EAC - ACWP) = 0.979, PSc (BCWS / BAC) 50 %, PSp (BCWP / BAC) 46 %');
  ok(near(pj.esWd, 4.6) && pj.atWd === 5 && near(pj.svtWd, -0.4) && near(pj.svtHours, -3.2) && near(pj.spit, 0.92), 'earned schedule: PV(4) = 400, PV(5) = 500, BCWP 460 -> ES 4.6 d, AT 5 d, SV(t) -0.4 d = -3.2 h, SPI(t) 0.92');
  ok(r.curve.pv[4] === 400 && r.curve.pv[5] === 500 && r.curve.pv[10] === 1000, 'planned value curve 400 at day 4, 500 at day 5, 1,000 at day 10');
  const ph = Object.fromEntries(r.phases.map(x => [x.name, x]));
  ok(ph['Phase 1'].bcwp === 400 && ph['Phase 1'].bcws === 400 && near(ph['Phase 1'].spi, 1) && ph['Phase 2'].bcwp === 60 && ph['Phase 2'].bcws === 100 && ph['Phase 2'].acwp === 50, 'phase level: Phase 1 on plan, Phase 2 earned 60 of 100 planned');
  const act = Object.fromEntries(r.activities.map(x => [x.id, x]));
  ok(act.A.bcwp === 400 && act.B.bcws === 100 && act.B.bcwp === 60 && near(act.B.cpi, 60 / 50), 'activity level: B 60 earned, 100 planned, 50 spent');
  const pf1 = X.evaCompute({ project: prog, baseline: base, startDate: S, pf: 1 }).project;
  ok(pf1.pf === 1 && near(pf1.eac, 1010), 'a typed PF of 1: EAC = 470 + 540 = 1,010');
  const sc = X.evaCompute({ project: prog, baseline: base, startDate: S, scope: 'Phase 2' }).project;
  ok(sc.bac === 600 && sc.bcwp === 60, 'a WBS phase scope restricts every figure');
  // no actual cost: PF and CPI are not available, SPI still is
  const noAct = X.evaCompute({ project: { ...prog, ext: undefined }, baseline: base, startDate: S }).project;
  ok(noAct.noActual && noAct.cpi === null && noAct.pf === null && noAct.eac === null && near(noAct.spi, 0.92), 'without actual cost: CPI, PF and EAC are not available (greyed), SPI is');
  // parameters
  const hr = X.evaCompute({ project: prog, baseline: base, startDate: S, param: { kind: 'hours' } }).project;
  ok(hr.bac === 80 && near(hr.bcwp, 36.8) && near(hr.bcws, 40) && near(hr.acwp, 37.6), 'hours: BAC 32 + 48 = 80 h, BCWP 36.8 h, BCWS 40 h, ACWP 33.6 + 4 = 37.6 h');
  const rs = X.evaCompute({ project: prog, baseline: base, startDate: S, param: { kind: 'resource', resource: 'R1' } }).project;
  ok(rs.bac === 1000 && rs.bcwp === 460 && near(rs.acwp, 470), 'cost component = one resource: same as total here (R1 is the only one)');
  const vol = X.evaCompute({ project: P.withRecord(prog, { plan: { A: { vol: 100 }, B: { vol: 200 } }, input: P.emptyInput(''), archive: P.readRecord(prog).archive }), baseline: base, startDate: S, param: { kind: 'volume' } });
  ok(vol.project.bac === 300 && near(vol.project.bcwp, 100 + 20) && vol.project.noActual && vol.project.cpi === null, 'volumes: BAC 300, BCWP 100 + 20, no actuals so CPI is greyed');
  ok(X.evaCompute({ project: prog, baseline: base, startDate: S, param: { kind: 'materials' } }).reason === 'no-material-budget', 'materials: no planned material cost, the screen says why');
  ok(X.evaCompute({ project: { ...base, resources: [], dayCost: 0 }, startDate: S }).reason === 'no-cost', 'no cost set up: BAC 0 is reported, not divided by');
  // House A checkpoint values through the indicator formulas
  const m1 = X.indicators({ bac: 502094.4, bcws: 288009.6, bcwp: 268736.2, acwp: 268736.3 }), m4 = X.indicators({ bac: 502094.4, bcws: 502094.4, bcwp: 502094.4, acwp: 519486.05 });
  ok(m1.spi.toFixed(3) === '0.933' && m1.cpi.toFixed(3) === '1.000' && m4.spi.toFixed(3) === '1.000' && m4.cpi.toFixed(3) === '0.967', 'House A m1 SPI 0.933 CPI 1.000, m4 SPI 1.000 CPI 0.967');
  ok(m4.eac.toFixed(2) === '519486.05' && m4.vac.toFixed(2) === '-17391.65', 'House A m4 EAC 519,486.05 (finished work: EAC = ACWP)');
  // forecast cost and the trend over versions
  const fc = X.forecastCost(prog, 470);
  ok(fc.remaining === 500 && fc.time === 250 && fc.total === 1220 && fc.makespan === 10, 'forecast: 470 + B remaining 5 d x 100 + day cost 50 x 5 d = 1,220');
  const tr = X.evaTrend([{ label: 'Update 1', cutoff: S, project: base, startDate: S }, { label: 'Update 2', cutoff: '2024-07-20', project: prog, startDate: S }], { baseline: base });
  ok(tr.length === 2 && near(tr[1].spi, 0.92) && tr[1].finish === '2024-07-24' && tr[1].cost === 1220 && tr[0].finish === '2024-07-24', 'trend rows: Update 2 SPI 0.920, forecast finish 24-Jul, forecast cost 1,220');
}

// ============================================================ F62 Trend and variance tables
console.log('F62 Trend and variance tables');
{
  const T = await import('../src/workspace/logic/trendTable.js');
  const S = '2024-07-15';
  const withMs = (p, over = {}) => ({ ...p, activities: [...p.activities.map(a => (over[a.id] ? { ...a, dur: over[a.id] } : a)), { id: 'MS', name: 'Handover', dur: 0, preds: [{ id: 'C', type: 'FS', lag: 0 }], req: {}, crash: null, cal: 'all7', wbs: 'Close' }] });
  const ver = (label, cutoff, over) => ({ label, cutoff, project: withMs(chain(), over), startDate: S });
  const versions = [ver('Update 1', '2024-07-15', {}), ver('Update 2', '2024-07-22', { A: 7 }), ver('Update 3', '2024-07-29', { A: 7, B: 5 }), ver('Update 4', '2024-08-05', { A: 6, B: 5 })];
  const { revs, skipped } = T.revisions(versions);
  ok(revs.length === 4 && skipped.length === 0, 'four versions solved');
  const objs = T.trendObjects(revs);
  ok(objs.length === 1 && objs[0].code === 'MS' && objs[0].directive === 'Finish', 'the objects: the project finish (the Handover milestone)');
  const table = T.trendTable(revs, objs);
  // WF-T21: the Handover finish milestone at exclusive index 12, 14, 15, 14 reads the last day of C (11, 13, 14, 13), the status-bar finish
  eq(table[0].points.map(p => p.date), ['2024-07-26', '2024-07-28', '2024-07-29', '2024-07-28'], 'hand: handover after C ends on day 11, 13, 14, 13 = 26-Jul, 28-Jul, 29-Jul, 28-Jul');
  const p1 = table[0].points[1];
  ok(p1.objCode === 'MS' && p1.spentObjType === 'Activity' && p1.spentObjCode === 'MS' && p1.structCode === 'Close' && p1.directive === 'Finish' && p1.probTerm === null && p1.method === 'CPM', 'trend row: ObjCode, SpentObjType / Code, StructCode, Directive, Date, ProbTerm, Method');
  const vt = T.varianceTable(revs, table[0], { baseIdx: 0, contractIso: '2024-07-28' });
  eq(vt.map(r => r.dPrev), [0, 2, 1, -1], 'variance against the previous version: 0, +2, +1, -1 wd');
  eq(vt.map(r => r.dBase), [0, 2, 3, 2], 'against the baseline Update 1: 0, +2, +3, +2 wd (cumulative slip)');
  eq(vt.map(r => r.dContract), [-2, 0, 1, 0], 'against the contract date 28-Jul: -2, 0, +1, 0 wd (26, 28, 29, 28 Jul)');
  const vt2 = T.varianceTable(revs, table[0], { baseIdx: 1 });
  eq(vt2.map(r => r.dBase), [-2, 0, 1, 0], 'another baseline (Update 2) re-bases the variance');
  // probability trend
  const pt = T.probTrend([{ label: 'Update 2', startDate: S, record: { confidence: { iterations: 1000, rows: [{ id: 'MS', p: { 80: 16 }, probTarget: 0.71 }] } } }, { label: 'Update 3', startDate: S, record: null }], 'MS', (d, s) => new Date(Date.parse(s + 'T00:00:00Z') + d * 86400000).toISOString().slice(0, 10));
  eq(Object.keys(pt), ['Update 2'], 'probability trend only for versions that have a risk run'); ok(pt['Update 2'].p80 === '2024-07-31' && pt['Update 2'].probTarget === 0.71, 'P80 day 16 = 31-Jul, P(meet) 71 %');
  const tp = T.trendTable(revs, objs, { risk: pt });
  ok(tp[0].points[1].probTerm === '2024-07-31' && tp[0].points[1].method === 'MC P80 · 1,000 it' && tp[0].points[2].method === 'CPM', 'ProbTerm and Method come from the stored Monte Carlo run');
  // series
  const ser = T.seriesTable(revs, { baseIdx: 0 });
  ok(ser.length === 4 && ser.every(s => 'spi' in s && 'cpi' in s && 'spitTrend' in s && 'spitPmr' in s && 'bei' in s && 'cpli' in s), 'series per version: SPI, CPI, SPI(t) in both definitions, BEI, CPLI');
  ok(T.SERIES_DEFS.find(d => d.key === 'spitTrend').def.includes('ES') && /Monthly PMR/.test(T.SERIES_DEFS.find(d => d.key === 'spitPmr').label), 'both SPI(t) definitions are labelled');
  // stored trend and staleness
  const st = T.buildStored(revs, { baselineRef: { code: 'RIV', version: '1' }, baseIdx: 0, contractIso: '2024-07-28' });
  ok(st.trendRows === 4 && st.varianceRows === 4 && st.variance[0].rows[3].dBase === 2, 'stored trend: 4 trend rows and 4 variance rows');
  const now = { baseline: { code: 'RIV', version: '1' }, contractIso: '2024-07-28', labels: revs.map(r => r.label) };
  ok(!T.isStale(st, now) && T.isStale(st, { ...now, contractIso: '2024-08-04' }) && T.isStale(st, { ...now, baseline: { code: 'RIV', version: '2' } }) && T.isStale(st, { ...now, labels: [...now.labels, 'Update 5'] }) && T.isStale(null, now), 'stale after a contract-date, baseline or version-list change');
  // reports and the scripted call
  const rep = T.runReport('variance-trend', { revs, stored: st, series: ser, versions: '1..4' });
  ok(rep.rows.length === 5 && rep.rows[0][3] === 'Δ previous' && rep.rows[2][3] === '+2 wd' && rep.rows[4][4] === '+2 wd' && /^# Variance trend/.test(rep.md) && rep.csv.split('\n')[0].includes('Version'), 'variance trend report: header, +2 wd on Update 2, Markdown and CSV');
  ok(T.runReport('variance-trend', { revs, stored: st, series: ser, versions: '2..3' }).rows.length === 3, 'report.run("variance-trend", { versions: "2..3" }) covers two versions');
  ok((() => { try { T.runReport('variance-trend', { revs, stored: st, series: ser, versions: '0..9' }); } catch (e) { return /versions must look like/.test(e.message); } return false; })() && (() => { try { T.runReport('nope', { revs, stored: st, series: ser }); } catch (e) { return /Unknown report template/.test(e.message); } return false; })(), 'a bad range or template is refused with the reason');
  eq(T.runReport('finish-trend', { revs, stored: st, series: ser }).rows[1], ['Update 1', '2024-07-26'], 'finish trend by milestone = the CPM finish 26-Jul (F36, line 399)');
  { const RF = await import('../src/workspace/logic/reportFormats.js'), { unzipSync, strFromU8 } = await import('fflate');
    const rr = T.runReport('variance-trend', { revs, stored: st, series: ser, versions: '1..4', format: 'docx' });
    eq([rr.format, rr.rep.title, rr.rep.subtitle, rr.rep.sections[0].cols[0], rr.rep.sections[0].rows.length], ['docx', 'Variance trend · monthly', 'Versions 1..4 of ' + revs.length, 'Object', rr.rows.length - 1], 'the report carries its model: title, version range, header, rows');
    ok(strFromU8(unzipSync(RF.toDocx(rr.rep))['word/document.xml']).includes('Variance trend') && T.TEMPLATES.every(x => x.outputs.join() === 'DOCX,PDF,MD,CSV,XLSX'), 'a template is written as Word; every template names DOCX, PDF, MD, CSV and XLSX');
    ok((() => { try { T.runReport('variance-trend', { revs, stored: st, series: ser, format: 'odt' }); } catch (e) { return /format must be one of/.test(e.message); } return false; })(), 'an unknown output format is refused'); }
  ok(T.runReport('eva-series', { revs, stored: st, series: ser }).rows[0].length === 8, 'EVA series template: version, data date and the six series');
}

// ============================================================ F54 Monthly control cycle, corrective action, change request, truncation
console.log('F54 control cycle');
{
  const K = await import('../src/workspace/logic/control.js');
  const X = await import('../src/workspace/logic/eva.js');
  const T = await import('../src/workspace/logic/trendTable.js');
  const S = '2024-07-15';
  // cycle: data dates 15-Jul, 22-Jul, 29-Jul, 05-Aug, 12-Aug (Update 1..5): the last of each month is measured
  const dds = [0, 7, 14, 21, 28];
  const mkv = (i) => ({ label: 'Update ' + (i + 1), cutoff: '', project: { ...chain(), dataDate: dds[i], activities: chain().activities.map((a, k) => (i === 3 && a.id === 'A' ? { ...a, dur: 7 } : a)) }, startDate: S });
  const { revs } = T.revisions([0, 1, 2, 3, 4].map(mkv));
  const rows = K.cycleRows(revs);
  eq(rows.map(r => r.measured), [false, false, true, false, true], 'the last revision of each calendar month is the measured one (29-Jul, 12-Aug)');
  ok(rows[2].baseline === null && rows[2].status === 'Unknown' && rows[4].baseline === 'Update 3' && rows[4].status === 'Confirmed', 'the opening update has no baseline; Update 5 is measured against the previous month-end (Update 3), Confirmed');
  ok(rows[4].plan && typeof rows[4].plan.spit !== 'undefined' && rows[3].plan === null, 'period metrics only on measured rows');
  eq(rows.map(r => r.vsBl), [0, 7, 14, 23, 28], 'hand: no progress entered, so unstarted work moves to each data date (P6 rule): finish +7, +14 wd; Update 4 also has A 5 -> 7 (+2): 21 + 2 = 23; Update 5: +28');
  // corrective action: rework 3 d with 24 h x (42.75 + 2 x 38.50) = 2,874
  const proj = { ...chain(), resources: [{ id: 'R', name: 'Crew', cap: 9, rate: 800 }, { id: 'R1', name: 'Foreman', cap: 3, rate: 342 }, { id: 'R2', name: 'Labourer', cap: 6, rate: 308 }], dayCost: 0 };
  const ic = K.itemCost(proj, { dur: 3, req: { R1: 1, R2: 2 } });
  ok(ic.cost === 2874 && ic.hours === 24 && ic.formula === '24 h x (42.75 + 2 x 38.50)', 'rework cost: 24 h x (42.75 + 2 x 38.50) = 2,874.00');
  const item = { name: 'Rework', dur: 3, req: { R1: 1, R2: 2 }, preds: ['B'], succs: ['C'] };
  const pv = K.actionPreview(proj, [item], { startDate: S });
  ok(pv.ok && pv.before.days === 12 && pv.after.days === 15 && pv.shiftDays === 3 && pv.before.finish === '2024-07-26' && pv.after.finish === '2024-07-29', 'hand: B -> rework 3 d -> C moves the finish from day 12 to day 15 (26-Jul to 29-Jul)');
  ok(pv.addedCost === 2874 && pv.costChange === 2874 && pv.timeCost === 0 && pv.ids[0] === 'RW1', 'cost at completion rises by exactly the rework cost (no day cost): +2,874');
  const pv2 = K.actionPreview({ ...proj, dayCost: 100 }, [item], { startDate: S });
  ok(pv2.costChange === 2874 + 300 && pv2.timeCost === 300, 'with a day cost of 100 the three extra days add 300 of time cost');
  ok(proj.activities.length === 4 && !K.addItems(proj, [item]).project.activities.every(a => a.id !== 'RW1') && K.addItems(K.addItems(proj, [item]).project, [item]).ids[0] === 'RW2', 'the project is not mutated and ids do not collide');
  ok(!K.actionPreview(proj, [{ name: 'Loop', dur: 1, preds: ['C'], succs: ['A'] }], { startDate: S }).ok, 'an action that makes a loop is refused with a reason');
  // change request: House A numbers
  eq(K.crImpact({ bac: 502094.4, eac: 519486.05 }, 9580), { bac: 511674.4, eac: 529066.05 }, 'new baseline BL2: BAC 511,674.40 and EAC 529,066.05');
  const cr = K.actionPreview(proj, [{ name: 'Fence F1', dur: 3, cost: 3000, preds: ['C'] }, { name: 'Fence F2', dur: 4, cost: 4000, preds: ['RW1'] }, { name: 'Fence F3', dur: 3, cost: 2580, preds: ['RW2'] }], { startDate: S, prefix: 'RW' });
  ok(cr.ok && cr.addedCost === 9580 && cr.shiftDays === 10 && cr.after.finish === '2024-08-05', 'change request 3 / 4 / 3 d, cost 9,580, finish 12 + 10 days = 05-Aug');
  // truncation
  const prog = { ...chain(), dataDate: 7, activities: chain().activities.map(a => (a.id === 'A' ? { ...a, status: 'Complete', actStart: 0, actFinish: 5, remain: 0 } : a.id === 'B' ? { ...a, status: 'Active', actStart: 5, remain: 2 } : a)) };
  const base0 = E.solveCPM(prog);
  ok(base0.makespan === 12, 'hand: B remaining 2 from day 7 ends 9, C 12, D 7 + 5 = 12');
  let tr = K.truncate(prog, { mode: 'after', link: 'snet' });
  ok(tr.ok && tr.kept === 3 && tr.removed === 1 && tr.removedIds.join() === 'A' && tr.project.activities.find(a => a.id === 'B').cstr.day === 7 && tr.cpm.makespan === 12, 'work after the data date: A (complete) removed, B starts no earlier than the data date, finish unchanged (12)');
  tr = K.truncate(prog, { mode: 'after', link: 'drop' });
  ok(tr.ok && !tr.project.activities.find(a => a.id === 'B').cstr && tr.project.activities.find(a => a.id === 'B').preds.length === 0, 'link treatment drop: the link from removed work disappears');
  tr = K.truncate(prog, { mode: 'after', link: 'milestone' });
  ok(tr.ok && tr.project.activities[0].id === 'TRUNC' && tr.project.activities[0].dur === 0 && tr.project.activities.find(a => a.id === 'B').preds.some(p => p.id === 'TRUNC'), 'link treatment milestone: a Truncation start milestone holds the kept work');
  tr = K.truncate(prog, { mode: 'before' });
  ok(tr.ok && tr.kept === 2 && tr.removedIds.join() === 'C,D', 'work before the data date: A and B (started before day 7) kept, C and D removed');
  tr = K.truncate({ ...chain(), dataDate: 0 }, { mode: 'interval', from: 3, to: 6 });
  ok(tr.ok && tr.kept === 3 && tr.removedIds.join() === 'C', 'interval day 3 to 6: A (0-5), B (5-9) and D (0-5) overlap it, C starts on day 9 and goes');
  ok(!K.truncate(chain(), { mode: 'interval', from: 6, to: 3 }).ok, 'an interval that ends before it starts is refused');
  // checkpoints and the House A values
  const cf = K.HOUSE_A, ind = (m) => X.indicators({ bac: cf.m4.bcwp, bcws: m.bcws, bcwp: m.bcwp, acwp: m.acwp });
  ok(ind(cf.m1).spi.toFixed(3) === cf.m1.spi.toFixed(3) && ind(cf.m1).cpi.toFixed(3) === cf.m1.cpi.toFixed(3) && ind(cf.m4).spi.toFixed(3) === cf.m4.spi.toFixed(3) && ind(cf.m4).cpi.toFixed(3) === cf.m4.cpi.toFixed(3), 'House A regression: SPI and CPI of m1 and m4 from BCWS, BCWP, ACWP');
  ok(Math.abs(ind(cf.m4).eac - cf.m4.cost) < 0.005 && Math.abs(cf.m4.cost + cf.rework.change - cf.rework.cost) < 0.005, 'House A: EAC at m4 519,486.05; the rework adds 2,874.00 to 522,360.05');
  ok(Math.abs(cf.m4.cost + cf.cr.cost - cf.cr.eac) < 0.005 && Math.abs(cf.m4.bcwp + cf.cr.cost - cf.cr.bac) < 0.005, 'House A: BL2 EAC 529,066.05 and BAC 511,674.40 follow from the 9,580 change');
  ok(['m1', 'm2', 'm3', 'm4'].map(k => cf[k].spi).join() === '0.933,0.937,0.975,1' && ['m1', 'm2', 'm3', 'm4'].map(k => cf[k].cpi).join() === '1,0.989,0.973,0.967', 'checkpoint series SPI 0.933 / 0.937 / 0.975 / 1.000 and CPI 1.000 / 0.989 / 0.973 / 0.967');
  ok(K.checkpoints([{ label: 'U1', cutoff: S, spi: 1, cpi: 1, cost: 5 }, { label: 'U2' }]).map(c => c.name).join() === 'm1,m2', 'checkpoints are named m1, m2, ...');
}

// ============================================================ F67 Measurement round
console.log('F67 Measurement round');
{
  const M = await import('../src/workspace/logic/measure.js');
  const P = await import('../src/workspace/logic/perfInput.js');
  const S = '2024-07-15';
  const withWbs = (p) => ({ ...p, name: 'Riverside', activities: p.activities.map(a => ({ ...a, wbs: a.id === 'A' || a.id === 'B' ? 'Groundworks' : 'Super' })) });
  const proj = withWbs(chain());
  const mgrs = M.defaultManagers(proj);
  eq(mgrs.map(m => [m.id, m.phase, m.access, m.channel]), [['M1', 'Groundworks', 'enter', 'files'], ['M2', 'Super', 'enter', 'files']], 'one manager per top-level phase, access to enter progress, channel Files');
  const m1 = { ...mgrs[0], name: 'Marta K.', address: 'marta@example.test' }, m2 = { ...mgrs[1], name: 'Sam B.', access: 'view' };
  const round = { id: 'R-02', dataDate: '2024-07-22' };
  eq(M.openActivities(proj, m1).map(a => a.id), ['A', 'B'], 'the form lists the open activities of the phase');
  eq(M.nextRoundId([{}]), 'R-02', 'round ids count up');
  const form = M.buildForm(proj, round, m1, { startDate: S });
  eq(form.rows.map(r => [r.id, r.planStart, r.planFinish, r.kind]), [['A', '2024-07-15', '2024-07-19', 'duration'], ['B', '2024-07-20', '2024-07-23', 'duration']], 'hand: A day 0-5 (15-Jul to 19-Jul), B day 5-9 (20-Jul to 23-Jul)');
  const csv = M.formCsv(form);
  ok(csv.startsWith('# round: R-02') && csv.includes('Activity ID,Activity,Plan start') && csv.includes('A,Act A,2024-07-15'), 'form CSV with the round and manager tags');
  ok(M.formSheets(form)[0].rows[1][0] === 'Activity ID' && M.formSheets(form)[0].rows.length === 4, 'form as an Excel sheet');
  // reminders for a return that has not come back
  { const sentM = [{ ...m1, sentAt: 5 }, { ...m2, sentAt: 5 }, { ...mgrs[0], id: 'M3', sentAt: null }];
    eq(M.outstanding({ returns: {} }, sentM).map(m => m.id), ['M1'], 'outstanding: managers that enter progress, were sent the form and have no return (view-only and not-sent are not chased)');
    eq(M.outstanding({ returns: { M1: { entries: [] } } }, sentM), [], 'a manager whose return is in is not outstanding');
    const rm = M.reminderText(proj, round, m1);
    eq([rm.to, rm.subject], ['marta@example.test', 'Reminder: progress round R-02 return outstanding'], 'reminder: address and subject');
    ok(rm.body.startsWith('Dear Marta K.,') && rm.body.includes('round R-02 (data date 2024-07-22)') && rm.body.includes('for Groundworks') && rm.body.includes('2 open activities: A, B'), 'reminder body names the round, data date, phase and the open activities'); }
  // returns
  const filled = csv.split('\n').map(l => (l.startsWith('A,') ? 'A,Act A,2024-07-15,2024-07-19,100,2024-07-14,2024-07-19,' : l.startsWith('B,') ? 'B,Act B,2024-07-20,2024-07-23,40,,,16' : l)).join('\n');
  const ret = M.parseReturn(filled, { project: proj, round, manager: m1 });
  eq(ret.entries, [{ id: 'A', pct: 100, actStart: '2024-07-14', actFinish: '2024-07-19' }, { id: 'B', pct: 40, durSpentH: 16 }], 'the returned CSV becomes entries');
  const jret = M.parseReturn(M.formJson({ ...form, rows: [{ ...form.rows[0], pct: 50 }] }), { project: proj, round, manager: m1 });
  ok(jret.format === 'json' && jret.entries.length === 1 && jret.entries[0].pct === 50, 'a returned JSON form is read the same way');
  const code = (txt, mg = m1, r = round) => M.parseReturn(txt, { project: proj, round: r, manager: mg }).errors.map(e => e.code).join();
  ok(code(filled, m1, { id: 'R-03', dataDate: '2024-07-29' }) === 'round' && code(filled, m2) === 'access' && code('\u0000\u0001') === 'file' && code('Activity,Foo\nA,1') === 'columns', 'refused: another round, a view-only manager, an unreadable file, no entry columns');
  ok(code(filled.replace('# manager: M1', '# manager: M9')) === 'manager' && code(filled.replace('# project: Riverside', '# project: Other')) === 'project', 'refused: another manager or project');
  const bad = M.parseReturn(filled + 'C,Act C,,,10,,,\nZZ,x,,,10,,,\nA,Act A,,,150,,,\n', { project: proj, round, manager: m1 });
  eq(bad.errors.map(e => e.code), ['phase', 'unknown', 'value'], 'rows outside the phase, unknown and out-of-range rows are named; the valid rows are still read');
  ok(bad.entries.length === 2, 'valid rows survive');
  // a workbook form filled in Excel comes back: numbers as numbers, a typed date as an Excel serial (45488 = 2024-07-15)
  const { writeXlsx } = await import('../src/analysis/forensics/xlsx.ts');
  const sheet = M.formSheets(form)[0], xl = { ...sheet, rows: sheet.rows.map((r, i) => (i === 2 ? [...r.slice(0, 4), 100, 45488, '', ''] : i === 3 ? [...r.slice(0, 4), 40, '', '', 16] : r)) };
  const back = M.parseReturn(M.readFormXlsx(writeXlsx([xl])), { project: proj, round, manager: m1 });
  eq(back.entries, [{ id: 'A', pct: 100, actStart: '2024-07-15' }, { id: 'B', pct: 40, durSpentH: 16 }], 'a returned Excel form is read: values, and a typed date as a serial');
  ok(M.parseReturn(M.readFormXlsx(writeXlsx([sheet])), { project: proj, round, manager: m1 }).entries.length === 0, 'an untouched Excel form returns nothing');
  // consolidate
  const rows = M.consolidate(proj, round, [{ managerId: 'M1', name: 'Marta K.', entries: ret.entries }], { startDate: S });
  eq(rows.map(r => r.id + ':' + r.field + ':' + r.decision), ['A:pct:accept', 'A:actStart:accept', 'A:actFinish:accept', 'B:pct:accept', 'B:durSpentH:ignored'], 'one row per returned value; DurDone on a Duration activity is Ignored');
  ok(rows.find(r => r.field === 'durSpentH').flag === 'ignored: Duration activity' && rows.find(r => r.field === 'actStart').flag === '1 d before plan', 'flags: the ignored input is named, an actual start before the plan is shown');
  const rec = M.inputFrom(P.readRecord(proj), rows, round.dataDate);
  ok(rec.input.periodEnd === '2024-07-22' && rec.input.rows.A.pct === 100 && rec.input.rows.B.pct === 40 && !('durSpentH' in rec.input.rows.B) && rec.input.ids.join() === 'A,B', 'accepted rows land in the Performance Input draft; the ignored one stays out');
  const half = rows.map(r => (r.id === 'A' && r.field === 'actFinish' ? { ...r, decision: 'reject' } : r));
  ok(!('actFinish' in M.inputFrom(P.readRecord(proj), half, round.dataDate).input.rows.A) && M.accepted(half).length === 3, 'a rejected row is not merged');
  // the F34 apply of those rows: A complete, B 40 %
  const ap = P.applyInput(P.withRecord(proj, rec), rec, { startDate: S, startIso: S, endIso: '2024-07-22', ids: rec.input.ids });
  ok(ap.errors.length === 0 && ap.project.activities[0].status === 'Complete' && ap.project.activities[1].p6.phys === 40, 'Apply (F34) turns the consolidated rows into progress');
  // notices
  const nt = M.notices(proj, { id: 'R-02', dataDate: '2024-07-19' }, m1, { startDate: S, days: 1 });
  eq(nt.map(x => x.id + ':' + x.kind + ':' + x.date), ['A:finish:2024-07-19', 'B:start:2024-07-20'], 'notices one day before: A finishes 19-Jul, B starts 20-Jul');
  const nx = M.noticeText(m1, { id: 'R-02' }, nt);
  ok(nx.to === 'marta@example.test' && nx.body.includes('B Act B: planned start 2024-07-20. Please enter the actual start in round R-02.'), 'the notice text names the activity, the planned date and the round');
  // sub-file split and merge with a conflict
  const sub = M.splitPhase(proj, 'Groundworks', { baseVersion: 'U1' });
  ok(sub.carries.activities === 2 && sub.carries.links === 1 && /^U1-[0-9a-f]{8}$/.test(sub.baseId) && sub.baseVersion === 'U1', 'split: Groundworks carries 2 activities and 1 link, with the base id');
  const edited = { ...sub, project: { activities: [...sub.project.activities.map(a => (a.id === 'A' ? { ...a, dur: 6 } : a.id === 'B' ? { ...a, req: { R: 2 } } : a)), { id: 'A9', name: 'Pile load test', dur: 3, wbs: 'Groundworks', preds: [{ id: 'B', type: 'FS', lag: 0 }], req: {}, cal: 'all7' }] } };
  const master = { ...proj, activities: proj.activities.map(a => (a.id === 'A' ? { ...a, dur: 7 } : a.id === 'D' ? { ...a, dur: 6 } : a)) };
  const mp = M.mergePreview(master, edited);
  ok(mp.changed === 1 && mp.added === 1 && mp.conflicts === 1 && mp.removed === 0 && mp.stale === true, 'merge preview: 1 changed, 1 added, 0 removed, 1 conflict (A duration 6 in the sub-file, 7 in the master); the master moved since the split');
  const conflict = mp.rows.find(r => r.kind === 'conflict');
  ok(conflict.id === 'A' && conflict.base === 5 && conflict.sub === 6 && conflict.master === 7 && /master kept/.test(conflict.result), 'the conflict row: base 5, sub-file 6, master 7, master kept');
  const merged = M.applyMerge(master, edited, mp);
  ok(merged.activities.find(a => a.id === 'A').dur === 7 && merged.activities.find(a => a.id === 'B').req.R === 2 && merged.activities.some(a => a.id === 'A9' && a.preds[0].id === 'B') && merged.activities.find(a => a.id === 'D').dur === 6, 'accepted as a whole: conflict keeps the master, the change and the added activity arrive, other master edits stay');
  ok(E.solveCPM(merged).ok && master.activities.length === 4, 'the merged schedule solves and the master was not mutated');
  const mp2 = M.mergePreview(proj, M.splitPhase(proj, 'Groundworks'));
  ok(mp2.rows.length === 0 && mp2.stale === false, 'an untouched sub-file merges as no change on an unchanged master');
  const gone = { ...sub, project: { activities: sub.project.activities.filter(a => a.id !== 'B') } };
  ok(M.mergePreview(proj, gone).removed === 1 && !M.applyMerge(proj, gone, M.mergePreview(proj, gone)).activities.some(a => a.id === 'B'), 'a removed activity leaves the master and the links to it');
  ok(M.CHANNELS.filter(c => !c.ok).every(c => c.reason) && M.CHANNELS.filter(c => c.ok).map(c => c.id).join() === 'files,json,web', 'FTP, SFTP and cloud folder name their reason; files, JSON and WEB are available');
}

// ============================================================ report outputs (F46, F62): Markdown, CSV, Excel, Word, print-ready page
console.log('report formats');
{
  const RF = await import('../src/workspace/logic/reportFormats.js');
  const { unzipSync, strFromU8 } = await import('fflate');
  const { parseXML, findAll } = await import('../src/io/p6xml.ts');
  const rep = { title: 'EVA <summary>', subtitle: 'Data date 22/07/24', sections: [
    { heading: 'Project', note: 'cost basis', cols: ['Level', 'Name', 'BCWP', 'SPI'], rows: [['Project', 'Riverside | Depot', 2400, '0.600'], ['Phase', 'Groundworks & foundations', '1,200.5', '—']] },
    { heading: 'Trend', cols: ['Version', 'SPI'], rows: [['Update 1', '1.000']] }] };
  eq(RF.FORMATS.map(f => f.id), ['docx', 'pdf', 'xlsx', 'md', 'csv'], 'formats: Word, PDF, Excel, Markdown, CSV');
  const md = RF.toMarkdown(rep);
  ok(md.startsWith('# EVA <summary>\n') && md.includes('## Project') && md.includes('| Level | Name | BCWP | SPI |') && md.includes('Riverside \\| Depot') && md.includes('|---|---|---|---|'), 'Markdown: title, section headings, table with a pipe escaped');
  const csv = RF.toCsv(rep);
  ok(csv.startsWith('﻿Project\r\nLevel,Name,BCWP,SPI\r\nProject,Riverside | Depot,2400,0.600') && csv.includes('\r\n\r\nTrend\r\nVersion,SPI'), 'CSV: BOM, one block per section, a heading line');
  const html = RF.toHtml(rep);
  ok(/<title>EVA &lt;summary&gt;<\/title>/.test(html) && /@page\{size:A4 landscape/.test(html) && (html.match(/<table>/g) || []).length === 2 && /<td class="n">2400<\/td>/.test(html) && /Groundworks &amp; foundations/.test(html) && !/<script/.test(html), 'print page: escaped, A4 landscape, two tables, numbers right-aligned, no script');
  const x = unzipSync(RF.toXlsx(rep)), wb = strFromU8(x['xl/workbook.xml']);
  ok(/name="Project"/.test(wb) && /name="Trend"/.test(wb) && x['xl/worksheets/sheet2.xml'], 'Excel: one sheet per section, named by its heading');
  ok(/<v>2400<\/v>/.test(strFromU8(x['xl/worksheets/sheet1.xml'])), 'Excel: a numeric cell stays a number');
  const z = unzipSync(RF.toDocx(rep));
  eq(Object.keys(z).sort(), ['[Content_Types].xml', '_rels/.rels', 'word/_rels/document.xml.rels', 'word/document.xml', 'word/styles.xml'].sort(), 'Word: the five parts of a minimal package');
  const doc = parseXML(strFromU8(z['word/document.xml'])), tbls = findAll(doc, 'tbl'), rowsN = findAll(doc, 'tr'); // the reader drops the namespace prefix
  ok(tbls.length === 2 && rowsN.length === 5 && strFromU8(z['word/document.xml']).includes('EVA &lt;summary&gt;') && strFromU8(z['word/document.xml']).includes('Groundworks &amp; foundations'), 'Word: well-formed XML, two tables, five rows (2 headers + 3), text escaped');
  const balanced = (xml) => { const st = []; for (const m of xml.matchAll(/<(\/?)([\w:.]+)[^>]*?(\/?)>/g)) { if (m[3] || /^\?|^!/.test(m[2])) continue; if (m[1]) { if (st.pop() !== m[2]) return false; } else st.push(m[2]); } return st.length === 0; };
  ok(['[Content_Types].xml', 'word/styles.xml', '_rels/.rels', 'word/_rels/document.xml.rels', 'word/document.xml'].every(k => balanced(strFromU8(z[k]).replace(/<\?xml[^>]*\?>/, ''))), 'Word: every part has balanced tags');
  const b = RF.build(rep, 'docx', 'EVA by cost centre');
  ok(b.name === 'EVA_by_cost_centre.docx' && b.bytes.length > 500 && RF.build(rep, 'pdf').html.startsWith('<!doctype html>') && RF.build(rep, 'md').name === 'EVA_summary.md', 'build(): named files; the PDF route returns the print page');
  let threw = false; try { RF.build(rep, 'odt'); } catch { threw = true; } ok(threw, 'an unknown format is refused');
  eq(RF.reportFromRows('T', [['a', 'b'], [1, 2]]).sections[0], { heading: '', note: '', cols: ['a', 'b'], rows: [[1, 2]] }, 'reportFromRows: the first row is the header');
}

// ============================================================ tooltips: every interactive control of a c08 window has a ws.tip string (en + id)
console.log('tooltips');
{
  const { readFileSync, existsSync } = await import('node:fs');
  const { tr, setLocale } = await import('../src/i18n/index.ts');
  const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const has = (id) => { let k = slug(id); while (k) { const key = 'ws.tip.' + k; if (tr(key) !== key) return true; const i = k.lastIndexOf('_'); if (i < 0) break; k = k.slice(0, i); } return false; };
  const missing = [];
  for (const f of ['F05', 'F31', 'F34', 'F36', 'F46', 'F54', 'F62', 'F67']) {
    const tsxUrl = new URL('../src/workspace/windows/' + f + 'Window.tsx', import.meta.url);
    const src = readFileSync(existsSync(tsxUrl) ? tsxUrl : new URL('../src/workspace/windows/' + f + 'Window.jsx', import.meta.url), 'utf8');
    for (const line of src.split('\n')) {
      if (!/<(Btn|button|input|select|textarea|Check|Radio)\b|<a /.test(line)) continue;
      for (const m of line.matchAll(/data-testid=(?:"([^"]+)"|\{'([^']+)'(?: \+ [^}]*)?\}|\{testid \+ '([^']+)'\})|testid="([^"]+)"/g)) {
        const id = m[1] || m[2] || m[3] || m[4];
        if (id && !/^(testid)|-(error|ok|noproject|spider|stale|gantt)$/.test(id) && !has(id)) missing.push(f + ':' + id); // banners and panels are not controls
      }
    }
  }
  ok(missing.length === 0, 'every interactive control has a tooltip string' + (missing.length ? ': ' + [...new Set(missing)].join(', ') : ''));
  ok(tr('ws.tip.f31_undo').includes('Ctrl+Z') && tr('ws.tip.tab_open').includes('Ctrl+O'), 'tooltips carry the shortcut');
}

console.log('\n' + n + ' checks passed');
