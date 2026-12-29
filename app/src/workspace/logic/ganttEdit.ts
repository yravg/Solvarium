// F22 Gantt interactions: the rules of the edits a planner makes on the chart, as pure functions over the day grid project.
// No React, no DOM, no state: every plan returns the EDITED project (never mutates) and the facts the UI shows; the caller commits it
// through api.commit(edited, label) so the change is one undo step and the Spider source follows (state/workspace.js wsCommit).
//
//   planMove(project, cpm, id, deltaDays, o)     bar drag: a start-no-earlier-than (SNET) at the new start, snapped to a working day
//   planDuration(project, cpm, id, endDay)       Alt-drag of the right end: whole working days, productivity preview when the activity has a volume
//   planLink(project, fromId, toId, type)        draw a link: FS, or SS / FF / SF with Shift / Ctrl / Alt; refuses loops naming the path
//   planCreate(project, day, o)                  double-click on empty chart: a 1 d activity with a SNET at that date in the nearest group
//   planDelete / planNewAfter / planUnlink / planSetNet   the row, bar and area menu commands
//   canEditBar(a, role)                          why a bar cannot be dragged (phase, complete, LOE, viewer)
//   drivingPredOf(project, cpm, id)              the driving predecessor of an activity (what the tooltip names)
//   impact(before, after)                        how many activities moved and what the finish did
//   menuModel(kind, o)                           the items of the row / bar / column / area context menus (unsupported ones are absent, not greyed)
import * as E from '../../engine/engine.js';
import { applyStructural, nextActivityId } from '../../agent/agent.ts';
import { drivingPreds } from '../../analysis/forensics/windows.ts';

export const LINK_TYPES = ['FS', 'SS', 'FF', 'SF'];
/** the table field behind a Gantt column (null = none): id, name, dur, sd -> start, fd -> finish, tf, ff, crit -> critical */
const COLS: Record<string, string> = { id: 'id', name: 'name', dur: 'dur', sd: 'start', fd: 'finish', tf: 'tf', ff: 'ff', crit: 'critical' };
export const cellKeyOf = (colKey: string): any => COLS[colKey] || null;
/** The modifier map of link drawing: none = FS, Shift = SS, Ctrl = FF, Alt = SF. */
export const linkTypeFor = (m: any = {}) => (m.alt ? 'SF' : m.ctrl || m.meta ? 'FF' : m.shift ? 'SS' : 'FS');

const calOf = (p: any, a: any) => (p.calendars && (p.calendars[(a && a.cal) || p.defaultCal] || p.calendars[p.defaultCal])) || null;
const cstrSlots = (a: any) => ['cstr', 'cstr2'].filter(k => a[k] && a[k].type);
const withAct = (project: any, id: any, fn: any) => ({ ...project, activities: project.activities.map((a: any) => (a.id === id ? fn(a) : a)) });
const byId = (project: any) => new Map<any, any>(project.activities.map((a: any) => [a.id, a]));

/** Can this bar be dragged / resized? -> { ok, reason } with reason 'viewer' | 'complete' | 'loe' | 'missing' | 'milestone' (duration only) */
export function canEditBar(a?: any, role: any = 'planner', { duration = false }: any = {}) {
  if (!a) return { ok: false, reason: 'missing' };
  if (role === 'viewer') return { ok: false, reason: 'viewer' };
  if (a.status === 'Complete') return { ok: false, reason: 'complete' };
  if (a.kind === 'LOE') return { ok: false, reason: 'loe' };
  if (duration && !(a.dur > 0)) return { ok: false, reason: 'milestone' };
  return { ok: true, reason: '' };
}

/** Put a SNET on an activity: replace an existing SNET, else take a free constraint slot. null = no slot (two other constraints). */
function withNet(a: any, day: any) {
  const net = { type: 'SNET', day };
  for (const k of cstrSlots(a)) if (a[k].type === 'SNET') return { ...a, [k]: net };
  if (!a.cstr || !a.cstr.type) return { ...a, cstr: net };
  if (!a.cstr2 || !a.cstr2.type) return { ...a, cstr2: net };
  return null;
}

/**
 * Bar drag: the activity gets a SNET at (its current start + deltaDays), snapped forward to a working day of its calendar.
 * o.startOf = the start day on screen (default the CPM early start). Dragging left of the logic date without an existing NET changes nothing, so it is refused.
 * -> { ok, reason?, day, shiftWd, startWas, edited, label }
 */
export function planMove(project: any, cpm: any, id: any, deltaDays: any, o: any = {}) {
  const a = byId(project).get(id), can = canEditBar(a, o.role);
  if (!can.ok) return { ok: false, reason: can.reason };
  const cal = calOf(project, a), start = o.startOf != null ? o.startOf : cpm.ES[id];
  if (start == null || !cal) return { ok: false, reason: 'missing' };
  const want = Math.max(0, Math.round(start + deltaDays));
  const day = a.dur > 0 ? E.snapStart(cal, want, a.dur) : want;
  const hadNet = cstrSlots(a).some(k => a[k].type === 'SNET');
  const shiftWd = E.wdBefore(cal, day) - E.wdBefore(cal, start);
  if (!hadNet && day <= (cpm.ES[id] == null ? start : cpm.ES[id])) return { ok: false, reason: 'earliest', day, shiftWd, startWas: start };
  const edited = withAct(project, id, (x: any) => withNet(x, day) || x);
  if (edited.activities.find((x: any) => x.id === id) === a) return { ok: false, reason: 'slots', day, shiftWd, startWas: start };
  return { ok: true, day, shiftWd, startWas: start, edited, label: 'Drag ' + id };
}

/**
 * Alt-drag of the right end: the new duration in whole working days of the activity calendar, from the pointer's day (exclusive finish).
 * When the activity carries a volume (a.vol, a.volUnit) the implied productivity per hour is returned before and after (volume stays fixed).
 */
export function planDuration(project: any, cpm: any, id: any, endDay: any, o: any = {}) {
  const a = byId(project).get(id), can = canEditBar(a, o.role, { duration: true });
  if (!can.ok) return { ok: false, reason: can.reason };
  const cal = calOf(project, a), S = o.startOf != null ? o.startOf : cpm.S[id];
  if (S == null || !cal) return { ok: false, reason: 'missing' };
  const dur = Math.max(1, E.wdBefore(cal, Math.max(0, Math.round(endDay))) - E.wdBefore(cal, S));
  const hpd = cal.hoursPerDay || 8;
  const prod = a.vol > 0 ? { volume: a.vol, unit: a.volUnit || '', perH: a.vol / (dur * hpd), perHWas: a.vol / (a.dur * hpd) } : null;
  if (dur === a.dur) return { ok: false, reason: 'same', dur, durWas: a.dur, prod };
  return { ok: true, dur, durWas: a.dur, prod, edited: withAct(project, id, (x: any) => ({ ...x, dur })), label: 'Resize ' + id };
}

/** A path of successors from `from` to `to` (ids, both ends included), or null. */
function pathBetween(project: any, from: any, to: any) {
  const succ = new Map<any, any[]>(project.activities.map((a: any) => [a.id, []]));
  for (const a of project.activities) for (const l of a.preds || []) if (succ.has(l.id)) succ.get(l.id)!.push(a.id);
  const prev = new Map<any, any>([[from, null]]), q = [from];
  for (let h = 0; h < q.length; h++) {
    const x = q[h];
    if (x === to) { const out: any[] = []; for (let c = to; c != null; c = prev.get(c)) out.unshift(c); return out; }
    for (const s of succ.get(x) || []) if (!prev.has(s)) { prev.set(s, x); q.push(s); }
  }
  return null;
}

/**
 * Draw a link from -> to. Refuses a self link, an unknown activity, a link that already exists with the same type and a loop
 * (reason 'loop', `path` = the loop named: to -> ... -> from -> to). A link that exists with another type is changed to the new one.
 */
export function planLink(project: any, fromId: any, toId: any, type: any = 'FS', o: any = {}) {
  const m = byId(project), a = m.get(fromId), b = m.get(toId);
  if (o.role === 'viewer') return { ok: false, reason: 'viewer' };
  if (!a || !b) return { ok: false, reason: 'missing' };
  if (fromId === toId) return { ok: false, reason: 'self' };
  if (!LINK_TYPES.includes(type)) type = 'FS';
  const loop = pathBetween(project, toId, fromId);
  if (loop) return { ok: false, reason: 'loop', path: [...loop, toId] };
  const had = (b.preds || []).find((l: any) => l.id === fromId);
  if (had && (had.type || 'FS') === type) return { ok: false, reason: 'exists' };
  const edited = withAct(project, toId, (x: any) => ({ ...x, preds: [...(x.preds || []).filter((l: any) => l.id !== fromId), { id: fromId, type, lag: had ? had.lag || 0 : 0 }] }));
  return { ok: true, type, changed: !!had, edited, label: 'Link ' + fromId + ' → ' + toId + ' ' + type };
}

/** Remove the link from -> to. */
export function planUnlink(project: any, fromId: any, toId: any) {
  const b = byId(project).get(toId);
  if (!b || !(b.preds || []).some((l: any) => l.id === fromId)) return { ok: false, reason: 'missing' };
  return { ok: true, edited: withAct(project, toId, (x: any) => ({ ...x, preds: x.preds.filter((l: any) => l.id !== fromId) })), label: 'Unlink ' + fromId + ' → ' + toId };
}

/** Start-no-earlier-than set from a menu (a date typed or picked), snapped to a working day. */
export function planSetNet(project: any, id: any, day: any, o: any = {}) {
  const a = byId(project).get(id), can = canEditBar(a, o.role);
  if (!can.ok) return { ok: false, reason: can.reason };
  const cal = calOf(project, a), d = a.dur > 0 && cal ? E.snapStart(cal, Math.max(0, Math.round(day)), a.dur) : Math.max(0, Math.round(day));
  const edited = withAct(project, id, (x: any) => withNet(x, d) || x);
  if (edited.activities.find((x: any) => x.id === id) === a) return { ok: false, reason: 'slots' };
  return { ok: true, day: d, edited, label: 'Set NET ' + id };
}

/** Double-click on empty chart: a new activity (duration 1, SNET at the clicked date snapped to a working day) at the end of the nearest group. */
export function planCreate(project: any, day: any, o: any = {}) {
  if (o.role === 'viewer') return { ok: false, reason: 'viewer' };
  const cal = calOf(project, null);
  if (!cal) return { ok: false, reason: 'missing' };
  const d = E.snapStart(cal, Math.max(0, Math.round(day)), 1);
  const id = nextActivityId(project);
  const neu: any = { id, name: o.name || 'New activity', dur: 1, preds: [], req: {}, crash: null, cal: project.defaultCal, cstr: { type: 'SNET', day: d } };
  if (o.wbs) neu.wbs = o.wbs;
  const acts = project.activities.slice();
  let at = acts.length;
  if (o.wbs) { for (let i = acts.length - 1; i >= 0; i--) if (acts[i].wbs === o.wbs) { at = i + 1; break; } }
  acts.splice(at, 0, neu);
  return { ok: true, id, day: d, edited: { ...project, activities: acts }, label: 'New ' + id };
}

/** Menu: a new activity after this one (FS). */
export function planNewAfter(project: any, id: any, o: any = {}) {
  if (o.role === 'viewer') return { ok: false, reason: 'viewer' };
  const a = byId(project).get(id); if (!a) return { ok: false, reason: 'missing' };
  const newId = nextActivityId(project);
  return { ok: true, id: newId, edited: applyStructural(project, { mode: 'after', aId: id, newId, name: 'New activity', dur: 1, req: {} }), label: 'New ' + newId + ' after ' + id };
}

/** Menu: delete an activity; its successors keep the chain (their links are bridged to its predecessors, as the agent does). */
export function planDelete(project: any, id: any, o: any = {}) {
  if (o.role === 'viewer') return { ok: false, reason: 'viewer' };
  if (!byId(project).get(id)) return { ok: false, reason: 'missing' };
  if (project.activities.length <= 1) return { ok: false, reason: 'last' };
  return { ok: true, edited: applyStructural(project, { type: 'remove', id }), label: 'Delete ' + id };
}

/** The driving predecessor of an activity from the CPM's own dates: { id, name, type, lag } or null. With several, the one that finishes last. */
export function drivingPredOf(project: any, cpm: any, id: any) {
  const m = byId(project), a = m.get(id);
  if (!a || !cpm) return null;
  let ids: any[] = [];
  try { ids = drivingPreds({ project, cpm, byId: m }, id); } catch { ids = []; }
  if (!ids.length) return null;
  ids.sort((x, y) => ((cpm.EF || cpm.F || {})[y] || 0) - ((cpm.EF || cpm.F || {})[x] || 0));
  const l = (a.preds || []).find((p: any) => p.id === ids[0]), p = m.get(ids[0]);
  return { id: ids[0], name: p ? p.name : '', type: (l && l.type) || 'FS', lag: (l && l.lag) || 0 };
}

/** What an edit did: activities whose start moved, and the finish before and after (working days). */
export function impact(before: any, after: any) {
  if (!before || !after || !before.S || !after.S) return { moved: 0, finishWd: 0 };
  let moved = 0;
  for (const id of Object.keys(after.S)) if (before.S[id] !== undefined && before.S[id] !== after.S[id]) moved++;
  return { moved, finishWd: (after.makespanWd || 0) - (before.makespanWd || 0) };
}

/**
 * The context menus. kind: 'row' | 'bar' | 'column' | 'area' | 'group'. o: { role, canProps, hasSel, columnKey, hasPredLinks, hasSuccLinks }.
 * -> [{ id, hotkey?, danger?, disabled?: reason, sep?: true, sub?: [...] }]  Items the app cannot do are not listed.
 * A viewer sees the read items, and the create / edit ones disabled with the reason 'viewer'.
 */
export function menuModel(kind: any, o: any = {}) {
  const viewer = o.role === 'viewer', off = viewer ? 'viewer' : undefined;
  const edit = (it: any) => (off ? { ...it, disabled: off } : it);
  const props = o.canProps === false ? [] : [{ id: 'props', hotkey: 'Enter' }];
  const why = { id: 'why' }; // F53: the "Why?" trace of the date, on an activity row or bar
  const sep = { sep: true };
  const filterValue = { id: 'filterValue' }; // F22 board: Filter by value (the Gantt focus filter), also open to a viewer
  if (kind === 'column') {
    return [{ id: 'autofit' }, ...(o.columnKey && o.hideable ? [{ id: 'hide' }] : []), edit({ id: 'fillDown', hotkey: 'Ctrl+D' }), sep, { id: 'sortAsc' }, { id: 'sortDesc' }, filterValue, sep, { id: 'columns' }];
  }
  if (kind === 'group') return [...props, sep, { id: 'toggleGroup' }, edit({ id: 'newAfterGroup' })];
  if (kind === 'area') {
    const clip = o.hasClip === false ? { disabled: 'noclip' } : {};
    return [
      ...props,
      { id: 'reports', sub: [{ id: 'openDiagrams' }, { id: 'openTrace' }, { id: 'openFloat' }, { id: 'openLoB' }] },
      { id: 'color', sub: [{ id: 'colorCrit' }, { id: 'colorFloat' }, { id: 'colorWbs' }, { id: 'colorRes' }, { id: 'colorNone' }] },
      { id: 'filter', sub: [{ id: 'filterNone' }, { id: 'filterNoPred' }, { id: 'filterNoSucc' }] },
      sep,
      ...(o.hasSel ? [edit({ id: 'addPerf' })] : []),
      edit({ id: 'newPhase', hotkey: 'Alt+Ins' }),
      edit({ id: 'newHere' }), ...(o.hasSel ? [edit({ id: 'delete', hotkey: 'Del', danger: true })] : []),
      sep,
      ...(o.hasSel ? [edit({ id: 'exclude' }), edit({ id: 'enclose' })] : []),
      edit({ id: 'payment' }),
      sep,
      ...(o.hasSel ? [{ id: 'copy', hotkey: 'Ctrl+C' }, edit({ id: 'cut', hotkey: 'Ctrl+X' })] : []),
      edit({ id: 'paste', hotkey: 'Ctrl+V', ...clip }),
    ];
  }
  const link = [
    { id: 'linkFrom', sub: LINK_TYPES.map(t => edit({ id: 'linkFrom' + t })) },
    edit({ id: 'linkTo' }),
    ...(o.hasPredLinks || o.hasSuccLinks ? [edit({ id: 'removeLinks', sub: [...(o.hasPredLinks ? [{ id: 'removePred' }] : []), ...(o.hasSuccLinks ? [{ id: 'removeSucc' }] : [])].map(edit) })] : []),
  ];
  const clip = o.hasClip === false ? { disabled: 'noclip' } : {};
  // the commands that act on the clicked cell exist only when the click was on one
  const cell = o.cellKey ? [edit({ id: 'clear' }), edit({ id: 'fill', hotkey: 'Ctrl+D' }), filterValue] : [];
  const rowItems = [...props, why, edit({ id: 'newAfter', hotkey: 'Ins' }), edit({ id: 'delete', hotkey: 'Del', danger: true }), sep, { id: 'copy', hotkey: 'Ctrl+C' }, edit({ id: 'paste', hotkey: 'Ctrl+V', ...clip }), ...cell, { id: 'link', sub: link }, ...(o.cellKey ? [edit({ id: 'editCell', hotkey: 'F2' })] : [])];
  if (kind === 'bar') return [...props, why, edit({ id: 'newAfter', hotkey: 'Ins' }), edit({ id: 'delete', hotkey: 'Del', danger: true }), sep, ...link, edit({ id: 'setNet' }), sep, { id: 'copy', hotkey: 'Ctrl+C' }, edit({ id: 'fill', hotkey: 'Ctrl+D' })];
  return rowItems;
}
