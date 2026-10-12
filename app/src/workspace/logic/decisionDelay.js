// Decision delay (PlanLab "what does waiting cost"): how long can a decision wait, and what does it cost when it waits longer. Pure over the engine's
// CPM: nothing here changes the schedule, the delay is tried on a copy.
//
//   decisionWindow(project, { solve, limit })  one row per open activity { id, name, es, ls, floatWd, critical }, least float first: the latest day
//                                              (ls) a decision on that work can be taken before the finish moves, and the working days it can wait
//   decisionDelay(project, id, days, { solve, cost })   hold the start of `id` back by `days` working days:
//                                              { ok, floatWd, base, after, dFinish, dFinishWd, dCost, absorbed } or { ok: false, error: <i18n key> }
// A delay is lag on every incoming link (the same device as the chat agent's "delay"); a start activity with no predecessor gets a start-no-earlier-than
// constraint, in the free constraint slot. Costs are the engine's computeCosts total (time cost + idle cost + deadline penalty).
import * as E from '../../engine/engine.js';

const open = (a) => a.status !== 'Complete' && a.kind !== 'LOE' && a.kind !== 'WBS' && a.dur > 0;

export function decisionWindow(project, { solve = E.solveCPM, limit = Infinity } = {}) {
  const res = solve(project);
  if (!res || !res.ok) return [];
  const crit = res.critical || new Set();
  return project.activities.filter(open)
    .map(a => ({ id: a.id, name: a.name, es: res.ES[a.id], ls: res.LS[a.id], floatWd: res.TF[a.id], critical: crit.has(a.id) }))
    .sort((a, b) => a.floatWd - b.floatWd || (a.id > b.id ? 1 : -1))
    .slice(0, limit);
}

function delayed(project, a, k, es) {
  let edit;
  if ((a.preds || []).length) edit = { preds: a.preds.map(l => ({ ...l, lag: (+l.lag || 0) + k })) };
  else {
    const slot = !a.cstr || a.cstr.type === 'SNET' ? 'cstr' : !a.cstr2 || a.cstr2.type === 'SNET' ? 'cstr2' : null;
    if (!slot) return null;
    edit = { [slot]: { type: 'SNET', day: (a[slot] ? a[slot].day : es) + k } };
  }
  return { ...project, activities: project.activities.map(x => (x.id === a.id ? { ...x, ...edit } : x)) };
}

export function decisionDelay(project, id, days, { solve = E.solveCPM, cost = E.computeCosts } = {}) {
  const a = project.activities.find(x => x.id === id);
  if (!a) return { ok: false, error: 'ws.plp.err.unknown_act' };
  const d = Number(days);
  if (days === '' || days == null || !Number.isFinite(d) || d < 0) return { ok: false, error: 'ws.plp.err.bad_days' };
  if (a.actStart != null || a.status === 'Complete') return { ok: false, error: 'ws.plp.err.started' };
  const base = solve(project);
  if (!base || !base.ok) return { ok: false, error: 'ws.plp.err.no_cpm' };
  const k = Math.round(d), edited = delayed(project, a, k, base.ES[id]);
  if (!edited) return { ok: false, error: 'ws.plp.err.cant_delay' };
  const res = solve(edited);
  if (!res || !res.ok) return { ok: false, error: 'ws.plp.err.no_cpm' };
  const side = (p, r) => ({ finish: r.makespan, finishWd: r.makespanWd, total: cost(p, r).total });
  const b = side(project, base), x = side(edited, res);
  return { ok: true, id, days: k, floatWd: base.TF[id], base: b, after: x, dFinish: x.finish - b.finish, dFinishWd: x.finishWd - b.finishWd, dCost: x.total - b.total, absorbed: x.finishWd === b.finishWd };
}
