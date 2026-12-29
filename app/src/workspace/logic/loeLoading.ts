// Resource-loaded level-of-effort activities (ENG-017), as an analysis layer over the trusted engine. engine.js places an LOE activity between its
// neighbours and books NOTHING for it (computeUsage skips LOE: effort is spread, not scheduled). A planner who loads a supervisor or a site office on a
// LOE (a.req = { SUP: 1 }) still needs that demand in the histogram and the overload check; this adds it from the dates the engine already computed.
// It does not make the levelling work around LOE demand (that would change engine.js), and says so in the result.

export interface LoeOverload {
  res: string;
  from: number;
  to: number;
  peak: number;
}

export interface LoeLoadingResult {
  usage: Record<string, Int16Array>;
  loeUnitDays: Record<string, number>;
  combined: Record<string, Int16Array>;
  overloads: LoeOverload[];
  levelsAround: false;
}

export interface ReserveLoeResult {
  project: any;
  reserved: Record<string, number>;
  full: string[];
}

const isLOE = (a: any): boolean => a.kind === 'LOE';

/** res = solveCPM / airl result of the project. -> { usage: {rid: Int16Array}, loeUnitDays: {rid: n}, combined: {rid: Int16Array}, overloads, levelsAround: false } */
export function loeLoading(project: any, res: any): LoeLoadingResult {
  const H: number = project.horizon, cal0 = project.calendars[project.defaultCal];
  const loe: Record<string, Int16Array> = {}, combined: Record<string, Int16Array> = {};
  for (const r of project.resources) { loe[r.id] = new Int16Array(H + 2); combined[r.id] = Int16Array.from(res.usage[r.id] || new Int16Array(H + 2)); }
  const unitDays: Record<string, number> = {};
  for (const a of project.activities) {
    if (!isLOE(a) || !a.req) continue;
    const cal = project.calendars[a.cal || project.defaultCal] || cal0, s = res.S[a.id], f = res.F[a.id];
    if (s == null || f == null) continue;
    for (let t = s; t < f && t <= H; t++) {
      if (!cal.isWork[t]) continue;
      for (const [rid, u] of Object.entries<number>(a.req)) if (loe[rid]) { loe[rid][t] += u; combined[rid][t] += u; unitDays[rid] = (unitDays[rid] || 0) + u; }
    }
  }
  const overloads: LoeOverload[] = [];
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

// ---- levelling that leaves room for the LOE demand (ENG-017, OPT-006), still outside engine.js: the levelling sees each resource's capacity
// minus what the loaded LOE activities hold, so plan + LOE never passes the real capacity.
// ponytail: the held units are taken off for the whole plan, not only between an LOE's start and finish (its span follows the placement it
// would shape); a per-day reservation inside airl is the upgrade when a short LOE on a tight resource costs days.
/** Peak loaded-LOE demand per resource on a plan (solveCPM / airl result). */
export function loeHold(project: any, res: any): Record<string, number> {
  const out: Record<string, number> = {};
  if (!res || !res.ok || !hasLoadedLOE(project)) return out;
  for (const [rid, u] of Object.entries(loeLoading(project, res).usage)) { const peak = u.reduce((m, v) => (v > m ? v : m), 0); if (peak) out[rid] = peak; }
  return out;
}
/** hold = { rid: units }. -> { project (capacities lowered), reserved, full: resources whose LOE demand takes the whole capacity (left as they are) } */
export function reserveLOE(project: any, hold: Record<string, number>): ReserveLoeResult {
  const reserved: Record<string, number> = {}, full: string[] = [];
  const resources = project.resources.map((r: any) => {
    const h = hold[r.id] || 0;
    if (!h) return r;
    if (h >= r.cap) { full.push(r.id); return r; }
    reserved[r.id] = h; return { ...r, cap: r.cap - h };
  });
  return { project: Object.keys(reserved).length ? { ...project, resources } : project, reserved, full };
}
/** E.airl(project, order) with room for the LOE demand; usage and overloads then include that demand. A project without loaded LOE: plain airl. */
export function levelAroundLOE(E: any, project: any, order: string[], opts: Record<string, unknown> = {}): any {
  if (!hasLoadedLOE(project)) return E.airl(project, order, opts);
  const hold = loeHold(project, E.solveCPM(project));
  let rv: ReserveLoeResult = { project, reserved: {}, full: [] }, res: any;
  for (let pass = 0; pass < 8; pass++) { // an LOE that overlaps another only in the levelled plan raises the hold; it never goes down, so this ends
    rv = reserveLOE(project, hold); res = E.airl(rv.project, order, opts);
    if (!res.ok) return res;
    const now = loeHold(project, res), up = Object.keys(now).filter(r => now[r] > (hold[r] || 0));
    if (!up.length) break;
    for (const r of up) hold[r] = now[r];
  }
  const ld = loeLoading(project, res);
  return { ...res, usage: ld.combined, overloads: ld.overloads, loe: { reserved: rv.reserved, full: rv.full, unitDays: ld.loeUnitDays } };
}
const seen = new WeakMap<object, any>();
/** The CPM result as the screens read it: usage and overloads with the loaded LOE demand (the result itself when the project has none). One object per result. */
export function cpmWithLOE(project: any, res: any): any {
  if (!res || !res.ok || !res.usage) return res;
  if (!seen.has(res)) { const ld = hasLoadedLOE(project) ? loeLoading(project, res) : null; seen.set(res, ld ? { ...res, usage: ld.combined, overloads: ld.overloads } : res); }
  return seen.get(res);
}
export const hasLoadedLOE = (project: any): boolean => project.activities.some((a: any) => isLOE(a) && a.req && Object.keys(a.req).length);
