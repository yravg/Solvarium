// F60 risk scenarios: three versions of one project (optimistic / most likely / pessimistic). The most likely version is the project itself;
// the other two are stored as overrides in project.ext.F60 (durations, resource rates, volumes, activities that exist only there, activities left out) and evaluated
// through the SAME engine CPM (engine.js solveCPM) - never a second calculation. Pure functions: every edit returns a new project, so a window
// commits it with one api.commit (one undo step).
import * as E from '../../engine/engine.js';
import { applyStructural } from '../../agent/agent.js';
import { cloneProject, cloneAct, withHorizon } from './projectEdit.ts';
import * as RM from './resModel.js';

export type ScenarioWhich = 'opt' | 'exp' | 'pes';
export type EditableScenarioWhich = 'opt' | 'pes';

export interface ScenarioVariantData {
  durs: Record<string, number>;
  rates: Record<string, number>;
  vols: Record<string, { vol: number; unit: string }>;
  add: Array<Record<string, unknown>>;
  remove: string[];
  dayCost: number | null;
}

export interface ScenarioExtData {
  opt: ScenarioVariantData;
  pes: ScenarioVariantData;
  codes: Record<string, string>;
  versions: Record<string, string>;
  books?: Record<string, unknown>;
}

export interface ScenarioActivity {
  id: string;
  name: string;
  dur: number;
  wbs?: string;
  status?: string;
  kind?: string;
  preds: Array<{ id: string; type: string; lag: number }>;
  req?: Record<string, number>;
  cal?: string;
  actStart?: number | null;
  actFinish?: number | null;
  remain?: number | null;
  cstr?: { type: string; day: number } | null;
  cstr2?: { type: string; day: number } | null;
  [k: string]: unknown;
}

export interface ScenarioProject {
  key?: string;
  name?: string;
  unit?: string;
  horizon?: number;
  defaultCal?: string;
  calendars?: Record<string, { idxBefore?: ArrayLike<number>; [k: string]: unknown }>;
  resources?: Array<{ id: string; name?: string; cap?: number; rate?: number; [k: string]: unknown }>;
  activities?: ScenarioActivity[] | unknown[];
  dayCost?: number;
  dataDate?: number;
  deadlineWd?: number | null;
  penaltyPerDay?: number;
  currency?: string;
  ext?: { F60?: Partial<ScenarioExtData>; [k: string]: unknown };
  [k: string]: unknown;
}

export interface ScenarioVariantProject extends ScenarioProject {
  defaultCal: string;
  calendars: Record<string, { idxBefore: ArrayLike<number>; [k: string]: unknown }>;
  activities: ScenarioActivity[];
}

export interface ScenarioEvalResult {
  ok: boolean;
  error?: string;
  wd: number;
  finish: number;
  direct: number;
  indirect: number;
  cost: number;
  res: { ok: boolean; makespanWd: number; makespan: number; ES: Record<string, number>; EF: Record<string, number>; LF: Record<string, number>; LS: Record<string, number>; TF: Record<string, number>; critical: Set<string>; [k: string]: unknown };
}

export interface NullableTriple {
  o: number | null;
  ml: number | null;
  p: number | null;
}

export interface FinishTriplesResult {
  project: { finish: { o: number; ml: number; p: number }; cost: { o: number; ml: number; p: number } };
  acts: Record<string, { finish: NullableTriple; dur: NullableTriple; cost: NullableTriple }>;
  phases: Record<string, { finish: { o: number; ml: number; p: number }; cost: { o: number; ml: number; p: number } }>;
}

export const WHICH: ScenarioWhich[] = ['opt', 'exp', 'pes'];
export const SYNC_FIELDS = ['status', 'actStart', 'actFinish', 'remain'] as const;

// ------------------------------------------------------------------ stored data
const blank = (): ScenarioVariantData => ({ durs: {}, rates: {}, vols: {}, add: [], remove: [], dayCost: null });
/** ext.F60 normalised: { opt, pes: { durs, rates (resource id -> rate per day), vols (activity id -> { vol, unit }), add, remove, dayCost (indirect cost per working day, null = the ML one) }, codes, versions }. */
export function scenOf(project: ScenarioProject): ScenarioExtData {
  const x = (project.ext && project.ext.F60) || {};
  return { opt: { ...blank(), ...x.opt }, pes: { ...blank(), ...x.pes }, codes: { ...x.codes }, versions: { ...x.versions }, ...(x.books ? { books: x.books } : {}) };
}
const put = <P extends ScenarioProject>(project: P, s: ScenarioExtData): P => ({ ...project, ext: { ...(project.ext || {}), F60: s } });
const edit = <P extends ScenarioProject>(project: P, which: string, fn: (v: ScenarioVariantData) => ScenarioVariantData): P => {
  if (which !== 'opt' && which !== 'pes') return project;
  const s = scenOf(project), v = s[which];
  s[which] = fn({ ...v, durs: { ...v.durs }, rates: { ...v.rates }, vols: { ...v.vols }, add: v.add.map(cloneAct), remove: [...v.remove] });
  return put(project, s);
};

/** A duration override for one activity in one variant; null / undefined clears it (the variant falls back to the ML value). */
export const setDur = <P extends ScenarioProject>(project: P, which: string, id: string, dur: number | string | null | undefined): P => edit(project, which, (v) => {
  const a = v.add.find(x => x.id === id), n = Math.max(0, Math.round(+(dur as number)) || 0);
  if (a) a.dur = n;
  else if (dur == null || dur === '') delete v.durs[id];
  else v.durs[id] = n;
  return v;
});
/** A resource rate (per day) in one variant; null / undefined clears it. */
export const setRate = <P extends ScenarioProject>(project: P, which: string, resId: string, rate: number | string | null | undefined): P => edit(project, which, (v) => {
  if (rate == null || rate === '') delete v.rates[resId]; else if (+rate >= 0) v.rates[resId] = +rate;
  return v;
});
/** The indirect day cost of one variant (REF-005: the cost factor scales it with the rates); null / undefined clears it. */
export const setDayCost = <P extends ScenarioProject>(project: P, which: string, c: number | string | null | undefined): P => edit(project, which, (v) => ({ ...v, dayCost: c == null || c === '' || !(+c >= 0) ? null : +c }));
/** An activity volume in one variant ({ vol, unit }); null / undefined clears it. The duration is a separate override (setDur). */
export const setVol = <P extends ScenarioProject>(project: P, which: string, id: string, vol: { vol: number | string; unit?: string } | null | undefined): P => edit(project, which, (v) => {
  if (vol == null || !(+vol.vol >= 0)) delete v.vols[id]; else v.vols[id] = { vol: +vol.vol, unit: vol.unit || '' };
  return v;
});
/** An activity that exists only in this variant (a risk-response activity in the pessimistic plan). */
export const addActivity = <P extends ScenarioProject>(project: P, which: string, act: Record<string, unknown> & { id: string }): P => edit(project, which, (v) => ({ ...v, add: [...v.add.filter(x => x.id !== act.id), cloneAct({ preds: [], req: {}, ...act })] }));
/** Leave an activity out of one variant (its successors are bridged to its predecessors); on = false puts it back. */
export const removeActivity = <P extends ScenarioProject>(project: P, which: string, id: string, on = true): P => edit(project, which, (v) => ({ ...v, add: on ? v.add.filter(x => x.id !== id) : v.add, remove: on ? [...new Set([...v.remove, id])] : v.remove.filter(x => x !== id) }));
export const setCodes = <P extends ScenarioProject>(project: P, codes?: Record<string, unknown> | null): P => { const s = scenOf(project); s.codes = { ...s.codes, ...(codes as Record<string, string> || {}) }; return put(project, s); };
export const setVersions = <P extends ScenarioProject>(project: P, versions?: Record<string, unknown> | null): P => { const s = scenOf(project); s.versions = { ...s.versions, ...(versions as Record<string, string> || {}) }; return put(project, s); };

// ------------------------------------------------------------------ variants
/** The project of one version, a day-grid project of its own (no scenario data inside). */
export function variantProject(project: ScenarioProject, which: string): ScenarioVariantProject {
  let p = cloneProject(project as unknown as Parameters<typeof cloneProject>[0]) as unknown as ScenarioVariantProject;
  if (p.ext) { p.ext = { ...p.ext }; delete p.ext.F60; }
  if (which === 'exp' || (which !== 'opt' && which !== 'pes')) return p;
  const v = scenOf(project)[which];
  const acts = () => (p.activities || []) as ScenarioActivity[];
  for (const id of v.remove) if (acts().some(a => a.id === id)) p = applyStructural(p, { type: 'remove', id }) as ScenarioVariantProject;
  // finished work is history: a scenario value does not change it
  p.activities = [...acts().map(a => (a.id in v.durs && a.status !== 'Complete' ? { ...a, dur: v.durs[a.id] } : a)), ...v.add.map(x => cloneAct(x) as ScenarioActivity)];
  if (Object.keys(v.rates).length) p.resources = (p.resources || []).map(r => (r.id in v.rates ? { ...r, rate: v.rates[r.id] } : r));
  if (v.dayCost != null) p.dayCost = v.dayCost;
  for (const [id, x] of Object.entries(v.vols)) { const r = RM.setVolume(p, id, x.vol, x.unit) as { project?: ScenarioVariantProject }; if (r.project) p = r.project; }
  return withHorizon(E, p as unknown as Parameters<typeof withHorizon>[1], project as unknown as Parameters<typeof withHorizon>[2]) as unknown as ScenarioVariantProject;
}

const rateOf = (project: ScenarioProject): Record<string, number> => Object.fromEntries((project.resources || []).map(r => [r.id, +(r.rate ?? 0) || 0]));
/** Own cost of an activity: duration x sum of (demand x rate) per working day. */
export const actCost = (project: ScenarioProject, a: Partial<ScenarioActivity>, rates: Record<string, number> = rateOf(project)): number =>
  (a.kind === 'LOE' ? 0 : (a.dur || 0) * Object.entries(a.req || {}).reduce((s, [r, n]) => s + (+n || 0) * (rates[r] || 0), 0));

// finished work is history: a variant prices it at the rates of the most likely version (rates are global per resource, so a cost factor would re-price it)
const priced = (a: ScenarioActivity, rates: Record<string, number>, ml: Record<string, number>): Record<string, number> => (a.status === 'Complete' ? ml : rates);
/** CPM of one project: { ok, wd (working-day finish), direct, indirect, cost, res }. Cost = the activities' own cost + dayCost per working day.
 *  `ml` = the most likely version, whose rates price the finished activities of a variant (default: the project itself). */
export function evaluate(project: ScenarioProject, ml: ScenarioProject = project): ScenarioEvalResult {
  const res = E.solveCPM(project);
  if (!res.ok) return { ok: false, error: res.error } as ScenarioEvalResult;
  const rates = rateOf(project), done = rateOf(ml), direct = ((project.activities || []) as ScenarioActivity[]).reduce((s, a) => s + actCost(project, a, priced(a, rates, done)), 0), indirect = (project.dayCost || 0) * res.makespanWd;
  return { ok: true, wd: res.makespanWd, finish: res.makespan, direct, indirect, cost: direct + indirect, res };
}
export function threeVersions(project: ScenarioProject): Record<ScenarioWhich, ScenarioEvalResult & { n: number }> {
  const o = {} as Record<ScenarioWhich, ScenarioEvalResult & { n: number }>;
  for (const w of WHICH) { const v = variantProject(project, w); o[w] = { ...evaluate(v, project), n: (v.activities || []).length }; }
  return o;
}
/** Activities that are not in all three versions: [{ id, name, in: ['pes'] }]. */
export function onlyIn(project: ScenarioProject): Array<{ id: string; name: string | undefined; in: ScenarioWhich[] }> {
  const sets = Object.fromEntries(WHICH.map(w => [w, new Map(((variantProject(project, w).activities || []) as ScenarioActivity[]).map(a => [a.id, a.name]))])) as Record<ScenarioWhich, Map<string, string>>;
  const ids = [...new Set(WHICH.flatMap(w => [...sets[w].keys()]))];
  return ids.filter(id => WHICH.some(w => !sets[w].has(id))).map(id => ({ id, name: WHICH.map(w => sets[w].get(id)).find(Boolean), in: WHICH.filter(w => sets[w].has(id)) }));
}
/** Opt must not exceed ML and ML must not exceed pess on any activity present in all three. */
export function orderIssues(project: ScenarioProject): Array<{ id: string; kind: 'optAboveMl' | 'pesBelowMl'; opt?: number; pes?: number; ml: number }> {
  const o = variantProject(project, 'opt'), dm = new Map(((project.activities || []) as ScenarioActivity[]).map(a => [a.id, a.dur])), dp = new Map(((variantProject(project, 'pes').activities || []) as ScenarioActivity[]).map(a => [a.id, a.dur]));
  const out: Array<{ id: string; kind: 'optAboveMl' | 'pesBelowMl'; opt?: number; pes?: number; ml: number }> = [];
  for (const a of (o.activities || []) as ScenarioActivity[]) {
    if (!dm.has(a.id) || !dp.has(a.id)) continue;
    const ml = dm.get(a.id)!, pes = dp.get(a.id)!;
    if (a.dur > ml) out.push({ id: a.id, kind: 'optAboveMl', opt: a.dur, ml });
    if (pes < ml) out.push({ id: a.id, kind: 'pesBelowMl', pes, ml });
  }
  return out;
}

// ------------------------------------------------------------------ per-parameter three-point values (F43 / F63)
/** O / ML / P of the project, every activity and every WBS phase: cumulative finish in working days, duration, own cost. null where a version lacks the activity. */
export function finishTriples(project: ScenarioProject): FinishTriplesResult {
  const per = {} as Record<ScenarioWhich, { v: ScenarioProject; r: ScenarioEvalResult; rates: Record<string, number>; by: Map<string, ScenarioActivity>; fin: (id: string) => number }>;
  const mlRates = rateOf(project);
  for (const w of WHICH) {
    const v = variantProject(project, w), r = evaluate(v, project), cal = v.calendars![v.defaultCal!], rates = rateOf(v);
    per[w] = { v, r, rates, by: new Map(((v.activities || []) as ScenarioActivity[]).map(a => [a.id, a])), fin: (id: string) => cal.idxBefore![r.res!.EF[id]] };
  }
  const trip = <T,>(f: (w: ScenarioWhich) => T): { o: T; ml: T; p: T } => ({ o: f('opt'), ml: f('exp'), p: f('pes') });
  const ids = [...new Set(WHICH.flatMap(w => ((per[w].v.activities || []) as ScenarioActivity[]).map(a => a.id)))];
  const acts: FinishTriplesResult['acts'] = {}, phases: FinishTriplesResult['phases'] = {};
  for (const id of ids) {
    const has = (w: ScenarioWhich): boolean => per[w].by.has(id);
    acts[id] = {
      finish: trip((w) => (has(w) ? per[w].fin(id) : null)),
      dur: trip((w) => (has(w) ? per[w].by.get(id)!.dur : null)),
      cost: trip((w) => (has(w) ? actCost(per[w].v, per[w].by.get(id)!, priced(per[w].by.get(id)!, per[w].rates, mlRates)) : null)),
    };
    const a = WHICH.map(w => per[w].by.get(id)).find(Boolean);
    if (!a || !a.wbs) continue;
    const parts = a.wbs.split(' / ');
    for (let i = 1; i <= parts.length; i++) {
      const g = phases[parts.slice(0, i).join(' / ')] || (phases[parts.slice(0, i).join(' / ')] = { finish: { o: 0, ml: 0, p: 0 }, cost: { o: 0, ml: 0, p: 0 } });
      for (const k of ['o', 'ml', 'p'] as const) { g.finish[k] = Math.max(g.finish[k], acts[id].finish[k] || 0); g.cost[k] += acts[id].cost[k] || 0; }
    }
  }
  return { project: { finish: trip((w) => per[w].r.wd!), cost: trip((w) => per[w].r.cost!) }, acts, phases };
}

// ------------------------------------------------------------------ synchronize actual data
/** Copy the data date and every activity's actual data (status, actual start / finish, remaining) from `source` into `target`.
 *  Scenario-specific values (durations, links, costs, activities) are untouched. */
export function syncActuals<P extends ScenarioProject>(source: ScenarioProject, target: P): { project: P; report: { copied: Array<{ id: string; fields: string[] }>; missing: string[]; dataDate: { from: number; to: number } } } {
  const srcActs = (source.activities || []) as ScenarioActivity[], tgtActs = (target.activities || []) as ScenarioActivity[];
  const src = new Map(srcActs.map(a => [a.id, a]));
  const copied: Array<{ id: string; fields: string[] }> = [];
  const activities = tgtActs.map((a) => {
    const s = src.get(a.id);
    const fields = s ? SYNC_FIELDS.filter(k => s[k] !== undefined && s[k] !== a[k]) : [];
    if (!fields.length) return a;
    copied.push({ id: a.id, fields: [...fields] });
    return { ...a, ...Object.fromEntries(fields.map(k => [k, s![k]])) };
  });
  const have = new Set(tgtActs.map(a => a.id));
  const missing = srcActs.filter(a => !have.has(a.id) && a.status && a.status !== 'NotStart').map(a => a.id);
  return { project: { ...target, dataDate: source.dataDate, activities }, report: { copied, missing, dataDate: { from: (target.dataDate ?? 0) | 0, to: (source.dataDate ?? 0) | 0 } } };
}

// ------------------------------------------------------------------ the A20 example (SDPM book; AT-080..083 fixtures)
export const A20 = {
  start: '2009-07-16', rate: 400,
  opt: { A1: 3, A2: 4, A3: 4, A4: 1, A5: 1 } as Record<string, number>,
  ml: { A1: 4, A2: 6, A3: 7, A4: 3, A5: 2 } as Record<string, number>,
  pes: { A1: 7, A2: 11, A3: 13, A4: 5, A5: 4 } as Record<string, number>,
};
/** A1 -> A3 -> {A2, A4} -> A5 from Thursday 16/07/2009, one resource at R$400 per activity-day, the opt / pess versions stored as scenario data. */
export function a20Project(Eng: typeof E = E): ScenarioProject {
  const H = 160, links: Record<string, string[]> = { A1: [], A3: ['A1'], A2: ['A3'], A4: ['A3'], A5: ['A2', 'A4'] };
  const activities: ScenarioActivity[] = ['A1', 'A2', 'A3', 'A4', 'A5'].map(id => ({ id, name: 'Activity ' + id, dur: A20.ml[id], preds: links[id].map(p => ({ id: p, type: 'FS', lag: 0 })), req: { EQ: 1 }, cal: 'wd5' }));
  let p: ScenarioProject = { key: 'a20', name: 'A20 SDPM example', unit: 'wd', horizon: H, defaultCal: 'wd5', calendars: { wd5: Eng.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], 3, H) }, resources: [{ id: 'EQ', name: 'Team', cap: 10, rate: A20.rate }], activities, dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: 'R$' };
  for (const w of ['opt', 'pes'] as const) for (const id of Object.keys(A20[w])) p = setDur(p, w, id, A20[w][id]);
  return p;
}
