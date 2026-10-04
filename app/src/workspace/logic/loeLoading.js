// Resource-loaded level-of-effort activities (ENG-017), as an analysis layer over the trusted engine. engine.js places an LOE activity between its
// neighbours and books NOTHING for it (computeUsage skips LOE: effort is spread, not scheduled). A planner who loads a supervisor or a site office on a
// LOE (a.req = { SUP: 1 }) still needs that demand in the histogram and the overload check; this adds it from the dates the engine already computed.
// It does not make the levelling work around LOE demand (that would change engine.js), and says so in the result.

const isLOE = (a) => a.kind === 'LOE';

/** res = solveCPM / airl result of the project. -> { usage: {rid: Int16Array}, loeUnitDays: {rid: n}, combined: {rid: Int16Array}, overloads, levelsAround: false } */
export function loeLoading(project, res) {
  const H = project.horizon, cal0 = project.calendars[project.defaultCal];
  const loe = {}, combined = {};
  for (const r of project.resources) { loe[r.id] = new Int16Array(H + 2); combined[r.id] = Int16Array.from(res.usage[r.id] || new Int16Array(H + 2)); }
  const unitDays = {};
  for (const a of project.activities) {
    if (!isLOE(a) || !a.req) continue;
    const cal = project.calendars[a.cal || project.defaultCal] || cal0, s = res.S[a.id], f = res.F[a.id];
    if (s == null || f == null) continue;
    for (let t = s; t < f && t <= H; t++) {
      if (!cal.isWork[t]) continue;
      for (const [rid, u] of Object.entries(a.req)) if (loe[rid]) { loe[rid][t] += u; combined[rid][t] += u; unitDays[rid] = (unitDays[rid] || 0) + u; }
    }
  }
  const overloads = [];
  for (const r of project.resources) {
    let from = -1, peak = 0;
    for (let t = 0; t <= H + 1; t++) {
      const over = t <= H && combined[r.id][t] > r.cap;
      if (over) { if (from < 0) { from = t; peak = 0; } peak = Math.max(peak, combined[r.id][t]); }
      else if (from >= 0) { overloads.push({ res: r.id, from, to: t, peak }); from = -1; }
    }
  }
  return { usage: loe, loeUnitDays: unitDays, combined, overloads, levelsAround: false };
}
export const hasLoadedLOE = (project) => project.activities.some(a => isLOE(a) && a.req && Object.keys(a.req).length);
