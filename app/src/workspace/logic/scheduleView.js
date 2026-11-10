// Schedule view models (PlanLab parity, F84): the Change column and changed rows (GNT-004, GNT-005), the critical path comparison
// (GNT-016), an inserted fragnet with its tie-in links, ghost bars and finish shift (GNT-020..022), the search over activities, codes,
// resources and WBS (GNT-014), the left views (GNT-015), the Effort / Cost cards (GNT-012), the row window of a virtualised grid
// (GNT-017) and the grid keys (GNT-019). Pure: plans come in as { project, res } where res is an engine CPM result ({ S, F, critical,
// makespan }); the reference plan is the baseline or the scenario's parent. Deltas are WORKING days of the activity's own calendar.
import { wdBetween } from '../../engine/engine.js';
import { finishShift, finishActivityId } from './finishShift.js';

import { actFinishDay } from '../../util/finishDay.js';
const has = (c, id) => !!c && (c.has ? c.has(id) : !!c[id]);
const calOf = (project, a) => project.calendars && (project.calendars[a.cal || project.defaultCal] || project.calendars[project.defaultCal]);
/** signed working days from day `a` to day `b` on `cal` (elapsed days without a calendar) */
export const wdDelta = (cal, a, b) => (!cal ? b - a : b >= a ? wdBetween(cal, a, b) : -wdBetween(cal, b, a));
/** a delta as the Change column prints it: one decimal, a sign and an arrow, so the colour is never the only cue (NFR-014) */
export function fmtDelta(d) {
  if (d == null || Number.isNaN(d)) return { text: '', arrow: '', tone: 'none' };
  const tone = d > 0 ? 'late' : d < 0 ? 'early' : 'same';
  return { text: (d > 0 ? '+' : d < 0 ? '−' : '') + Math.abs(d).toFixed(1), arrow: d > 0 ? '↑' : d < 0 ? '↓' : '', tone };
}
const lastDay = (a, f) => actFinishDay(a, f);

/** One row per activity of the current plan against the reference plan: start / finish delta, what changed (bold), old -> new dates,
 *  the green status dot of a changed row and the ghost bar (the reference position) of a moved one. */
export function changeRows(cur, ref, fmtDate = String) {
  const old = new Map(ref.project.activities.map(a => [a.id, a]));
  return cur.project.activities.map(a => {
    const o = old.get(a.id), S = cur.res.S[a.id], F = cur.res.F[a.id];
    if (!o || ref.res.S[a.id] === undefined) return { id: a.id, name: a.name, isNew: true, changed: true, dot: 'green', dS: null, dF: null, start: fmtDelta(null), finish: fmtDelta(null), bold: { start: true, finish: true, dur: true }, startText: fmtDate(S), finishText: fmtDate(lastDay(a, F)), ghost: null };
    const cal = calOf(cur.project, a), rS = ref.res.S[a.id], rF = ref.res.F[a.id];
    const dS = wdDelta(cal, rS, S), dF = wdDelta(cal, rF, F);
    const bold = { start: S !== rS, finish: F !== rF, dur: a.dur !== o.dur };
    const changed = bold.start || bold.finish || bold.dur;
    const arrow = (was, now) => (was === now ? fmtDate(now) : fmtDate(was) + ' → ' + fmtDate(now));
    return {
      id: a.id, name: a.name, isNew: false, changed, dot: changed ? 'green' : null, dS, dF, start: fmtDelta(dS), finish: fmtDelta(dF), bold,
      startText: arrow(rS, S), finishText: arrow(lastDay(o, rF), lastDay(a, F)), durText: bold.dur ? o.dur + ' → ' + a.dur : String(a.dur),
      ghost: bold.start || bold.finish ? { S: rS, F: rF } : null,
    };
  });
}

/** Critical path of A, of B and of both: mark 'both' | 'removed' (on A only) | 'added' (on B only), in B's start order. */
export function critCompare(a, b) {
  const names = new Map([...a.project.activities, ...b.project.activities].map(x => [x.id, x.name]));
  const ids = [...names.keys()].filter(id => has(a.res.critical, id) || has(b.res.critical, id));
  const at = (id) => (b.res.S[id] !== undefined ? b.res.S[id] : a.res.S[id]);
  const rows = ids.map(id => { const inA = has(a.res.critical, id), inB = has(b.res.critical, id); return { id, name: names.get(id), inA, inB, mark: inA && inB ? 'both' : inA ? 'removed' : 'added' }; })
    .sort((x, y) => at(x.id) - at(y.id) || (x.id < y.id ? -1 : 1));
  const n = (m) => rows.filter(r => r.mark === m).length;
  return { rows, counts: { a: rows.filter(r => r.inA).length, b: rows.filter(r => r.inB).length, both: n('both'), added: n('added'), removed: n('removed') } };
}

/** An inserted fragnet: the new activities (fill and tag 'fragnet'), the tie-in links between the fragnet and the host network, the
 *  affected host activities with their pre-insertion ghost bar and shift, and the finish milestone shift with the recoloured critical path. */
export function fragnetView(before, after, fmtDate = String, unit = 'd') {
  const was = new Set(before.project.activities.map(a => a.id));
  const fragIds = after.project.activities.filter(a => !was.has(a.id)).map(a => a.id), frag = new Set(fragIds);
  const tieIns = [];
  for (const a of after.project.activities) for (const l of a.preds || []) if (frag.has(a.id) !== frag.has(l.id)) tieIns.push({ from: l.id, to: a.id, type: l.type || 'FS', lag: l.lag || 0, color: 'tie' });
  const rows = changeRows(after, before, fmtDate);
  const fin = finishShift(before.res, after.res, unit);
  const hue = new Set(fin.newlyCritical);
  return {
    fragIds, tieIns,
    bars: after.project.activities.map(a => ({ id: a.id, fill: frag.has(a.id) ? 'fragnet' : has(after.res.critical, a.id) ? 'critical' : 'normal', tag: frag.has(a.id) ? 'fragnet' : null, recoloured: !frag.has(a.id) && hue.has(a.id) })),
    affected: rows.filter(r => !r.isNew && r.changed),
    finish: { ...fin, id: finishActivityId(after.project, after.res) },
  };
}

/** Search box: activities (id, name), activity codes, resources and WBS; every hit lists the activities it stands for. */
export function searchSchedule(project, query, limit = 200) {
  const q = String(query == null ? '' : query).trim().toLowerCase();
  if (!q) return [];
  const hit = (s) => String(s == null ? '' : s).toLowerCase().includes(q), hits = [], acts = project.activities;
  for (const a of acts) if (hit(a.id) || hit(a.name)) hits.push({ kind: 'activity', id: a.id, label: a.name, ids: [a.id] });
  const group = (kind, keysOf, labelOf = (k) => k) => {
    const m = new Map();
    for (const a of acts) for (const k of keysOf(a)) if (k != null && k !== '') { if (!m.has(k)) m.set(k, []); m.get(k).push(a.id); }
    for (const [k, ids] of m) if (hit(k) || hit(labelOf(k))) hits.push({ kind, id: k, label: labelOf(k), ids });
  };
  group('code', (a) => a.codes || []);
  const rn = new Map((project.resources || []).map(r => [r.id, r.name]));
  group('resource', (a) => Object.keys(a.req || {}).filter(r => a.req[r] > 0), (k) => rn.get(k) || k);
  group('wbs', (a) => [a.wbs]);
  return hits.slice(0, limit);
}

export const LEFT_VIEWS = ['activities', 'resources', 'roles', 'wbs', 'codes', 'udfs'];
/** Left views: the activities grouped by resource, role (resource.role), WBS, activity code or user field value (project.ext.F49). */
export function leftView(project, kind) {
  const acts = project.activities, res = project.resources || [];
  if (kind === 'activities') return [{ key: '', label: '', ids: acts.map(a => a.id) }];
  const m = new Map(), put = (key, label, id) => { if (!m.has(key)) m.set(key, { key, label, ids: [] }); m.get(key).ids.push(id); };
  const uf = (project.ext && project.ext.F49) || {}, fields = uf.fields || [], vals = uf.values || {};
  for (const a of acts) {
    const used = res.filter(r => a.req && a.req[r.id] > 0);
    if (kind === 'resources') { if (used.length) for (const r of used) put(r.id, r.name || r.id, a.id); else put('', '', a.id); }
    else if (kind === 'roles') { const roles = [...new Set(used.map(r => r.role || ''))]; for (const r of roles.length ? roles : ['']) put(r, r, a.id); }
    else if (kind === 'wbs') put(a.wbs || '', a.wbs || '', a.id);
    else if (kind === 'codes') { const cs = a.codes && a.codes.length ? a.codes : ['']; for (const c of cs) put(c, c, a.id); }
    else if (kind === 'udfs') { const v = vals[a.id] || {}; let any = false; for (const f of fields) if (v[f.id] != null && v[f.id] !== '') { any = true; put(f.id + '=' + v[f.id], (f.name || f.id) + ': ' + v[f.id], a.id); } if (!any) put('', '', a.id); }
    else return [];
  }
  return [...m.values()].sort((x, y) => (x.key === '' ? 1 : y.key === '' ? -1 : x.label < y.label ? -1 : 1));
}

/** Effort and Cost cards: effort = resource unit-days of the plan, cost = the engine's total; `ref` adds the change since the reference. */
export function kpiCards(E, cur, ref = null) {
  const effort = (p) => p.activities.reduce((s, a) => s + (a.dur || 0) * Object.values(a.req || {}).reduce((t, n) => t + (+n || 0), 0), 0);
  const cost = (x) => E.computeCosts(x.project, x.res).total;
  const card = (key, v, r) => ({ key, value: v, delta: r == null ? null : v - r });
  return [card('effort', effort(cur.project), ref && effort(ref.project)), card('cost', cost(cur), ref && cost(ref))];
}

/** The rows a virtualised grid draws: only the window in view plus `over` rows each side, whatever the row count (1,000,000 rows = the same work). */
export function rowWindow(n, rowH, scrollTop, viewH, over = 8) {
  const from = Math.max(0, Math.min(n, Math.floor(scrollTop / rowH) - over)), to = Math.max(from, Math.min(n, Math.ceil((scrollTop + viewH) / rowH) + over));
  return { from, to, padTop: from * rowH, padBottom: (n - to) * rowH };
}

/** Grid keys: arrows move the selection, Enter starts / commits the edit, Esc cancels it, Ctrl+Z asks for undo. state = { row, n, editing }. */
export function gridKey(state, key) {
  const { row, n, editing } = state;
  if (key === 'Ctrl+Z') return editing ? { state } : { state, undo: true };
  if (editing) return key === 'Enter' ? { state: { ...state, editing: false }, commit: true } : key === 'Esc' ? { state: { ...state, editing: false }, cancel: true } : { state };
  if (key === 'Down' || key === 'Up') return { state: { ...state, row: Math.max(0, Math.min(n - 1, row + (key === 'Down' ? 1 : -1))) } };
  if (key === 'Enter' && n > 0) return { state: { ...state, editing: true } };
  return { state };
}
