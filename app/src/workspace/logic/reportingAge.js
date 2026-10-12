// Reporting age (PlanLab: "how old is the status you are looking at"): the gap between the day the plan is read and the day its status was taken,
// for the project (data date) and for each running activity (its own status date after a Partial update, else the data date), plus the work that
// should have started by now and has no report. Pure: day indices on the engine's grid, finish exclusive, as in analysis/progress/status.js.
//
//   reportingAge(project, { today, staleDays, solve }) -> { ok, dataDay, today, age, level, staleDays, active, staleCount, missing }
//     level   fresh up to `staleDays` (default 7), stale up to twice that, overdue beyond
//     active  running activities { id, name, asOf, age, stale }, oldest first
//     missing not started, no actual start, planned start before `today`: { id, name, plannedStart, lateBy }, latest first
//   or { ok: false, error: <i18n key> }
import * as E from '../../engine/engine.js';

export function reportingAge(project, { today, staleDays = 7, solve = E.solveCPM } = {}) {
  const dataDay = Number.isInteger(project.dataDate) && project.dataDate > 0 ? project.dataDate : 0;
  const t = Number(today), lim = Number.isFinite(+staleDays) && +staleDays >= 0 ? Math.round(+staleDays) : 7;
  if (today === '' || today == null || !Number.isFinite(t) || t < dataDay) return { ok: false, error: 'ws.plp.err.bad_today' };
  const res = solve(project);
  if (!res || !res.ok) return { ok: false, error: 'ws.plp.err.no_cpm' };
  const age = t - dataDay;
  const active = project.activities.filter(a => a.status === 'Active')
    .map(a => { const asOf = a.progDate != null ? a.progDate : dataDay; return { id: a.id, name: a.name, asOf, age: Math.max(0, t - asOf), stale: t - asOf > lim }; })
    .sort((a, b) => b.age - a.age || (a.id > b.id ? 1 : -1));
  const missing = project.activities.filter(a => !a.status && a.actStart == null && a.dur > 0 && a.kind !== 'LOE' && a.kind !== 'WBS' && res.S[a.id] < t)
    .map(a => ({ id: a.id, name: a.name, plannedStart: res.S[a.id], lateBy: t - res.S[a.id] }))
    .sort((a, b) => b.lateBy - a.lateBy || (a.id > b.id ? 1 : -1));
  return { ok: true, dataDay, today: t, age, level: age <= lim ? 'fresh' : age <= 2 * lim ? 'stale' : 'overdue', staleDays: lim, active, staleCount: active.filter(r => r.stale).length, missing };
}
