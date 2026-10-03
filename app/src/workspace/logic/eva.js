// Earned value of the open version (U05 EVA tab): BAC, planned value PV at the data date, earned value EV from the recorded physical
// percent complete, and the schedule performance index SPI = EV / PV. No actual cost exists in the model, so CPI is not offered.
//   BAC of an activity   its cost, else resource units x rate x duration (analysis/gantt/progress.js activityBac, the Gantt's own)
//   PV                   BAC x the share of the activity's early span before the data date (linear; a milestone counts when reached)
//   EV                   BAC x physical percent complete (a.p6.phys, or 100 when the activity is complete)
// Pure: the early dates come in as S / F (day indices), nothing is recomputed here.
import { activityBac, progressPct } from '../../analysis/gantt/progress.js';

const clamp01 = (x) => Math.max(0, Math.min(1, x));

export function evaModel(project, S, F) {
  const rates = Object.fromEntries(((project && project.resources) || []).map(r => [r.id, +r.rate || 0]));
  const dd = (project && project.dataDate) | 0;
  let bac = 0, pv = 0, ev = 0, withProgress = 0;
  for (const a of (project && project.activities) || []) {
    const b = activityBac(a, rates);
    if (!(b > 0)) continue;
    bac += b;
    const s = S[a.id], f = F[a.id];
    const planned = s === undefined ? 0 : a.dur === 0 ? (dd >= s ? 1 : 0) : clamp01((dd - s) / Math.max(1, f - s));
    pv += b * planned;
    const pct = progressPct(a, 'phys');
    if (pct != null) { withProgress++; ev += b * pct / 100; }
  }
  const r2 = (x) => Math.round(x * 100) / 100;
  return {
    available: bac > 0, hasProgress: withProgress > 0, withProgress,
    bac: r2(bac), pv: r2(pv), ev: r2(ev), spi: pv > 0 && withProgress > 0 ? r2(ev / pv) : null,
    pctPlanned: bac > 0 ? r2(100 * pv / bac) : 0, pctEarned: bac > 0 ? r2(100 * ev / bac) : 0,
  };
}
