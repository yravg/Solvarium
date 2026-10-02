// Project-level Spider quantities on the Spider minute CPM (profile 'spider'), beside timeCpm.js (nothing here changes a date).
//
//   spiderProjectDuration(net, res)  -> hours: obsCont.DurPlan. The working time during which AT LEAST ONE activity is executing: the union
//                                       of every activity's working segments (its effective calendar) between its early start and its
//                                       early finish, hammocks included, each instant counted once. Not "finish - start": a gap between
//                                       two activities is not counted and a 7 h/day activity beside an 8 h/day one adds nothing while they
//                                       overlap. SETTLED on all 18 Spider exports of the owner (CPM and RSC; the 99-activity sample 1816 h CPM and
//                                       1823 h RSC on the same start and finish, 1 km road 283.4847 h, bridge 1491.667 h ...), see HANDOFF.md.
//   spiderFinishFloat(net, res)      -> per task, units: working units between early and late finish in the effective calendar
//                                       (Spider ReservFinH). Computed here from EF / LF because solveSpiderCpm does not return it.
//   spiderCostRollup(spiderJson)     -> { sum, exported, match }: obsCont.CostPlan against the sum of assignsCosts[].Plan. The plan cost of
//                                       every Spider export is exactly the sum of its assignment plan costs. A first-principles cost (rate x
//                                       workload + per-volume + fixed parts) is NOT computed here, see HANDOFF.md.
import { parseSpiderJSON } from '../../io/spider.js';

function bisectRight(a, x) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= x) lo = m + 1; else hi = m; } return lo; }

export function spiderProjectDuration(net, res) {
  const segs = [];
  net.tasks.forEach((t, i) => {
    const es = res.ES[i], ef = res.EF[i];
    if (es == null || ef == null || !(ef > es)) return;
    const wc = net.cals[t.cal];
    for (let k = Math.max(0, bisectRight(wc.starts, es) - 1); k < wc.starts.length && wc.starts[k] < ef; k++) {
      const a = Math.max(wc.starts[k], es), b = Math.min(wc.ends[k], ef);
      if (b > a) segs.push([a, b]);
    }
  });
  segs.sort((p, q) => p[0] - q[0]);
  let tot = 0, cur = null;
  for (const [a, b] of segs) { if (!cur) cur = [a, b]; else if (a <= cur[1]) cur[1] = Math.max(cur[1], b); else { tot += cur[1] - cur[0]; cur = [a, b]; } }
  if (cur) tot += cur[1] - cur[0];
  return tot / 3600000;
}

export function spiderFinishFloat(net, res) {
  return net.tasks.map((t, i) => {
    if (res.LF[i] == null || res.EF[i] == null) return null;
    const c = net.cals[t.cal];
    return c.idx(res.LF[i]) - c.idx(res.EF[i]);
  });
}

export function spiderCostRollup(input) {
  const sp = parseSpiderJSON(input) || {};
  const obs = (sp.obsCont && sp.obsCont[0]) || {};
  const sum = (sp.assignsCosts || []).reduce((s, r) => { const v = parseFloat(r.Plan); return s + (Number.isFinite(v) ? v : 0); }, 0);
  const raw = obs.CostPlan != null && obs.CostPlan !== '' ? parseFloat(obs.CostPlan) : null;
  const exported = raw != null && Number.isFinite(raw) ? raw : null;
  return { sum, exported, match: exported != null && Math.abs(sum - exported) <= Math.max(0.005, Math.abs(exported) * 1e-9) };
}
