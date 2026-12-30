// Engine options for the AIRL levelling (F18a priority model, F18b previous version, F57 per-day availability). OPTION-GATED, DEFAULT OFF.
//
// Rule (owner, 2026-10-05): AIRL levelling is the reference engine and its results must not change. Everything here is reached through
// levelWithOptions(); with no option switched on it is E.levelAroundLOE(...) and nothing else, so every makespan and date is the one
// engine.js returns today (scripts/test-engine-options-clash.mjs proves it on 1,087 instances against docs/references/airl-engine-baseline.json).
// The options only (a) re-order the priority list handed to E.airl (F18a, F18b) or (b) pass E.airl a per-day capacity (F57). engine.js is not
// duplicated: the placement loop is the same one.
//
// Settings live on the project (saved with every version):
//   project.engineOptions = {
//     priorityModel:   { on, effective, relative, phase, urgency, field }   F18a. field = 'LST' | 'LFT' | 'SLK' | 'ES' (the CPM key the priority breaks ties of)
//     runMode:         'standard' | 'previous'                              F18b. 'previous' needs previousVersion.record
//     previousVersion: { on, code, version, storage, record }               F18b. record = snapshotVersion(...)
//     dayAvailability: { on, day0 }                                         F57. day0 = 'YYYY-MM-DD' of project day 0 (default 2026-01-01)
//   }
//
// Spider semantics (src/analysis/parity/spiderRsc.js header, c03-c04.md F18):
//   priority key = [ relative priority DESC, field ASC, priority DESC, ES, id ]. Priority breaks ties of the field; it does not outrank it.
//   EFFECTIVE priority = max(own, successors') when `effective` is on; RELATIVE priority never propagates and is always observed (it outranks the
//   field); PHASE priority = the priority set on the activity's WBS phase (F21), used when the activity has none of its own; ARCL URGENCY (1..3,
//   project.domain.urgency) fills in for an activity with neither. Own priority = a.priority, a.prior, or the Spider source's Prior.
//   Previous version = replay the stored placement sequence (Spider: schedule from the previous version's dates); an activity added since is
//   inserted before the first old activity that started later than its early start.
//   Per-day availability (F57): periods in ext.F57.avail (+ dated production events) give the quantity of each day; AIRL books against it.
import { effectivePriority as phasePriority } from './structures.ts';
import { availabilityFn, parseDay } from './periods.ts';
import { levelAroundLOE } from './loeLoading.ts';
import { varLoadOption } from './varLoad.ts';
import { calcEngineOptions } from './calcEngine.ts';

const DAY = 86400000;
export const PRIORITY_FIELDS = ['LST', 'LFT', 'SLK', 'ES'];
export const RUN_MODES = ['standard', 'previous'];
export const OFF = Object.freeze({ priorityModel: { on: false }, runMode: 'standard', previousVersion: { on: false }, dayAvailability: { on: false } });

const bool = (v: any): boolean => v === true;
const num = (v: any): number => (v == null || v === '' || !Number.isFinite(+v) ? 0 : +v);

/** T-07 switch (Activity properties, Data page): the relative priority of an activity feeds the AIRL priority list. Stored as ext.F01.useRelTarget, off by default.
 *  ASSUMED: the Spider RSC engine already observes the relative priority (spiderRsc.js); the day-grid AIRL model gets it through priorityModel.relative, and only when some
 *  activity has one, so a project without relative priorities levels exactly as before. Target dates (a.targetStart / a.targetFin) never move the schedule: they give a
 *  variance row on the Calculated data page (activityCalc.js), start / finish of the plan minus the target. */
export const useRelTarget = (project: any): boolean => !!(project && project.ext && project.ext.F01 && project.ext.F01.useRelTarget === true);
/** T-08 switch (F01 Resources page): the Prod / Load of an assignment drive the duration of a Productivity activity (quantity / productivity). Stored as ext.F01.useProduction, off by default.
 *  ASSUMED: off, the productivity typed on the Resources page is stored with the assignment and the duration stays; on, it is mirrored to the activity (activityProps.js mirrorProduction)
 *  and the F04 rule Duration[Rem] = Volume[Rem] / sum(Prod x Number x Load / 100) recomputes the duration. A Duration activity is never touched. */
export const useProduction = (project: any): boolean => !!(project && project.ext && project.ext.F01 && project.ext.F01.useProduction === true);
const relOn = (project: any): boolean => useRelTarget(project) && project.activities.some((a: any) => num(a.relPriority) !== 0);

/** the options of a project, normalised (unknown / missing = off) */
export function readEngineOptions(project: any) {
  const o = (project && project.engineOptions) || {}, pm = o.priorityModel || {}, pv = o.previousVersion || {}, da = o.dayAvailability || {};
  const rel = relOn(project);
  return {
    priorityModel: { on: bool(pm.on) || rel, effective: bool(pm.effective), relative: bool(pm.relative) || rel, phase: bool(pm.phase), urgency: bool(pm.urgency), field: PRIORITY_FIELDS.includes(pm.field) ? pm.field : 'LST' },
    runMode: RUN_MODES.includes(o.runMode) ? o.runMode : 'standard',
    previousVersion: { on: bool(pv.on), code: pv.code || '', version: pv.version || '', storage: pv.storage || '', record: pv.record || null },
    dayAvailability: { on: bool(da.on), day0: da.day0 || '2026-01-01' },
  };
}
export const withEngineOptions = (project: any, patch: any) => ({ ...project, engineOptions: { ...(project.engineOptions || {}), ...patch } });
/** true when at least one option changes how the project is levelled */
export function engineOptionsOn(project: any): boolean {
  const o = readEngineOptions(project);
  return o.priorityModel.on || (o.runMode === 'previous' && o.previousVersion.on) || o.dayAvailability.on || !!varLoadOption(project); // L-11: ext.F18.varLoad, off by default
}

// ------------------------------------------------------------------------------------------------ F18a priority model
const spiderPrior = (project: any, id: string): number | null => { const r = project.spiderSource && (project.spiderSource.activities || []).find((x: any) => String(x.Code) === id); return r && r.Prior != null && r.Prior !== '' ? Math.max(0, num(r.Prior)) : null; };
const ownOf = (project: any, a: any): number | null => (a.priority != null && a.priority !== '' ? num(a.priority) : a.prior != null && a.prior !== '' ? num(a.prior) : spiderPrior(project, a.id));

/** id -> { own, phase, urgency, base, eff, rel }: base = what the model says an activity's priority is (own, else phase, else urgency, else 0); eff = max(base, successors' eff) */
export function priorityTable(project: any, model: any = {}) {
  const acts = project.activities, urg = (project.domain && project.domain.urgency) || {};
  const base = new Map<string, number>();
  for (const a of acts) {
    let v = ownOf(project, a);
    if (v == null && model.phase) { const ph = phasePriority(project, { ...a, prior: null }); if (ph.value != null) v = ph.value; }
    if (v == null && model.urgency && urg[a.id] != null) v = num(urg[a.id]);
    base.set(a.id, v == null ? 0 : v);
  }
  const succ = new Map<string, string[]>(acts.map((a: any) => [a.id, [] as string[]]));
  for (const a of acts) for (const l of a.preds || []) if (succ.has(l.id)) succ.get(l.id)!.push(a.id);
  const eff = new Map<string, number>(), state = new Map<string, number>();
  const visit = (id: string): number => {
    if (eff.has(id)) return eff.get(id)!;
    if (state.get(id) === 1) return base.get(id) ?? 0;          // a loop: stop where it closes
    state.set(id, 1);
    let m = base.get(id) ?? 0;
    for (const s of succ.get(id) || []) m = Math.max(m, visit(s));
    state.set(id, 2); eff.set(id, m); return m;
  };
  const out = new Map<string, { own: number | null; base: number; eff: number; rel: number }>();
  for (const a of acts) out.set(a.id, { own: ownOf(project, a), base: base.get(a.id) ?? 0, eff: model.effective ? visit(a.id) : (base.get(a.id) ?? 0), rel: model.relative ? num(a.relPriority) : 0 });
  return out;
}

/** The priority list for E.airl under the Spider priority model: [ relative DESC, CPM field ASC, priority DESC, ES, id ]. */
export function priorityOrder(E: any, project: any, model: any = {}) {
  const cpm = E.solveCPM(project), field: string = PRIORITY_FIELDS.includes(model.field) ? model.field : 'LST';
  const keyMap: Record<string, any> = { LST: cpm.LS, LFT: cpm.LF, SLK: cpm.TF, ES: cpm.ES };
  const key = keyMap[field], tab = priorityTable(project, model);
  return project.activities.slice().sort((a: any, b: any) => {
    const ta = tab.get(a.id)!, tb = tab.get(b.id)!;
    return (tb.rel - ta.rel) || (key[a.id] - key[b.id]) || (tb.eff - ta.eff) || (cpm.ES[a.id] - cpm.ES[b.id]) || (a.id > b.id ? 1 : -1);
  }).map((a: any) => a.id);
}

// ------------------------------------------------------------------------------------------------ F18b previous version
/** the record to keep as a version: the placement sequence of a levelled result and its starts. res = E.airl result. */
export function snapshotVersion(res: any, meta: any = {}) {
  if (!res || !res.ok) return null;
  return { code: meta.code || '', version: meta.version || '', storage: meta.storage || '', seq: res.events.filter((e: any) => e.orderIdx >= 0).map((e: any) => e.id), S: { ...res.S }, makespan: res.makespan };
}
/** the priority list that replays a stored version. Activities that were not in it are inserted before the first old one that started later than their early start. */
export function previousOrder(E: any, project: any, rec: any) {
  const ids = new Set(project.activities.map((a: any) => a.id)), kept = rec.seq.filter((id: any) => ids.has(id)), have = new Set(kept);
  const fresh = project.activities.filter((a: any) => !have.has(a.id) && !rec.seq.includes(a.id));
  const rest = project.activities.filter((a: any) => !have.has(a.id) && rec.seq.includes(a.id)); // in the record but not placed by seq (completed / LOE): keep the project's order
  if (!fresh.length && !rest.length) return kept;
  const es = E.solveCPM(project).ES, out = kept.slice();
  for (const a of [...rest, ...fresh].sort((x: any, y: any) => es[x.id] - es[y.id] || (x.id > y.id ? 1 : -1))) {
    let at = out.findIndex((id: any) => (rec.S[id] ?? Infinity) > es[a.id]);
    if (at < 0) at = out.length;
    out.splice(at, 0, a.id);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ F57 per-day availability
/** { rid: Int16Array(H+2) } of the available quantity of each project day for the resources that have periods / events; undefined when none does */
export function dayCapacity(project: any, day0 = '2026-01-01'): Record<string, Int16Array> | undefined {
  const d0 = parseDay(day0); if (d0 == null) return undefined;
  const fn = availabilityFn(project, d0, null); if (!fn) return undefined;
  const x = (project.ext && project.ext.F57) || {}, av = x.avail || {}, ev = x.events || {}, H = project.horizon, out: Record<string, Int16Array> = {};
  for (const r of project.resources) {
    if (!((av[r.id] && av[r.id].length) || (ev[r.id] && ev[r.id].length) || (x.zeroBase && x.zeroBase[r.id]))) continue;
    const a = new Int16Array(H + 2);
    for (let t = 0; t <= H + 1; t++) a[t] = Math.max(0, Math.round(fn(r, t)));
    out[r.id] = a;
  }
  return Object.keys(out).length ? out : undefined;
}
function overloadsAgainst(project: any, res: any, capDay: Record<string, Int16Array> | undefined) {
  const out: Array<{ res: any; from: number; to: number; peak: number }> = [];
  for (const r of project.resources) {
    const u = res.usage[r.id], c = capDay && capDay[r.id]; let from = -1, peak = 0;
    for (let t = 0; t <= res.makespan + 1; t++) {
      const over = u[t] > (c ? c[t] : r.cap);
      if (over && from < 0) { from = t; peak = u[t]; }
      if (over) peak = Math.max(peak, u[t]);
      if (!over && from >= 0) { out.push({ res: r.id, from, to: t, peak }); from = -1; }
    }
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ the one entry point
/**
 * Level the project. No option on: exactly levelAroundLOE(E, project, order, opts) (same call, same result object).
 * Otherwise: the priority list comes from F18b (runMode 'previous' + a stored version) or F18a (priority model), else the given order;
 * with F57 on, E.airl books against the per-day quantities. -> the E.airl result, plus `engineOptions: { applied: [...] }` when something was applied;
 * { ok: false, error: 'prevVersionMissing' } when the previous-version run has nothing to replay.
 */
// keepOrder: level `order` as given (an Optimize result), the priority model / previous version do not re-order it; F57 and varLoad still apply
export function levelWithOptions(E: any, project: any, order: any, { keepOrder, ...opts0 }: any = {}) {
  const opts = { ...calcEngineOptions(project).opts, ...opts0 }; // the progress logic of the calculation options (audit v2 D1)
  if (!engineOptionsOn(project)) return levelAroundLOE(E, project, order, opts);
  const o = readEngineOptions(project), applied: string[] = [];
  let list = order;
  if (keepOrder) { /* the caller's order */ } else if (o.runMode === 'previous' && o.previousVersion.on) {
    if (!o.previousVersion.record || !Array.isArray(o.previousVersion.record.seq)) return { ok: false, error: 'prevVersionMissing' };
    list = previousOrder(E, project, o.previousVersion.record); applied.push('previousVersion');
  } else if (o.priorityModel.on) { list = priorityOrder(E, project, o.priorityModel); applied.push('priorityModel'); }
  let capDay: Record<string, Int16Array> | undefined;
  if (o.dayAvailability.on) { capDay = dayCapacity(project, o.dayAvailability.day0); if (capDay) applied.push('dayAvailability'); }
  const vl = varLoadOption(project);
  if (vl) applied.push('varLoad');
  const res = levelAroundLOE(E, project, list, { ...opts, ...(capDay ? { capDay } : {}), ...(vl ? { varLoad: vl } : {}) });
  if (!res || !res.ok) return res;
  return { ...res, ...(capDay ? { overloads: overloadsAgainst(project, res, capDay) } : {}), engineOptions: { applied } };
}
