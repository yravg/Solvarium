// Progress fill (SPG-10 / F48 task 6). Physical % is the default and is read as stored in the XER
// (TASK.phys_complete_pct), never rebuilt from dates. Duration % = (orig - remain) / orig, clamped 0-100.
const clamp = v => Math.max(0, Math.min(100, v));

/** a.p6 = { phys, target, remain, pctType, ... } from io/xer.js. Milestones show 0 or 100. → 0-100 or null when unavailable. */
export function progressPct(a, field = 'phys', { bac } = {}) {
  const p6 = a.p6 || {};
  const done = a.status === 'Complete' || p6.status === 'TK_Complete';
  if (a.dur === 0) return done ? 100 : 0;
  if (field === 'dur') {
    if (!(p6.target > 0)) return done ? 100 : null;
    return clamp(Math.round(((p6.target - (p6.remain ?? p6.target)) / p6.target) * 100));
  }
  const phys = p6.phys == null ? (done ? 100 : null) : clamp(p6.phys);
  if (field === 'eva') return bac > 0 ? phys : null; // BCWP / BAC of an activity is its physical %
  return phys;
}

/** EVA % needs cost (F42): with zero BAC the option is disabled. */
export const activityBac = (a, rates = {}) => (a.cost > 0 ? a.cost : Object.entries(a.req || {}).reduce((t, [k, u]) => t + (+u || 0) * (rates[k] || 0) * (a.dur || 0), 0));
export const evaAvailable = (project) => { const rates = Object.fromEntries((project.resources || []).map(r => [r.id, +r.rate || 0])); return project.activities.some(a => activityBac(a, rates) > 0); };

/** Tooltip badge when the activity's P6 % type is not Physical (the client's P6 bar follows its own type). */
export function pctTypeNote(a) {
  const t = (a.p6 || {}).pctType;
  if (!t || t === 'CP_Phys') return '';
  return 'P6 type: ' + ({ CP_Drtn: 'Duration', CP_Units: 'Units' }[t] || t);
}
