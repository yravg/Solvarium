// F19 durations block, Spider engine side (board L-04): what "Adjust activity durations" did on the Spider minute CPM, and which activity the workload floor held back.
//   spiderAdjustInfo(project, rec) -> null | { eligible, rows: [{ id, name, storedH, adjustedH, floorH, workloadH, units, hit }] }   (workloadH / units: the assignment that sets the floor, null without one)
//     null = nothing asked (Adjust off, Cancel adjustment on, the day grid chosen, or no Spider source). eligible = activities flagged f_Adjusted with a start-side AND a finish-side link.
//     hit = the shortest duration (workload at the highest load, minDurH) is longer than the window between the links, so the activity was kept at that floor.
// Reads the analysis the Gantt shows (spiderAnalysis with the draft record) and one free re-solve of the same network with the workload floors off (a tiny minDurH rounds to a 0 floor);
// the Spider engine files are untouched. ASSUMED: a hit is "adjusted == floor while the free window is shorter than the floor" (the free run moves the other floors too, so it is the
// window as seen without any workload; it is exact for one adjustable activity and a close reading for several).
import { spiderAnalysis, spiderF19Options } from '../../analysis/parity/api.ts';
import { makeSpiderSolver } from '../../analysis/parity/spiderDrag.ts';

export interface AdjustFloorRow {
  id: string;
  name: string;
  storedH: number;
  adjustedH: number;
  floorH: number;
  workloadH: number | null;
  units: number | null;
  hit: boolean;
}

export interface SpiderAdjustInfoResult {
  eligible: number;
  rows: AdjustFloorRow[];
}

export interface AdjustFloorProjectLike {
  spiderSource?: { assigns?: Array<{ WorkLoadPlan?: unknown; Number?: unknown; LoadMin?: unknown; OperCode?: unknown }> } | null;
  ext?: Record<string, unknown>;
  activities?: Array<{ id: string; name?: string }>;
}

export function spiderAdjustInfo(project: AdjustFloorProjectLike | null | undefined, rec: unknown): SpiderAdjustInfoResult | null {
  if (!project || !project.spiderSource || !rec) return null;
  const p = { ...project, ext: { ...(project.ext || {}), F19: rec } };
  if (!spiderF19Options(p as never).adjust) return null;
  const a = spiderAnalysis(p as never) as { ok?: boolean; net?: { unit: number; tasks: Array<{ code: string; type?: string; cal: number; spider?: { adjusted?: boolean; minDurH?: number; durH: number } }>; links: Array<{ from: number; to: number; type: string }>; cals: Array<{ idx: (t: number) => number }> }; res?: { ES: number[]; EF: number[] } } | null;
  if (!a || !a.ok || !a.net || !a.res) return null;
  const { net, res } = a, U = 3600000 / net.unit, isHam = (i: number) => net.tasks[i].type === 'hammock';
  const hasStart = new Set<number>(), hasFinish = new Set<number>();
  for (const l of net.links) { if (isHam(l.from) || isHam(l.to)) continue; (l.type === 'FS' || l.type === 'SS' ? hasStart : hasFinish).add(l.to); }
  const list: number[] = []; net.tasks.forEach((t, i) => { if (t.spider && t.spider.adjusted && !isHam(i) && hasStart.has(i) && hasFinish.has(i)) list.push(i); });
  if (!list.length) return { eligible: 0, rows: [] };
  const free = makeSpiderSolver({ ...net, tasks: net.tasks.map(t => (t.spider && t.spider.minDurH ? { ...t, spider: { ...t.spider, minDurH: 1e-9 } } : t)) } as never).solve() as { ok?: boolean; ES: number[]; EF: number[] };
  const nameOf = new Map((project.activities || []).map(x => [x.id, x.name]));
  // the assignment that sets the floor (the one with the longest WorkLoadPlan / units, as network.js reads it): its workload and units
  const nm = (v: unknown): number => { const n = parseFloat(String(v ?? '')); return Number.isFinite(n) ? n : 0; }, lim = new Map<string, { d: number; wl: number; units: number }>();
  for (const r of project.spiderSource.assigns || []) { const w = nm(r.WorkLoadPlan); if (w <= 0) continue; const u = (nm(r.Number) || 1) * ((nm(r.LoadMin) || 100) / 100), d = w / u, c = String(r.OperCode); const prev = lim.get(c); if (!prev || d > prev.d) lim.set(c, { d, wl: w, units: u }); }
  const span = (r: { ES: number[]; EF: number[] }, i: number): number => { const c = net.cals[net.tasks[i].cal]; return c.idx(r.EF[i]) - c.idx(r.ES[i]); };
  const rows: AdjustFloorRow[] = list.map(i => {
    const t = net.tasks[i], sp = t.spider!, floor = sp.minDurH ? Math.round(sp.minDurH * U) : 0, adjusted = span(res, i), limHit = lim.get(t.code);
    return { id: t.code, name: nameOf.get(t.code) || t.code, storedH: sp.durH, adjustedH: adjusted / U, floorH: floor / U, workloadH: limHit ? limHit.wl : null, units: limHit ? limHit.units : null, hit: floor > 0 && !!free.ok && adjusted === floor && span(free, i) < floor };
  });
  return { eligible: list.length, rows };
}
