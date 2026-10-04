// GNT-022: the project finish shows how far it moved against a reference plan ("+18 d") and the critical path recolours.
// Inputs are two engine CPM results ({ makespan, F, critical }): the reference (baseline or the scenario's parent) and the current plan.
// The Gantt reads `label` for the chip on the finish milestone and `newlyCritical` / `noLongerCritical` for the bar colours.
const setOf = (c) => (c instanceof Set ? c : new Set(Array.isArray(c) ? c : c && typeof c === 'object' ? Object.keys(c).filter(k => c[k]) : []));

export function finishShift(ref, cur, unit = 'd') {
  const days = (cur.makespan || 0) - (ref.makespan || 0), A = setOf(ref.critical), B = setOf(cur.critical);
  return {
    days,
    label: (days > 0 ? '+' : days < 0 ? '−' : '±') + Math.abs(days) + ' ' + unit,
    tone: days > 0 ? 'late' : days < 0 ? 'early' : 'same',
    newlyCritical: [...B].filter(id => !A.has(id)).sort(),
    noLongerCritical: [...A].filter(id => !B.has(id)).sort(),
  };
}
/** the activity that finishes the project in `res` (latest finish; ties by id) */
export function finishActivityId(project, res) {
  let best = null;
  for (const a of project.activities) if (best === null || res.F[a.id] > res.F[best] || (res.F[a.id] === res.F[best] && a.id < best)) best = a.id;
  return best;
}
