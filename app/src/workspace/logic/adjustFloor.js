// F19 durations block, Spider engine side (board L-04): what "Adjust activity durations" did on the Spider minute CPM, and which activity the workload floor held back.
//   spiderAdjustInfo(project, rec) -> null | { eligible, rows: [{ id, name, storedH, adjustedH, floorH, workloadH, units, hit }] }   (workloadH / units: the assignment that sets the floor, null without one)
//     null = nothing asked (Adjust off, Cancel adjustment on, the day grid chosen, or no Spider source). eligible = activities flagged f_Adjusted with a start-side AND a finish-side link.
//     hit = the shortest duration (workload at the highest load, minDurH) is longer than the window between the links, so the activity was kept at that floor.
// Reads the analysis the Gantt shows (spiderAnalysis with the draft record) and one free re-solve of the same network with the workload floors off (a tiny minDurH rounds to a 0 floor);
// the Spider engine files are untouched. ASSUMED: a hit is "adjusted == floor while the free window is shorter than the floor" (the free run moves the other floors too, so it is the
// window as seen without any workload; it is exact for one adjustable activity and a close reading for several).
import { spiderAnalysis, spiderF19Options } from '../../analysis/parity/api.js';
import { makeSpiderSolver } from '../../analysis/parity/spiderDrag.js';

export function spiderAdjustInfo(project, rec) {
  if (!project || !project.spiderSource || !rec) return null;
  const p = { ...project, ext: { ...(project.ext || {}), F19: rec } };
  if (!spiderF19Options(p).adjust) return null;
  const a = spiderAnalysis(p);
  if (!a || !a.ok || !a.net) return null;
  const { net, res } = a, U = 3600000 / net.unit, isHam = (i) => net.tasks[i].type === 'hammock';
  const hasStart = new Set(), hasFinish = new Set();
  for (const l of net.links) { if (isHam(l.from) || isHam(l.to)) continue; (l.type === 'FS' || l.type === 'SS' ? hasStart : hasFinish).add(l.to); }
  const list = []; net.tasks.forEach((t, i) => { if (t.spider && t.spider.adjusted && !isHam(i) && hasStart.has(i) && hasFinish.has(i)) list.push(i); });
  if (!list.length) return { eligible: 0, rows: [] };
  const free = makeSpiderSolver({ ...net, tasks: net.tasks.map(t => (t.spider && t.spider.minDurH ? { ...t, spider: { ...t.spider, minDurH: 1e-9 } } : t)) }).solve();
  const nameOf = new Map((project.activities || []).map(x => [x.id, x.name]));
  // the assignment that sets the floor (the one with the longest WorkLoadPlan / units, as network.js reads it): its workload and units
  const nm = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; }, lim = new Map();
  for (const r of project.spiderSource.assigns || []) { const w = nm(r.WorkLoadPlan); if (w <= 0) continue; const u = (nm(r.Number) || 1) * ((nm(r.LoadMin) || 100) / 100), d = w / u, c = String(r.OperCode); if (!lim.has(c) || d > lim.get(c).d) lim.set(c, { d, wl: w, units: u }); }
  const span = (r, i) => { const c = net.cals[net.tasks[i].cal]; return c.idx(r.EF[i]) - c.idx(r.ES[i]); };
  const rows = list.map(i => {
    const t = net.tasks[i], floor = t.spider.minDurH ? Math.round(t.spider.minDurH * U) : 0, adjusted = span(res, i);
    return { id: t.code, name: nameOf.get(t.code) || t.code, storedH: t.spider.durH, adjustedH: adjusted / U, floorH: floor / U, workloadH: lim.has(t.code) ? lim.get(t.code).wl : null, units: lim.has(t.code) ? lim.get(t.code).units : null, hit: floor > 0 && free.ok && adjusted === floor && span(free, i) < floor };
  });
  return { eligible: list.length, rows };
}
