// Spider RSC (Advance) levelling of the open project, for the app (Level menu, levelled Gantt, Spider parity of the levelled plan).
//
//   runSpiderLevel(project, { field, direction, variant, unit })   -> run | { ok: false, error }
//   levelledForApp(project, run, { day0 })                          -> the day-grid shape of a levelled plan (S, F, usage, overloads ...)
//   LEVEL_FIELDS, LEVEL_DIRECTIONS, normalizeLevelOptions(o)
//
// project.spiderSource (io/spider.js, carried by every version and kept live by io/spiderEdit.js) is the only input: the minute net
// (networkFromSpider), the resource model (readSpiderResourceModel) and solveSpiderRsc (analysis/parity/spiderRsc.js) do the work, so the
// levelled dates are the ones the Spider golden gate scores. variant 'best' = SchedMate's own "Best of variants" (bestOfDispatchVariants):
// the shortest result of every priority field x direction, a deterministic stand-in for Spider's Optimization, labelled as ours. variant 'optimise' =
// Solvarium's "Optimization" pass (spiderOptimize.js): the AIRL ordering search on top of the exact Spider dispatch (fixed seed and evaluation
// count, feasibility verified), never longer than the best variant. Default stays 'advance' (parity).
//
// A run carries what the screens show: per activity code the levelled start / finish (UTC wall-clock ms), the delay reason (the resource that
// held the activity and the activity that held it, or the logic link that fixed the start), the generated finish-to-start resource dependencies
// and the resource-constrained float (RC FLT: the total float of the logic network PLUS the generated dependencies). Pure and deterministic:
// the same source and options give the same run.
import { networkFromSpider } from './network.ts';
import { solveTimeCpm } from './timeCpm.ts';
import { spiderSummary } from './spiderFloats.ts';
import { spiderFileLimits } from './spiderLimits.ts';
import { readSpiderResourceModel, solveSpiderRsc, bestOfDispatchVariants, PRIORITY_FIELDS, rscDrag, capacityAt, hammockBooking, HAMMOCK_MODES, calOfRun } from './spiderRsc.ts';
import { spiderOptimize } from './spiderOptimize.ts';
import { dragMap } from './rscDragCore.ts';
import { wdBefore } from '../../engine/engine.js';
import { requireAnalysisWasm, wasmSpiderLevelStretchDurations } from '../../engine/analysisWasmBridge.ts';

export const LEVEL_FIELDS = PRIORITY_FIELDS.filter(f => !/^exported|^durPlan$/.test(f)); // the other fields are for reproducing a file (o.allowExported)
export const LEVEL_DIRECTIONS = ['asc', 'desc'];
export const LEVEL_VARIANTS = ['advance', 'best', 'optimise'];
const DAY = 86400000;

const cleanLimits = (a: any): any[] => (Array.isArray(a) ? a.filter((l: any) => l && typeof l.id === 'string' && l.use && typeof l.use === 'object' && (Array.isArray(l.periods) ? l.periods.every((p: any) => p && Number.isFinite(p.from) && Number.isFinite(p.to) && p.cap >= 0) : Array.isArray(l.supplies) && l.supplies.every((p: any) => p && Number.isFinite(p.time) && Number.isFinite(p.amount)))) : []);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const cleanPriorityModel = (m: any): any => {
  if (!m || typeof m !== 'object') return null;
  const phase: Record<string, number> = {}; if (m.phase && typeof m.phase === 'object') for (const [k, v] of Object.entries(m.phase)) if (fin(v)) phase[k] = v;
  const relative: Record<string, number> = {}; if (m.relative && typeof m.relative === 'object') for (const [k, v] of Object.entries(m.relative)) if (fin(v) && v !== 0) relative[k] = v;
  const out = { ...(Object.keys(relative).length ? { relative } : {}), ...(typeof m.effective === 'boolean' ? { effective: m.effective } : {}), ...(m.first === true ? { first: true } : {}), ...(Object.keys(phase).length ? { phase } : {}) };
  return Object.keys(out).length ? out : null;
};
const cleanTeams = (t: any): any => {
  if (!t || typeof t !== 'object') return null;
  const out: Record<string, any> = {};
  for (const [code, d] of Object.entries<any>(t)) {
    const teams = d && Array.isArray(d.teams) ? d.teams.filter((x: any) => x && typeof x.id === 'string' && Array.isArray(x.members) && x.members.length && x.members.every((m: any) => m && typeof m.res === 'string' && fin(m.units) && m.units > 0 && (m.prod === undefined || (fin(m.prod) && m.prod > 0)))
      && (x.lag === undefined || (fin(x.lag) && x.lag >= 0)) && (x.priority === undefined || fin(x.priority))
      && (x.calendar === undefined || (typeof x.calendar === 'string' && x.calendar)) && (x.share === undefined || (fin(x.share) && x.share >= 0))) : [];
    if (teams.length) out[code] = { teams, ...(fin(d.volume) ? { volume: d.volume } : {}), ...(Number.isInteger(d.maxTeams) && d.maxTeams > 0 ? { maxTeams: d.maxTeams } : {}) };
  }
  return Object.keys(out).length ? out : null;
};
/** { field, direction, variant } forced into the allowed values (the saved record is untrusted). */
export function normalizeLevelOptions(o: any = {}): any {
  return {
    field: LEVEL_FIELDS.includes(o.field) ? o.field : 'start',
    direction: LEVEL_DIRECTIONS.includes(o.direction) ? o.direction : 'asc',
    variant: LEVEL_VARIANTS.includes(o.variant) ? o.variant : 'advance',
    ...(o.minimizeParallel === true ? { minimizeParallel: true } : {}), // RCS-013, opt-in
    ...(o.useLoadMin === true ? { useLoadMin: true } : {}), // RCS-014, opt-in: a Variable = Yes assignment books Number x LoadMin for the whole duration
    ...(o.varLoad === 'spider' || o.varLoad === 'extend' ? { varLoad: o.varLoad } : {}), // L-11, opt-in: crew rows and skill pools take a range too ('spider'); 'extend' also lengthens an under-worked activity (solveExtended)
    ...(HAMMOCK_MODES.includes(o.hammockMin) ? { hammockMin: o.hammockMin } : {}), // RCS-012, opt-in: the hammock minimum (reported on the run, never moves an activity)
    ...(o.ignorePrior === true ? { ignorePrior: true } : {}), // PRIOROPER : N of the script (probe RSC31), opt-in
    ...(o.backward === true && fin(o.targetFinish) ? { backward: true, targetFinish: o.targetFinish } : {}), // Spider DIRFORW N (probe RSC33): levelling from the target finish (unix ms of the wall clock), opt-in
    ...(o.parallel === true ? { parallel: true } : {}), // earliest start first, the key breaks ties (Bridge probe, Spider v26), opt-in: the parity harness only
    ...(cleanPriorityModel(o.priorityModel) ? { priorityModel: cleanPriorityModel(o.priorityModel) } : {}), // RCS-002, opt-in: relative = f_PriorRelative of the Spider source (priorityModel.js relativeValues, taken by the app); first = the Prior of an activity ahead of the field (PRIOROPER Y, set by the parity harness only; no window sets it)
    ...(cleanTeams(o.teams) ? { teams: cleanTeams(o.teams) } : {}), // ASG-003, opt-in (engine form, from F51 / F11)
    ...(cleanLimits(o.limits).length ? { limits: cleanLimits(o.limits) } : {}), // RCS-015, opt-in (the engine form: use per activity, periods in instants)
    ...(o.fileLimits && (o.fileLimits.mat || o.fileLimits.totalCost || o.fileLimits.cost) ? { fileLimits: { mat: !!o.fileLimits.mat, totalCost: !!o.fileLimits.totalCost, cost: !!o.fileLimits.cost } } : {}), // RCS-015 from the material / cost rows of the Spider file (MAT, TOTALCOST, COST of the run), opt-in
    ...(o.previous && o.previous.starts && typeof o.previous.starts === 'object' ? { previous: o.previous } : {}), // RCS-009: levelling from a chosen version
  };
}

/** Options with the limits of the file (options.fileLimits = which of MAT, TOTALCOST, COST the run has on; Spider v26 only, the caller knows the edition); explicit options.limits win. */
export const withFileLimits = (src: any, net: any, options: any): any => {
  if (!options.fileLimits || options.limits) return options;
  const limits = spiderFileLimits(src.fileRows ? { ...src, ...src.fileRows } : src, net, options.fileLimits); // fileRows: the material / cost rows a reduced project source keeps (io/spider.js)
  return limits ? { ...options, limits } : options;
};

/** A run as the 'previous version' of the next levelling (RCS-009): { starts: { code: levelled start }, dur: { code: duration in net units } }. */
export function previousVersionOf(run: any): { starts: Record<string, number>; dur: Record<string, number> } {
  const starts: Record<string, number> = {}, dur: Record<string, number> = {};
  run.net.tasks.forEach((t: any, i: number) => { if (run.res.S[i] != null) { starts[t.code] = run.res.S[i]; dur[t.code] = t.dur; } });
  return { starts, dur };
}

/** The options a run uses: o.allowExported lets a parity run name an exported* field (the state of an earlier levelling kept in the file). */
export const levelOptions = (o: any = {}): any => (o.allowExported && PRIORITY_FIELDS.includes(o.field) ? { ...normalizeLevelOptions(o), field: o.field } : normalizeLevelOptions(o));

/** The heavy part of a levelling, as plain data a worker can post (NFR-003): the levelling itself (or the best of the dispatch variants) and the total
 *  float of the logic network plus the dependencies it generated. { ok, res, variants, picked, augTF } | { ok: false, error } */
export function solveSpiderLevel(net: any, model: any, options: any): any {
  if (options.varLoad === 'extend') return solveExtended(net, model, options);
  let res: any, variants: any = null, picked: any = null, optimised: any = null;
  const extra = { ...(options.minimizeParallel ? { minimizeParallel: true } : {}), ...(options.ignorePrior ? { ignorePrior: true } : {}), ...(options.parallel ? { parallel: true } : {}), ...(options.backward ? { backward: true, targetFinish: options.targetFinish } : {}), ...(options.priorityModel ? { priorityModel: options.priorityModel } : {}), ...(options.limits ? { limits: options.limits } : {}), ...(options.teams ? { teams: options.teams } : {}), ...(options.useLoadMin ? { useLoadMin: true } : {}), ...(options.varLoad ? { varLoad: options.varLoad } : {}) }; // the opt-in options: none = the old call
  if (options.variant === 'optimise') {
    const o: any = spiderOptimize(net, model, { kernel: extra, field: options.field, direction: options.direction });
    if (!o.ok) return { ok: false, error: o.error || 'the optimiser pass found no feasible schedule' };
    res = o.res; variants = o.seeds.map((s: any) => ({ name: s.name, workingUnits: s.workingUnits })); picked = null;
    optimised = { workingUnits: o.workingUnits, base: o.base, baseWorkingUnits: o.seeds.find((s: any) => s.name === o.base)?.workingUnits ?? o.workingUnits, evaluated: o.evaluated, seed: o.seed, improved: o.improved, feasible: o.verify.ok, priorityValues: o.priorityValues };
  } else if (options.variant === 'best') {
    const b: any = bestOfDispatchVariants(net, model, extra);
    if (!b.ok) return { ok: false, error: 'no priority variant could be levelled' };
    res = b.best.res; variants = b.variants; picked = { field: b.best.field, direction: b.best.direction };
  } else res = solveSpiderRsc(net, model, { field: options.field, direction: options.direction, ...extra, ...(options.previous ? { previous: options.previous } : {}) });
  if (!res.ok) return { ok: false, error: res.error };
  if (options.hammockMin) res.hammocks = hammockBooking(net, model, res, options.hammockMin); // RCS-012: after the variant is chosen, so every variant reports it
  // resource-constrained float: the logic network plus the dependencies this run generated (finish-to-start, no lag)
  const gen = [...res.links, ...(res.orderLinks || [])].map((l: any) => ({ from: l.from, to: l.to, type: 'FS', lag: 0, cal: net.options.projCal }));
  const hidden = (res.limitLinks || []).map((l: any) => ({ from: l.from, to: l.to, type: l.type, lag: l.lag, cal: l.cal })); // stock / funding suppliers feed their consumers
  const aug = solveTimeCpm({ ...net, _prep: undefined, links: [...net.links, ...gen, ...hidden] }, { floats: false });
  return { ok: true, res, variants, picked, optimised, augTF: aug.ok ? aug.TF : null };
}

// L-11 'extend': lower load for a longer time. Each pass levels with the floors booked (the 'spider' rule), then every activity whose variable assignments worked less than the
// workload planned (duration x full units) is lengthened by planned / worked, at most to full / floor times its duration, and the plan is levelled again with those durations.
// ASSUMED: no Spider evidence. Up to EXTEND_PASSES passes (the durations of a pass change what the next one tops up, so it need not converge: the last pass stands, and
// `durs` { taskIndex: durationUnits } names the lengthened ones; runSpiderLevel levels and reports on the net with those durations).
export const EXTEND_PASSES = 6;
export function stretchDurations(net: any, base: any, res: any): Record<number, number> {
  const n = net.tasks.length;
  if (!n) return {};
  const baseDur = new Float64Array(n), curDur = new Float64Array(n), asgOff = new Uint32Array(n + 1);
  const aUnits: number[] = [], aMin: number[] = [], stepOff: number[] = [], stepS: number[] = [], stepF: number[] = [], stepU: number[] = [];
  for (let i = 0; i < n; i++) {
    baseDur[i] = base.tasks[i].dur;
    curDur[i] = net.tasks[i].dur;
    asgOff[i] = aUnits.length;
    for (const a of res.assigned[i] || []) {
      stepOff.push(stepS.length);
      aUnits.push(a.units || 0);
      aMin.push(a.min || 0);
      for (const x of a.steps || []) { stepS.push(x.s); stepF.push(x.f); stepU.push(x.u); }
    }
  }
  asgOff[n] = aUnits.length;
  stepOff.push(stepS.length);
  const w = requireAnalysisWasm(
    'stretchDurations',
    wasmSpiderLevelStretchDurations(baseDur, curDur, net.unit, asgOff, Float64Array.from(aUnits), Float64Array.from(aMin), Uint32Array.from(stepOff), Float64Array.from(stepS), Float64Array.from(stepF), Float64Array.from(stepU)),
    new Float64Array(n).fill(-1),
  );
  const durs: Record<number, number> = {};
  for (let i = 0; i < n; i++) if (w[i] >= 0) durs[i] = w[i];
  return durs;
}
export const withDurations = (net: any, durs: any): any => (durs && Object.keys(durs).length ? { ...net, _prep: undefined, tasks: net.tasks.map((t: any, i: number) => (i in durs ? { ...t, dur: durs[i] } : t)) } : net);
function solveExtended(net: any, model: any, options: any): any {
  let cur = net, durs: Record<number, number> = {}, out: any;
  for (let pass = 0; ; pass++) {
    out = solveSpiderLevel(cur, model, { ...options, varLoad: 'spider' });
    if (!out.ok || pass >= EXTEND_PASSES) break;
    const next = stretchDurations(cur, net, out.res);
    const same = Object.keys(next).length === Object.keys(durs).length && Object.keys(next).every(k => next[Number(k)] === durs[Number(k)]);
    if (same) break;
    durs = next; cur = withDurations(net, durs);
  }
  return out.ok ? { ...out, durs } : out;
}

/** The same in the worker (spiderDrag.worker.js): { type: 'level', source, unit, options } -> { type: 'levelled', out } */
// net.poolDur: the durations of the CPM plan (the slowest pool member, see networkFromSpider cpmPools) when they differ from the levelling net's: Spider's CPM dates and AlapStart priority come from that plan
const netOf = (src: any, unit: number): any => { const net = networkFromSpider(src, { unit }), p = networkFromSpider(src, { unit, cpmPools: true }); if (p.tasks.some((t: any, i: number) => t.dur !== net.tasks[i].dur)) net.poolDur = p.tasks.map((t: any) => t.dur); return net; };
const levelSource = (source: any, unit: number, options: any): any => { const net = netOf(source, unit); return solveSpiderLevel(net, readSpiderResourceModel(source), withFileLimits(source, net, options)); };
export function levelJob(msg: any): any {
  try { return { type: 'levelled', out: levelSource(msg.source, msg.unit, msg.options) }; }
  catch (e: any) { return { type: 'levelled', out: { ok: false, error: (e && e.message) || String(e) } }; }
}

// o.solved: the answer of solveSpiderLevel a worker made for the same source and options (spiderDragPool.js levelAsync)
export function runSpiderLevel(project: any, o: any = {}): any {
  const src = project && project.spiderSource;
  if (!src) return { ok: false, error: 'no Spider source on this project' };
  let options = levelOptions(o);
  const unit = o.unit || 1000;
  try {
    let net = netOf(src, unit); options = withFileLimits(src, net, options);
    const model = readSpiderResourceModel(src);
    const solved = o.solved || solveSpiderLevel(net, model, options);
    if (!solved.ok) return { ok: false, error: solved.error };
    if (solved.durs) net = withDurations(net, solved.durs); // varLoad 'extend': the run, its rows and its drag read the lengthened durations
    const { res, variants, picked, optimised = null, augTF } = solved;
    const { tasks } = net, U = 3600000 / unit;
    // ASSUMED: Spider's EarlyStart / EarlyFin of a levelled run are the CPM dates of the slowest pool member (net.poolDur), not of the member the levelling picked (1km_road.002 rsc_stored: drc EarlyFin 24/01 15:40:20 on ex1, levelled on exc 22/01 12:31:26)
    const cpmP = net.poolDur ? solveTimeCpm({ ...net, _prep: undefined }, { dur: net.poolDur }) : res.cpm;
    const rows = new Map<string, any>();
    tasks.forEach((t: any, i: number) => {
      if (res.S[i] == null) return;
      const tf = res.lateFeasible && res.TF[i] != null ? res.TF[i] : augTF && augTF[i] != null ? augTF[i] / U : null, alap = model.alap.get(t.code) === true; // resource-feasible late dates carry their own float (hours)
      rows.set(t.code, {
        i, code: t.code, name: t.name, hammock: t.type === 'hammock', S: res.S[i], F: res.F[i], dur: t.dur / U,
        start: t.status === 'Active' && t.actStart != null ? t.actStart : res.S[i], // Spider Start: the actual start of an activity in progress (S = where its remaining work resumes, what the levelling books; audit v2 B3)
        delay: res.delay[i] ? { ...res.delay[i], driver: res.delay[i].driver || null } : null,
        cpmES: alap ? cpmP.LS[i] : cpmP.ES[i], cpmEF: alap ? cpmP.LF[i] : cpmP.EF[i], // Spider EarlyStart / EarlyFin of an ALAP-flagged activity are its CPM late dates (probes RSC22, RSC39)
        cpmTfH: res.cpm.TF[i] == null ? null : res.cpm.TF[i] / U,
        rcTfH: tf, rcCritical: tf != null && tf <= 0.01 && t.type !== 'hammock',
      });
    });
    const links = res.links.map((l: any) => ({ from: l.from, to: l.to, pred: l.pred, succ: l.succ, resource: l.resource, delayH: l.delayMs / 3600000 }));
    const pc = net.cals[net.options.projCal];
    // the levelled project the way Spider measures a project: the working time during which an activity is executing, in hours and project days
    const summary = spiderSummary(net, { ES: res.S, EF: res.F, LS: [], LF: [] });
    return {
      ok: true, options, picked, variants, optimised, net, model, res, rows, links, unit, source: src, // source: what the drag workers rebuild the net from
      start: res.start, finish: res.finish, cpmFinish: res.cpm.finish,
      limitWarnings: res.limitWarnings || [], // starts a stock or funding limit could not hold back for good (RCS-004, MAT-003)
      workingH: (pc.idx(res.finish) - pc.idx(res.start)) / U, // the levelled window in working hours of the project calendar
      cpmWorkingH: (pc.idx(res.cpm.finish) - pc.idx(res.start)) / U, // the same window of the unlevelled CPM
      summary, // { durPlanH, durPlanD, numDays ... } of the levelled plan
      resourceCritical: [...rows.values()].filter(r => r.rcCritical).map(r => r.code),
    };
  } catch (e: any) { return { ok: false, error: (e && e.message) || String(e) }; }
}

/** The levelling a run used, for its drag: the priority (the variant a best-of plan picked, or the values of an optimised plan) and the options that change the
 *  order (priority model, minimise parallel, limits, teams). A drag that dropped them would measure another plan than the one on screen. */
export function dragOptionsOf(run: any): any {
  if (run.optimised) return { priorityValues: run.optimised.priorityValues };
  const { field, direction } = run.picked || run.options, { minimizeParallel, priorityModel, limits, teams, parallel, ignorePrior, backward, targetFinish, useLoadMin, varLoad } = run.options;
  return { field, direction, ...(backward ? { backward, targetFinish } : {}), ...(parallel ? { parallel } : {}), ...(ignorePrior ? { ignorePrior } : {}), ...(minimizeParallel ? { minimizeParallel } : {}), ...(priorityModel ? { priorityModel } : {}), ...(limits ? { limits } : {}), ...(teams ? { teams } : {}), ...(useLoadMin ? { useLoadMin } : {}), ...(varLoad ? { varLoad: 'spider' } : {}) }; // varLoad 'extend' drags its lengthened durations as a plain 'spider' run: the run's net already holds them
}

/** RSC drag of one run (removal + full re-levelling, rscDrag): { h, d } per activity code. Heavy: O(activities) levellings, all in one go. The app runs it
 *  through spiderDragPool.js (workers or time slices, progress, Cancel) and gets the same Map. */
export function runSpiderRscDrag(run: any, { only }: { only?: string[] } = {}): any {
  if (!run || !run.ok) return null;
  const o = dragOptionsOf(run);
  const idx = only ? only.map(c => run.net.tasks.findIndex((t: any) => t.code === c)).filter(i => i >= 0) : undefined;
  const d = rscDrag(run.net, run.model, { ...o, ...(idx ? { only: idx } : {}) });
  if (!d.ok || !d.units) return null;
  return dragMap(run.net, d.units);
}

/** AUD2-C9 resource-critical path test (DCMA #12 on a Spider RSC run): delay the earliest not-started resource-critical activity by `delay`
 *  working days of its calendar, re-level with the same options, and compare the project finish shift with the activity's own, both in
 *  working days of that calendar. Pass = the finish moves by at least the delay: re-levelling may reorder the work (the delayed activity can
 *  lose its turn on the resource), so its own shift is reported but not required to equal the finish shift. Shape of quality/schedule.ts
 *  criticalPathTest; null without a run. */
export function rscCriticalPathTest(run: any, delay = 10): any {
  if (!run || !run.ok) return null;
  const { net, model } = run, o = dragOptionsOf(run);
  const pick = [...run.rows.values()].filter((r: any) => r.rcCritical && net.tasks[r.i].dur > 0 && (net.tasks[r.i].status || 'NotStart') === 'NotStart').sort((a: any, b: any) => a.S - b.S || (a.code < b.code ? -1 : 1))[0];
  if (!pick) return { id: null, delay, finishShift: 0, actShift: 0, pass: false };
  const t = net.tasks[pick.i], cal = net.cals[t.cal], upd = cal.unitsPerDay();
  const base = run.res || solveSpiderRsc(net, model, o), re = solveSpiderRsc(net, model, { ...o, dur: { ...(o.dur || {}), [pick.i]: t.dur + delay * upd } }); // base: the run's own levelling (AUD2-C9), one re-levelling per test
  if (!base.ok || !re.ok) return { id: t.code, delay, finishShift: 0, actShift: 0, pass: false };
  const wd = (a: number, b: number) => Math.round(((cal.idx(b) - cal.idx(a)) / upd) * 100) / 100;
  const finishShift = wd(base.finish, re.finish), actShift = wd(base.F[pick.i], re.F[pick.i]);
  return { id: t.code, name: t.name, delay, finishShift, actShift, pass: finishShift >= delay };
}

// moment (UTC wall-clock ms) -> day index from day0 (UTC midnight, ms); the finish of an activity is the EXCLUSIVE end day
const dayStart = (ms: number, day0: number): number => Math.max(0, Math.floor((ms - day0) / DAY));
const dayEnd = (s: number, f: number, day0: number, isTask: boolean): number => (isTask || f > s ? Math.max(dayStart(s, day0) + 1, Math.floor((f - 1 - day0) / DAY) + 1) : dayStart(s, day0));

/**
 * The Spider CPM of the open project in the day-grid shape the Gantt bars, KPI strip and resources view read: S / F in days from day0,
 * the critical set (activity ids = Spider codes) and the makespan. { S, F, critical, makespan, finishMs }. Pure; null when the analysis failed.
 */
export function cpmForApp(project: any, analysis: any, { day0 }: { day0: number }): any {
  if (!analysis || !analysis.ok) return null;
  const S: Record<string, number> = {}, F: Record<string, number> = {}, critical = new Set<string>();
  let makespan = 0;
  for (const a of project.activities) {
    const r = analysis.byCode.get(a.id); if (!r || r.ES == null || r.EF == null) continue;
    const s0 = r.placedES ?? r.ES, f0 = r.placedEF ?? r.EF; // SCH-002: the schedule under the F19 ALAP / backward option
    S[a.id] = dayStart(s0, day0); F[a.id] = dayEnd(s0, f0, day0, a.dur > 0);
    if (r.critical && !r.hammock) critical.add(a.id);
    makespan = Math.max(makespan, F[a.id]);
  }
  return { S, F, critical, makespan, finishMs: analysis.finish };
}

// units booked per resource and day: the PEAK number of units working at the same moment on that day (the levelled plan is feasible hour by hour, so a
// day shared by two activities at different hours is not an overload). An activity books what the levelling gave it (run.res.assigned): its fixed demands,
// the members of a crew and the member of every skill pool the rule picked. A variable assignment books the units of its steps (floor, then the free capacity).
export function spiderUsage(project: any, run: any, day0: number): Record<string, Float32Array> {
  const H = project.horizon, usage: Record<string, Float32Array> = {}, ev: Record<string, [number, number][]> = {};
  for (const r of project.resources) { usage[r.id] = new Float32Array(H + 2); ev[r.id] = []; }
  const hamUse = new Map<string, any>((run.res.hammocks || []).map((h: any) => [h.code, h.use.filter((u: any) => u.units > 0)])); // RCS-012: a hammock books what its minimum gave it
  const bisect = (a: number[], x: number): number => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= x) lo = m + 1; else hi = m; } return lo; };
  run.net.tasks.forEach((t: any, i: number) => {
    const r = run.rows.get(t.code), dem = run.model.demands.get(t.code), hb = hamUse.get(t.code);
    const booked = hb || (run.res.assigned && run.res.assigned[i]) || (dem ? dem.fixed : []);
    if (!r || (t.type === 'hammock' && !hb) || !(r.F > r.S) || !booked.length) return;
    const book = (a: number, b: number) => { for (const d of booked) { if (!ev[d.res]) continue;
      if (d.steps) { for (const st of d.steps) { const x = Math.max(a, st.s), y = Math.min(b, st.f); if (y > x) ev[d.res].push([x, st.u], [y, -st.u]); } } // variable load (RCS-014): the units of each step
      else ev[d.res].push([a, d.units], [b, -d.units]); } };
    const ps = run.res.pieces && run.res.pieces[i]; // an interrupted activity books its working pieces only (F69), not the pause between them
    if (ps) { for (const [a, b] of ps) book(a, b); return; }
    const c = calOfRun(run.net, run.res, i); // the team calendars join the activity calendar (ASG-003)
    for (let k = Math.max(0, bisect(c.starts, r.S) - 1); k < c.starts.length && c.starts[k] < r.F; k++) {
      const a = Math.max(c.starts[k], r.S), b = Math.min(c.ends[k], r.F);
      if (b > a) book(a, b);
    }
  });
  for (const [rid, list] of Object.entries(ev)) {
    list.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    let cur = 0;
    for (let k = 0; k < list.length; k++) {
      cur += list[k][1];
      const x = list[k][0], y = k + 1 < list.length ? list[k + 1][0] : x;
      if (cur > 1e-9 && y > x) for (let d = Math.max(0, Math.floor((x - day0) / DAY)); d <= Math.floor((y - 1 - day0) / DAY) && d <= H; d++) usage[rid][d] = Math.max(usage[rid][d], cur);
    }
  }
  return usage;
}

/**
 * The day-grid shape of a levelled plan, so every screen that shows an AIRL plan (Gantt bars, resources view, KPI strip, histograms) shows the
 * Spider one: S / F in days from `day0` (UTC midnight of day 0, ms; the finish is exclusive), usage per resource and day, overloads, the placement
 * order as events. The minute dates themselves stay in `run.rows` (the table columns read them).
 */
export function levelledForApp(project: any, run: any, { day0 }: { day0: number }): any {
  const acts = project.activities;
  const S: Record<string, number> = {}, F: Record<string, number> = {}, events: any[] = [];
  const order: string[] = run.res.order.map((i: number) => run.net.tasks[i].code);
  const posOf = new Map<string, number>(order.map((c, k) => [c, k]));
  for (const a of acts) {
    const r = run.rows.get(a.id); if (!r) continue;
    const s = dayStart(r.S, day0), f = dayEnd(r.S, r.F, day0, a.dur > 0);
    S[a.id] = a.status === 'Active' && a.actStart != null ? Math.min(s, a.actStart) : s; F[a.id] = f; // in progress: the bar from the actual start, as the day-grid CPM draws it (audit v2 B3)
    const d = r.delay && r.delay.kind === 'resource' ? Math.max(0, Math.round((r.S - r.delay.from) / DAY)) : 0;
    events.push({ id: a.id, orderIdx: posOf.get(a.id) ?? 0, precStart: Math.max(0, s - d), start: s, finish: f, delayed: d });
  }
  events.sort((x, y) => x.orderIdx - y.orderIdx);
  const usage = spiderUsage(project, run, day0);
  const makespan = Math.max(0, ...acts.map((a: any) => F[a.id] ?? 0));
  const overloads: any[] = [];
  for (const r of project.resources) {
    const u = usage[r.id], m = run.model.resources.get(r.id); let runStart = -1, peak = 0;
    const capOn = (t: number) => (m ? capacityAt(m, day0 + t * DAY) : r.cap); // the Number of that day: availability periods are whole days
    for (let t = 0; t <= makespan + 1; t++) {
      const over = u[t] > capOn(t) + 1e-9;
      if (over && runStart < 0) { runStart = t; peak = u[t]; }
      if (over) peak = Math.max(peak, u[t]);
      if (!over && runStart >= 0) { overloads.push({ res: r.id, from: runStart, to: t, peak }); runStart = -1; }
    }
  }
  const dc = project.calendars[project.defaultCal];
  // F69: the working pieces of an interrupted activity in day indices (end exclusive), the Gantt cuts the pauses out of the bar (IN.pieceGapsDays); only when a pause exists
  const pieces: Record<string, [number, number][]> = {};
  run.net.tasks.forEach((t: any, i: number) => {
    const ps = run.res.pieces && run.res.pieces[i], days: [number, number][] = [];
    for (const [a, b] of ps || []) { const x = dayStart(a, day0), y = dayEnd(a, b, day0, true), q = days[days.length - 1]; if (q && x <= q[1]) q[1] = Math.max(q[1], y); else days.push([x, y]); }
    if (days.length > 1) pieces[t.code] = days;
  });
  return { ok: true, mode: 'spider-rsc', S, F, makespan, makespanWd: dc ? wdBefore(dc, makespan) : makespan, usage, overloads, events, order, ...(Object.keys(pieces).length ? { pieces } : {}) };
}
