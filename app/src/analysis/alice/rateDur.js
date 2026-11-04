// ALICE durations from production rates on any schedule (G5, docs/roadmap/alice-parity.md; TCM paper: duration = work / (rate x crews x
// equipment)). rates = { resourceId: quantity one unit of that crew does per working day }. A task with a quantity (a.volume, or the cost
// entries' project.ext.F32.volumes) whose crew-like resource has a rate gets dur = ceil(quantity / (rate x units)), at least 1; when several
// rated crews work on it, the one it needs most leads. Kept as they are: tasks marked a.durFixed (ALICE's "fixed" duration), done or started
// tasks, LOE, tasks without a quantity or a rated crew. Rates stay on project.ext.ALICE_RATES. Equipment as a factor is not modelled (ASSUMED:
// the crew rate already holds its equipment).
import { activityVolume } from '../../workspace/logic/ctx.js';
import { crewLike } from '../../workspace/logic/generate.js';

/** -> { project (copy), changed: [{ id, from, to }] } */
export function rateDurations(project, rates) {
  const good = Object.fromEntries(Object.entries(rates || {}).filter(([, v]) => Number.isFinite(+v) && +v > 0).map(([k, v]) => [k, +v]));
  const res = new Map(project.resources.map(r => [r.id, r])), ctx = { project }, changed = [];
  const activities = project.activities.map(a => {
    if (a.durFixed || !(a.dur > 0) || a.kind === 'LOE' || (a.status && a.status !== 'NotStart')) return a;
    const crew = Object.entries(a.req || {}).filter(([id, q]) => q >= 1 && good[id] && res.has(id) && crewLike(res.get(id))).sort((x, y) => y[1] - x[1])[0];
    const qty = crew ? activityVolume(ctx, a) : 0;
    if (!(qty > 0)) return a;
    const dur = Math.max(1, Math.ceil(qty / (good[crew[0]] * crew[1]) - 1e-9));
    if (dur === a.dur) return a;
    changed.push({ id: a.id, from: a.dur, to: dur });
    return { ...a, dur };
  });
  return { project: { ...project, activities, ext: { ...(project.ext || {}), ALICE_RATES: good } }, changed };
}
