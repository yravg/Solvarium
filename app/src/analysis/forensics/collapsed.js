// CLAIMS-10 (WF-T19) collapsed as-built / but-for: AACE 29R-03 MIP 3.8 (modelled, subtractive, single simulation). The as-built (the open
// update) is turned into a logic model of as-built durations, the delay events' fragnet activities are taken out of a copy, and the copy is
// solved again: the finish moves earlier by the days those events added ("but for" them). Pure, deterministic; the source is never changed.
//
// Contract
//   asBuiltModel(project) -> project copy: a complete activity's duration = its actual working days (actual start to actual finish on its
//     calendar), an activity in progress = working days done to the data date + its remaining duration; progress cleared, data date 0, logic kept
//   collapse(rev, events, { only? }) -> { ok: true, method, model: { finish }, actual: { finish }, fidelityWd, butFor: { finish, wd }, deltaWd,
//     removed: [{ id, title, tag, acts: [ids] }], missing: [{ id, title, tag }], each: [{ id, title, tag, deltaWd }] } | { ok: false, reason }
//     rev = { project, startDate, label } (rev.js shape: the as-built / latest update); events = the delay event log (tia.js event shape).
//     An event is "in the as-built" when activities carry its id (tia.js insertFragnets sets a.tia, wbs 'TIA <id>'). Removing an activity
//     bridges its logic: each predecessor of it drives each successor of it directly, with the successor's link type and lag.
//     deltaWd: working days from the model finish to the collapsed finish (negative = earlier). fidelityWd: model finish minus the actual finish
//     of the update (0 = the model reproduces the as-built). each: every removed event alone.
//     reason: 'no-events' (no event is in the as-built) | 'no-solve' (the model does not schedule: a loop, bad data).
//   MIP_COLLAPSED, MIP_COLLAPSED_NOTE
import * as E from '../../engine/engine.js';
import { prep, finishActivity, finishIso, wdDiff } from './rev.js';

export const MIP_COLLAPSED = 'AACE 29R-03 MIP 3.8 (modelled, subtractive, single simulation)';
export const MIP_COLLAPSED_NOTE = 'MIP 3.9 (subtractive, multiple base: one collapse per update window) is not run here; it needs each window\'s own as-built.';

const calOf = (p, a) => p.calendars[(a && a.cal) || p.defaultCal] || p.calendars[p.defaultCal];
export function asBuiltModel(project) {
  const dd = project.dataDate | 0;
  const acts = project.activities.map(a => {
    const b = { ...a, preds: (a.preds || []).map(x => ({ ...x })), req: { ...(a.req || {}) } }, cal = calOf(project, a);
    if (a.status === 'Complete' && a.actStart != null && a.actFinish != null) b.dur = Math.max(0, E.wdBetween(cal, a.actStart, a.actFinish));
    else if (a.status === 'Active' && a.actStart != null) b.dur = Math.max(0, E.wdBetween(cal, a.actStart, dd)) + Math.max(0, a.remain ?? a.dur);
    for (const k of ['status', 'actStart', 'actFinish', 'remain', 'pct']) delete b[k];
    return b;
  });
  return { ...project, dataDate: 0, activities: acts };
}

const eventActs = (p, ev) => p.activities.filter(a => a.tia === ev.id || a.wbs === 'TIA ' + ev.id).map(a => a.id);
function withoutActs(p, ids) {
  const gone = new Set(ids), byId = new Map(p.activities.map(a => [a.id, a]));
  const predsOf = (id, seen = new Set()) => { // the live predecessors of a removed activity, through chains of removed ones
    const out = [];
    for (const l of (byId.get(id) || {}).preds || []) { if (seen.has(l.id)) continue; seen.add(l.id); if (gone.has(l.id)) out.push(...predsOf(l.id, seen)); else out.push(l.id); }
    return out;
  };
  const acts = p.activities.filter(a => !gone.has(a.id)).map(a => {
    const keep = [], seen = new Set();
    const put = (l) => { const k = l.id + '|' + (l.type || 'FS'); if (seen.has(k)) return; seen.add(k); keep.push(l); };
    for (const l of a.preds || []) { if (!gone.has(l.id)) put(l); else for (const q of predsOf(l.id)) put({ id: q, type: l.type || 'FS', lag: l.lag || 0 }); }
    return { ...a, preds: keep };
  });
  return { ...p, activities: acts };
}

export function collapse(rev, events, { only = null } = {}) {
  let base; try { base = prep(rev); } catch { return { ok: false, reason: 'no-solve' }; }
  const pick = (events || []).filter(ev => !only || only(ev));
  const removed = [], missing = [];
  for (const ev of pick) { const ids = eventActs(rev.project, ev); (ids.length ? removed : missing).push({ id: ev.id, title: ev.title || '', tag: ev.tag || 'neutral', ...(ids.length ? { acts: ids } : {}) }); }
  if (!removed.length) return { ok: false, reason: 'no-events', missing };
  const model = asBuiltModel(rev.project), solve = (p, label) => { try { return prep({ ...rev, project: p, label, cpm: undefined, byId: undefined }); } catch { return null; } };
  const M = solve(model, 'as-built model');
  if (!M) return { ok: false, reason: 'no-solve' };
  const end = (r) => finishIso(r, finishActivity(r)), mFin = end(M), aFin = end(base);
  const cut = (evs) => solve(withoutActs(model, evs.flatMap(e => e.acts)), 'collapsed');
  const C = cut(removed);
  if (!C) return { ok: false, reason: 'no-solve' };
  const cFin = end(C), wd = (a, b) => wdDiff(M, a, b);
  const each = removed.map(e => { const x = cut([e]); return { id: e.id, title: e.title, tag: e.tag, deltaWd: x ? wd(mFin, end(x)) : null }; });
  return { ok: true, method: MIP_COLLAPSED, note: MIP_COLLAPSED_NOTE, model: { finish: mFin }, actual: { finish: aFin }, fidelityWd: wd(aFin, mFin),
    butFor: { finish: cFin }, deltaWd: wd(mFin, cFin), removed, missing, each };
}
