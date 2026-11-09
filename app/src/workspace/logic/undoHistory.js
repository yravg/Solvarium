// F31 Undo list and logbook: a linear timeline of labelled steps, pure (no React, no App) so node tests drive it with fake snapshots.
//
// The app's snapUndo(label) is called BEFORE each edit (Data Apply, agent Accept, Level, Optimize, Spider RSC, api.commit, api.setExt ...) and
// captures the state the edit starts from. A step therefore holds `snap` = the state before it. The state after step i is the snap of step i+1,
// or the live state for the last applied step, or `tail` (captured when the first undo leaves the live state) for an undone step.
//
//   h = createHistory(max)                 { steps, cursor (number of applied steps), tail, max, seq }
//   push(h, { label, kind, snap, at, user, side? })    a new edit: the undone tail is discarded (redo is gone), the oldest step drops past `max`;
//                                          side: { undo(), redo() } of a change kept outside the schedule (the delay event log), run by the app
//   moveTo(h, to, capture)                 cursor -> to (0 = before every step, steps.length = live): returns the snapshot to restore
//   undoTo / redo helpers: moveTo(h, h.cursor - 1, capture) / moveTo(h, h.cursor + 1, capture)
//   rows(h)                                newest first: { index, id, label, kind, at, user, applied }
//   changesBetween(before, after)          logbook rows for two day-grid projects: [{ obj, field, before, after }]
export const DEFAULT_DEPTH = 500;
/** the logbook depth (rows of the audit trail shown; ext.F31.depth, set in F31 and in the project properties): 1..100000, default 200 */
export const normDepth = (v) => Math.max(1, Math.min(100000, Math.round(+v) || 200));
export const KINDS = ['edit', 'calc', 'import', 'accept', 'alert', 'data']; // the source of a step: user edit, calculation, import, agent Accept, alert recommendation

export const createHistory = (max = DEFAULT_DEPTH) => ({ steps: [], cursor: 0, tail: null, max: Math.max(1, max | 0), seq: 0 });

export function push(h, step) {
  h.steps.length = h.cursor; // an edit after an undo discards what could have been redone
  h.tail = null;
  h.steps.push({ id: ++h.seq, label: String(step.label || 'Edit'), kind: step.kind || 'edit', snap: step.snap, at: step.at || Date.now(), user: step.user || '', ...(step.side ? { side: step.side } : {}) });
  while (h.steps.length > h.max) h.steps.shift();
  h.cursor = h.steps.length;
  return h;
}
/** a new step limit (the owner's Undo steps): the oldest steps drop first and the cursor stays on the same step */
export function setMax(h, max) {
  h.max = Math.max(1, max | 0);
  const over = h.steps.length - h.max;
  if (over > 0) { h.steps.splice(0, over); h.cursor = Math.max(0, h.cursor - over); }
  return h;
}
export const canUndo = (h) => h.cursor > 0;
export const canRedo = (h) => h.cursor < h.steps.length;
export const topStep = (h) => (h.cursor > 0 ? h.steps[h.cursor - 1] : null);

// capture() returns the live state; it is called only when the move leaves the live state for the first time.
export function moveTo(h, to, capture) {
  const n = h.steps.length;
  if (!Number.isInteger(to) || to < 0 || to > n || to === h.cursor) return null;
  if (h.cursor === n && to < n) h.tail = capture();
  const snap = to < n ? h.steps[to].snap : h.tail;
  h.cursor = to;
  if (to === n) h.tail = null;
  return snap;
}
export const reset = (h) => { h.steps.length = 0; h.cursor = 0; h.tail = null; return h; };

export const rows = (h) => h.steps.map((s, index) => ({ index, id: s.id, label: s.label, kind: s.kind, at: s.at, user: s.user, applied: index < h.cursor })).reverse();

/**
 * The toolbar Undo menu: the newest `limit` (20) steps, newest first. An applied row undoes back through it (`target` = the index undoTo takes, `steps` = how many steps that is);
 * an undone row (redo is still possible) redoes up to and including it. -> [{ index, id, label, kind, at, applied, target, steps }]
 */
export function menuRows(h, limit = 20) {
  return rows(h).slice(0, Math.max(0, limit | 0)).map(r => ({ ...r, target: r.applied ? r.index : r.index + 1, steps: r.applied ? h.cursor - r.index : r.index + 1 - h.cursor }));
}

/** what restoring a step brings back, next to the live state: display, finish, overloaded days and the logic hash -> [{ key, then, now, same }] ('-' = not known for that snapshot) */
export function restoreRows(then, now) {
  return ['display', 'finish', 'overloaded', 'logic'].map(key => ({ key, then: then[key] == null ? '-' : then[key], now: now[key] == null ? '-' : now[key], same: then[key] != null && then[key] === now[key] }));
}

// ---- logbook: what changed between two projects, per object and field (activities, links, resources, project fields) ----
const linkText = (x) => (x.preds || []).map(l => l.id + ':' + (l.type || 'FS') + (l.lag ? (l.lag > 0 ? '+' : '') + l.lag : '')).join(' ');
const reqText = (x) => Object.entries(x.req || {}).filter(([, v]) => v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => k + '=' + v).join(' ');
const cstrText = (x) => [x.cstr, x.cstr2].filter(c => c && c.type).map(c => c.type + '@' + c.day).join(' ');
const FIELDS = [
  ['name', 'name', x => x.name || ''], ['duration', 'dur', x => x.dur], ['links', 'preds', linkText], ['resources', 'req', reqText], ['calendar', 'cal', x => x.cal || ''],
  ['status', 'status', x => x.status || 'NotStart'], ['actual start', 'actStart', x => x.actStart], ['actual finish', 'actFinish', x => x.actFinish], ['remaining', 'remain', x => x.remain],
  ['constraint', 'cstr', cstrText], ['cost', 'cost', x => x.cost], ['WBS', 'wbs', x => x.wbs || ''],
];
const show = (v) => (v == null || v === '' ? '' : String(v));

export function changesBetween(before, after, limit = 200) {
  const out = [];
  if (!before || !after || before === after) return out;
  const b = new Map((before.activities || []).map(a => [a.id, a])), a = new Map((after.activities || []).map(x => [x.id, x]));
  for (const [id, x] of b) {
    const y = a.get(id);
    if (!y) { out.push({ obj: id, field: 'activity', before: x.name || id, after: '(removed)' }); continue; }
    if (x === y) continue;
    for (const [field, , get] of FIELDS) { const p = show(get(x)), q = show(get(y)); if (p !== q) out.push({ obj: id, field, before: p, after: q }); }
  }
  for (const [id, y] of a) if (!b.has(id)) out.push({ obj: id, field: 'activity', before: '(new)', after: y.name || id });
  const rb = new Map((before.resources || []).map(r => [r.id, r])), ra = new Map((after.resources || []).map(r => [r.id, r]));
  for (const [id, r] of ra) { const o = rb.get(id); if (!o) out.push({ obj: id, field: 'resource', before: '(new)', after: r.name || id }); else if (o.cap !== r.cap) out.push({ obj: id, field: 'capacity', before: show(o.cap), after: show(r.cap) }); }
  for (const [id, r] of rb) if (!ra.has(id)) out.push({ obj: id, field: 'resource', before: r.name || id, after: '(removed)' });
  if ((before.dataDate | 0) !== (after.dataDate | 0)) out.push({ obj: 'project', field: 'data date', before: show(before.dataDate | 0), after: show(after.dataDate | 0) });
  if (before.name !== after.name) out.push({ obj: 'project', field: 'name', before: show(before.name), after: show(after.name) });
  if (before.ext !== after.ext && JSON.stringify(before.ext || {}) !== JSON.stringify(after.ext || {})) {
    const keys = new Set([...Object.keys(before.ext || {}), ...Object.keys(after.ext || {})]);
    for (const k of keys) if (JSON.stringify((before.ext || {})[k]) !== JSON.stringify((after.ext || {})[k])) out.push({ obj: 'project', field: 'data ' + k, before: '', after: '' });
  }
  return out.slice(0, limit);
}
