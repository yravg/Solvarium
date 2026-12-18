// CODE-03: one commit path. state/commit.js commitEdit(app, label, project, opts) is the sequence every schedule editor runs
// (solve, undo snapshot, toast, Spider source follows, plan written, caches cleared, view reset, parity stale, re-level, updates feed).
// The five editors (Data Apply, workspace wsCommit, AI logic Save, agent Accept, scenario restore) call it; their own steps ride in opts.
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { commitEdit, CLEARED_ON_EDIT } from '../src/state/commit.js';

let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) fails++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');

const stub = (p) => {
  const app = {
    E, project: p, baseline: E.solveCPM(p), leveled: { ok: true, makespan: 1 }, levelEvents: [1], order: ['x'], orderRule: 'RND',
    _opt: {}, conv: [1], log: [1], _dragCache: { a: 1 }, _critCache: {}, toasts: [], feed: [], parity: [], relevels: 0, undos: [],
    state: { display: 'airl', anim: { phase: 'run', playing: true, cursor: 9, speed: 4 }, editRev: 3, convRev: 5, selection: 'A1', lastMove: 1, draft: {}, draftErrors: [1], dragLab: { mode: 'cpm', zeroed: 'A', results: { a: 1 } } },
    setState(f) { this.state = { ...this.state, ...(typeof f === 'function' ? f(this.state) : f) }; },
    snapUndo(l) { this.undos.push(l); this._undo = { label: l, before: 77 }; },
    toastUndo(t) { this.toasts.push(t); }, stopLoop() { this.stopped = true; },
    spiderRunOf: (lv) => (lv && lv.spider ? {} : null), spiderOn: () => true, spiderSyncEdit: (x) => ({ ...x, synced: true }),
    spiderLevelRun() { this.relevels++; }, parityStale(r) { this.parity.push(r); }, pushUpdate(k, t, d) { this.feed.push([k, t, d]); },
  };
  return app;
};
const P = E.buildConstruction();
const edit = (p) => ({ ...p, activities: p.activities.map((a, i) => (i === 3 ? { ...a, dur: a.dur + 4 } : a)) });

console.log('commitEdit: the default sequence');
{
  const a = stub(P), ed = edit(P), r = commitEdit(a, 'Edit', ed);
  ok(r.ok && r.cpm && r.cpm.ok && r.project === a.project, 'returns { ok, cpm, project } with the project on screen');
  ok(a.project.synced && a.baseline === r.cpm, 'the Spider source follows the edit; the baseline is the new CPM');
  ok(JSON.stringify(a.order) === JSON.stringify(E.makeOrder(ed, 'LST')) && a.orderRule === 'LST', 'the order is rebuilt LST');
  ok(Object.keys(CLEARED_ON_EDIT()).every(k => JSON.stringify(a[k]) === JSON.stringify(CLEARED_ON_EDIT()[k])), 'every derived field of CLEARED_ON_EDIT is reset');
  ok(a.stopped && a.undos[0] === 'Edit', 'one undo step named after the label; the animation loop stops');
  const s = a.state;
  ok(s.display === 'cpm' && s.anim.phase === 'idle' && !s.anim.playing && s.anim.cursor === 0 && s.anim.speed === 4, 'the view goes back to the CPM, animation idle (speed kept)');
  ok(s.editRev === 4 && s.convRev === 6 && s.selection === null && s.lastMove === null && s.draft === null && s.draftErrors.length === 0, 'editRev / convRev bumped, selection / draft cleared');
  ok(s.dragLab.zeroed === null && Object.keys(s.dragLab.results).length === 0 && s.dragLab.mode === 'cpm', 'Drag Lab results cleared, its mode kept');
  const wd = ed.defaultCal === 'wd5';
  ok(a.toasts[0].startsWith('Edit · 77 → ' + (wd ? r.cpm.makespanWd + ' working days' : r.cpm.makespan + ' calendar days')), 'toast: label · before → after unit');
  // aside test 13 Dec 2026 (P2-b): the stub had an AIRL levelled plan, which the edit drops: the toast says so
  ok(/ · (levelled plan cleared, run Level now again|ws\.sv\.level_dropped)$/.test(a.toasts[0]) && a.leveled === null, 'an AIRL levelled plan dropped by the edit is named in the toast: ' + a.toasts[0]);
  const plain = stub(P); plain.leveled = null; commitEdit(plain, 'Edit', edit(P));
  ok(!/level/i.test(plain.toasts[0]), 'no levelled plan on screen: the toast says nothing about levelling');
  ok(a.parity[0] === 'Edit applied' && a.feed[0][0] === 'data' && a.feed[0][1] === 'Edit' && a.feed[0][2] === ed.activities.length + ' activities', 'parity marked stale, updates feed entry');
  ok(a.relevels === 0, 'no Spider plan was on screen: nothing re-levelled');
}
console.log('commitEdit: a Spider plan is levelled again; opts switch steps off');
{
  const a = stub(P); a.leveled = { ok: true, spider: true };
  commitEdit(a, 'Edit', edit(P));
  ok(a.relevels === 1, 'a Spider RSC plan on screen is levelled again');
  const b = stub(P); b.leveled = { ok: true, spider: true };
  commitEdit(b, 'AI logic', edit(P), { order: null, relevel: false, toast: (cpm) => 'Saved 3', parity: 'AI logic saved', update: ['accepted', 'AI logic saved', '3 links'], view: () => ({ logic: null }) });
  ok(b.relevels === 0 && JSON.stringify(b.order) === '["x"]' && b.orderRule === 'RND', 'order: null keeps the order; relevel: false skips the re-level');
  ok(b.toasts[0] === 'Saved 3' && b.parity[0] === 'AI logic saved' && b.feed[0][0] === 'accepted' && b.state.logic === null, 'toast / parity / update / view are the caller\'s');
  const c = stub(P); const seen = [];
  commitEdit(c, 'Accept', edit(P), { undo: 'Auto-apply', toast: false, parity: false, update: false, sync: false, order: ['A1'], orderRule: 'LST', write: (plan) => { seen.push(Object.keys(plan).sort().join(',')); Object.assign(c, plan); } });
  ok(seen[0] === 'baseline,levelEvents,leveled,order,orderRule,project' && !c.project.synced && c.order[0] === 'A1', 'write receives the whole plan (the agent passes scheduleApi.commit); sync: false; an order array is used as given');
  ok(c.undos[0] === 'Auto-apply' && !c.toasts.length && !c.parity.length && !c.feed.length, 'undo label override; toast / parity / update off');
  const d = stub(P); commitEdit(d, 'x', edit(P), { undo: false });
  ok(!d.undos.length, 'undo: false takes no snapshot (scenario restore)');
}
console.log('commitEdit: a schedule that cannot be solved changes nothing');
{
  const a = stub(P), before = { project: a.project, baseline: a.baseline, order: a.order, state: a.state };
  const loop = { ...P, activities: P.activities.map((x, i) => (i === 0 ? { ...x, preds: [{ id: P.activities[5].id, type: 'FS', lag: 0 }] } : x)) };
  const r = commitEdit(a, 'Edit', loop);
  ok(!r.ok && typeof r.error === 'string', 'returns { ok: false, error }');
  ok(a.project === before.project && a.baseline === before.baseline && a.order === before.order && a.state === before.state && !a.undos.length && !a.toasts.length, 'project, plan, view, undo and toast untouched');
}
console.log('the five editors call it; none keeps its own copy of the reset');
{
  const body = (file, name) => { const t = src(file), i = t.indexOf('  ' + name + '('); if (i < 0) return ''; const j = t.indexOf('\n  },', i); return t.slice(i, j); };
  const paths = [['state/dataTab.js', 'applyDraft'], ['state/workspace.js', 'wsCommit'], ['state/workspace.js', 'wsCommitBig'], ['state/logicRepair.js', 'logicSave'], ['state/agentChatTurns.js', 'agentDecide'], ['state/scenarios.js', 'restoreScenario']];
  for (const [f, fn] of paths) {
    const b = body(f, fn);
    ok(b && /\bcommitEdit\(this, /.test(b), f + ' ' + fn + ' calls commitEdit');
    ok(!/this\.leveled = null|this\._dragCache = \{\}|this\.levelEvents = null/.test(b), f + ' ' + fn + ' has no hand-copied reset');
  }
}
console.log(fails ? `\n${fails} of ${n} FAILED` : `\nall ${n} passed`);
process.exit(fails ? 1 : 0);
