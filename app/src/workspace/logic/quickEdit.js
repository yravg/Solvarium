// Quick edits of a selection (U06 mini toolbar, context menus, hotkeys) and the drops of U07, as pure plans over the day-grid project. Every plan returns the
// EDITED project (never mutates) and the facts the UI shows; the caller commits it through api.commit(edited, label): one gesture = one undo step.
// Single-activity rules (loops, viewer, complete, LOE) come from ganttEdit.js, so a bulk edit refuses exactly what the Gantt refuses.
//
//   selectionSum(project, ids)                      -> { n, wd, parts: [{ id, dur }] }              the status-bar chip "3 rows · 27 wd"
//   linkSelected(project, cpm, ids, o)              -> chain FS in start order (loops and existing links skipped, listed)
//   unlinkSelected(project, ids)                    -> every link between two selected activities removed
//   setDurations(project, ids, dur, o)              -> whole working days, complete / LOE / viewer refused
//   delayActivities(project, cpm, ids, wd, o)       -> +wd lag on every incoming link; an activity with no predecessor gets a SNET wd later
//   duplicateActivities(project, ids, o)            -> copies placed after the last selected row (o.after: after that row, paste), links of the original kept
//   deleteActivities(project, ids, o)               -> the successors keep the chain (as the Gantt delete does)
//   newAfter(project, id, o)                        -> a new activity after one
//   resourcesOf / assignResource(project, ids, resId, o) / assignPreview(project, ids, resId, o)   U07 resource chip onto a bar: add (+units) or replace
//   moveRow(project, id, target, o) / canMoveRow(project, id, target, o)    U07 re-order and re-parent in the WBS (WBS only: links, dates and float do not change)
//   mentionText(ids, project)                       -> '#A14 #A15' (the Agent's mention format)
//   dropReason(kind, o)                             -> the text key a forbidden drop shows
import * as E from '../../engine/engine.js';
import { planLink, planUnlink, planNewAfter, planDelete, planSetNet, canEditBar } from './ganttEdit.js';
import { nextActivityId } from '../../agent/agent.js';

const idsOf = (project) => new Set(project.activities.map(a => a.id));
const clean = (project, ids) => { const have = idsOf(project); return [...new Set((ids || []).filter(i => have.has(i)))]; };
const withActs = (project, fn) => ({ ...project, activities: project.activities.map(fn) });
const calOf = (p, a) => (p.calendars && (p.calendars[(a && a.cal) || p.defaultCal] || p.calendars[p.defaultCal])) || null;
const fail = (reason, extra) => ({ ok: false, reason, ...(extra || {}) });

export function selectionSum(project, ids) {
  const set = new Set(ids || []);
  const parts = project.activities.filter(a => set.has(a.id)).map(a => ({ id: a.id, dur: a.dur | 0 }));
  return { n: parts.length, wd: parts.reduce((s, p) => s + p.dur, 0), parts };
}

export function linkSelected(project, cpm, ids, o = {}) {
  if (o.role === 'viewer') return fail('viewer');
  const sel = clean(project, ids);
  if (sel.length < 2) return fail('two');
  const order = new Map(project.activities.map((a, i) => [a.id, i]));
  const start = (id) => (cpm && cpm.S && cpm.S[id] != null ? cpm.S[id] : 0);
  sel.sort((a, b) => start(a) - start(b) || order.get(a) - order.get(b));
  let cur = project; const made = [], skipped = [];
  for (let i = 1; i < sel.length; i++) {
    const pl = planLink(cur, sel[i - 1], sel[i], o.type || 'FS', { role: o.role });
    if (pl.ok) { cur = pl.edited; made.push({ from: sel[i - 1], to: sel[i] }); } else skipped.push({ from: sel[i - 1], to: sel[i], reason: pl.reason });
  }
  if (!made.length) return fail(skipped.every(s => s.reason === 'exists') ? 'exists' : 'nolink', { skipped });
  return { ok: true, edited: cur, made, skipped, label: 'Link ' + sel.length + ' activities' };
}

export function unlinkSelected(project, ids, o = {}) {
  if (o.role === 'viewer') return fail('viewer');
  const set = new Set(clean(project, ids));
  let cur = project; const removed = [];
  for (const a of project.activities) for (const l of a.preds || []) if (set.has(a.id) && set.has(l.id)) { const pl = planUnlink(cur, l.id, a.id); if (pl.ok) { cur = pl.edited; removed.push({ from: l.id, to: a.id }); } }
  if (!removed.length) return fail('nolinks');
  return { ok: true, edited: cur, removed, label: 'Unlink ' + removed.length + (removed.length === 1 ? ' link' : ' links') };
}

export function setDurations(project, ids, dur, o = {}) {
  if (o.role === 'viewer') return fail('viewer');
  const d = Math.round(Number(dur));
  if (!Number.isFinite(d) || d < 0 || d > 9999) return fail('bad');
  const sel = new Set(clean(project, ids)); const done = [], refused = [];
  const edited = withActs(project, a => {
    if (!sel.has(a.id)) return a;
    const can = canEditBar(a, o.role);
    if (!can.ok) { refused.push({ id: a.id, reason: can.reason }); return a; }
    if ((d === 0) !== (a.dur === 0) && a.kind === 'LOE') { refused.push({ id: a.id, reason: 'loe' }); return a; }
    if (a.dur === d) return a;
    done.push(a.id); return { ...a, dur: d };
  });
  if (!done.length) return fail(refused.length ? refused[0].reason : 'same', { refused });
  return { ok: true, edited, changed: done, refused, label: 'Duration ' + d + ' wd on ' + (done.length === 1 ? done[0] : done.length + ' activities') };
}

export function delayActivities(project, cpm, ids, wd, o = {}) {
  if (o.role === 'viewer') return fail('viewer');
  const d = Math.round(Number(wd));
  if (!Number.isFinite(d) || d === 0 || Math.abs(d) > 9999) return fail('bad');
  const sel = new Set(clean(project, ids)); const changed = [];
  let cur = withActs(project, a => {
    if (!sel.has(a.id) || !(a.preds || []).length || canEditBar(a, o.role).ok === false) return a;
    changed.push(a.id);
    return { ...a, preds: a.preds.map(l => ({ ...l, lag: (l.lag || 0) + d })) };
  });
  for (const id of sel) {
    const a = project.activities.find(x => x.id === id);
    if ((a.preds || []).length || !canEditBar(a, o.role).ok || !cpm || cpm.S[id] == null) continue;
    const cal = calOf(project, a);
    const day = cal ? E.snapStart(cal, Math.max(0, cpm.S[id] + d), Math.max(1, a.dur)) : Math.max(0, cpm.S[id] + d);
    const pl = planSetNet(cur, id, day, { role: o.role });
    if (pl.ok) { cur = pl.edited; changed.push(id); }
  }
  if (!changed.length) return fail('nothing');
  return { ok: true, edited: cur, changed, label: 'Delay ' + (d > 0 ? '+' : '') + d + ' wd on ' + (changed.length === 1 ? changed[0] : changed.length + ' activities') };
}

export function duplicateActivities(project, ids, o = {}) {
  if (o.role === 'viewer') return fail('viewer');
  const sel = clean(project, ids);
  if (!sel.length) return fail('none');
  const set = new Set(sel);
  const acts = project.activities.slice();
  const picked = acts.filter(a => set.has(a.id));
  let last = -1; acts.forEach((a, i) => { if (set.has(a.id)) last = i; });
  let cur = { ...project, activities: acts };
  const made = [];
  const copies = picked.map(a => {
    const id = nextActivityId(cur);
    cur = { ...cur, activities: [...cur.activities, { id, name: a.name, dur: 0, preds: [], req: {} }] }; // reserve the id so the next copy gets the next number
    made.push(id);
    const { codes, status, remain, pct, ...rest } = a; void codes; void status; void remain; void pct;
    return { ...rest, id, name: a.name + ' (copy)', preds: (a.preds || []).map(l => ({ ...l })), req: { ...(a.req || {}) } };
  });
  const ai = o.after ? acts.findIndex(a => a.id === o.after) : -1;
  const out = acts.slice(); out.splice(ai >= 0 ? ai + 1 : last + 1, 0, ...copies);
  return { ok: true, edited: { ...project, activities: out }, ids: made, label: 'Duplicate ' + (sel.length === 1 ? sel[0] : sel.length + ' activities') };
}

export function deleteActivities(project, ids, o = {}) {
  if (o.role === 'viewer') return fail('viewer');
  const sel = clean(project, ids);
  if (!sel.length) return fail('none');
  if (sel.length >= project.activities.length) return fail('last');
  let cur = project;
  for (const id of sel) { const pl = planDelete(cur, id, { role: o.role }); if (!pl.ok) return pl; cur = pl.edited; }
  return { ok: true, edited: cur, removed: sel, label: 'Delete ' + (sel.length === 1 ? sel[0] : sel.length + ' activities') };
}

export const newAfter = (project, id, o = {}) => planNewAfter(project, id, o);

// ---------------------------------------------------------------- U07: resources onto activities
export const resourcesOf = (project) => (project.resources || []).map(r => ({ id: r.id, name: r.name, cap: r.cap, color: r.color || null }));

/** Assign a resource: add = +units (default 1) on the activity's own line, replace = it becomes the activity's only resource at `units`. */
export function assignResource(project, ids, resId, o = {}) {
  if (o.role === 'viewer') return fail('viewer');
  if (!(project.resources || []).some(r => r.id === resId)) return fail('nores');
  const units = Math.max(1, Math.round(Number(o.units) || 1));
  const sel = new Set(clean(project, ids)); const changed = [];
  const edited = withActs(project, a => {
    if (!sel.has(a.id)) return a;
    if (a.dur === 0 || a.kind === 'LOE' || a.status === 'Complete') return a;
    changed.push(a.id);
    const req = o.replace ? { [resId]: units } : { ...(a.req || {}), [resId]: ((a.req || {})[resId] || 0) + units };
    return { ...a, req };
  });
  if (!changed.length) return fail('nowork');
  return { ok: true, edited, changed, units, replace: !!o.replace, label: (o.replace ? 'Assign ' : 'Add ') + resId + ' ' + (o.replace ? '' : '+') + units + ' to ' + (changed.length === 1 ? changed[0] : changed.length + ' activities') };
}

const peakOf = (u) => { let m = 0; if (u) for (let t = 0; t < u.length; t++) if (u[t] > m) m = u[t]; return m; };
const overDays = (u, cap) => { let n = 0; if (u) for (let t = 0; t < u.length; t++) if (u[t] > cap) n++; return n; };
/** What a drop would do to one resource before it happens, from the engine's own CPM of the edited project. */
export function assignPreview(project, cpm, ids, resId, o = {}) {
  const pl = assignResource(project, ids, resId, o);
  if (!pl.ok) return pl;
  const after = E.solveCPM(pl.edited), r = project.resources.find(x => x.id === resId), base = cpm && cpm.usage ? cpm : E.solveCPM(project);
  if (!after.ok) return fail('solve');
  const id = pl.changed[0], a0 = project.activities.find(x => x.id === id), a1 = pl.edited.activities.find(x => x.id === id);
  return {
    ok: true, plan: pl, cap: r.cap, units: pl.units, replace: pl.replace,
    reqBefore: { ...(a0.req || {}) }, reqAfter: { ...(a1.req || {}) },
    peakBefore: peakOf(base.usage[resId]), peakAfter: peakOf(after.usage[resId]),
    overBefore: overDays(base.usage[resId], r.cap), overAfter: overDays(after.usage[resId], r.cap),
    finishBefore: base.makespanWd, finishAfter: after.makespanWd,
  };
}

// ---------------------------------------------------------------- U07: re-order and re-parent in the WBS
/**
 * target = { before: id } | { after: id } | { wbs: name } (end of that phase; null / '' = no phase).
 * Refused: viewer, a row onto itself, an unknown row, a completed activity. WBS only: no link, duration or constraint changes.
 */
export function canMoveRow(project, id, target, o = {}) {
  if (o.role === 'viewer') return { ok: false, reason: 'viewer' };
  const m = new Map(project.activities.map(a => [a.id, a]));
  if (!m.has(id)) return { ok: false, reason: 'missing' };
  const ref = target && (target.before || target.after);
  if (ref === id) return { ok: false, reason: 'self' };
  if (ref && !m.has(ref)) return { ok: false, reason: 'missing' };
  return { ok: true, reason: '' };
}
export function moveRow(project, id, target, o = {}) {
  const can = canMoveRow(project, id, target, o);
  if (!can.ok) return fail(can.reason);
  const acts = project.activities.slice();
  const from = acts.findIndex(a => a.id === id), a = acts[from];
  acts.splice(from, 1);
  let wbs = a.wbs || null, at = acts.length;
  if (target.before || target.after) {
    const ri = acts.findIndex(x => x.id === (target.before || target.after));
    wbs = acts[ri].wbs || null; at = target.before ? ri : ri + 1;
  } else if ('wbs' in target) {
    wbs = target.wbs || null;
    for (let i = acts.length - 1; i >= 0; i--) if ((acts[i].wbs || null) === wbs) { at = i + 1; break; }
  }
  if (o.keepWbs) wbs = a.wbs || null;   // Shift: re-order only, the row keeps its phase
  const { wbs: old, ...rest } = a; void old;
  const moved = wbs ? { ...rest, wbs } : rest;
  acts.splice(at, 0, moved);
  const same = acts.every((x, i) => x === project.activities[i]) || (acts.map(x => x.id).join() === project.activities.map(x => x.id).join() && (a.wbs || null) === wbs);
  if (same) return fail('same');
  const reparented = (a.wbs || null) !== wbs;
  return { ok: true, edited: { ...project, activities: acts }, wbs, from: a.wbs || null, reparented, label: (reparented ? 'Move ' + id + ' to ' + (wbs || 'no phase') : 'Reorder ' + id) };
}

/** One step up or down among the rows (keyboard alternative: Alt+Up / Alt+Down); crossing the edge of a phase re-parents. */
export function stepRow(project, id, dir, o = {}) {
  const i = project.activities.findIndex(a => a.id === id);
  if (i < 0) return fail('missing');
  const j = i + (dir < 0 ? -1 : 1);
  if (j < 0 || j >= project.activities.length) return fail('edge');
  return moveRow(project, id, dir < 0 ? { before: project.activities[j].id } : { after: project.activities[j].id }, o);
}

export const mentionText = (ids) => (ids || []).map(i => (/^[A-Za-z0-9_.-]+$/.test(i) ? '#' + i : '#"' + i + '"')).join(' ');

/** The i18n key of a forbidden drop: kind 'resource' | 'row' | 'file'; reason from the plan or check. */
export const dropReason = (kind, reason) => 'ws.dnd.no_' + kind + '_' + reason;
