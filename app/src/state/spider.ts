// The Spider minute engine inside the app: the calculation profile of the open project, the Spider view (dates, floats, drag, criticality),
// Spider RSC levelling, the parity card, and what keeps the Spider source live when the project is edited. Mixed into App (T-08-01).
//
//   calcProfile()            'day' | 'spider' | 'p6'   what drives the dates of the open project (analysis/parity or the day grid)
//   setCalcProfile(p)        the persisted per-project switch (projects/spiderCalc.js, a carried record of the version)
//   spiderOn()               the Spider profile is active (a Spider source, solvable, profile spider)
//   spiderDisplay(dd)        the Spider view of the schedule on screen: { a, run, kind: 'cpm' | 'rsc', ... } or null
//   spiderSyncEdit(project)  carry an edit into the Spider source (io/spiderEdit.js); every editor of the day grid calls it
//   spiderVals(st)           v.spider for the screens (profile chooser, stamp, stale notice, Level menu, parity card)
//
// No second calculation: this file only decides which engine's numbers a screen shows. The day grid, AIRL and the agent are untouched.
import { spiderAnalysis, spiderF19Options } from '../analysis/parity/api.ts';
import { computeSpiderDrag } from '../analysis/parity/spiderDrag.ts';
import { spiderParity, spiderParityRsc, PARITY_FIELDS } from '../analysis/parity/spiderParity.ts';
import { runSpiderLevel, levelledForApp, cpmForApp, LEVEL_FIELDS, rscCriticalPathTest } from '../analysis/parity/spiderLevel.js';
import { startRscDrag, levelAsync } from '../analysis/parity/spiderDragPool.ts';
import { BIG } from '../workspace/logic/offPage.js';
import { syncSpiderSource, EDIT_KINDS } from '../io/spiderEdit.ts';
import * as Agent from '../agent/agent.js';
import { spiderAgentView, spiderFacts, spiderImpact } from '../agent/spiderAnswers.ts';
import { varLoadMode } from '../workspace/logic/varLoad.ts';
import { projectToSpiderJSON, reduceSpiderSource, spiderFingerprint, spiderResourceFingerprint, spiderVariableLoad } from '../io/spider.js';
import { availableProfiles, effectiveProfile, saveSpiderCalc, loadSpiderCalc } from '../projects/spiderCalc.ts';
import { fmtDate as fmtMoment, DEFAULT_UNITS } from '../analysis/parity/units.ts';
import { tr } from '../i18n/index.js';
import { normalizeSettings } from '../analysis/gantt/settings.js';
import { wdBefore } from '../engine/engine.js';
import { parityWhy } from './settings.ts';
import { ruleStampItems } from '../analysis/parity/stamp.ts';
import { usedRules, missingRules, rulesBooted } from '../plugins/engineList.js';
import type { MethodGroup } from './mixin.ts';

export type CalcProfileKey = 'day' | 'spider' | 'p6';

export interface SpiderLevelState {
  on: boolean;
  field: string;
  direction: string;
  variant: string;
  [k: string]: any;
}

export interface SpiderCalcState {
  profile: CalcProfileKey | null;
  level: SpiderLevelState;
}

const uncoveredVarLoad = (src: unknown, mode?: any) => { const items = spiderVariableLoad(src, mode).items.filter((x: any) => !x.covered); return { n: items.length, items }; };

const PROFILE_KEY: Record<string, string> = { day: 'spider.profile_day', spider: 'spider.profile_spider', p6: 'spider.profile_p6' };
const NO_LEVEL: Readonly<SpiderLevelState> = Object.freeze({ on: false, field: 'alapFinish', direction: 'asc', variant: 'advance' });
// F19 direction backward + a target (the F19 field, else the project DirTime) = Spider DIRFORW N: the levelling runs from the target. Explicit both ways, so a switch back to forward clears the saved option.
const f19Direction = (project: unknown) => { const f = spiderF19Options(project); return f.direction === 'backward' && f.targetFinish != null ? { backward: true, targetFinish: f.targetFinish } : { backward: false, targetFinish: undefined }; };
// The dates and floats P6 stored in the XER (TASK early / late dates, total_float_hr_cnt), in the analysis row shape cpmForApp reads. Float in days =
// hours / day_hr_cnt of the activity calendar (Fuse's rule); critical = P6's own rule: driving_path_flag under Longest path, else float <= the project's
// critical hours; a completed activity is never critical.
function p6StoredAnalysis(net: Record<string, any>, meta: Record<string, any> | null | undefined) {
  const byCode = new Map<string, Record<string, any>>(), longest = net.options.criticalType === 'CT_DrivPath', critH = net.options.criticalHours || 0, dates = (meta && meta.p6Dates) || {};
  let finish: number | null = null;
  for (const t of net.tasks) {
    const p = t.p6;
    if (!p || p.ES == null || p.EF == null) continue;
    const hpd = (net.calMeta[t.cal] || {}).hoursPerDay || 8;
    const TFwd = p.TFh == null ? null : p.TFh / hpd;
    const critical = t.status !== 'Complete' && (longest ? !!(dates[t.code] && dates[t.code].driving) : p.TFh != null && p.TFh <= critH);
    byCode.set(t.code, { ES: p.ES, EF: p.EF, LS: p.LS ?? p.ES, LF: p.LF ?? p.EF, TFwd, critical, hammock: t.type === 'loe' || t.type === 'wbs' });
    if (finish == null || p.EF > finish) finish = p.EF;
  }
  return { ok: true, byCode, finish };
}
const runs = new WeakMap<object, Record<string, any>>(); // leveled plan (day-grid shape) -> the Spider run that made it
const rcpts = new WeakMap<object, unknown>(); // Spider run -> its resource-critical path test (two levellings), so a check run does not re-level each time

export const spiderActions: MethodGroup = {
  // ---------- the calculation profile ----------
  calcState(this: any): SpiderCalcState { return this._calc || (this._calc = { profile: null, level: { ...NO_LEVEL } }); },
  calcAvail(this: any): { spider: boolean; xer: boolean } {
    const p = this.project, c = this._custom;
    if (!p || p.key !== 'custom') return { spider: false, xer: false };
    const a = p.spiderSource ? spiderAnalysis(p) : null;
    return { spider: !!(a && a.ok), xer: !!(c && c.xer) };
  },
  calcProfile(this: any): CalcProfileKey { return this.project && this.project.key === 'custom' ? (effectiveProfile(this.calcState().profile, this.calcAvail()) as CalcProfileKey) : 'day'; },
  calcProfileLabel(this: any, p?: CalcProfileKey): string { return tr(PROFILE_KEY[p || this.calcProfile()] || PROFILE_KEY.day); },
  spiderOn(this: any): boolean { return this.calcProfile() === 'spider'; },
  /** the line every export and report carries: what drove the dates */
  calcStamp(this: any): string {
    const prof = this.calcProfile(), a = this.project && this.project.spiderSource ? spiderAnalysis(this.project) : null;
    const parts = [tr('spider.stamp', { profile: this.calcProfileLabel(prof) })];
    const run = this.spiderRunOf(this.leveled);
    if (prof === 'spider' && run) parts.push(run.optimised ? tr('spider.stamp_opt') : run.picked ? tr('spider.stamp_best') : tr('spider.stamp_rsc', { field: tr('spider.field_' + run.options.field), dir: tr('spider.dir_' + run.options.direction) }));
    if (prof === 'p6') { const mv = this.minuteView(); if (!mv || !mv.passed) parts.push(tr('spider.stamp_p6_unchecked')); }
    if (prof === 'spider' && a && a.ok && a.stale) parts.push(tr('spider.stamp_stale'));
    else if (prof === 'spider' && a && a.ok && a.edits) parts.push(tr('spider.stamp_edits', { n: a.edits }));
    const rs = this.ruleStamp();
    if (rs) parts.push(rs);
    return parts.join(' · ');
  },
  // PLG-033: the engine rules behind the plan ('rule x:key/id@version#hash, ...'); '' with none on screen and none recorded (the stamp as before).
  // A recorded rule that is not installed here is named in the stamp and once in a toast with the extension to install.
  ruleStamp(this: any): string {
    const xo = this._extOrder && this._extOrder.orderRule === this.orderRule ? this._extOrder : null, used = usedRules(this.project);
    if (!xo && !used.length) return '';
    const items = ruleStampItems(xo, used, rulesBooted() ? missingRules(this.project) : null);
    return items.length ? tr('ws.plgr.stamp_rule', { list: items.map((i) => i.ref + (i.state === 'fallback' ? ' ' + tr('ws.plgr.stamp_fallback') : i.state === 'missing' ? ' ' + tr('ws.plgr.stamp_missing') : i.state === 'unverified' ? ' ' + tr('ws.plgr.stamp_unverified') : '')).join(', ') }) : '';
  },
  // once per recorded set: the rules this version names that are not installed here. Called by the registry sync and after a version opens, never from a render.
  ruleMissNotify(this: any): void {
    const miss = missingRules(this.project);
    if (!miss.length || this._xMissTold === this.project.ext.PLG) return;
    this._xMissTold = this.project.ext.PLG;
    this.toastUndo(tr('ws.plgr.missing_toast', { list: miss.map((m: any) => (m.extName || m.key) + ' ' + m.version + ' (' + m.name + ')').join(', ') }), 20000);
  },
  setCalcProfile(this: any, profile: CalcProfileKey): void {
    if (!availableProfiles(this.calcAvail()).includes(profile) || profile === this.calcProfile()) return;
    const c = this.calcState(), wasOn = c.level.on;
    c.profile = profile;
    const run = this.spiderRunOf(this.leveled);
    if (profile !== 'spider' && run) { this.leveled = null; this.levelEvents = null; this._critCache = null; this._opt = null; }
    this._relevelPending = profile === 'spider' && wasOn; // the run below puts the plan on screen; until then "on" stays as saved
    this.calcPersist();
    this._relevelPending = false;
    this.pushUpdate('data', tr('spider.updated_profile'), this.calcProfileLabel(profile));
    this.setState((s: any) => ({ calcRev: (s.calcRev || 0) + 1, display: profile !== 'spider' && run ? 'cpm' : s.display, menu: null, twOpen: false, anim: run && profile !== 'spider' ? { ...s.anim, phase: 'idle', playing: false, cursor: 0 } : s.anim }));
    if (profile === 'spider' && wasOn) this.spiderLevelRun({}, { silent: true });
  },
  calcPersist(this: any): void {
    const a = this._custom && this._custom.proj, p = this.project;
    if (!a || !this.projApi || !p || !p.spiderSource) return;
    const c = this.calcState(), run = this.spiderRunOf(this.leveled);
    // under the Spider profile "on" is what is on screen; under another profile the choice is kept, so switching back levels again
    if (this.calcProfile() === 'spider' && !(c.level.on && !run && (this._relevelPending || this._spLevelJob))) c.level.on = !!run; // a levelling in the worker is still to come
    try {
      saveSpiderCalc(this.projApi, a.cutoffId, { profile: c.profile, level: { ...c.level } });
    } catch { /* the version is read-only or storage is full: the choice stays for this session */ }
  },
  /** after a project or version is opened (initDataset 'custom'): read the saved choice back and re-level when the Spider plan was on */
  calcRestore(this: any): void {
    const a = this._custom && this._custom.proj, p = this.project;
    this._calc = { profile: null, level: { ...NO_LEVEL } };
    if (p) this.ruleMissNotify(); // PLG-033: the opened version names a rule this computer does not have
    if (this._custom && p) { this._custom.p6Fp = spiderFingerprint(p); this._p6Fp = null; } // the day grid the P6 file describes: an edit after this makes the P6 minute view stale (p6Stale)
    if (!p || !p.spiderSource) return;
    let rec: any = null;
    if (a && this.projApi && !this._calcFresh) rec = loadSpiderCalc(this.projApi, a.cutoffId);
    if (rec) this._calc = { profile: rec.profile, level: { ...rec.level } };
    this._calcFresh = false;
    if (this.calcProfile() === 'spider' && this._calc.level.on) this.spiderLevelRun({}, { silent: true });
  },

  // ---------- the Spider view ----------
  spiderRunOf(this: any, plan: object | null | undefined): Record<string, any> | null { return plan ? runs.get(plan) || null : null; },
  /** runHealth options of the profile on screen (AUD2-C9): the Spider / RCS profile, and the resource-critical path test of the Spider RSC plan when one is on screen */
  healthOpts(this: any): Record<string, unknown> {
    if (this.calcProfile() !== 'spider') return {};
    const run = this.spiderRunOf(this.leveled);
    if (run && !rcpts.has(run)) rcpts.set(run, rscCriticalPathTest(run));
    return { profile: 'spider', rcpt: run ? rcpts.get(run) : null };
  },
  /** the Spider view of the schedule on screen, or null (other profile, a crash step, a search in progress, an AIRL plan) */
  spiderDisplay(this: any, dd: Record<string, any> | null | undefined): { a: Record<string, any>; run: Record<string, any> | null; kind: 'cpm' | 'rsc' } | null {
    if (!this.spiderOn() || !dd || dd.crashed) return null;
    const a = this.project.spiderSource ? spiderAnalysis(this.project) : null;
    if (!a || !a.ok) return null;
    if (dd.kind === 'cpm') return a.project ? { a, run: null, kind: 'cpm' } : null;
    if (dd.kind === 'airl' && this.state.anim.phase !== 'placing' && this.state.anim.phase !== 'searching') {
      const run = this.spiderRunOf(this.leveled);
      if (run?.summary && this.leveled === dd.res) return { a, run, kind: 'rsc' };
    }
    return null;
  },
  /** moments in the header's display unit (Days · hh:mm · hh:mm:ss) */
  spiderFmt(this: any): { disp: string; date: (ms: number) => string; dateLong: (ms: number) => string } {
    const disp = ((this.state.an || {}).parity || {}).display || DEFAULT_UNITS.display;
    return { disp, date: (ms: number) => fmtMoment(ms, disp, { year4: false }), dateLong: (ms: number) => fmtMoment(ms, disp, { year4: true }) };
  },
  /** the day-grid shape of the Spider CPM (bars, critical set, makespan), cached per analysis and day 0 */
  spiderCpmDays(this: any, a: unknown): any {
    const day0 = this.startUTC(), k = this._spCpm;
    if (k && k.a === a && k.day0 === day0 && k.p === this.project) return k.out;
    const out = cpmForApp(this.project, a, { day0 });
    this._spCpm = { a, day0, p: this.project, out };
    return out;
  },
  /** the CPM every check reads (DCMA health, the health report): the Spider CPM in the day-grid shape under the Spider profile, else the day-grid baseline */
  cpmForView(this: any): any {
    const base = this.baseline;
    if (this.calcProfile() === 'p6') return this.p6Cpm() || base; // parity passed: the P6 minute CPM the Gantt table shows, else the day grid (p6Status says why)
    if (!this.spiderOn() || !base) return base;
    const a = this.project.spiderSource ? spiderAnalysis(this.project) : null;
    if (!a || !a.ok || a.stale) return base;
    if (this._spView && this._spView.a === a && this._spView.base === base && this._spView.day0 === this.startUTC()) return this._spView.out;
    const d = this.spiderCpmDays(a);
    if (!d) return base;
    const TF = { ...base.TF };
    for (const act of this.project.activities) { const r = a.byCode.get(act.id); if (r && r.tfD != null) TF[act.id] = r.critical ? 0 : r.tfD; }
    const out = { ...base, S: { ...base.S, ...d.S }, F: { ...base.F, ...d.F }, ES: { ...(base.ES || base.S), ...d.S }, EF: { ...(base.EF || base.F), ...d.F }, TF, critical: d.critical, makespan: d.makespan, spiderView: true };
    this._spView = { a, base, day0: this.startUTC(), out };
    return out;
  },
  /** P6 profile with the parity passed: the P6 minute CPM (the Gantt table's numbers) in the day-grid shape, so DCMA, the Dashboard, scenarios and the
   *  chat agent read the one CPM the screen shows. Early and late dates through cpmForApp, float in working days of the activity's own calendar.
   *  Parity not passed and the day grid not edited since the import: the dates and floats P6 stored in the file (p6Stored), so no check reports a
   *  float P6 does not have. minuteAd = the minute analysis behind it (the critical path test re-solves on it). null otherwise. */
  p6Cpm(this: any): any {
    const base = this.baseline, mv = base && this.calcProfile() === 'p6' ? this.minuteView() : null;
    if (!mv || (!mv.passed && (!mv.a.net || this.p6Stale()))) return null;
    const day0 = this.startUTC(), k = this._p6View;
    if (k && k.a === mv.a && k.base === base && k.day0 === day0) return k.out;
    const a = mv.passed ? { ok: true, byCode: mv.a.byCode, finish: mv.a.finish } : p6StoredAnalysis(mv.a.net, this._custom.meta);
    const early = cpmForApp(this.project, a, { day0 });
    const late = cpmForApp(this.project, { ...a, byCode: new Map([...a.byCode].map(([c, r]: [string, any]) => [c, { ...r, ES: r.LS, EF: r.LF }])) }, { day0 });
    if (!early || !late) return null;
    // every activity of the file: the minute CPM's float where it has one, else the float P6 stored (blank stays blank: a completed activity, a level
    // of effort the minute CPM leaves without float, never a day-grid float); critical by P6's own rule on that row, levels of effort included
    // days = hours / the calendar's hours per day (P6's day_hr_cnt, as P6 and Fuse show a float), not its working hours; TF rounded to 0.01 d for the
    // screens, TFx unrounded (Fuse's whole-day rounding and band edges need the exact value)
    const net = mv.a.net, st = mv.passed ? p6StoredAnalysis(net, this._custom.meta) : a, TF: Record<string, number | null> = { ...base.TF }, TFx: Record<string, number | null> = {}, critical = new Set<string>();
    for (const act of this.project.activities) {
      const m = mv.passed ? a.byCode.get(act.id) : null, r = st.byCode.get(act.id), own = m && m.TFh != null;
      TFx[act.id] = own ? m.TFh / ((net.calMeta[m.cal] || {}).hoursPerDay || 8) : r && r.TFwd != null ? r.TFwd : null;
      TF[act.id] = TFx[act.id] == null ? null : Math.round((TFx[act.id] as number) * 100) / 100;
      if (own ? m.critical : r && r.critical) critical.add(act.id);
    }
    const cal = this.project.calendars && this.project.calendars[this.project.defaultCal];
    const out = { ...base, S: { ...base.S, ...early.S }, F: { ...base.F, ...early.F }, ES: { ...(base.ES || base.S), ...early.S }, EF: { ...(base.EF || base.F), ...early.F },
      LS: { ...base.LS, ...late.S }, LF: { ...base.LF, ...late.F }, TF, TFx, critical, makespan: early.makespan, makespanWd: cal ? wdBefore(cal, early.makespan) : early.makespan, minuteView: true, minuteAd: mv.a, ...(mv.passed ? {} : { p6Stored: true }) };
    this._p6View = { a: mv.a, base, day0, out };
    return out;
  },
  /** the day grid was edited after the P6 file was opened: the P6 minute view no longer describes the project (fingerprint taken in calcRestore) */
  p6Stale(this: any): boolean {
    const c = this._custom, p = this.project;
    if (!c || !c.p6Fp || !p) return false;
    const k = this._p6Fp, rev = this.state.editRev;
    if (!k || k.p !== p || k.rev !== rev) this._p6Fp = { p, rev, fp: spiderFingerprint(p) };
    return this._p6Fp.fp !== c.p6Fp;
  },
  /** P6 profile: { checked, reason, text } - checked false names why the day-grid numbers are on screen (parity not passed, or an edit since the import). null under another profile. */
  p6Status(this: any): { checked: boolean; reason: string | null; text: string | null } | null {
    if (this.calcProfile() !== 'p6') return null;
    const mv = this.minuteView();
    if (mv && mv.passed) return { checked: true, reason: null, text: null };
    const par = mv && mv.a.parity;
    const reason = !mv ? tr('ws.p6w.no_file') : this.p6Stale() ? tr('ws.p6w.stale') : par && par.state !== 'passed' ? parityWhy(par, this._custom.xer, mv.a.unit).lines.join('; ') : tr('ws.p6w.no_rows');
    return { checked: false, reason, text: tr(this.p6Cpm() ? 'ws.p6w.stored' : 'ws.p6w.unchecked') };
  },
  /** CPM drag of every activity (hours, days), computed after the first render (it re-solves the CPM once per activity) */
  spiderDragState(this: any): Record<string, any> {
    const a = this.project && this.project.spiderSource ? spiderAnalysis(this.project) : null;
    if (!a || !a.ok) return { map: null, pending: false };
    const cal = normalizeSettings(this.state.gantt || {}).dragCal; // the drag calendar option of the Gantt (F06): the activity's own, the project's or 24 h
    const d = this._spDrag;
    if (d && d.a === a && d.cal === cal) return d;
    const st: Record<string, any> = { a, cal, map: null, array: null, pending: true };
    this._spDrag = st;
    setTimeout(() => {
      if (!st.pending) return; // the chat agent asked for it in the meantime (spiderDragNow)
      this.spiderDragFill(st);
      if (this._spDrag === st) this.forceUpdate();
    }, 0);
    return st;
  },
  spiderDragFill(this: any, st: Record<string, any>): void {
    try {
      const r = computeSpiderDrag(st.a.net, { calendar: st.cal, adjust: !!st.a.net.options.adjust });
      const m = new Map<string, { h: number; d: number }>();
      st.a.net.tasks.forEach((t: any, i: number) => { if (r.hours[i] != null) m.set(t.code, { h: r.hours[i], d: r.days[i] }); });
      st.map = m; st.array = r.hours;
    } catch { st.map = new Map(); }
    st.pending = false;
  },
  /** the same drag, now: for a caller that needs the numbers in this turn (the chat agent); the Gantt column shares the result */
  spiderDragNow(this: any): Record<string, any> {
    const st = this.spiderDragState();
    if (st.pending) this.spiderDragFill(st);
    return st;
  },

  // ---------- Spider RSC levelling ----------
  /** Level with Spider's resource-constrained scheduling (Advance) or SchedMate's best of variants; replaces the leveled plan, one Undo step */
  // NFR-003: without a run in hand, a schedule of 2,000 activities or more is levelled in the worker (spiderLevelAsync) and the call returns its promise.
  spiderLevelRun(this: any, opts: Record<string, any> = {}, { silent = false, write = (plan: Record<string, unknown>) => Object.assign(this, plan), run: made, t0 = performance.now() }: { silent?: boolean; write?: (plan: Record<string, unknown>) => void; run?: any; t0?: number } = {}): any { // write: the chat hands its commit (AGT-001)
    if (!this.project || !this.project.spiderSource) return;
    if (!made && this.project.activities.length >= 2000) return this.spiderLevelAsync(opts, { silent, write });
    if (this._spDragJob) this.spiderRscDragCancel(); // the plan it was computing for is replaced
    const c = this.calcState();
    const { on: _on, ...kept } = c.level, o = { ...kept, ...f19Direction(this.project), ...opts }; // the version's last levelling (field, direction, variant, opt-in options) under the new ones
    const run = made || runSpiderLevel(this.project, o);
    if (!run.ok) { this.toastUndo(tr('spider.level_failed', { reason: run.error || '' })); return; }
    if (!silent) this.snapUndo('Spider RSC');
    const plan = levelledForApp(this.project, run, { day0: this.startUTC() });
    runs.set(plan, run);
    write({ leveled: plan, levelEvents: plan.events }); this._critCache = null; this._opt = null; this._dragCache = {};
    const { previous: _prev, ...saved } = run.options; // a plan to start from is not a saved option
    c.level = { on: true, ...saved };
    this.calcPersist();
    if (!silent) {
      const h = Math.round(run.workingH * 100) / 100;
      this.toastUndo(tr('spider.level_done', { name: run.optimised ? tr('spider.level_opt') : run.picked ? tr('spider.level_best') : tr('spider.level_rsc'), h, cpm: Math.round(run.cpmWorkingH * 10) / 10, ms: Math.round(performance.now() - t0) }));
      this.pushUpdate('level', run.optimised ? tr('spider.level_opt') : run.picked ? tr('spider.level_best') : tr('spider.level_rsc'), tr('spider.level_detail', { finish: this.spiderFmt().dateLong(run.finish), links: run.links.length }));
    }
    this.setState((s: any) => ({ display: 'airl', calcRev: (s.calcRev || 0) + 1, menu: null, anim: { ...s.anim, phase: 'idle', playing: false, cursor: plan.events.length } }));
  },
  /** the run of the open project made off the page (analysis/parity/spiderDragPool.ts levelAsync): the same run, the page stays live */
  spiderRunAsync(this: any, opts: Record<string, any> = {}, project = this.project): Promise<any> {
    const c = this.calcState();
    const { on: _on, ...kept } = c.level;
    return levelAsync(project, { ...kept, ...f19Direction(project), ...opts });
  },
  /** Level in the worker, then put the plan on screen through spiderLevelRun. A schedule that changed meanwhile, or a newer request, drops the answer. */
  spiderLevelAsync(this: any, opts: Record<string, any> = {}, how: Record<string, any> = {}): Promise<void> {
    const p = this.project, job = this._spLevelJob = {}, t0 = performance.now();
    if (!how.silent) this.toastUndo('Levelling ' + p.activities.length + ' activities…', 60000); // the wording of state/schedule.js levelAsync
    return this.spiderRunAsync(opts).then((run: any) => {
      if (this._spLevelJob !== job) return;
      this._spLevelJob = null;
      if (this.project === p) this.spiderLevelRun(opts, { ...how, run, t0 });
    });
  },
  spiderLevelClear(this: any): void {
    if (!this.spiderRunOf(this.leveled)) return;
    if (this._spDragJob) this.spiderRscDragCancel();
    this.snapUndo('Spider RSC');
    this.leveled = null; this.levelEvents = null; this._critCache = null;
    this.calcState().level.on = false;
    this.calcPersist();
    this.setState((s: any) => ({ display: 'cpm', calcRev: (s.calcRev || 0) + 1, menu: null, anim: { ...s.anim, phase: 'idle', playing: false, cursor: 0 } }));
  },
  spiderSetLevelOption(this: any, patch: Partial<SpiderLevelState>): void {
    const c = this.calcState();
    c.level = { ...c.level, ...patch };
    this.calcPersist();
    this.setState((s: any) => ({ calcRev: (s.calcRev || 0) + 1 }));
  },
  /** RSC drag of the levelled plan: removal + re-levelling, computed on request. One levelling per activity (0.7 / 4.4 / 29 s at 200 / 500 / 1000 activities on one
   *  thread), so it runs in Web Workers, or in short slices on the page when none can start, with a progress bar and Cancel (analysis/parity/spiderDragPool.ts). */
  spiderRscDragRun(this: any): void {
    const run = this.spiderRunOf(this.leveled);
    if (!run || this._spDragJob) return;
    // progress goes to the bar through its own subscription (useSyncExternalStore in SpiderDragBar): the whole app is NOT re-rendered per report
    const listeners = new Set<() => void>();
    const job: Record<string, any> = { run, handle: null, snap: { done: 0, total: 0, pct: 0, mode: null }, listeners, subscribe: (f: () => void) => { listeners.add(f); return () => listeners.delete(f); }, get: () => job.snap };
    const set = (patch: Record<string, unknown>) => { job.snap = { ...job.snap, ...patch }; for (const f of listeners) f(); };
    this._spDragJob = job;
    const end = () => { if (this._spDragJob === job) this._spDragJob = null; };
    const bump = () => this.setState((s: any) => ({ calcRev: (s.calcRev || 0) + 1 }));
    this.setState({ menu: null });
    job.handle = startRscDrag(run, {
      onProgress: (d: number, t: number) => set({ done: d, total: t, pct: t ? Math.round((d / t) * 100) : 0 }),
      onDone: (m: Map<string, unknown> | null) => {
        end();
        if (this.spiderRunOf(this.leveled) === run) { run.drag = m; this.toastUndo(m ? tr('spider.rscdrag_done', { n: m.size }) : tr('spider.rscdrag_failed')); }
        bump();
      },
      onCancel: () => { end(); this.toastUndo(tr('spider.rscdrag_cancelled')); bump(); },
      onError: () => { end(); this.toastUndo(tr('spider.rscdrag_failed')); bump(); },
    });
    set({ mode: job.handle.mode });
    bump();
  },
  /** stop a running RSC drag (Cancel, or the plan it belongs to went away); nothing is kept */
  spiderRscDragCancel(this: any): void {
    const job = this._spDragJob; if (!job) return;
    this._spDragJob = null;
    job.handle.cancel();
    this.toastUndo(tr('spider.rscdrag_cancelled'));
    this.setState((s: any) => ({ calcRev: (s.calcRev || 0) + 1 }));
  },

  // ---------- edits keep the Spider source live ----------
  /** every editor of the day-grid project passes the edited project through here: the Spider source follows (io/spiderEdit.js) */
  spiderSyncEdit(this: any, project: Record<string, any> | null | undefined): any {
    if (!project || !project.spiderSource) return project;
    try { return syncSpiderSource(project).project; } catch { return project; }
  },
  spiderStaleInfo(this: any): { kinds: string[]; items: Array<Record<string, any>>; n: number } | null {
    const p = this.project, a = p && p.spiderSource ? spiderAnalysis(p) : null;
    if (!a || !a.ok || !a.stale) return null;
    if (this._spStale && this._spStale.p === p) return this._spStale.info;
    let unsupported: Array<Record<string, any>> = [];
    try { unsupported = syncSpiderSource(p).unsupported; } catch { /* reported as unknown below */ }
    const kinds = [...new Set(unsupported.map((u) => u.kind))];
    const info = { kinds, items: unsupported.slice(0, 20), n: unsupported.length };
    this._spStale = { p, info };
    return info;
  },
  /** the one-click fix of a stale Spider view: rebuild the Spider source from the (edited) day grid. Calendars become the day grid's (8 h days). */
  spiderRebuild(this: any): void {
    const p = this.project; if (!p || !this.E) return;
    try {
      const text = projectToSpiderJSON(p, null, { day0: p.startDate || this.day0ISO(), hoursPerDay: 8 });
      const src = reduceSpiderSource(text);
      if (!src) throw new Error(tr('spider.rebuild_too_big'));
      this.snapUndo('Spider view');
      const proj = { ...p, spiderSource: src };
      proj.spiderFp = spiderFingerprint(proj); proj.spiderFpR = spiderResourceFingerprint(proj);
      this.project = proj; this._dragCache = {}; this._spDrag = null; this._spStale = null;
      if (this.spiderRunOf(this.leveled)) { this.leveled = null; this.levelEvents = null; this._critCache = null; }
      this.toastUndo(tr('spider.rebuilt'));
      this.pushUpdate('data', tr('spider.updated_view'), tr('spider.rebuilt'));
      this.setState((s: any) => ({ editRev: s.editRev + 1, calcRev: (s.calcRev || 0) + 1, display: 'cpm' }));
      this.calcPersist();
    } catch (e) { this.toastUndo(tr('spider.rebuild_failed', { reason: (e instanceof Error && e.message) || String(e) })); }
  },

  /** a header click on the Gantt table: ascending, descending, off */
  gtSortBy(this: any, key: string): void {
    const g = normalizeSettings(this.state.gantt || {});
    if (g.sortKey !== key) { this.gtSet('sortKey', key); this.gtSet('sortDir', 'asc'); }
    else if (g.sortDir === 'asc') this.gtSet('sortDir', 'desc');
    else { this.gtSet('sortKey', null); this.gtSet('sortDir', 'asc'); }
  },
  /** why a levelled activity starts when it does, as text: the resource that held it and the activity holding it, or the logic link that fixed the start */
  spiderDelayText(this: any, row: Record<string, any> | null | undefined): string {
    const d = row && row.delay; if (!d) return '';
    if (d.kind === 'resource') return tr('spider.delay_res', { res: d.resourceName || d.resource, by: d.blocker, d: Math.round((d.delayMs / 86400000) * 10) / 10 });
    if (d.kind === 'limit') return tr('ws.sb.delay_limit', { id: d.resource, d: Math.round((d.delayMs / 86400000) * 10) / 10 });
    return d.driver ? tr('spider.delay_logic', { pred: d.driver.pred, type: d.driver.type }) : '';
  },

  // ---------- the chat agent reads what the Gantt shows ----------
  /** the Spider view the agent answers from, or null (another profile, a stale Spider view, an AIRL plan or a search on screen: the day grid answers as before) */
  agentSpider(this: any): Record<string, any> | null {
    if (!this.spiderOn() || !this.state.ready) return null;
    const a = this.project.spiderSource ? spiderAnalysis(this.project) : null;
    if (!a || !a.ok || a.stale) return null;
    const dd = this.displayData(), sd = dd ? this.spiderDisplay(dd) : null;
    if (!sd) return null;
    const g = normalizeSettings(this.state.gantt || {});
    const drag = sd.kind === 'cpm' ? () => this.spiderDragNow().map : null; // computed only when the question is about drag
    const view = spiderAgentView({ project: this.project, sd, fmt: this.spiderFmt(), unit: g.floatUnit, drag, dragCal: g.dragCal });
    // the day-grid shape the generic answers (month window, driving path, why late) read: bars and total float of the Spider view
    const TF = { ...this.baseline.TF };
    for (const act of this.project.activities) { const r = a.byCode.get(act.id); if (r && r.tfD != null) TF[act.id] = r.critical ? 0 : Math.round(r.tfD * 100) / 100; }
    return { sd, dd, view, sched: { ...dd, TF, critical: this.critSet(dd) } };
  },
  /** the stale note: the Spider view no longer describes the edited project, so the day grid answers */
  agentSpiderStale(this: any): boolean {
    if (!this.spiderOn()) return false;
    const a = this.project && this.project.spiderSource ? spiderAnalysis(this.project) : null;
    return !!(a && a.ok && a.stale);
  },
  /** the schedule facts the model is grounded on (models.js buildGrounding): the baseline itself, or the Spider CPM with minute dates and floats with units */
  agentCpm(this: any): any {
    const sv = this.agentSpider();
    if (!sv) return this.p6Cpm() || this.baseline; // P6 profile, parity passed: the grounding carries the P6 minute CPM too
    const { head, facts } = spiderFacts(sv.view);
    return { ...this.cpmForView(), head, facts };
  },
  /** duration (working days of the Spider view on screen) and finish of what the agent would call "the schedule" now; kind 'cpm' | 'rsc' picks one explicitly */
  spiderHeadline(this: any, kind?: 'cpm' | 'rsc'): { dur: number; durH: number; finish: number; finishText: string; kind: 'cpm' | 'rsc' } | null {
    if (!this.spiderOn()) return null;
    const a = this.project.spiderSource ? spiderAnalysis(this.project) : null;
    if (!a || !a.ok || a.stale) return null;
    const run = kind === 'rsc' ? this.spiderRunOf(this.leveled) : null;
    if (kind === 'rsc' && !run) return null;
    const sum = run ? run.summary : a.project, finish = run ? run.finish : a.finish, fmt = this.spiderFmt();
    return { dur: Math.round(sum.durPlanD * 10) / 10, durH: Math.round(sum.durPlanH * 100) / 100, finish, finishText: fmt.dateLong(finish), kind: run ? 'rsc' : 'cpm' };
  },
  /** before / after of a pending proposal on the Spider engine: the edited project is carried into the Spider source (io/spiderEdit.js) and, with a Spider RSC plan
   *  on screen, levelled again with the same options. null when the edit cannot be carried (the day-grid estimate stands) */
  spiderProposalImpact(this: any, proposal: Record<string, any> | null | undefined): any {
    const sv = this.agentSpider();
    if (!sv || !proposal) return null;
    try {
      const p = this.project;
      const edited = proposal.project || (proposal.structural ? Agent.applyStructural(p, proposal.structural) : Agent.applyEdits(p, proposal.edits || []));
      const syn = syncSpiderSource(edited);
      if (syn.unsupported.length) return null;
      const a1 = spiderAnalysis(syn.project); if (!a1 || !a1.ok || a1.stale) return null;
      const fmt = this.spiderFmt();
      if (sv.sd.kind === 'rsc') {
        const c = this.calcState().level, o = { field: c.field, direction: c.direction, variant: c.variant }, before = sv.sd.run.summary.durPlanD;
        // NFR-003: from 2,000 activities the levelling of the edited project leaves the page (spider worker); the proposal is shown without
        // its impact line and the line lands on the message when the worker answers, unless the schedule changed meanwhile (dropped).
        if (p.activities.length >= BIG && proposal.id) {
          levelAsync(syn.project, o).then((r1: any) => { if (r1.ok && this.project === p) this.patchProposalImpact(proposal.id, spiderImpact({ before, after: r1.summary.durPlanD, fmt, finishMs: r1.finish })); }, () => {});
          return 'later';
        }
        const r1 = runSpiderLevel(syn.project, o);
        if (!r1.ok || !r1.summary) return null;
        return spiderImpact({ before, after: r1.summary.durPlanD, fmt, finishMs: r1.finish });
      }
      return spiderImpact({ before: sv.sd.a.project.durPlanD, after: a1.project.durPlanD, fmt, finishMs: a1.finish });
    } catch { return null; }
  },

  // ---------- values for the screens ----------
  /** the KPI cards read the Spider numbers: duration = working time with an activity executing, finish to the minute */
  spiderKpiPatch(this: any, kpis: Array<Record<string, any>>, sd: { a: Record<string, any>; run: Record<string, any> | null; kind: 'cpm' | 'rsc' }): void {
    const fmt = this.spiderFmt(), A = sd.a, rsc = sd.kind === 'rsc';
    const sum = rsc ? sd.run!.summary : A.project, finish = rsc ? sd.run!.finish : A.finish, start = rsc ? sd.run!.start : (A.project && A.project.ES);
    const pcKey = A.net.options.projCal, dayH = (A.net.calMeta[pcKey] || {}).hoursPerDay || 8;
    const get = (k: string) => kpis.find((x) => x.key === k);
    const r1 = (x: number) => Math.round(x * 10) / 10, r2 = (x: number) => Math.round(x * 100) / 100;
    const dur = get('dur'), fin = get('finish'), cp = get('cpm');
    if (dur && sum) { dur.value = String(r1(sum.durPlanD)); dur.unit = 'wd'; dur.sub = tr('spider.kpi_dur_sub', { h: r2(sum.durPlanH), elapsed: start != null ? r1((finish - start) / 86400000) : '—' }); }
    if (fin && finish != null) { fin.value = fmt.date(finish); fin.sub = rsc ? tr('spider.kpi_finish_rsc') : tr('spider.kpi_finish_cpm'); fin.subColor = null; }
    if (cp) {
      const d = rsc ? (sd.run!.workingH - sd.run!.cpmWorkingH) / dayH : 0;
      cp.value = (d >= 0 ? '+' : '\u2212') + r1(Math.abs(d)); cp.unit = 'wd'; cp.color = d > 0 ? '#B4451F' : '#2F6B4F';
      cp.sub = rsc ? tr('spider.kpi_cpm_rsc', { h: r2(sd.run!.cpmWorkingH) }) : tr('spider.kpi_cpm_cpm');
    }
  },

  spiderVals(this: any, st: Record<string, any>): Record<string, any> | null {
    const p = this.project;
    if (!p || p.key !== 'custom') return null;
    const avail = this.calcAvail(), prof = this.calcProfile(), has = !!p.spiderSource;
    if (!has && !avail.xer) return null; // nothing to switch between
    const a = has ? spiderAnalysis(p) : null;
    const c = this.calcState(), run = this.spiderRunOf(this.leveled);
    const profiles = availableProfiles(avail).map((k) => ({ key: k, label: this.calcProfileLabel(k), on: k === prof, onClick: () => this.setCalcProfile(k) }));
    const stale = prof === 'spider' ? this.spiderStaleInfo() : null;
    const fmt = this.spiderFmt();
    const fields = LEVEL_FIELDS.map((k: string) => ({ key: k, label: tr('spider.field_' + k), on: c.level.field === k, onClick: () => this.spiderSetLevelOption({ field: k }) }));
    const dirs = ['asc', 'desc'].map((k) => ({ key: k, label: tr('spider.dir_' + k), on: c.level.direction === k, onClick: () => this.spiderSetLevelOption({ direction: k }) }));
    const rr = run ? {
      finish: fmt.dateLong(run.finish), workingH: Math.round(run.workingH * 100) / 100, cpmH: Math.round(run.cpmWorkingH * 100) / 100,
      links: run.links.length, rcCritical: run.resourceCritical.length, picked: run.picked ? tr('spider.picked', { field: tr('spider.field_' + run.picked.field), dir: tr('spider.dir_' + run.picked.direction) }) : null,
      variants: run.variants ? run.variants.map((v: any) => ({ key: v.name, name: v.name, h: Math.round(v.workingUnits / (3600000 / run.unit) * 100) / 100 })) : null,
      title: run.optimised ? tr('spider.level_opt') : run.picked ? tr('spider.level_best') : tr('spider.level_rsc'), hasDrag: !!run.drag,
      optimised: run.optimised ? tr('spider.opt_detail', { base: run.optimised.base, baseH: Math.round(run.optimised.baseWorkingUnits / (3600000 / run.unit) * 100) / 100, n: run.optimised.evaluated, seed: run.optimised.seed, feasible: run.optimised.feasible ? tr('spider.opt_feasible') : tr('spider.opt_infeasible') }) : null,
    } : null;
    return {
      p6: this.p6Status(), // P6 profile only: { checked, reason, text } - checked false = the day-grid numbers are on screen
      has, profile: prof, profileLabel: this.calcProfileLabel(prof), profiles, canSwitch: profiles.length > 1, active: prof === 'spider' && !!a && a.ok,
      varLoad: has ? uncoveredVarLoad(p.spiderSource, varLoadMode(p)) : { n: 0, items: [] }, // variable-load assignments the leveller does not book as a range: shown as a warning chip
      stamp: this.calcStamp(), stale, edits: a && a.ok ? a.edits : 0, warnings: a && a.ok ? (a.warnings || []).slice(0, 8) : [],
      error: a && !a.ok ? a.error : null,
      onProfile: (k: CalcProfileKey) => this.setCalcProfile(k),
      onRebuild: () => this.spiderRebuild(), onUseDay: () => this.setCalcProfile('day'), onUndo: this._undo ? () => this.undo() : null,
      level: has ? {
        available: prof === 'spider' && !!a && a.ok, on: !!run, fields, dirs, run: rr,
        open: st.menu === 'level', onToggle: () => this.setState((s: any) => ({ menu: s.menu === 'level' ? null : 'level', exportOpen: false, twOpen: false })),
        onAdvance: () => this.spiderLevelRun({ variant: 'advance' }), onBest: () => this.spiderLevelRun({ variant: 'best' }), onOptimise: () => this.spiderLevelRun({ variant: 'optimise' }), onClear: () => this.spiderLevelClear(),
        onDrag: () => this.spiderRscDragRun(),
        dragJob: this._spDragJob ? { subscribe: this._spDragJob.subscribe, get: this._spDragJob.get, onCancel: () => this.spiderRscDragCancel() } : null,
        variant: c.level.variant,
      } : null,
    };
  },
  /** the Spider parity card of the Validation tab: the live calculation against the values Spider exported in the file (null: no Spider source).
   *  modes.cpm = the Spider CPM against the exported dates / floats / drag; modes.rsc = the Spider RSC plan against a file calculated with resource levelling */
  spiderParityVals(this: any): Record<string, any> | null {
    const p = this.project;
    if (!p || !p.spiderSource) return null;
    const a = spiderAnalysis(p); if (!a || !a.ok) return null;
    const ds = this.spiderDragState();
    if (this._spPar && this._spPar.key === a && this._spPar.ds === ds && this._spPar.pending === ds.pending && this._spPar.disp === this.spiderFmt().disp) return this._spPar.val;
    const fmt = this.spiderFmt();
    const h2 = (x: number) => (Math.round(x * 100) / 100) + ' h';
    const show = (m: Record<string, any>) => (m.kind === 'date' ? (m.live == null ? '—' : fmt.dateLong(m.live)) : m.kind === 'flag' ? String(m.live) : h2(m.live));
    const showExp = (m: Record<string, any>) => (m.kind === 'date' ? fmt.dateLong(m.exp) : m.kind === 'flag' ? String(m.exp) : h2(m.exp));
    const shape = (par: Record<string, any>, extra: Record<string, any> = {}) => ({
      state: par.state, pct: par.pct, tolH: par.tolH, activities: par.activities, edits: par.edits, hasDrag: par.hasDrag, dragPending: !!extra.dragPending, error: par.error || null,
      staleExport: par.staleExport ? { dataDate: fmt.dateLong(par.staleExport.dataDate), exportedStart: fmt.dateLong(par.staleExport.exportedStart), n: par.staleExport.n, of: par.staleExport.of } : null,
      fields: PARITY_FIELDS.map((f: string) => ({ key: f, label: tr('spider.pf_' + f), ok: par.fields[f] ? par.fields[f][0] : 0, n: par.fields[f] ? par.fields[f][1] : 0 })).filter((x: any) => x.n > 0),
      project: par.project.map((x: any) => ({ key: x.f, label: tr('spider.pp_' + x.f), ok: x.ok, live: x.kind === 'date' ? fmt.dateLong(x.live) : h2(x.live), exp: x.kind === 'date' ? fmt.dateLong(x.exp) : h2(x.exp) })),
      misses: par.rows.filter((r: any) => !r.ok).slice(0, 40).map((r: any) => ({ key: r.code, code: r.code, name: r.name, misses: r.misses.map((m: any) => ({ f: m.f, live: show(m), exp: showExp(m), d: m.kind === 'flag' ? '' : (Math.round(m.d * 100) / 100) + ' h' })) })),
      nMiss: par.rows.filter((r: any) => !r.ok).length, ...extra,
    });
    const cpm = spiderParity(p, { tolH: 0.5, drag: ds.array || null });
    if (!cpm) return null;
    // NFR-003: the levelled trial is up to twelve RSC runs; from 2,000 activities they run in the offPage worker. Until the answer lands the card shows the CPM
    // mode alone and says the levelled plan is on its way (`rscPending`); an answer for a schedule that changed is dropped.
    let rscPar: any = null, rscPending = false;
    if (p.activities.length >= BIG) {
      const hit = this._spRsc && this._spRsc.p === p ? this._spRsc : null;
      if (hit && hit.done) rscPar = hit.par;
      else {
        rscPending = true;
        if (!hit) {
          const mine: Record<string, any> = this._spRsc = { p, done: false, par: null };
          import('../workspace/logic/offPage.js').then((m) => m.offPage('parityRsc', [p, { tolH: 0.5 }], () => spiderParityRsc(p, { tolH: 0.5 })))
            .then((par: unknown) => { if (this._spRsc === mine) { mine.done = true; mine.par = par; this._spPar = null; this.forceUpdate(); } }, () => { if (this._spRsc === mine) { mine.done = true; this._spPar = null; this.forceUpdate(); } });
        }
      }
    } else rscPar = spiderParityRsc(p, { tolH: 0.5 });
    const modes = { cpm: shape(cpm, { dragPending: ds.pending, ...(rscPending ? { optionsLabel: tr('spider.parity_rsc_wait') } : {}) }), rsc: rscPar ? shape(rscPar, { optionsLabel: tr('spider.parity_rsc_with', { field: tr('spider.field_' + rscPar.options.field), dir: tr('spider.dir_' + rscPar.options.direction) }) }) : null };
    // a file calculated with resource levelling is compared with the levelled plan; anything else with the CPM
    const mode = modes.rsc && modes.rsc.state === 'passed' && modes.cpm.state !== 'passed' ? 'rsc' : 'cpm';
    const val = { mode, modes, rscPending };
    this._spPar = { key: a, ds, pending: ds.pending, disp: fmt.disp, val };
    return val;
  },
};

export { EDIT_KINDS };
