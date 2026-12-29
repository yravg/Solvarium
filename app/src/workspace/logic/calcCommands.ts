// The calculation commands of F19 / F10 (CPM F9, resource-constrained Ctrl+F9, peaks Ctrl+F8, costs F8) on the open project, through the app's own
// engines (no second calculation): the day-grid CPM (engine.js), AIRL levelling, the Spider minute CPM and Spider RSC when the Spider profile is on.
// Every command first checks the abort rules (calcReport.js): with an abort nothing is calculated and the run is recorded as aborted.
//
//   planOnScreen(app)                 -> { plan, kind, critical, run, cpm, spider, capOf, profile }  what the screens show now
//   engineLabel(app, kind)            -> 'Spider minute CPM' | 'Spider RSC' | 'SchedMate day grid' | 'AIRL' | 'P6 minute CPM' (+ version)
//   evaluate(app, o)                  -> { abortRules, aborts, warnRules, warnings, snap }   the report of the plan on screen
//   runCommand(api, cmd, options, o)  -> the run record (also pushed to o.log when given)
//   peaksOf(app) / costsOf(app)       -> the chained Peak workloads and Costs results
//
// `app` is the App instance (api.app); the functions only call what the app exposes (displayData, critSet, spiderOn, spiderLevelRun, runLevel ...).
import { checkAborts, checkWarnings, snapshotRun, overloadRows } from './calcReport.ts';
import { normalizeRcsOptions } from './calcOptions.ts';
import { limitsForEngine } from './limitUse.ts';
import { spiderAnalysis } from '../../analysis/parity/api.ts';
import { networkFromSpider } from '../../analysis/parity/network.ts';
import { capacityAt } from '../../analysis/parity/spiderRsc.ts';
import { solveTimeCpm } from '../../analysis/parity/timeCpm.ts';
import { spiderCostRollup } from '../../analysis/parity/spiderProject.ts';
import { APP_VERSION } from '../../version.js';
import { finishDayOf } from '../../util/finishDay.js';
import { storeBaseline } from './calcBaseline.ts';
import { engineApi } from '../../engine/engineApi.js';
import { cpmWithCalc, needsP6Cpm } from './calcEngine.ts';
import './p6LiveEngine.ts';
import { currentMode } from './modes.js';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** The Number of a resource in a Spider RSC run: capOf(r, t) on day t from day0 (UTC ms) the F57 availability period of that day (the leveller's own capacityAt);
 *  capOf(r) the highest one (an activity is over-assigned only when no period can give it enough). */
export const spiderCapOf = (run?: any, day0?: any) => (r?: any, t?: any) => {
  const m = run.model.resources.get(r.id); if (!m) return r.cap;
  if (!m.use) return Infinity;
  return t == null || day0 == null ? Math.max(m.capacity, ...(m.avail || []).map((p?: any) => p.cap)) : capacityAt(m, day0 + t * 86400000);
};

/** kind: 'cpm' | 'level' (default: what the screen shows). Read from the app objects, not from React state, so a command can evaluate its own
 *  result in the same event (state updates are batched). */
export function planOnScreen(app?: any, kind0?: any) {
  const project = app.project, profile = app.calcProfile ? app.calcProfile() : 'day';
  const spiderOn = !!(app.spiderOn && app.spiderOn());
  let kind = kind0;
  if (!kind) { const dd = app.displayData ? app.displayData() : null; kind = dd && dd.kind !== 'cpm' && app.leveled ? 'level' : 'cpm'; }
  if (kind === 'level' && !app.leveled) kind = 'cpm';
  const run = kind === 'level' && app.spiderRunOf ? app.spiderRunOf(app.leveled) : null;
  let plan: any, critical: any;
  if (kind === 'level') {
    plan = app.leveled;
    critical = run ? new Set(run.resourceCritical) : (app._critCache || app.E.airlCritical(project, plan));
  } else {
    plan = app.baseline; critical = app.baseline ? app.baseline.critical : new Set<any>();
    const sd = spiderOn && app.spiderDisplay ? app.spiderDisplay({ kind: 'cpm' }) : null, d = sd && app.spiderCpmDays(sd.a);
    if (d) { plan = { ...app.baseline, S: { ...app.baseline.S, ...d.S }, F: { ...app.baseline.F, ...d.F }, makespan: d.makespan }; critical = d.critical; }
  }
  const spider = project && project.spiderSource ? spiderAnalysis(project) : null;
  const capOf = run ? spiderCapOf(run, app.startUTC ? app.startUTC() : null) : null;
  return { project, plan, kind, critical, run, cpm: app.cpmForView ? app.cpmForView() : app.baseline, spider, capOf, profile, spiderOn };
}

export function engineLabel(app?: any, kind?: any) {
  const prof = app.calcProfile ? app.calcProfile() : 'day';
  const p6On = prof === 'p6' || currentMode() === 'p6' || !!(app && ((kind === 'level' && app._p6Level) || (kind !== 'level' && app.baseline && app.baseline.p6Minute)));
  const eng = engineApi.lastEngine ? ' [' + engineApi.lastEngine + ']' : '';
  const base = prof === 'spider' ? (kind === 'level' ? 'Spider RSC' : 'Spider minute CPM') : p6On ? (kind === 'level' ? 'Minute Resource Leveling' + eng : 'P6 minute CPM' + eng) : kind === 'level' ? 'AIRL' : 'Solvarium day grid';
  return base + ' ' + APP_VERSION;
}

/** finish of the plan on screen in working days of the project calendar (the Spider plans: working days of the Spider project duration) */
function finishOf(app?: any, ctx?: any) {
  if (ctx.spiderOn && app.spiderHeadline) { const h = app.spiderHeadline(ctx.kind === 'level' ? 'rsc' : 'cpm'); if (h) return { wd: h.dur, text: h.finishText }; }
  const p = ctx.plan; if (!p) return { wd: null, text: null };
  return { wd: app.span ? app.span(p) : p.makespanWd, text: app.fmtDate ? app.fmtDate(finishDayOf(p.makespan)) : null };
}

/** the F18 limits of the project in engine shape and the start (ms) of an activity on the plan on screen, for the material / cost overrun warning; {} when no limit is set */
function limitsOf(app?: any, ctx?: any) {
  const lim = normalizeRcsOptions(ctx.project && ctx.project.ext && ctx.project.ext.F18).limits;
  if (!lim.length || !ctx.plan || !ctx.plan.S) return {};
  try {
    const limits = limitsForEngine(lim, { project: () => ctx.project, cpm: () => ctx.cpm, app, ext: (id?: any) => (ctx.project.ext || {})[id] }), u0 = app.startUTC();
    return { limits, startMs: (id?: any) => (ctx.plan.S[id] != null ? u0 + ctx.plan.S[id] * 86400000 : null) };
  } catch { return {}; }
}

export function evaluate(app?: any, o: any = {}) {
  const ctx = planOnScreen(app, o.kind);
  const ab = checkAborts(ctx.project, o);
  const wa = checkWarnings(ctx.project, ctx.plan, { cpm: ctx.cpm, spider: ctx.spider, capOf: ctx.capOf, ...limitsOf(app, ctx) });
  const fin = finishOf(app, ctx);
  const snap = snapshotRun(ctx.project, ctx.plan, { kind: ctx.kind, critical: ctx.critical, finishWd: fin.wd, finishText: fin.text, aborts: ab.aborts, warnings: wa.warnings, capOf: ctx.capOf, engine: engineLabel(app, ctx.kind), at: o.at });
  if (ab.aborts.length) snap.status = 'aborted';
  return { ctx, abortRules: ab.rules, aborts: ab.aborts, warnRules: wa.rules, warnings: wa.warnings, snap };
}

/** Peak workloads of the plan on screen against the CPM: per resource capacity, peak, days over capacity. */
export function peaksOf(app?: any, kind?: any) {
  const ctx = planOnScreen(app, kind), base = app.baseline;
  const peak = (plan?: any, id?: any) => { const u = plan && plan.usage && plan.usage[id]; if (!u) return 0; let m = 0; for (let t = 0; t <= (plan.makespan || 0) && t < u.length; t++) m = Math.max(m, u[t]); return Math.round(m * 100) / 100; };
  const ovPlan = new Map(overloadRows(ctx.project, ctx.plan, ctx.capOf).map((o?: any) => [o.res, o.days]));
  const ovCpm = new Map(overloadRows(ctx.project, base).map((o?: any) => [o.res, o.days]));
  return (ctx.project.resources || []).map((r?: any) => ({ res: r.id, name: r.name || r.id, cap: ctx.capOf ? ctx.capOf(r) : r.cap, peakCpm: peak(base, r.id), overCpm: ovCpm.get(r.id) || 0, peak: peak(ctx.plan, r.id), over: ovPlan.get(r.id) || 0 }));
}

/** Costs of the plan on screen: engine computeCosts (time-related, idle crew, damages) and, with a Spider source, the cost roll-up of the file. */
export function costsOf(app?: any, kind?: any) {
  const ctx = planOnScreen(app, kind);
  let c: any = null;
  try { c = app.E.computeCosts(ctx.project, ctx.plan); } catch { c = null; }
  const r2 = (x?: any) => Math.round(x * 100) / 100;
  return {
    currency: ctx.project.currency || '£',
    time: c ? r2(c.timeCost) : null, idle: c ? r2(c.idleCost) : null, penalty: c ? r2(c.penalty) : null, total: c ? r2(c.total) : null, lateWd: c ? c.lateWd : null,
    spider: ctx.project.spiderSource ? spiderCostRollup(ctx.project.spiderSource) : null,
  };
}

/**
 * The steps of one command. options = the F19 record (chainPeaks, chainCosts, scope, scopeDay, level: { field, direction, variant }).
 * o: { log (createRunLog), at, state }. Yields { label, pct } between the steps (a stepped run can show progress and be cancelled there) and
 * returns the run record { ...snapshot, cmd, ms, peaks?, costs?, aborts, warnings }. o.state.committed is set once the scope step changed the project.
 */
export function* commandSteps(api?: any, cmd?: any, options: any = {}, o: any = {}) {
  const app = api.app;
  const pre = evaluate(app, { method: options.method });
  const rec = (snap?: any, extra: any = {}) => { const r = { ...snap, cmd, ...extra }; return o.log ? o.log.push(r) : r; };
  if (pre.aborts.length && (cmd === 'cpm' || cmd === 'level')) return rec({ ...pre.snap, status: 'aborted', ms: null }, { abortItems: pre.aborts.map((a?: any) => ({ rule: a.rule, ids: a.ids, vals: a.vals })) });
  yield { label: 'check', pct: 15 };
  let ms: any = null;
  if (cmd === 'cpm') {
    // scope "Following date": not-started work no earlier than that day = the engine's data-date floor, committed like any edit (one Undo step)
    const p = app.project;
    if (options.scope === 'afterDate' && Number.isInteger(options.scopeDay) && options.scopeDay >= 0 && (p.dataDate | 0) !== options.scopeDay) {
      const r = api.commit({ ...p, dataDate: options.scopeDay }, 'Scope: following day ' + options.scopeDay);
      if (!r.ok) return rec({ ...pre.snap, status: 'aborted', ms: null }, { error: r.error });
      if (o.state) o.state.committed = true;
      yield { label: 'scope', pct: 30 };
    }
    const t0 = now();
    const prof = app.calcProfile ? app.calcProfile() : 'day';
    const p6Active = prof !== 'spider' && (prof === 'p6' || currentMode() === 'p6' || needsP6Cpm(app.project, {}));
    const customXer = app._custom && app.project && app.project.key === 'custom' ? app._custom.xer : null;
    const res = p6Active
      ? cpmWithCalc(app.project, (p0?: any, o0?: any) => engineApi.cpm(p0, o0), { p6Mode: true, xer: customXer, startDate: app.state && app.state.startDate })
      : cpmWithCalc(app.project, (p0?: any, o0?: any) => engineApi.cpm(p0, o0));
    if (app.spiderOn && app.spiderOn() && app.project.spiderSource) { const net = networkFromSpider(app.project.spiderSource, { unit: 1000 }); solveTimeCpm(net); }
    ms = now() - t0;
    if (!res.ok) return rec({ ...pre.snap, status: 'aborted', ms }, { error: res.error });
    app.baseline = res;
    app._p6Live = res.p6Minute || null;
    app._p6View = null;
    app._critCache = null;
    app.setState((s?: any) => ({ display: 'cpm', calcRev: (s.calcRev || 0) + 1, anim: { ...s.anim, phase: 'idle', playing: false } }));
    yield { label: 'cpm', pct: 55 };
  } else if (cmd === 'level') {
    const t0 = now();
    // o.plan: the plan a worker made for a large schedule (levelRun.js startLevel, runCommandAsync below: the AIRL plan, or the Spider RSC run); none = levelled here.
    // NFR-003: a large schedule without that plan is not levelled in this synchronous run (it would hold the page): the run says where to go
    if (!o.plan && app.project.activities.length >= 2000) return rec({ ...pre.snap, status: 'aborted', ms: null }, { error: 'A schedule of 2,000 activities or more is levelled off the page: use runCommandAsync or startLevel.' });
    else if (app.spiderOn && app.spiderOn()) app.spiderLevelRun({ ...(options.level || {}) }, o.plan ? { run: o.plan } : undefined);
    else if (!o.plan && (options.p6Level || (app.calcProfile && app.calcProfile() === 'p6') || currentMode() === 'p6') && app.runP6Level) {
      const savedP6 = (app.project && app.project.ext && app.project.ext.F44 && app.project.ext.F44.p6Level) || {};
      app.runP6Level({ ...savedP6, ...(options.p6Level || {}) });
    } else app.runLevel(false, o.plan);
    ms = now() - t0;
    yield { label: 'level', pct: 55 };
  }
  const kind = cmd === 'cpm' ? 'cpm' : cmd === 'level' ? 'level' : undefined;
  const post = evaluate(app, { method: options.method, at: o.at, kind });
  yield { label: 'report', pct: 70 };
  if (kind && post.snap.status === 'ok') storeBaseline(app, post.ctx.plan, { cmd: kind, engine: post.snap.engine, at: o.at }); // L-07: F19 "Update baseline comparison after calculation" (off by default)
  const extra = { ms: ms == null ? null : Math.round(ms * 10) / 10 };
  if (cmd === 'cpm' && app.baseline && app.baseline.p6Minute) {
    (extra as any).p6Engine = app.baseline.p6Minute.engine;
    (extra as any).floatPaths = (app.baseline.floatPaths || []).length;
    (extra as any).drivingLinks = app.baseline.drivingLinks ? app.baseline.drivingLinks.size : 0;
  }
  if (cmd === 'peaks' || ((cmd === 'cpm' || cmd === 'level') && options.chainPeaks !== false)) { (extra as any).peaks = peaksOf(app, kind); yield { label: 'peaks', pct: 85 }; }
  if (cmd === 'costs' || ((cmd === 'cpm' || cmd === 'level') && options.chainCosts !== false)) (extra as any).costs = costsOf(app, kind);
  if (options.seed != null) (extra as any).seed = options.seed;
  return rec({ ...post.snap, ...extra }, { options: { ...options } });
}

/** Run one command in one go: every step in a row, the run record back. */
export function runCommand(api?: any, cmd?: any, options: any = {}, o: any = {}) {
  const g = commandSteps(api, cmd, options, o);
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}

/**
 * Run one command in steps with a pause between them (the page can paint and answer a click), report each step to o.onProgress({ label, pct }) and stop at the next
 * step when cancel() is called: the run is not recorded, and a project change the scope step made is undone. -> { promise, cancel }
 * The promise gives the run record, or { cancelled: true }. The work inside one step is one engine call and cannot be interrupted.
 */
export function runCommandAsync(api?: any, cmd?: any, options: any = {}, o: any = {}) {
  let cancelled = false;
  const state = { committed: false }, tick = o.tick || (() => new Promise((r?: any) => setTimeout(r, 0)));
  const promise = (async () => {
    await tick(); // the caller holds the handle before the first step runs
    if (cancelled) return { cancelled: true };
    const app = api.app, p = app.project, big = cmd === 'level' && !o.plan && p.activities.length >= 2000;
    // NFR-003: the plan of a large schedule comes from a worker (the engine worker, or the Spider one under the Spider profile)
    const plan = !big ? o.plan : app.spiderOn && app.spiderOn() ? await app.spiderRunAsync(options.level || {}) : await app.levelPlanAsync();
    if (cancelled || app.project !== p) return { cancelled: true }; // a schedule that changed meanwhile drops the answer
    const g = commandSteps(api, cmd, options, { ...o, state, plan });
    let r = g.next();
    while (!r.done) {
      if (o.onProgress) o.onProgress(r.value);
      await tick();
      if (cancelled) { g.return(undefined); if (state.committed && api.app.undo) api.app.undo(); return { cancelled: true }; }
      r = g.next();
    }
    return r.value;
  })();
  return { promise, cancel: () => { cancelled = true; } };
}
