// C6 (docs/roadmap/skedy-principal-planner.md): crew allocation for Explore scenarios, the ALICE way. A solution is NOT the same plan
// reordered: it gives every activity its own crew count (more crews = shorter, with diminishing returns) AND a sequence. Pure, browser-safe.
//
// Why a labour-gang pool: the packs and generated schedules list assets (HLV, barge, tower crane) with one unit each, so autoParam (crew counts
// inside a resource's capacity) finds nothing to vary. The gang pool is a renewable resource "Labour crew" every crewable activity draws from:
// nominal = NOMINAL gangs (the duration in the schedule), 1..MAX_CREW allowed. The pool capacity is the workforce limit (crews working at once).
//   duration(k) = ceil(dur x NOMINAL / (k x eff(k))),  eff(k) = 1 - CONGESTION x max(0, k - NOMINAL)   (crowding: crews beyond nominal get in each other's way)
// So a nominal solution reproduces the schedule's own durations; fewer crews stretch the plan, more crews shorten it at a rising labour cost.
// shortcut: NOMINAL, MAX_CREW and CONGESTION are documented constants, not measured productivity; replace with the project's own crew ranges when it has them.

export const LAB = '_LAB';
export const NOMINAL = 2, MAX_CREW = 4, CONGESTION = 0.08, MIN_DUR = 3;
export const GANG_RATE_DAY = 750; // synthetic gang-day rate (2 nominal gangs = the 1500 general labour day of the table)

/** duration of an activity of nominal duration d worked by k gangs (whole days, at least 1). */
export const crewDur = (d: any, k: any) => Math.max(1, Math.ceil((d * NOMINAL) / (k * (1 - CONGESTION * Math.max(0, k - NOMINAL))) - 1e-9));
/** a task whose duration can move with its crew: long enough, not LOE, not started, not fixed. */
export const crewable = (a: any) => a.dur >= MIN_DUR && a.kind !== 'LOE' && (!a.status || a.status === 'NotStart') && !a.durFixed;

/** the project with the labour-gang pool added: nominal crews on every crewable activity (cap = limit, else never binding). */
export function addGangs(p: any, { limit = null, rate = 0, bound = () => false }: any = {}) {
  const ids = p.activities.filter((a: any) => crewable(a) && !Object.keys(a.req || {}).some(bound)).map((a: any) => a.id); // a task bound to a vessel runs at the vessel's pace, not its crew's
  if (!ids.length) return { ...p, explore: { ...(p.explore || {}), crewIds: [] } };
  const cap = limit ? Math.max(1, Math.floor(limit)) : ids.length * MAX_CREW, nom = Math.min(NOMINAL, cap);
  const orig: Record<string, any> = {};
  const activities = p.activities.map((a: any) => (ids.includes(a.id) ? (orig[a.id] = a.dur, { ...a, dur: crewDur(a.dur, nom), req: { ...(a.req || {}), [LAB]: nom } }) : a));
  return { ...p, activities, horizon: Math.ceil((p.horizon || 0) * 2), resources: [...p.resources, { id: LAB, name: 'Labour crew', cap, rate, kind: 'crew' }], explore: { ...(p.explore || {}), crewIds: ids, orig, gangCap: cap } };
}

/** the gang-pool project with per-activity crew counts set (crews: { actId: k }, k clamped to 1..min(MAX_CREW, pool)). */
export function withCrews(p: any, crews: any) {
  const ex = p.explore;
  if (!ex || !ex.orig || !crews || !Object.keys(crews).length) return p;
  return { ...p, activities: p.activities.map((a: any) => {
    const k = crews[a.id];
    if (k == null || ex.orig[a.id] == null) return a;
    const kk = Math.max(1, Math.min(MAX_CREW, ex.gangCap, Math.round(k)));
    return { ...a, dur: crewDur(ex.orig[a.id], kk), req: { ...a.req, [LAB]: kk } };
  }) };
}

/** crews working per day of a levelled result: usage of the pool (empty without a pool). */
export const crewUsage = (res: any) => res.usage[LAB] || [];
export const peakCrews = (res: any) => crewUsage(res).reduce((m: any, v: any) => Math.max(m, v || 0), 0);
/** crews per bucket (the busiest day in each of n equal spans): the histogram of a solution. */
export function crewHist(res: any, n = 12, span = res.makespan) {
  const u = crewUsage(res), w = Math.max(1, Math.ceil((span + 1) / n)), out = [];
  for (let b = 0; b < n; b++) { let m = 0; for (let t = b * w; t < (b + 1) * w && t <= res.makespan; t++) m = Math.max(m, u[t] || 0); out.push(m); }
  return out;
}
