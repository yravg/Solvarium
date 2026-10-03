// Cluster c08 (versions, progress, control): F05 F31 F34 F36 F46 F54 F62 F67. Pure logic + the app mixins on a fake app over the real engine.
// Usage: node scripts/test-ws-c08.mjs   (the Playwright smoke is scripts/test-ws-c08-ui.mjs)
import assert from 'node:assert/strict';
import '../src/i18n/ws/register.js';
import * as E from '../src/engine/engine.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const store = {}; globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

// ============================================================ F31 undo list and logbook
console.log('F31 undo list and logbook');
{
  const H = await import('../src/workspace/logic/undoHistory.js');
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
  ok(H.moveTo(h, h.cursor, cap) === null && H.moveTo(h, 9, cap) === null, 'no-op and out-of-range moves return null');
}
{
  const { changesBetween } = await import('../src/workspace/logic/undoHistory.js');
  const p0 = E.buildConstruction(), a4 = p0.activities.find(a => a.id === 'A4');
  const p1 = { ...p0, activities: p0.activities.map(a => (a.id === 'A4' ? { ...a, dur: a.dur + 2, name: 'Bulk excavation' } : a)) };
  eq(changesBetween(p0, p1).map(c => [c.obj, c.field, c.before, c.after]), [['A4', 'name', a4.name, 'Bulk excavation'], ['A4', 'duration', String(a4.dur), String(a4.dur + 2)]], 'logbook: object, field, before, after');
  eq(changesBetween(p0, p0), [], 'no change, no rows');
  const p2 = { ...p0, activities: p0.activities.filter(a => a.id !== 'A5') };
  ok(changesBetween(p0, p2).some(c => c.obj === 'A5' && c.after === '(removed)'), 'removed activity is logged');
}

{
  const { mixin } = await import('../src/state/mixin.js');
  const { workspaceActions } = await import('../src/state/workspace.js');
  const { historyActions } = await import('../src/state/history.js');
  const { createAuditLog } = await import('../src/projects/auditLog.js');
  const p0 = E.buildConstruction();
  const A = { E, project: p0, baseline: E.solveCPM(p0), leveled: null, levelEvents: null, order: E.makeOrder(p0, 'LST'), orderRule: 'LST', conv: [], log: [], _dragCache: {}, _critCache: null, changeBaseline: null,
    _custom: { proj: { id: 1, cutoffId: 1, code: 'RIV', label: 'Update 1' } },
    state: { anim: {}, dragLab: {}, editRev: 0, convRev: 0, display: 'cpm', ready: true }, feed: [],
    setState(fn) { Object.assign(this.state, typeof fn === 'function' ? fn(this.state) : fn); },
    span: r => r.makespanWd, curSchedule() { return this.leveled && this.leveled.ok ? this.leveled : this.baseline; }, unit: () => 'wd', toastUndo() {}, spiderRunOf: () => null, spiderSyncEdit: p => p,
    stopLoop() {}, parityStale() {}, spiderOn: () => false, pushUpdate(k, t, d) { this.feed.push([k, t, d]); } };
  mixin(A, workspaceActions, historyActions);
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
}

// ============================================================ F05 storage, Save as and the version manager
console.log('F05 storage, Save as and version manager');
{
  const V = await import('../src/workspace/logic/versions.js');
  const { createStore, serializeProject } = await import('../src/projects/store.js');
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
  ok(/XER.*Excel.*Spider/.test((() => { try { V.readContainer(JSON.stringify({ ...c, format: 2 })); } catch (e) { return e.message; } })()), 'the refusal names the exchange routes');
  ok(await rejects(async () => V.readContainer('{"a":1}'), /not a SchedMate version file/) && V.isContainerText(V.serializeContainer(c)) && !V.isContainerText('{"a":1}'), 'other JSON is not a container');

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

console.log('\n' + n + ' checks passed');
