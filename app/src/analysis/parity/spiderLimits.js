// Material and funding limits of a Spider v26 file: PROJSETSCHED MAT / TOTALCOST / COST = Y turn the material and cost rows of the file into the limits the levelling
// (spiderRsc.js opts.limits) enforces. Evidence: probes MAT01..MAT05, COST01..COST04, COMBO01..COMBO02 of the probe pack (scripts/probe-parity.mjs, test-probe-matcost.mjs).
//
//   spiderFileLimits(spiderJson, net, { mat, totalCost, cost }) -> [limit] | null     limit = { id, label, use: { activity: amount }, lead: { activity: ms }, supplies: [{ code, time, amount }] }
//
// A negative amount supplies (a milestone adds its amount at its early start), a positive one is drawn whole at the start of the activity. A material Fix consumer leads its supply
// by 2 s (ASSUMED, probe MAT02). Cost of an activity = Fix + Hour x working hours + the Hour rate of each assigned resource x units x hours.
// The flags come from the run (the file does not keep them) and are inert in Academy runs, so the caller decides whether a file may use them.
import { solveTimeCpm } from './timeCpm.js';

export function spiderFileLimits(spj, net, flags = {}) {
  if (!spj || !net || !(flags.mat || flags.totalCost || flags.cost)) return null;
  const es = new Map(solveTimeCpm({ ...net, _prep: undefined }).ES.map((v, i) => [net.tasks[i].code, v])), hrs = new Map(net.tasks.map(t => [t.code, t.dur * net.unit / 3600000]));
  const num = (v) => (v === undefined || v === '' ? null : +v), nameOf = (list, c) => (list || []).find(x => x.Code === c)?.Name || c;
  const build = (id, label, amounts) => {
    const lim = { id, label, use: {}, supplies: [], lead: {} };
    for (const [code, v, fixed] of amounts) { if (v > 0) { lim.use[code] = v; if (fixed) lim.lead[code] = 2000; } else if (v < 0) lim.supplies.push({ code, time: es.get(code), amount: -v }); }
    return lim.supplies.length || Object.keys(lim.use).length ? lim : null;
  };
  const out = [];
  if (flags.mat) {
    const by = new Map();
    for (const r of spj.activitiesMaterials || []) { if (!by.has(r.MatCode)) by.set(r.MatCode, []); by.get(r.MatCode).push(r); }
    for (const [m, rows] of by) {
      out.push(build(m, `Material "${nameOf(spj.materials, m)}" (Code: ${m})`, rows.map(r => [r.OperCode, num(r.Fix) ?? (num(r.Hour) != null ? num(r.Hour) * (hrs.get(r.OperCode) || 0) : num(r.Plan) || 0), num(r.Fix) != null])));
    }
  }
  if (flags.totalCost || flags.cost) {
    const comps = new Map(), add = (c, code, v) => { if (!comps.has(c)) comps.set(c, new Map()); comps.get(c).set(code, (comps.get(c).get(code) || 0) + v); };
    for (const r of spj.activitiesCosts || []) add(r.CostCode, r.OperCode, (num(r.Fix) ?? 0) + (num(r.Hour) ?? 0) * (hrs.get(r.OperCode) || 0));
    for (const rc of spj.resourcesCosts || []) for (const a of spj.assigns || []) if (a.ResCode === rc.ResCode) add(rc.CostCode, a.OperCode, (num(rc.Hour) ?? 0) * (hrs.get(a.OperCode) || 0) * (num(a.Number) || 1));
    if (flags.totalCost) { const tot = new Map(); for (const m of comps.values()) for (const [k, v] of m) tot.set(k, (tot.get(k) || 0) + v); out.push(build('TOTAL', 'Object "Total cost"', tot)); }
    if (flags.cost) for (const [c, m] of comps) out.push(build(c, `Cost component "${nameOf(spj.costs, c)}" (Code: ${c})`, m));
  }
  const lims = out.filter(Boolean);
  return lims.length ? lims : null;
}
