// F04 Activity types: Duration, Productivity, Hammock, Milestone (Switch and Trigger: F61) and quantity-driven scheduling. Pure.
//
// First-class activity fields on the day-grid project (saved with every version; the engine ignores what it does not schedule):
//   a.dph        'Duration' | 'Productivity' | 'Hammock' | 'Milestone' | 'Switch' | 'Trigger'  (absent: derived, dphOf)
//   a.vol        { plan, done, unit }       planned and done volume; remaining = plan - done (SP-05-17)
//   a.prod       { [resource]: units per hour per resource unit }   productivity of each assignment (Spider assigns.Prod)
//   a.load       { [resource]: % }          workload of an assignment, 100 when absent (Spider assigns.Load)
//   a.durH       exact hours of a Productivity activity (the day grid keeps whole days; the minute CPM schedules these hours)
//   a.scalable, a.keyVol, a.fixedCost       Spider MultSpend, key volume, a fixed cost on the activity (a milestone's payment)
//   a.satellite  a Hammock that follows its main activity incl. its interruptions (Spider f_IsSatellite, ACT-005; satelliteMain)
// A Hammock is the day grid's level-of-effort kind (a.kind = 'LOE': never drives, start from SS / FS predecessors, finish from FF / SF ones),
// which is what the Spider minute CPM does with DPH Hammock (analysis/parity/timeCpm.js). A Productivity activity's duration is
//   Duration[Rem] = Volume[Rem] / sum over assignments (Prod x Number x Load / 100)          (Spider SCH-008)
// in hours of its calendar; the day grid gets round(hours / mean work day), at least 1 (the Spider importer's rule, so the source and
// the day grid stay in step). When the project carries a Spider source the same edit is written there (DPH, VolPlan, VolDone, Unit,
// MultSpend, DurPlan / DurPlanD, assigns.Prod), and the fingerprints follow.
import { actRowOf, cloneSrc, hpdOf } from './c02common.ts';
import { readBook, meanWorkDay } from './calendarBook.ts';

export type ActivityDph = 'Duration' | 'Productivity' | 'Hammock' | 'Milestone' | 'Switch' | 'Trigger';

export interface ActivityVolume {
  plan: number;
  done: number;
  rem: number;
  unit: string;
}

export interface ActivityTypeRecord {
  id?: string;
  name?: string;
  dur?: number;
  durH?: number;
  dph?: ActivityDph | string;
  kind?: string;
  cal?: string;
  vol?: { plan?: number; done?: number; unit?: string };
  req?: Record<string, number>;
  prod?: Record<string, number>;
  load?: Record<string, number>;
  preds?: Array<{ id: string; type?: string; lag?: number }>;
  cstr?: { type?: string; day?: number } | null;
  cstr2?: { type?: string; day?: number } | null;
  scalable?: boolean;
  keyVol?: boolean;
  satellite?: boolean;
  fixedCost?: number;
}

export interface ActivityTypeProject {
  defaultCal?: string;
  activities?: ActivityTypeRecord[];
  spiderSource?: {
    assigns?: Array<Record<string, unknown>>;
    assignsResourcesMults?: Array<Record<string, unknown>>;
    [k: string]: unknown;
  } | null;
  [k: string]: unknown;
}

export interface ProductivityTerm {
  res: string;
  prod: number;
  number: number;
  load: number;
  rate: number;
}

export interface ProductivityDurationResult {
  error?: string;
  hours?: number;
  hpd?: number;
  dayExact?: number;
  days?: number;
  total?: number;
  terms?: ProductivityTerm[];
  rem?: number;
}

export interface WorkloadResult {
  hours: number;
  setRate: number;
  each: number | null;
  numbers: number;
  workload: number | null;
  over: boolean;
}

export type ActivityEditResult<P = ActivityTypeProject> = { project: P; error?: undefined } | { error: string; project?: undefined };

export const TYPES: ActivityDph[] = ['Duration', 'Productivity', 'Hammock', 'Milestone', 'Switch', 'Trigger'];
export const dphOf = (a: ActivityTypeRecord): ActivityDph => (a.dph as ActivityDph) || (a.kind === 'LOE' ? 'Hammock' : (a.dur || 0) > 0 ? 'Duration' : 'Milestone');
const n = (v: unknown): number => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const round6 = (x: number): string => String(+x.toFixed(6));

export function volumeOf(a: ActivityTypeRecord): ActivityVolume {
  const v = a.vol || {};
  const plan = n(v.plan), done = Math.min(n(v.done), plan);
  return { plan, done, rem: Math.max(0, plan - done), unit: v.unit || '' };
}
// hours of one working day of the activity's calendar (the mean work day of the Spider calendar, or of the F03 book, 8 otherwise)
export function hpdFor(project: ActivityTypeProject, cal?: string): number {
  const code = cal || project.defaultCal;
  if (project.spiderSource) return hpdOf(project.spiderSource, code);
  try { const b = readBook(project, {}) as { calendars: Array<{ code: string; weekCode?: string }>; weeks: Array<{ code: string }> }; const c = b.calendars.find(x => x.code === code); const w = c && b.weeks.find(x => x.code === c.weekCode); const h = meanWorkDay(w); return h > 0 ? h : 8; } catch { return 8; }
}
// sum of Prod x Number x Load / 100 over the assignments of `a` (units per hour); terms list for the formula panel
export function productivityOf(a: ActivityTypeRecord): { terms: ProductivityTerm[]; total: number } {
  const terms: ProductivityTerm[] = Object.entries(a.req || {}).filter(([, q]) => q > 0).map(([r, q]) => ({ res: r, prod: n((a.prod || {})[r]), number: q, load: (a.load && a.load[r] != null) ? n(a.load[r]) : 100 }))
    .map(t => ({ ...t, rate: t.prod * t.number * t.load / 100 }));
  return { terms, total: terms.reduce((s, t) => s + t.rate, 0) };
}
// { hours, days, dayExact } of a Productivity activity, or { error }
export function productivityDuration(project: ActivityTypeProject, a: ActivityTypeRecord): ProductivityDurationResult {
  const v = volumeOf(a), p = productivityOf(a);
  if (!(p.total > 0)) return { error: `Cannot calculate ${a.id} ${a.name || ''}: no assignment has a productivity.`.replace(/\s+:/, ':') };
  const hours = v.rem / p.total, hpd = hpdFor(project, a.cal);
  const dayExact = hours / hpd;
  return { hours, hpd, dayExact, days: hours > 0 ? Math.max(1, Math.round(dayExact)) : 0, total: p.total, terms: p.terms, rem: v.rem };
}
// SP-06-20: for an activity with a volume and a fixed duration, the productivity the work needs and the workload at the rates entered
//   needed set rate = Volume[Rem] / DurHours ; per resource unit = set rate / sum of Number ; workload = Volume[Rem] / (DurHours x sum(Prod x Number)) x 100
export function workloadOf(project: ActivityTypeProject, a: ActivityTypeRecord): WorkloadResult | null {
  const v = volumeOf(a), hpd = hpdFor(project, a.cal);
  const hours = (a.durH ?? 0) > 0 ? (a.durH as number) : (a.dur || 0) * hpd, numbers = Object.values(a.req || {}).reduce((s, q) => s + (q > 0 ? q : 0), 0);
  if (!(v.rem > 0) || !(hours > 0)) return null;
  const setRate = v.rem / hours, each = numbers > 0 ? setRate / numbers : null;
  const p = productivityOf(a), atRates = p.terms.reduce((s, t) => s + t.prod * t.number, 0);
  const workload = atRates > 0 ? (v.rem / (hours * atRates)) * 100 : null;
  return { hours, setRate, each, numbers, workload, over: workload != null && workload > 100 + 1e-9 };
}
// a hammock needs a finish condition: a finish-side predecessor link (FF / SF) or an NLT date (Spider aborts otherwise)
export function hammockProblem(_project: ActivityTypeProject, a: ActivityTypeRecord): string | null {
  const fin = (a.preds || []).some(p => p.type === 'FF' || p.type === 'SF') || [a.cstr, a.cstr2].some(c => c && c.type === 'FNLT');
  return fin ? null : `Abort: hammock ${a.id} has no finish condition. Add an FF or SF link into it or an NLT date.`;
}

// ACT-005 satellite hammock (a.satellite, Spider f_IsSatellite): it follows its main activity, interruptions included. ASSUMED, as in
// analysis/parity/network.js: the main is the one non-hammock activity every link of the satellite comes from; null otherwise.
export function satelliteMain(project: ActivityTypeProject, a: ActivityTypeRecord | null | undefined): ActivityTypeRecord | null {
  const ids = a && a.satellite ? [...new Set((a.preds || []).map(p => p.id))] : [];
  const m = ids.length === 1 ? (project.activities || []).find(x => x.id === ids[0]) : null;
  return m && dphOf(m) !== 'Hammock' ? m : null;
}

// ---------------------------------------------------------------- edits (project -> { project } | { error })
const mapAct = <P extends ActivityTypeProject>(project: P, id: string, fn: (a: ActivityTypeRecord) => ActivityTypeRecord): P | null => {
  let hit = false;
  const activities = (project.activities || []).map(a => { if (a.id !== id) return a; hit = true; return fn({ ...a }); });
  return hit ? { ...project, activities } : null;
};
function finish<P extends ActivityTypeProject>(before: P, edited: P, ids: string[]): ActivityEditResult<P> {
  // productivity durations are recomputed on every edit made here (volume, quantity, productivity, type)
  let p = edited;
  for (const a of edited.activities || []) {
    if (dphOf(a) !== 'Productivity') continue;
    const r = productivityDuration(p, a);
    if (r.error) return { error: r.error };
    if (a.dur !== r.days || a.durH !== r.hours) p = { ...p, activities: (p.activities || []).map(x => (x.id === a.id ? { ...x, dur: r.days, durH: r.hours } : x)) };
  }
  for (const a of p.activities || []) if (a.id && ids.includes(a.id) && dphOf(a) === 'Hammock') { const e = hammockProblem(p, a); if (e) return { error: e }; }
  return { project: mirror(before, p, ids) };
}
export function setType<P extends ActivityTypeProject>(project: P, id: string, type: ActivityDph | string): ActivityEditResult<P> {
  if (!TYPES.includes(type as ActivityDph)) return { error: 'type: ' + TYPES.join(' | ') };
  const t = type as ActivityDph;
  const p = mapAct(project, id, (a) => {
    const was = dphOf(a);
    a.dph = t;
    if (t !== 'Hammock') { delete a.kind; delete a.satellite; }
    if (t === 'Hammock') a.kind = 'LOE';
    if (t === 'Milestone' || t === 'Switch' || t === 'Trigger') { a.dur = 0; delete a.durH; }
    if (t === 'Duration') { if (!((a.dur || 0) > 0)) a.dur = 1; if (was === 'Productivity') delete a.durH; }
    if (t === 'Productivity' && !a.vol) a.vol = { plan: 0, done: 0, unit: '' };
    return a;
  });
  return p ? finish(project, p, [id]) : { error: 'no activity ' + id };
}
export function setVolume<P extends ActivityTypeProject>(project: P, id: string, { plan, done, unit }: { plan?: number | string | null; done?: number | string | null; unit?: string | null }): ActivityEditResult<P> {
  if ((plan != null && !(n(plan) >= 0)) || (done != null && !(n(done) >= 0))) return { error: 'a volume is a number >= 0' };
  const p = mapAct(project, id, (a) => {
    const v = volumeOf(a);
    a.vol = { plan: plan != null ? n(plan) : v.plan, done: done != null ? n(done) : v.done, unit: unit != null ? String(unit) : v.unit };
    if ((a.vol.done ?? 0) > (a.vol.plan ?? 0)) a.vol.done = a.vol.plan;
    return a;
  });
  return p ? finish(project, p, [id]) : { error: 'no activity ' + id };
}
export function setProductivity<P extends ActivityTypeProject>(project: P, id: string, res: string, rate: number | string, load?: number | string | null): ActivityEditResult<P> {
  if (!(n(rate) >= 0)) return { error: 'a productivity is a number >= 0' };
  const p = mapAct(project, id, (a) => {
    if (!((a.req || {})[res] > 0)) return a;
    a.prod = { ...(a.prod || {}), [res]: n(rate) };
    if (load != null) a.load = { ...(a.load || {}), [res]: n(load) };
    return a;
  });
  return p ? finish(project, p, [id]) : { error: 'no activity ' + id };
}
export function setQuantity<P extends ActivityTypeProject>(project: P, id: string, res: string, q: number | string): ActivityEditResult<P> {
  if (project.spiderSource && (project.spiderSource.assignsResourcesMults || []).some(r => String(r.OperCode) === id)) return { error: id + ' works with a crew: change its demand in the crew (Resources)' };
  const p = mapAct(project, id, (a) => { a.req = { ...(a.req || {}) }; if (n(q) > 0) a.req[res] = Math.round(n(q)); else delete a.req[res]; return a; });
  return p ? finish(project, p, [id]) : { error: 'no activity ' + id };
}
export function setFlags<P extends ActivityTypeProject>(project: P, id: string, flags: { scalable?: boolean; keyVol?: boolean; satellite?: boolean; fixedCost?: number | string }): ActivityEditResult<P> {
  const cur = (project.activities || []).find(x => x.id === id);
  if (flags.satellite && cur && dphOf(cur) !== 'Hammock') return { error: id + ' is not a Hammock: only a hammock can be a satellite of its main activity' };
  const p = mapAct(project, id, (a) => {
    for (const k of ['scalable', 'keyVol', 'satellite'] as const) if (k in flags) { if (flags[k]) a[k] = true; else delete a[k]; }
    if ('fixedCost' in flags) { if (n(flags.fixedCost) > 0) a.fixedCost = n(flags.fixedCost); else delete a.fixedCost; }
    return a;
  });
  return p ? finish(project, p, [id]) : { error: 'no activity ' + id };
}
// SP-05-16: what inserting a copy with multiplier k would give a scalable activity (volume, duration, cost scale by k; others stay)
export function scalePreview(project: ActivityTypeProject, a: ActivityTypeRecord, k: number, { rateOf = () => 0 }: { rateOf?: (r: string) => number } = {}): { k: number; volume: [number, number]; hours: [number, number]; days: [number, number]; cost: [number, number] } {
  const v = volumeOf(a), s = a.scalable ? k : 1, hpd = hpdFor(project, a.cal);
  const hours = ((a.durH ?? 0) > 0 ? (a.durH as number) : (a.dur || 0) * hpd);
  const cost = Object.entries(a.req || {}).reduce((t, [r, q]) => t + q * rateOf(r) * (a.dur || 0), 0) + n(a.fixedCost);
  return { k: s, volume: [v.plan, v.plan * s], hours: [hours, hours * s], days: [a.dur || 0, Math.max((a.dur || 0) > 0 ? 1 : 0, Math.round((a.dur || 0) * s))], cost: [cost, cost * s] };
}
// SP-06-17: resource-hours and cost of a hammock follow its span (span hours x quantity x workload)
export function hammockLoad(project: ActivityTypeProject, a: ActivityTypeRecord, spanHours: number, { rateOf = () => 0 }: { rateOf?: (r: string) => number } = {}): Array<{ res: string; number: number; load: number; hours: number; cost: number }> {
  const hpd = hpdFor(project, a.cal);
  return Object.entries(a.req || {}).filter(([, q]) => q > 0).map(([r, q]) => {
    const load = (a.load && a.load[r] != null) ? n(a.load[r]) : 100, hours = spanHours * q * load / 100;
    return { res: r, number: q, load, hours, cost: hours / hpd * rateOf(r) };
  });
}

// ---------------------------------------------------------------- the Spider source follows (DPH, volume, flags, exact hours, assigns.Prod)
function mirror<P extends ActivityTypeProject>(before: P, p: P, ids: string[]): P {
  if (!p.spiderSource) return p;
  const src = cloneSrc(p.spiderSource) as NonNullable<ActivityTypeProject['spiderSource']>;
  for (const id of ids) {
    const a = (p.activities || []).find(x => x.id === id), row = actRowOf(src, id) as Record<string, unknown> | null;
    if (!a || !row) continue;
    const t = dphOf(a);
    row.DPH = t;
    if (t === 'Milestone' || t === 'Switch' || t === 'Trigger') { delete row.DurPlan; delete row.DurPlanD; }
    else if (t === 'Productivity') { row.DurPlan = round6(a.durH || 0); row.DurPlanD = round6((a.durH || 0) / hpdOf(src, a.cal || String(row.Calen || ''))); }
    else if (t === 'Duration' && !(n(row.DurPlan) > 0)) { const h = (a.dur || 0) * hpdOf(src, a.cal || String(row.Calen || '')); row.DurPlan = round6(h); row.DurPlanD = String(a.dur || 0); }
    const v = volumeOf(a);
    if (a.vol) { row.VolPlan = round6(v.plan); if (v.done > 0) row.VolDone = round6(v.done); else delete row.VolDone; if (v.unit) row.Unit = v.unit; else delete row.Unit; }
    if (a.scalable) row.MultSpend = 'Yes'; else delete row.MultSpend;
    if (a.satellite) row.f_IsSatellite = 'Yes'; else if (row.f_IsSatellite !== undefined) row.f_IsSatellite = 'No';
    const req = a.req || {}, prevReq = ((before.activities || []).find(x => x.id === id) || {}).req || {};
    for (const as of src.assigns || []) {
      if (String(as.OperCode) !== id) continue;
      const r = String(as.ResCode), pr = (a.prod || {})[r];
      if (pr > 0) as.Prod = round6(pr); else delete as.Prod;
      if ((a.load || {})[r] != null) as.Load = round6(a.load![r]);
      if (req[r] > 0 && req[r] !== prevReq[r]) { as.Number = String(req[r]); as.NumPlan = String(req[r]); }
    }
    for (const [r, q] of Object.entries(req)) if (q > 0 && !(src.assigns || []).some(as => String(as.OperCode) === id && String(as.ResCode) === r)) (src.assigns = src.assigns || []).push({ OperCode: id, ResCode: r, Number: String(q), NumPlan: String(q), Load: String((a.load || {})[r] ?? 100), ...((a.prod || {})[r] > 0 ? { Prod: round6(a.prod![r]) } : {}) });
    src.assigns = (src.assigns || []).filter(as => String(as.OperCode) !== id || req[String(as.ResCode)] > 0 || !(prevReq[String(as.ResCode)] > 0));
  }
  // the fingerprints are renewed by the Spider sync of api.commit: the source written here describes the edited day grid, so it finds nothing left to carry
  return { ...p, spiderSource: src };
}
