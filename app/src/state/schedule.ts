import {leavePresentation} from '../analysis/gantt/spiderPresentation.ts';
// Dataset and schedule state: load a dataset or import, level, optimize, reset, one-step undo, the animation loop and the display helpers. Mixed into App (T-08-01).
import * as ARCL from '../engine/arcl.ts';
import { breakLoops, loopBlock } from '../analysis/quality/integrity.ts';
import { fmtNum } from '../i18n/format.js';
import { moneyShort, dayText } from '../util/projFmt.ts';
import { tickOnboarding } from '../onboarding/checklist.js';
import { trendSelfTests } from '../analysis/forensics/selftest.ts';
import { shiftDay } from '../analysis/timecost/model.ts';
import { shiftRes } from '../analysis/timecost/playback.ts';
import { thresholdCritical } from '../workspace/logic/critThreshold.ts';
import { levelWithOptions, engineOptionsOn } from '../workspace/logic/engineOptions.ts';
import { loeHold, reserveLOE, cpmWithLOE } from '../workspace/logic/loeLoading.ts';
import { dayGridPlan } from '../workspace/logic/dayGridCalc.ts';
import { engineApi } from '../engine/engineApi.js';
import { hasResourceDemand, shortCircuitZeroDemand } from '../engine/resourceDemand.ts';
import { cpmWithCalc, calcEngineOptions } from '../workspace/logic/calcEngine.ts';
import { p6LevelProject } from '../workspace/logic/p6LiveEngine.ts';
import { calcState } from '../workspace/logic/calcState.ts';
import { runWhenSettled } from './selfTestTiming.ts';
import { buildRecordedDisplayData, getProjectCalcProfile, hasRecordedDates } from '../views/calcProfileTypes.ts';
import type { MethodGroup } from './mixin.ts';

export interface DisplayData {
  S: Record<string, number>;
  F: Record<string, number>;
  makespan: number;
  usage: Record<string, Int16Array | number[]>;
  overloads: unknown[];
  kind: 'cpm' | 'airl' | 'placing' | 'search';
  partial: Set<string> | null;
  res: Record<string, any>;
  current?: Record<string, any> | null;
  placedPlan?: unknown;
  crashed?: boolean;
  crashDur?: Record<string, number>;
  crashStep?: number;
}

export const scheduleActions: MethodGroup = {
  // ---------- dataset / schedule state ----------
  // Deep clone of the stored custom project (calendars keep their typed arrays; activities/preds/req are copied).
  cloneCustomProject(this: any): Record<string, any> {
    const c = this._custom;
    if (c.kind === 'SM' && c.raw) return this.E.buildFromSMText(c.raw, c.name || 'imported.sm');
    const p = c.project;
    return {
      ...p,
      calendars: Object.fromEntries(Object.entries(p.calendars || {}).map(([k, cal]) => [k, { ...(cal as Record<string, unknown>) }])),
      resources: p.resources.map((r: Record<string, unknown>) => ({ ...r })),
      activities: p.activities.map((a: Record<string, any>) => ({ ...a, preds: (a.preds || []).map((x: Record<string, unknown>) => ({ ...x })), req: { ...(a.req || {}) } })),
    };
  },
  initDataset(this: any, key: string, firstLoad?: boolean): void {
    const E = this.E;
    if(!firstLoad)leavePresentation(this);
    this.histReset(); // another project / version replaces the working schedule: the undo timeline goes with it
    if (key === 'custom' && !this._custom) key = 'construction';
    this.project = key === 'custom' ? this.cloneCustomProject() : key === 'surgery' ? ARCL.buildSurgery() : key === 'mfg' ? ARCL.buildManufacturing() : E.datasets[key]();
    this.baseline = cpmWithCalc(this.project, (p: any, o: any) => engineApi.cpm(p, o)); // the JS solveCPM, or the Rust port by default, ?engine=js opts out (RS-WASM.1 / .3); with the calculation options (audit v2 D1)
    // a stored or imported version with a logic loop: the CPM leaves each loop-closing link out so the rest still draws;
    // loopBlock(this.project) names the loop on the screens that check it (DCMA, Network)
    const solvable = !this.baseline.ok && loopBlock(this.project) ? breakLoops(this.project) : this.project;
    if (solvable !== this.project) this.baseline = cpmWithCalc(solvable, E.solveCPM);
    this.orderRule = this.tw().rule || 'LST';
    this.order = E.makeOrder(solvable, this.orderRule);
    this.leveled = null; this.levelEvents = null; this._opt = null; this._draft = null; this._p6Live = null; this._p6Level = null;
    this._loadRev = (this._loadRev || 0) + 1; // each load is a new Data grid: its inputs are uncontrolled, keyed on this (App.jsx rev)
    this.conv = []; this.log = []; this._dragCache = {}; this._critCache = null;
    this.scenarios = this.loadScenarios().map((s: Record<string, any>) => (s.project.calendars ? s : { ...s, project: { ...s.project, calendars: this.project.calendars } })); this.activeScenarioId = null; this.changeBaseline = null; // stored scenarios drop their calendars: a project on any other calendar than wd5 and all7 needs its own back
    this._undo = null;
    this.stopLoop();
    this.setState({
      ...(this.state.gantt?.layoutId?.startsWith?.('m:') ? { gantt: { view: 'act', zoom: 'week', links: null } } : {}),
      ready: true, datasetKey: key, display: 'cpm',
      ...(key === 'custom' ? {} : { startDate: '2024-07-15' }), // a built-in dataset starts on the default day 0, not on the date of the project open before it
      anim: { phase: 'idle', playing: false, speed: this.state.anim.speed, cursor: 0 },
      convRev: this.state.convRev + 1, selection: null,
      tour: -1, toast: null, draft: null, draftErrors: [], lastMove: null,
      dragLab: { ...this.state.dragLab, sample: firstLoad ? 'fig1' : this.state.dragLab.sample, zeroed: null, results: {} },
      scenRev: (this.state.scenRev || 0) + 1,
      crash: { actId: (this.project.activities.find((a: Record<string, any>) => a.crash) || {}).id || null, cut: 1 },
      howReplay: null, howTwice: null,
      agent: { ...this.state.agent, msgs: [], busy: false, sessionId: null, preset: null },
      dcma: null,
    });
    this._spDrag = null; this._spStale = null; this._spCpm = null;
    this.calcRestore(); // the calculation profile and the Spider levelling saved with this version (state/spider.js)
    this.pushUpdate(firstLoad ? 'loaded' : 'reset', (firstLoad ? 'Loaded ' : 'Reset to ') + this.project.name, this.project.activities.length + ' activities · CPM ' + this.span(this.baseline) + this.unit());
    // after the first screen (perf-open) and in the analysis worker: on the page they froze whatever the user opened for about 1 s
    if (firstLoad) runWhenSettled(() => import('../workspace/logic/offPage.ts')
      .then((m) => m.offPage('selfTests', [], () => [...this.E.runSelfTests(), ...trendSelfTests()]))
      .then((tests: unknown) => this.setState({ tests }), (e: Error) => this.setState({ tests: [{ id: 'selftests', name: 'Engine self-tests', pass: false, expected: 'run', got: 'could not run: ' + e.message, ms: 0 }] })));
  },
  // The AIRL plan of an order, made on the page. ENG-017: with room for the demand of resource-loaded level-of-effort activities
  // (workspace/logic/loeLoading.js; plain airl when the project has none).
  levelPlan(this: any, order = this.order, project = this.project): any { return levelWithOptions(this.E, project, order); },
  // levelPlan without the throw: { ok: false, error } when the engine refuses the plan (precedence loop, demand above capacity, horizon too short).
  // The Level and Optimize buttons show that error on the toast instead of crashing.
  safeLevel(this: any, order?: unknown, project?: unknown): any {
    try { return this.levelPlan(order, project) || { ok: false, error: 'no plan' }; } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
  },
  // The same plan made in the engine worker (on the page when no worker can start): the chat's Level and the re-level of an Accept ask here.
  levelPlanAsync(this: any, order = this.order, project = this.project): Promise<any> { return import('../workspace/logic/engineJob.ts').then((m) => m.engineAsync({ op: 'level', project, order })); },
  // ENG-012 / NFR-003: Level on a large schedule runs in the engine worker (workspace/logic/engineJob.js, the same plan), so the page
  // stays live; a schedule that changed meanwhile drops the answer. Returns a promise that settles once the plan is on screen.
  levelAsync(this: any, animate?: boolean): Promise<any> | any {
    const p = this.project, order = this.order, mine = () => this.project === p && this.order === order;
    if (p.activities.length < 2000) return this.runLevel(animate);
    this.toastUndo('Levelling ' + p.activities.length + ' activities…', 60000);
    return scheduleActions.levelPlanAsync.call(this, order, p)
      .then((res: any) => { if (mine()) this.runLevel(animate, res); }, () => { if (mine()) this.runLevel(animate, this.safeLevel()); });
  },
  // Every Level of the app comes here (header, KPI strip, footer, inspector, F14, F17, F34, F36, F86, commands). Without a plan in hand
  // (res), a schedule of 2,000 activities or more goes to levelAsync and the call returns its promise.
  runLevel(this: any, animate?: boolean, res?: any): any {
    if (!res && this.project.activities.length >= 2000) return this.levelAsync(animate);
    res = res || this.safeLevel();
    if (res.ok === false) return this.toastUndo('Cannot level: ' + res.error, 15000); // nothing changed, so no undo step either
    this.snapUndo('Level');
    this.toastUndo('Leveled · ' + this._undo.before + ' → ' + this.span(res) + ' ' + this.unit());
    tickOnboarding('level');
    this.pushUpdate('level', 'Leveled · AIRL', this.span(this.baseline) + this.unit() + ' CPM → ' + this.span(res) + this.unit() + ' leveled');
    this.leveled = res; this.levelEvents = res.events; this._p6Level = res.p6Level || null; this._critCache = null;
    this._toastReplay = !animate; // UX-02: the result is final at once; the placement replay is offered on the toast (levelReplay)
    if (animate) {
      this.setState({ display: 'airl', anim: { ...this.state.anim, phase: 'placing', playing: true, cursor: 0 }, tour: this.state.tour });
      this.startLoop();
    } else {
      this.setState({ display: 'airl', anim: { ...this.state.anim, phase: 'idle', playing: false, cursor: this.levelEvents.length } });
    }
    if (this.runScriptHooks) this.runScriptHooks('sched'); // wave D: Execute after scheduling
  },
  runP6Level(this: any, levelOptions: Record<string, unknown> = {}): any {
    const customXer = this._custom && this.project && this.project.key === 'custom' ? this._custom.xer : null;
    const res: any = p6LevelProject(this.project, { startDate: this.state.startDate, xer: customXer, levelOptions });
    if (!res || res.ok === false) {
      this.toastUndo('Cannot level: ' + ((res && res.error) || 'unknown error'), 15000);
      return res;
    }
    this.snapUndo('Level (minute)');
    this.toastUndo('Leveled (' + res.p6Level.engine + ') · ' + this._undo.before + ' → ' + this.span(res) + ' ' + this.unit());
    tickOnboarding('level');
    this.pushUpdate('level', 'Leveled · Minute (' + res.p6Level.engine + ')', this.span(this.baseline) + this.unit() + ' CPM → ' + this.span(res) + this.unit() + ' leveled');
    this.leveled = res; this.levelEvents = res.events; this._p6Level = res.p6Level; this._critCache = null;
    this.setState((s: any) => ({ display: 'airl', calcRev: (s.calcRev || 0) + 1, anim: { ...s.anim, phase: 'idle', playing: false, cursor: res.events.length } }));
    if (this.runScriptHooks) this.runScriptHooks('sched');
    return res;
  },
  // UX-02: replay the placement of the plan on screen (opt-in from the toast); the KPIs keep the final plan meanwhile (kpiView).
  levelReplay(this: any): void {
    if (!this.leveled || !this.levelEvents || !this.levelEvents.length) return;
    this._toastReplay = false;
    this.setState((s: any) => ({ display: 'airl', toast: null, anim: { ...s.anim, phase: 'placing', playing: true, cursor: 0 } }));
    this.startLoop();
  },
  // The schedule the KPI strip reads: during a replay the final levelled plan, never the partly placed one the Gantt animates.
  kpiView(this: any, dd: DisplayData | null): DisplayData | null {
    if (!dd || dd.kind !== 'placing' || !this.leveled) return dd;
    const r = this.leveled;
    return { ...dd, S: r.S, F: r.F, makespan: r.makespan, usage: r.usage, overloads: r.overloads, kind: 'airl', partial: null, res: r };
  },
  targetIters(this: any): number {
    const t = ({ construction: 700, j30: 1200, j120: 320 } as Record<string, number | undefined>)[this.state.datasetKey];
    if (t) return t;
    const n = this.project ? this.project.activities.length : 30;
    return n > 90 ? 320 : n > 45 ? 600 : 900;
  },
  runOptimize(this: any): any {
    tickOnboarding('optimize');
    if (this.state.anim.phase === 'searching') { // toggle pause
      if (this._opt && this._opt.pause) this._opt.pause(this.state.anim.playing);
      this.setState({ anim: { ...this.state.anim, playing: !this.state.anim.playing } });
      if (!this.state.anim.playing) this.startLoop();
      return;
    }
    // NFR-003: from 2,000 activities the whole search (first plan, optimizer, every step) runs in the engine worker (engineJob.js
    // searchAsync); the page keeps a stand-in as _opt that the worker's events fill, and the plan before stays on screen until the best arrives
    const failed: any = calcState.get().failed; // review F115: an aborted calculation leaves an old plan on screen; optimizing it would report a stale result
    if (failed) return this.toastUndo('Cannot optimize: the last calculation stopped with an error' + (failed.error ? ' (' + failed.error + ')' : '') + '. Fix it and run CPM (F9) first.', 15000);
    const big = this.project.activities.length >= 2000;
    const loop = loopBlock(this.project);
    const first = !this.leveled && !big && !loop ? this.safeLevel() : null;
    const refusal = loop ? loop.text : first && first.ok === false ? first.error : null;
    if (refusal) return this.toastUndo('Cannot optimize: ' + refusal, 15000); // nothing changed, so no undo step
    this.snapUndo('Optimize');
    if (first) { this.leveled = first; this.levelEvents = first.events; }
    // review F115: the levelled plan the search starts from (never the capacity-blind CPM); completeSearch keeps it when the best is longer
    this._optFrom = this.leveled && this.leveled.ok !== false ? { leveled: this.leveled, levelEvents: this.levelEvents, order: this.order.slice() } : null;
    const tw = this.tw();
    const fastEligible = this.state.objective === 'time' && this.E.isFastProject && this.E.isFastProject(this.project);
    const autoIters = fastEligible ? (this.project.activities.length > 60 ? 88000 : 20000) : this.targetIters();
    const effortMult = ({ quick: 0.25, standard: 1, deep: 4 } as Record<string, number>)[tw.searchEffort ?? 'standard'] ?? 1;
    const iters = tw.saIterations ?? Math.max(50, Math.min(200000, Math.round(autoIters * effortMult)));
    const optOpts: Record<string, any> = { objective: this.state.objective, seed: tw.seed ?? 12, iters, cpm: calcEngineOptions(this.project).opts }; // cpm: the progress logic of the calculation options (audit v2 D1)
    if (tw.saSamples != null) optOpts.samples = tw.saSamples;
    const bk = this.bestKnown();
    if (bk) optOpts.warmStarts = [bk.order];
    // ENG-017: the search levels against the capacity the loaded level-of-effort demand leaves free (the project itself when there is none)
    const room = big ? this.project : reserveLOE(this.project, loeHold(this.project, this.E.solveCPM(this.project))).project;
    this._optLoe = room !== this.project;
    if (!big && !this.project.domain && !hasResourceDemand(room)) {
      try { this._opt = shortCircuitZeroDemand(room, optOpts); }
      catch (e) { this._opt = null; return this.toastUndo('Cannot optimize: ' + (e instanceof Error ? e.message : String(e)), 15000); }
      this._optTarget = 1; this._optAccRate = 100; this._optBestSpan = this._opt.best.res.makespan;
      const v0 = this.state.objective === 'cost' ? this._opt.best.score : this.span(this._opt.best.res);
      this.conv = [{ i: 1, v: v0, b: v0 }];
      this.log = [{ txt: 'zero resource demand · CPM schedule is optimal', ok: true, best: true }];
      this._critCache = null;
      this.completeSearch();
      return;
    }
    if (big) { const opt = this._opt = { remote: true, iter: 0, cur: { res: this.curSchedule() } }; import('../workspace/logic/engineJob.ts').then((m) => m.searchAsync(this, opt, optOpts)); }
    else {
      try { this._opt = this.project.domain ? ARCL.createSolver(room, optOpts) : engineApi.createOptimizer(room, optOpts, this.E.createOptimizer); } // domain datasets (surgery/mfg) route to ARCL; classic RCPSP keeps the AIRL optimizer (Rust by default, ?engine=js opts out; RS-WASM.2 / .3)
      catch (e) { this._opt = null; return this.toastUndo('Cannot optimize: ' + (e instanceof Error ? e.message : String(e)), 15000); }
    }
    this._optTarget = this._opt.total ?? iters;
    this._optAccRate = 0; this._optBestSpan = null;
    this.conv = [];
    this.log = bk ? [{ txt: 'warm start · stored best ' + bk.mk + 'd seeded', ok: true, best: true }] : [];
    this._critCache = null;
    this.setState({ display: 'airl', anim: { ...this.state.anim, phase: 'searching', playing: true, cursor: this.levelEvents ? this.levelEvents.length : 0 } });
    this.startLoop();
    import('../workspace/logic/optOverlay.js').then((m) => m.showOverlay(this), () => {}); // OPT-002 progress and Cancel
  },
  finishSearch(this: any): void {
    const opt = this._opt; if (!opt) return;
    if (opt.remote) return this.completeSearch(); // the worker already runs flat out: skip = keep the best so far
    if (!opt.fast) {
      while (opt.iter < this._optTarget) { const e = opt.step(); if (opt.iter % 25 === 0 || e.isBest) this.pushConv(e); }
      this.completeSearch();
      return;
    }
    if (this._finishing) return;
    this._finishing = true;
    this.stopLoop();
    const chunk = (): void => {
      if (this._opt !== opt) { this._finishing = false; return; }
      const t1 = performance.now();
      let e: any = null;
      while (performance.now() - t1 < 45 && opt.iter < this._optTarget) { e = opt.step(); if (e.isBest || opt.iter % 40 === 0) this.pushConv(e); }
      if (e) { this._optAccRate = Math.round((e.acceptRate || 0) * 100); this._optBestSpan = e.bestMakespan; }
      this.setState({ convRev: this.state.convRev + 1 });
      if (opt.iter < this._optTarget) setTimeout(chunk, 0);
      else { this._finishing = false; this.completeSearch(); }
    };
    setTimeout(chunk, 0);
  },
  completeSearch(this: any): any {
    const opt = this._opt;
    if (opt.remote && !opt.best) { // a search in the worker ends with its best so far and comes back here; before it has one the run is dropped
      if (opt.stop) return opt.stop();
      this._opt = null; this.stopLoop(); this.setState({ anim: { ...this.state.anim, phase: 'idle', playing: false } });
      return;
    }
    if (opt.best.res.ok === false) { // the best the search found does not fit the day grid (horizon or demand): keep the plan on screen
      this._opt = null; this.stopLoop();
      this.setState({ anim: { ...this.state.anim, phase: 'idle', playing: false } });
      return this.toastUndo('Cannot optimize: ' + opt.best.res.error, 15000);
    }
    const u0 = this._optFrom; this._optFrom = null; // review F115: never replace the levelled plan with a longer one
    if (u0 && this.state.objective === 'time' && opt.best.res.ok !== false && this.span(opt.best.res) > this.span(u0.leveled)) {
      Object.assign(this, { order: u0.order, leveled: u0.leveled, levelEvents: u0.levelEvents }); this._opt = null; this._critCache = null; this.stopLoop();
      this.setState({ display: 'airl', anim: { ...this.state.anim, phase: 'idle', playing: false } });
      return this.toastUndo('Optimize (SolvaOpt, day grid) found no shorter plan: its best is ' + this.span(opt.best.res) + ' ' + this.unit() + ', the plan stays at ' + this.span(u0.leveled) + ' ' + this.unit() + '.', 15000);
    }
    this.order = opt.best.order.slice();
    // loaded level of effort, or an engine option (F57 per-day quantity, variable load): the best order levelled like Level levels it (the worker did that already)
    this.leveled = !opt.remote && (this._optLoe || engineOptionsOn(this.project)) ? levelWithOptions(this.E, this.project, this.order, { keepOrder: true }) : opt.best.res;
    this.levelEvents = this.leveled.events; this._critCache = null; this._dragCache = {};
    if (this.state.objective === 'time' && this.leveled && this.leveled.ok && !this.project.domain) this.persistBest(this.leveled.makespan, this.order);
    if (this._undo && this._undo.label === 'Optimize') this.toastUndo('SolvaOpt · AIRL day grid · ' + this._undo.before + ' → ' + this.span(this.leveled) + ' ' + this.unit());
    this.pushUpdate('optimize', 'Optimize completed', 'best ' + this.span(this.leveled) + this.unit() + ' after ' + fmtNum(opt.iter || 0) + ' evaluations');
    this.stopLoop();
    this.setState({ display: 'airl', anim: { ...this.state.anim, phase: 'done', playing: false }, convRev: this.state.convRev + 1, tour: this.state.tour === 3 ? 4 : this.state.tour });
  },
  reset(this: any): void { this._calcFresh = true; this.initDataset(this.state.datasetKey, false); },
  // ---------- one-step undo ----------
  // Level, Optimize, Apply and Accept replace this.project/baseline/leveled rather than mutate
  // them, so the snapshot holds references. ponytail: one step only; a history stack when asked.
  // snapUndo / undo keep their names for every caller; the multi-step timeline (state/history.js, F31) wraps snapOnce / undoOnce.
  snapUndo(this: any, label: string, kind?: string): any { return this.histSnap(label, kind); },
  snapOnce(this: any, label: string): void {
    this._undo = {
      label, project: this.project, baseline: this.baseline, order: this.order.slice(), orderRule: this.orderRule,
      leveled: this.leveled, levelEvents: this.levelEvents, changeBaseline: this.changeBaseline,
      p6Level: this._p6Level || null, p6Live: this._p6Live || null,
      display: this.state.display, before: this.span(this.curSchedule()),
    };
  },
  toastUndo(this: any, text: string, ms = 8000): void {
    clearTimeout(this._toastT);
    this._toastUndo = null; this._toastLabel = null;
    this.setState({ toast: text });
    this._toastT = setTimeout(() => { this._toastUndo = null; this.setState({ toast: null }); }, ms);
  },
  toastAction(this: any, text: string, fn: () => void, ms = 6000, label = ''): void { // label = the action button's own word; empty keeps Undo
    clearTimeout(this._toastT);
    this._toastLabel = label || null;
    this._toastUndo = () => { this._toastUndo = null; this._toastLabel = null; clearTimeout(this._toastT); this.setState({ toast: null }); fn(); };
    this.setState({ toast: text });
    this._toastT = setTimeout(() => { this._toastUndo = null; this._toastLabel = null; this.setState({ toast: null }); }, ms);
  },
  // a notice that is only text, like the mock's: no Undo (the app's Undo is for the last edit), no Activity link, no close; it goes by itself
  toastNote(this: any, text: string, ms = 3200): void { this._noteToast = text; this.toastUndo(text, ms); },
  undo(this: any): any { return this.histUndo(); },
  undoOnce(this: any): void {
    const u = this._undo; if (!u) return;
    if (u.run) { this._undo = null; clearTimeout(this._toastT); this.setState({ toast: null }); u.run().catch((e: Error) => this.projErr(e)); return; } // AI builder open
    this.stopLoop(); this._opt = null; this._undo = null; // stop a running search before restoring
    Object.assign(this, { project: u.project, baseline: u.baseline, order: u.order, orderRule: u.orderRule, leveled: u.leveled, levelEvents: u.levelEvents, changeBaseline: u.changeBaseline, _p6Level: u.p6Level || null, _p6Live: u.p6Live || null });
    this._dragCache = {}; this._critCache = null; this._draft = null;
    clearTimeout(this._toastT);
    this.setState((s: any) => ({
      display: u.display, anim: { ...s.anim, phase: 'idle', playing: false, cursor: u.levelEvents ? u.levelEvents.length : 0 },
      editRev: s.editRev + 1, calcRev: (s.calcRev || 0) + 1, convRev: s.convRev + 1, toast: null, draft: null, draftErrors: [], selection: null, lastMove: null,
    }));
    this.pushUpdate('reset', 'Undo · ' + u.label, 'back to ' + u.before + ' ' + this.unit());
  },
  // ---------- animation loop ----------
  startLoop(this: any): void {
    if (this._raf) return;
    this._lastT = performance.now();
    const tick = (now: number): void => {
      this._raf = null;
      if (this._finishing) return;
      const { anim } = this.state;
      if (!anim.playing) return;
      if (anim.phase === 'placing') {
        const interval = 240 / anim.speed;
        if (now - this._lastT >= interval) {
          this._lastT = now;
          const next = anim.cursor + 1;
          if (next >= this.levelEvents.length) {
            this.setState({ anim: { ...anim, cursor: this.levelEvents.length, phase: 'idle', playing: false }, tour: this.state.tour === 2 ? 3 : this.state.tour });
            return;
          }
          this.setState({ anim: { ...anim, cursor: next } });
        }
      } else if (anim.phase === 'searching') {
        const opt = this._opt;
        if (opt.remote) return;
        let last: any = null;
        if (opt.fast) {
          const budget = anim.speed >= 16 ? 14 : anim.speed >= 4 ? 9 : 3;
          const t1 = performance.now();
          while (performance.now() - t1 < budget && opt.iter < this._optTarget) {
            last = opt.step();
            if (last.isBest || opt.iter % 40 === 0) this.pushConv(last);
          }
        } else {
          const k = Math.max(1, Math.round(anim.speed * 1.5));
          for (let i = 0; i < k && opt.iter < this._optTarget; i++) { last = opt.step(); this.pushConv(last); }
        }
        if (last) {
          this._optAccRate = Math.round((last.acceptRate || 0) * 100);
          this._optBestSpan = last.bestMakespan;
          if (last.accepted || last.isBest) this.pushLog(last);
          this.setState({ convRev: this.state.convRev + 1, lastMove: { a: last.a, b: last.b, t: Date.now() } });
        }
        if (opt.iter >= this._optTarget) { this.completeSearch(); return; }
      } else { return; }
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  },
  stopLoop(this: any): void { if (this._raf) cancelAnimationFrame(this._raf); this._raf = null; },
  pushConv(this: any, e: Record<string, any>): void {
    const v = this.state.objective === 'cost' ? e.score : (this.project.defaultCal === 'wd5' ? e.makespanWd : e.makespan);
    const b = this.state.objective === 'cost' ? e.bestScore : (this.project.defaultCal === 'wd5' ? e.bestMakespanWd : e.bestMakespan);
    this.conv.push({ i: e.iter, v, b });
    if (this.conv.length > 1400) this.conv = this.conv.filter((_: unknown, ix: number) => ix % 2 === 0);
  },
  pushLog(this: any, e: Record<string, any>): void {
    const unit = this.project.defaultCal === 'wd5' ? 'wd' : 'd';
    const val = this.state.objective === 'cost' ? this.fmtMoney(e.score) : (this.project.defaultCal === 'wd5' ? e.makespanWd : e.makespan) + unit;
    this.log.unshift({ txt: `${e.moveType} ${e.a} → pos ${e.j + 1} · ${val}`, ok: e.accepted, best: e.isBest });
    if (this.log.length > 9) this.log.pop();
  },
  // ---------- helpers ----------
  fmtMoney(this: any, v: number): string { return moneyShort(v, this.project ? (this.project.currency || '£') : '£'); },
  startUTC(this: any): number {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(this.state.startDate || '');
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : Date.UTC(2024, 6, 15);
  },
  fmtDate(this: any, t: number): string {
    const p = this.project, x = p && p.ext && p.ext.F50;
    return dayText(this.startUTC() + t * 86400000, { minute: !!(p && p.spiderSource && this.spiderOn && this.spiderOn()), order: x && x.dateOrder }); // B4: a Spider view prints its days like its minute dates
  },
  unit(this: any): string { return this.project && this.project.defaultCal === 'wd5' ? 'wd' : 'd'; },
  span(this: any, res: { makespanWd: number; makespan: number }): number { return this.project.defaultCal === 'wd5' ? res.makespanWd : res.makespan; },
  occupied(this: any, a: { cal?: string; dur: number }, S: number): number[] {
    const cal = this.project.calendars[a.cal || this.project.defaultCal];
    const out: number[] = []; if (a.dur <= 0) return out;
    const i = cal.firstIdxAtOrAfter[Math.max(0, Math.min(S, cal.horizon))];
    for (let k = 0; k < a.dur && i + k < cal.workList.length; k++) out.push(cal.workList[i + k]);
    return out;
  },
  displayData(this: any): DisplayData | null {
    const { display, anim } = this.state;
    if (!this.state.ready) return null;
    if (anim.phase === 'searching' && this._opt) {
      const r = this._opt.cur.res;
      return { S: r.S, F: r.F, makespan: r.makespan, usage: r.usage, overloads: r.overloads, kind: 'search', partial: null, res: r };
    }
    if (anim.phase === 'placing' && this.levelEvents) {
      const evs = this.levelEvents.slice(0, anim.cursor);
      const S: Record<string, number> = {}, F: Record<string, number> = {}; const placed = new Set<string>();
      const usage: Record<string, Int16Array> = {}; for (const r of this.project.resources) usage[r.id] = new Int16Array(this.project.horizon + 2);
      let mk = 0;
      const map = new Map<string, Record<string, any>>(this.project.activities.map((a: Record<string, any>) => [a.id, a]));
      for (const e of evs) {
        S[e.id] = e.start; F[e.id] = e.finish; placed.add(e.id); mk = Math.max(mk, e.finish);
        const a = map.get(e.id);
        for (const t of this.occupied(a, e.start)) for (const [rid, u] of Object.entries(a?.req || {})) if (usage[rid]) usage[rid][t] += Number(u);
      }
      return { S, F, makespan: mk, usage, overloads: [], kind: 'placing', partial: placed, res: this.leveled, current: evs[evs.length - 1] || null };
    }
    const lev = display === 'airl' && this.leveled, r = lev || cpmWithLOE(this.project, this.baseline); // ENG-017: the CPM histogram counts loaded level of effort
    const out: DisplayData = { S: r.S, F: r.F, makespan: r.makespan, usage: r.usage, overloads: r.overloads, kind: lev ? 'airl' : 'cpm', partial: null, res: r };
    if (out.kind === 'cpm' && getProjectCalcProfile(this.project).dateMode === 'recorded' && hasRecordedDates(this.project)) {
      return buildRecordedDisplayData(this.project, out as any) as unknown as DisplayData;
    }
    // Spider profile: the bars follow the Spider minute CPM (day index of its early dates), the table reads the minute dates themselves
    if (out.kind === 'cpm' && this.spiderOn()) {
      const sd = this.spiderDisplay({ kind: 'cpm' }), d = sd && this.spiderCpmDays(sd.a);
      if (d) return { ...out, S: { ...r.S, ...d.S }, F: { ...r.F, ...d.F }, makespan: d.makespan };
    }
    // Day-grid profile, F19 direction backward / ASAP-ALAP (SCH-002, opt-in): the bars and the table show the placed dates (res.placed); floats, critical path and links stay the ASAP network's
    const g = out.kind === 'cpm' && this.calcProfile() === 'day' ? dayGridPlan(this.project, this.state.startDate) : null;
    if (g) return { ...out, S: { ...r.S, ...g.placed.S }, F: { ...r.F, ...g.placed.F }, makespan: g.placed.makespan, usage: g.placed.usage || out.usage, overloads: g.placed.overloads || out.overloads, placedPlan: g };
    return out;
  },
  // Main Gantt follows the crash step (opt-in, ctx.an.timecost.showCrashed): the active crash state's solved CPM replaces the baseline
  // dates when the display is CPM. `crash` = activeCrash(...) from App.renderVals; any other case returns dd untouched.
  crashedDisplay(this: any, dd: DisplayData | null, crash: Record<string, any> | null, tc: Record<string, any> | null, startDate: string): DisplayData | null {
    if (!dd || dd.kind !== 'cpm' || !crash || !tc || !tc.showCrashed) return dd;
    const m = crash.state && crash.state.m;
    if (!m || !m.res || m.res.ok === false || !m.res.S) return dd;
    const shift = shiftDay(0, crash.day0, startDate) || 0, r = shiftRes(m.res, shift);
    const crashDur: Record<string, number> = {}; for (const a of (m.p && m.p.activities) || []) crashDur[a.id] = a.dur;
    return { ...dd, S: r.S, F: r.F, makespan: (r.makespan || 0) + shift, usage: r.usage || dd.usage, overloads: r.overloads || [], res: r, crashed: true, crashDur, crashStep: crash.state.log.length - 1 };
  },
  critSet(this: any, dd: DisplayData): Set<string> {
    // Spider profile: critical = total float <= 0 on the Spider CPM; a Spider-levelled plan: resource-critical (RC float 0)
    if (!dd.crashed && dd.kind === 'cpm' && this.spiderOn()) { const sd = this.spiderDisplay({ kind: 'cpm' }), d = sd && this.spiderCpmDays(sd.a); if (d) return d.critical; }
    if (dd.kind === 'airl') { const run = this.spiderRunOf(this.leveled); if (run && this.spiderOn()) return new Set<string>(run.resourceCritical); }
    if (dd.kind === 'cpm') return dd.crashed ? dd.res.critical : thresholdCritical(this.project, this.baseline) || this.baseline.critical; // F06: a saved critical threshold widens the set (null = the engine's own)
    if (dd.kind === 'airl' && this.leveled) { // a levelled plan on screen (search finished, or Level from the header / F10 / F18): the resource critical path
      if (!this._critCache || this._critCacheFor !== this.leveled) { this._critCache = this.E.airlCritical(this.project, this.leveled); this._critCacheFor = this.leveled; }
      return this._critCache;
    }
    return new Set<string>();
  },
  applyCalcProfileUpdate(this: any, nextProject: Record<string, any> | null, label = 'Calculation profile', opts: { recalc?: boolean } = {}): void {
    if (!nextProject) return;
    if (typeof this.snapUndo === 'function') this.snapUndo(label);
    this.project = nextProject;
    if (opts.recalc !== false) {
      const solved = cpmWithCalc(this.project, (p: any, o: any) => engineApi.cpm(p, o));
      if (solved && solved.ok !== false) this.baseline = solved;
      this.leveled = null;
      this._critCache = null;
    }
    this.setState((s: any) => ({ calcRev: (s.calcRev || 0) + 1, editRev: (s.editRev || 0) + 1 }));
    if (typeof this.toastUndo === 'function') this.toastUndo(label, 2800);
  },
  // The removal-based drag table of the Drag Lab (and the agent's drag facts): one CPM or AIRL pass per activity, cached per schedule.
  // NFR-003: from 2,000 activities the passes run in the offPage worker (job dragTable) and the first call returns a stand-in
  // { pending: true, rows: [] }; the table lands in the cache when it arrives and the screen is redrawn. An answer for a schedule that changed
  // meanwhile is dropped (the cache object was replaced). Under 2,000 activities the table is made at once, as before.
  dragTable(this: any, mode: string): Record<string, any> {
    const cpm = calcEngineOptions(this.project).opts; // the calculation options (audit v2 D1) on every re-solve
    const key = mode + ':' + this.state.editRev + ':' + (this.leveled ? this.span(this.leveled) : 'x') + ':' + JSON.stringify(cpm), cache = this._dragCache;
    if (cache[key]) return cache[key];
    // AIRL: the list the plan on screen placed (F18a / F18b re-order the rule order at Level), else the rule order
    const project = this.project, o = { mode, order: (this.leveled && this.leveled.mode === 'airl' && this.leveled.order) || this.order, cpm };
    if (project.activities.length < 2000) {
      try { return (cache[key] = this.E.computeDragTable(project, o)); }
      catch (e) { return (cache[key] = { rows: [], mode, error: e instanceof Error ? e.message : String(e) }); } // a loop or a plan that does not fit: an empty table with the reason, not a crashed page
    }
    cache[key] = { pending: true, rows: [], mode };
    import('../workspace/logic/offPage.ts').then((m) => m.offPage('dragTable', [project, o], () => this.E.computeDragTable(project, o)))
      .then((t: unknown) => { if (this._dragCache === cache) { cache[key] = t; this.forceUpdate(); } }, () => { if (this._dragCache === cache) delete cache[key]; });
    return cache[key];
  },
};
