// The data of the diagram panes of a Spider project, read from what the Spider file carries (project.spiderSource.fileRows, io/spider.js KEEP_IF_PRESENT):
//   spiderTrendPanel   Spider's "Success Probability Trends Three Scenarios / Monte Carlo": the file's own trendsProbability rows (Duration, Days and Expenses per input date)
//   spiderEvaPanel     Spider's "Earned value analysis": BCWS from the planned Expenses spread over the plan dates, ACWP and BCWP from the performance
//                      records (the Expenses and the volume done of each input period). "Expenses" is Spider's cost center of that name (file: costCenters /
//                      activitiesCenters / performanceCenters), so a cost outside the assignments (External services, Indirect cost) is in and the Contract cost
//                      center is out; a file without cost centers falls back to the assignment cost / CostFact. ASSUMED: a record spreads its cost and its earned share linearly over [Start, Fin];
//                      the earned share is the volume done / the activity's total volume (VolPlan, the work remaining, + VolFact); the curves stop at the last record (no forecast is invented).
// Both return the panel shape of analysis/gantt/resource.js ({ series:[{ name, color, pts:[{ t, v }] }], fit? } or { note }), t in days from the Gantt start.
import { parseSpiderDate } from '../../io/spider.js';
import { readAssignments } from '../../workspace/logic/resModel.js';
import { asgTree, asgExpenses } from './asgTree.js';

const DAY = 86400000;
const BLUE = '#1F3FBF', MAGENTA = '#D01FD0', RED = '#E02020', GREEN = '#10A010';
const rowsOf = (project, table) => (((project && project.spiderSource) || {}).fileRows || {})[table] || [];
const days = (s, day0) => { const d = parseSpiderDate(s); return d ? (d.getTime() - day0) / DAY : null; };

/** method '3 scenarios' | 'monte carlo' -> { series: [Duration, Expenses], fit: true } | { note: 'no scenarios' | 'no monte carlo' } */
export function spiderTrendPanel(project, method, day0) {
  const want = method.toLowerCase(), all = rowsOf(project, 'trendsProbability').filter(r => String(r.f_Method || '').toLowerCase() === want);
  const line = (name, color, pick) => {
    const pts = all.filter(pick).map(r => ({ t: days(r.Date, day0), v: parseFloat(r.ProbTerm) })).filter(q => q.t != null && Number.isFinite(q.v)).sort((a, b) => a.t - b.t);
    return pts.length ? { name, color, pts } : null;
  };
  const series = [line('Duration, Days', BLUE, r => r.SpentObjCode === 'DurSumD'), line('Expenses', MAGENTA, r => r.SpentObjType === 'CC' && r.SpentObjCode === 'E')].filter(Boolean);
  return series.length ? { series, fit: true } : { note: want === 'monte carlo' ? 'no monte carlo' : 'no scenarios' };
}

// the Expenses cost center of the file: { acts: Map op -> planned Total, perf: Map 'op|Start|Fin' -> actual Total } | null (file without cost centers)
function expensesCenter(project) {
  const cc = rowsOf(project, 'costCenters').find(c => /^expenses$/i.test(String(c.Name))) || rowsOf(project, 'costCenters').find(c => c.Code === 'E');
  const ac = rowsOf(project, 'activitiesCenters');
  if (!cc || !ac.length) return null;
  const sum = (m, k, v) => m.set(k, (m.get(k) || 0) + (parseFloat(v) || 0));
  const acts = new Map(), perf = new Map();
  for (const r of ac) if (r.CentCode === cc.Code) sum(acts, String(r.OperCode), r.Total);
  for (const r of rowsOf(project, 'performanceCenters')) if (r.CentCode === cc.Code && !r.ResCode) sum(perf, r.OperCode + '|' + r.Start + '|' + r.Fin, r.Total);
  return { acts, perf };
}

/** AUD2-B5: each activity's planned Expenses -> Map id -> amount: the file's Expenses cost center (assignments + materials + activity costs, as
 *  Spider totals them), else the sum of the assignment rows. The one number behind the grid's Expenses cell, the header BAC and the BCWS. */
export function spiderActExpenses(project) {
  const ex = expensesCenter(project), A = ex ? null : readAssignments(project), m = new Map();
  for (const a of project.activities) m.set(a.id, ex ? ex.acts.get(a.id) || 0 : asgExpenses(asgTree(project, a.id, A)));
  return m;
}

/** the file's Contract cost center total (contract value, revenue: never budget, kept out of the BAC), 0 without one */
export function spiderContractValue(project) {
  const cc = rowsOf(project, 'costCenters').find(c => /contract/i.test(String(c.Name)));
  return cc ? rowsOf(project, 'activitiesCenters').reduce((t, r) => t + (r.CentCode === cc.Code ? parseFloat(r.Total) || 0 : 0), 0) : 0;
}

/** S, F: day of the start and finish of each activity as drawn (dd.S / dd.F) -> { series: [ACWP, BCWP, BCWS], rows } | { note } */
export function spiderEvaPanel(project, S, F, day0) {
  const bac = new Map(), acts = new Map(((project.spiderSource || {}).activities || []).map(a => [String(a.Code), a])), ex = expensesCenter(project);
  for (const [id, e] of spiderActExpenses(project)) if (e > 0 && S[id] !== undefined) bac.set(id, e);
  if (!bac.size) return { note: 'cost not set up (F42)' };
  let end = 0; for (const id of bac.keys()) end = Math.max(end, Math.ceil(F[id]));
  // cumulative: v is reached linearly over [s, f] (at s for a zero length) and kept after
  const add = (arr, s, f, v) => { for (let t = 0; t <= end; t++) arr[t] += v * (f <= s ? (t >= s ? 1 : 0) : Math.min(1, Math.max(0, (t - s) / (f - s)))); };
  const zero = () => new Array(end + 1).fill(0), pv = zero(), ac = zero(), ev = zero();
  for (const [id, b] of bac) add(pv, S[id], F[id], b);
  let last = 0, rows = 0;
  for (const r of rowsOf(project, 'performance')) {
    if (!r.OperCode || r.ResCode || String(r.Type) !== String(r.OperCode)) continue; // the activity rows; the resource rows split the same cost
    const s = days(r.Start, day0), f = days(r.Fin, day0), cost = ex && ex.perf.size ? (ex.perf.has(r.OperCode + '|' + r.Start + '|' + r.Fin) ? ex.perf.get(r.OperCode + '|' + r.Start + '|' + r.Fin) : NaN) : parseFloat(r.CostFact), vol = parseFloat(r.Vol), a = acts.get(String(r.OperCode)), b = bac.get(String(r.OperCode));
    if (s == null || f == null || f > end) continue;
    const tot = a ? (parseFloat(a.VolPlan) || 0) + (parseFloat(a.VolFact) || 0) : NaN; // VolPlan is the work REMAINING once started (Spider), so the total adds the work done
    if (Number.isFinite(cost)) { add(ac, s, f, cost); last = Math.max(last, Math.ceil(f)); rows++; }
    if (Number.isFinite(vol) && tot > 0 && b) add(ev, s, f, b * vol / tot);
  }
  const line = (name, color, arr, to) => ({ name, color, pts: arr.slice(0, to + 1).map((v, t) => ({ t, v })) });
  const series = last > 0 ? [line('Expenses [ACWP]', BLUE, ac, last), line('Expenses [BCWP]', RED, ev, last)] : [];
  series.push(line('Expenses [BCWS]', GREEN, pv, end));
  return { series, rows }; // rows = the performance rows with a CostFact (the "rows read" chip of the ACWP pane)
}
