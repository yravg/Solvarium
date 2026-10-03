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

console.log('\n' + n + ' checks passed');
