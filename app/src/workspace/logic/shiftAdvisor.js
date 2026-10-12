// Shift advisor (PlanLab "where does an extra shift pay"): for each critical activity, what a second shift buys. A second shift raises the daily output
// by `factor` (2 = twice the output), so the duration becomes ceil(dur / factor) working days; the crew works at `premium` extra on its daily rate for those
// days (0.5 = time and a half). Pure over the engine's CPM with a duration override: the project is never edited.
//
//   shiftAdvisor(project, { factor, premium, limit, solve, cost }) -> { ok, factor, premium, rows } or { ok: false, error: <i18n key> }
//   rows: { id, name, dur, newDur, gainWd, extraCost, saving, net }, best net benefit first
//     gainWd     working days the finish moves earlier when only this activity gets the shift (0 gain rows are left out)
//     extraCost  premium x daily crew rate (units x resource rate) x newDur
//     saving     time cost and deadline penalty the shorter finish avoids (computeCosts timeCost + penalty)
//     net        saving - extraCost
// The idle cost of resources is left out on purpose: it needs a levelled plan, and this advice reads the logic-only CPM.
import * as E from '../../engine/engine.js';

export function shiftAdvisor(project, { factor = 2, premium = 0.5, limit = 5, solve = E.solveCPM, cost = E.computeCosts } = {}) {
  if (!(Number(factor) > 1)) return { ok: false, error: 'ws.plp.err.bad_factor' };
  if (!(Number(premium) >= 0)) return { ok: false, error: 'ws.plp.err.bad_premium' };
  const base = solve(project);
  if (!base || !base.ok) return { ok: false, error: 'ws.plp.err.no_cpm' };
  const rate = Object.fromEntries((project.resources || []).map(r => [r.id, r.rate || 0]));
  const timeAndPenalty = (r) => { const c = cost(project, r); return c.timeCost + c.penalty; };
  const b = timeAndPenalty(base), crit = base.critical || new Set();
  const rows = [];
  for (const a of project.activities) {
    if (!crit.has(a.id) || a.dur < 2 || a.status === 'Complete' || a.actStart != null || a.kind === 'LOE' || a.kind === 'WBS') continue;
    const newDur = Math.ceil(a.dur / factor);
    if (newDur >= a.dur) continue;
    const res = solve(project, { durOverride: { [a.id]: newDur } });
    if (!res || !res.ok) continue;
    const gainWd = base.makespanWd - res.makespanWd;
    if (gainWd <= 0) continue;
    const daily = Object.entries(a.req || {}).reduce((s, [r, u]) => s + u * (rate[r] || 0), 0);
    const extraCost = Math.round(premium * daily * newDur * 100) / 100, saving = b - timeAndPenalty(res);
    rows.push({ id: a.id, name: a.name, dur: a.dur, newDur, gainWd, extraCost, saving, net: saving - extraCost });
  }
  rows.sort((x, y) => y.net - x.net || y.gainWd - x.gainWd || (x.id > y.id ? 1 : -1));
  return { ok: true, factor: +factor, premium: +premium, rows: rows.slice(0, limit) };
}
