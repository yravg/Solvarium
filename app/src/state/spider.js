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
import { spiderAnalysis } from '../analysis/parity/api.js';
import { computeSpiderDrag } from '../analysis/parity/spiderDrag.js';
import { spiderParity, spiderParityRsc, PARITY_FIELDS } from '../analysis/parity/spiderParity.js';
import { runSpiderLevel, levelledForApp, cpmForApp, LEVEL_FIELDS } from '../analysis/parity/spiderLevel.js';
import { startRscDrag } from '../analysis/parity/spiderDragPool.js';
import { syncSpiderSource, EDIT_KINDS } from '../io/spiderEdit.js';
import { projectToSpiderJSON, reduceSpiderSource, spiderFingerprint, spiderResourceFingerprint, spiderVariableLoad } from '../io/spider.js';
import { availableProfiles, effectiveProfile, saveSpiderCalc, loadSpiderCalc } from '../projects/spiderCalc.js';
import { fmtDate as fmtMoment, DEFAULT_UNITS } from '../analysis/parity/units.js';
import { tr } from '../i18n/index.js';
import { normalizeSettings } from '../analysis/gantt/settings.js';

const PROFILE_KEY = { day: 'spider.profile_day', spider: 'spider.profile_spider', p6: 'spider.profile_p6' };
const NO_LEVEL = Object.freeze({ on: false, field: 'start', direction: 'asc', variant: 'advance' });
const runs = new WeakMap(); // leveled plan (day-grid shape) -> the Spider run that made it

export const spiderActions = {
  // ---------- the calculation profile ----------
  calcState() { return this._calc || (this._calc = { profile: null, level: { ...NO_LEVEL } }); },
  calcAvail() {
    const p = this.project, c = this._custom;
    if (!p || p.key !== 'custom') return { spider: false, xer: false };
    const a = p.spiderSource ? spiderAnalysis(p) : null;
    return { spider: !!(a && a.ok), xer: !!(c && c.xer) };
  },
  calcProfile() { return this.project && this.project.key === 'custom' ? effectiveProfile(this.calcState().profile, this.calcAvail()) : 'day'; },
  calcProfileLabel(p) { return tr(PROFILE_KEY[p || this.calcProfile()] || PROFILE_KEY.day); },
  spiderOn() { return this.calcProfile() === 'spider'; },
  /** the line every export and report carries: what drove the dates */
  calcStamp() {
    const prof = this.calcProfile(), a = this.project && this.project.spiderSource ? spiderAnalysis(this.project) : null;
    const parts = [tr('spider.stamp', { profile: this.calcProfileLabel(prof) })];
    const run = this.spiderRunOf(this.leveled);
    if (prof === 'spider' && run) parts.push(run.picked ? tr('spider.stamp_best') : tr('spider.stamp_rsc', { field: tr('spider.field_' + run.options.field), dir: tr('spider.dir_' + run.options.direction) }));
    if (prof === 'p6') { const mv = this.minuteView(); if (!mv || !mv.passed) parts.push(tr('spider.stamp_p6_unchecked')); }
    if (prof === 'spider' && a && a.ok && a.stale) parts.push(tr('spider.stamp_stale'));
    else if (prof === 'spider' && a && a.ok && a.edits) parts.push(tr('spider.stamp_edits', { n: a.edits }));
    return parts.join(' · ');
  },
  setCalcProfile(profile) {
    if (!availableProfiles(this.calcAvail()).includes(profile) || profile === this.calcProfile()) return;
    const c = this.calcState(), wasOn = c.level.on;
    c.profile = profile;
    const run = this.spiderRunOf(this.leveled);
    if (profile !== 'spider' && run) { this.leveled = null; this.levelEvents = null; this._critCache = null; this._opt = null; }
    this._relevelPending = profile === 'spider' && wasOn; // the run below puts the plan on screen; until then "on" stays as saved
    this.calcPersist();
    this._relevelPending = false;
    this.pushUpdate('data', tr('spider.updated_profile'), this.calcProfileLabel(profile));
    this.setState(s => ({ calcRev: (s.calcRev || 0) + 1, display: profile !== 'spider' && run ? 'cpm' : s.display, menu: null, twOpen: false, anim: run && profile !== 'spider' ? { ...s.anim, phase: 'idle', playing: false, cursor: 0 } : s.anim }));
    if (profile === 'spider' && wasOn) this.spiderLevelRun({}, { silent: true });
  },
  calcPersist() {
    const a = this._custom && this._custom.proj, p = this.project;
    if (!a || !this.projApi || !p || !p.spiderSource) return;
    const c = this.calcState(), run = this.spiderRunOf(this.leveled);
    // under the Spider profile "on" is what is on screen; under another profile the choice is kept, so switching back levels again
    if (this.calcProfile() === 'spider' && !(c.level.on && !run && this._relevelPending)) c.level.on = !!run;
    try {
      saveSpiderCalc(this.projApi, a.cutoffId, { profile: c.profile, level: { ...c.level } });
    } catch { /* the version is read-only or storage is full: the choice stays for this session */ }
  },
  /** after a project or version is opened (initDataset 'custom'): read the saved choice back and re-level when the Spider plan was on */
  calcRestore() {
    const a = this._custom && this._custom.proj, p = this.project;
    this._calc = { profile: null, level: { ...NO_LEVEL } };
    if (!p || !p.spiderSource) return;
    let rec = null;
    if (a && this.projApi && !this._calcFresh) rec = loadSpiderCalc(this.projApi, a.cutoffId);
    if (rec) this._calc = { profile: rec.profile, level: { ...rec.level } };
    this._calcFresh = false;
    if (this.calcProfile() === 'spider' && this._calc.level.on) this.spiderLevelRun({}, { silent: true });
  },

  // ---------- the Spider view ----------
  spiderRunOf(plan) { return plan ? runs.get(plan) || null : null; },
  /** the Spider view of the schedule on screen, or null (other profile, a crash step, a search in progress, an AIRL plan) */
  spiderDisplay(dd) {
    if (!this.spiderOn() || !dd || dd.crashed) return null;
    const a = this.project.spiderSource ? spiderAnalysis(this.project) : null;
    if (!a || !a.ok) return null;
    if (dd.kind === 'cpm') return { a, run: null, kind: 'cpm' };
    if (dd.kind === 'airl' && this.state.anim.phase !== 'placing' && this.state.anim.phase !== 'searching') {
      const run = this.spiderRunOf(this.leveled);
      if (run && this.leveled === dd.res) return { a, run, kind: 'rsc' };
    }
    return null;
  },
  /** moments in the header's display unit (Days · hh:mm · hh:mm:ss) */
  spiderFmt() {
    const disp = ((this.state.an || {}).parity || {}).display || DEFAULT_UNITS.display;
    return { disp, date: (ms) => fmtMoment(ms, disp, { year4: false }), dateLong: (ms) => fmtMoment(ms, disp, { year4: true }) };
  },
  /** the day-grid shape of the Spider CPM (bars, critical set, makespan), cached per analysis and day 0 */
  spiderCpmDays(a) {
    const day0 = this.startUTC(), k = this._spCpm;
    if (k && k.a === a && k.day0 === day0 && k.p === this.project) return k.out;
    const out = cpmForApp(this.project, a, { day0 });
    this._spCpm = { a, day0, p: this.project, out };
    return out;
  },
  /** the CPM every check reads (DCMA health, the health report): the Spider CPM in the day-grid shape under the Spider profile, else the day-grid baseline */
  cpmForView() {
    const base = this.baseline;
    if (!this.spiderOn() || !base) return base;
    const a = this.project.spiderSource ? spiderAnalysis(this.project) : null;
    if (!a || !a.ok || a.stale) return base;
    if (this._spView && this._spView.a === a && this._spView.base === base && this._spView.day0 === this.startUTC()) return this._spView.out;
    const d = this.spiderCpmDays(a);
    if (!d) return base;
    const TF = { ...base.TF };
    for (const act of this.project.activities) { const r = a.byCode.get(act.id); if (r && r.tfD != null) TF[act.id] = r.critical ? 0 : r.tfD; }
    const out = { ...base, S: { ...base.S, ...d.S }, F: { ...base.F, ...d.F }, ES: { ...(base.ES || base.S), ...d.S }, EF: { ...(base.EF || base.F), ...d.F }, TF, critical: d.critical, makespan: d.makespan };
    this._spView = { a, base, day0: this.startUTC(), out };
    return out;
  },
  /** CPM drag of every activity (hours, days), computed after the first render (it re-solves the CPM once per activity) */
  spiderDragState() {
    const a = this.project && this.project.spiderSource ? spiderAnalysis(this.project) : null;
    if (!a || !a.ok) return { map: null, pending: false };
    const cal = normalizeSettings(this.state.gantt || {}).dragCal; // the drag calendar option of the Gantt (F06): the activity's own, the project's or 24 h
    const d = this._spDrag;
    if (d && d.a === a && d.cal === cal) return d;
    const st = { a, cal, map: null, array: null, pending: true };
    this._spDrag = st;
    setTimeout(() => {
      try {
        const r = computeSpiderDrag(a.net, { calendar: cal });
        const m = new Map();
        a.net.tasks.forEach((t, i) => { if (r.hours[i] != null) m.set(t.code, { h: r.hours[i], d: r.days[i] }); });
        st.map = m; st.array = r.hours;
      } catch { st.map = new Map(); }
      st.pending = false;
      if (this._spDrag === st) this.forceUpdate();
    }, 0);
    return st;
  },

  // ---------- Spider RSC levelling ----------
  /** Level with Spider's resource-constrained scheduling (Advance) or SchedMate's best of variants; replaces the leveled plan, one Undo step */
  spiderLevelRun(opts = {}, { silent = false } = {}) {
    if (!this.project || !this.project.spiderSource) return;
    if (this._spDragJob) this.spiderRscDragCancel(); // the plan it was computing for is replaced
    const c = this.calcState();
    const o = { field: c.level.field, direction: c.level.direction, variant: c.level.variant, ...opts };
    const t0 = performance.now();
    const run = runSpiderLevel(this.project, o);
    if (!run.ok) { this.toastUndo(tr('spider.level_failed', { reason: run.error || '' })); return; }
    if (!silent) this.snapUndo('Spider RSC');
    const plan = levelledForApp(this.project, run, { day0: this.startUTC() });
    runs.set(plan, run);
    this.leveled = plan; this.levelEvents = plan.events; this._critCache = null; this._opt = null; this._dragCache = {};
    c.level = { on: true, ...run.options };
    this.calcPersist();
    if (!silent) {
      const h = Math.round(run.workingH * 100) / 100;
      this.toastUndo(tr('spider.level_done', { name: run.picked ? tr('spider.level_best') : tr('spider.level_rsc'), h, cpm: Math.round(run.cpmWorkingH * 10) / 10, ms: Math.round(performance.now() - t0) }));
      this.pushUpdate('level', run.picked ? tr('spider.level_best') : tr('spider.level_rsc'), tr('spider.level_detail', { finish: this.spiderFmt().dateLong(run.finish), links: run.links.length }));
    }
    this.setState(s => ({ display: 'airl', calcRev: (s.calcRev || 0) + 1, menu: null, anim: { ...s.anim, phase: 'idle', playing: false, cursor: plan.events.length } }));
  },
  spiderLevelClear() {
    if (!this.spiderRunOf(this.leveled)) return;
    if (this._spDragJob) this.spiderRscDragCancel();
    this.snapUndo('Spider RSC');
    this.leveled = null; this.levelEvents = null; this._critCache = null;
    this.calcState().level.on = false;
    this.calcPersist();
    this.setState(s => ({ display: 'cpm', calcRev: (s.calcRev || 0) + 1, menu: null, anim: { ...s.anim, phase: 'idle', playing: false, cursor: 0 } }));
  },
  spiderSetLevelOption(patch) {
    const c = this.calcState();
    c.level = { ...c.level, ...patch };
    this.calcPersist();
    this.setState(s => ({ calcRev: (s.calcRev || 0) + 1 }));
  },
  /** RSC drag of the levelled plan: removal + re-levelling, computed on request. One levelling per activity (0.7 / 4.4 / 29 s at 200 / 500 / 1000 activities on one
   *  thread), so it runs in Web Workers, or in short slices on the page when none can start, with a progress bar and Cancel (analysis/parity/spiderDragPool.js). */
  spiderRscDragRun() {
    const run = this.spiderRunOf(this.leveled);
    if (!run || this._spDragJob) return;
    // progress goes to the bar through its own subscription (useSyncExternalStore in SpiderDragBar): the whole app is NOT re-rendered per report
    const listeners = new Set();
    const job = { run, handle: null, snap: { done: 0, total: 0, pct: 0, mode: null }, listeners, subscribe: (f) => { listeners.add(f); return () => listeners.delete(f); }, get: () => job.snap };
    const set = (patch) => { job.snap = { ...job.snap, ...patch }; for (const f of listeners) f(); };
    this._spDragJob = job;
    const end = () => { if (this._spDragJob === job) this._spDragJob = null; };
    const bump = () => this.setState(s => ({ calcRev: (s.calcRev || 0) + 1 }));
    this.setState({ menu: null });
    job.handle = startRscDrag(run, {
      onProgress: (d, t) => set({ done: d, total: t, pct: t ? Math.round((d / t) * 100) : 0 }),
      onDone: (m) => {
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
  spiderRscDragCancel() {
    const job = this._spDragJob; if (!job) return;
    this._spDragJob = null;
    job.handle.cancel();
    this.toastUndo(tr('spider.rscdrag_cancelled'));
    this.setState(s => ({ calcRev: (s.calcRev || 0) + 1 }));
  },

  // ---------- edits keep the Spider source live ----------
  /** every editor of the day-grid project passes the edited project through here: the Spider source follows (io/spiderEdit.js) */
  spiderSyncEdit(project) {
    if (!project || !project.spiderSource) return project;
    try { return syncSpiderSource(project).project; } catch { return project; }
  },
  spiderStaleInfo() {
    const p = this.project, a = p && p.spiderSource ? spiderAnalysis(p) : null;
    if (!a || !a.ok || !a.stale) return null;
    if (this._spStale && this._spStale.p === p) return this._spStale.info;
    let unsupported = [];
    try { unsupported = syncSpiderSource(p).unsupported; } catch { /* reported as unknown below */ }
    const kinds = [...new Set(unsupported.map(u => u.kind))];
    const info = { kinds, items: unsupported.slice(0, 20), n: unsupported.length };
    this._spStale = { p, info };
    return info;
  },
  /** the one-click fix of a stale Spider view: rebuild the Spider source from the (edited) day grid. Calendars become the day grid's (8 h days). */
  spiderRebuild() {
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
      this.setState(s => ({ editRev: s.editRev + 1, calcRev: (s.calcRev || 0) + 1, display: 'cpm' }));
      this.calcPersist();
    } catch (e) { this.toastUndo(tr('spider.rebuild_failed', { reason: (e && e.message) || String(e) })); }
  },

  /** a header click on the Gantt table: ascending, descending, off */
  gtSortBy(key) {
    const g = normalizeSettings(this.state.gantt || {});
    if (g.sortKey !== key) { this.gtSet('sortKey', key); this.gtSet('sortDir', 'asc'); }
    else if (g.sortDir === 'asc') this.gtSet('sortDir', 'desc');
    else { this.gtSet('sortKey', null); this.gtSet('sortDir', 'asc'); }
  },
  /** why a levelled activity starts when it does, as text: the resource that held it and the activity holding it, or the logic link that fixed the start */
  spiderDelayText(row) {
    const d = row && row.delay; if (!d) return '';
    if (d.kind === 'resource') return tr('spider.delay_res', { res: d.resourceName || d.resource, by: d.blocker, d: Math.round((d.delayMs / 86400000) * 10) / 10 });
    return d.driver ? tr('spider.delay_logic', { pred: d.driver.pred, type: d.driver.type }) : '';
  },

  // ---------- values for the screens ----------
  /** the KPI cards read the Spider numbers: duration = working time with an activity executing, finish to the minute */
  spiderKpiPatch(kpis, sd) {
    const fmt = this.spiderFmt(), A = sd.a, rsc = sd.kind === 'rsc';
    const sum = rsc ? sd.run.summary : A.project, finish = rsc ? sd.run.finish : A.finish, start = rsc ? sd.run.start : (A.project && A.project.ES);
    const pcKey = A.net.options.projCal, dayH = (A.net.calMeta[pcKey] || {}).hoursPerDay || 8;
    const get = (k) => kpis.find(x => x.key === k);
    const r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100;
    const dur = get('dur'), fin = get('finish'), cp = get('cpm');
    if (dur && sum) { dur.value = String(r1(sum.durPlanD)); dur.unit = 'wd'; dur.sub = tr('spider.kpi_dur_sub', { h: r2(sum.durPlanH), elapsed: start != null ? r1((finish - start) / 86400000) : '—' }); }
    if (fin && finish != null) { fin.value = fmt.date(finish); fin.sub = rsc ? tr('spider.kpi_finish_rsc') : tr('spider.kpi_finish_cpm'); fin.subColor = null; }
    if (cp) {
      const d = rsc ? (sd.run.workingH - sd.run.cpmWorkingH) / dayH : 0;
      cp.value = (d >= 0 ? '+' : '\u2212') + r1(Math.abs(d)); cp.unit = 'wd'; cp.color = d > 0 ? '#B4451F' : '#2F6B4F';
      cp.sub = rsc ? tr('spider.kpi_cpm_rsc', { h: r2(sd.run.cpmWorkingH) }) : tr('spider.kpi_cpm_cpm');
    }
  },

  spiderVals(st) {
    const p = this.project;
    if (!p || p.key !== 'custom') return null;
    const avail = this.calcAvail(), prof = this.calcProfile(), has = !!p.spiderSource;
    if (!has && !avail.xer) return null; // nothing to switch between
    const a = has ? spiderAnalysis(p) : null;
    const c = this.calcState(), run = this.spiderRunOf(this.leveled);
    const profiles = availableProfiles(avail).map(k => ({ key: k, label: this.calcProfileLabel(k), on: k === prof, onClick: () => this.setCalcProfile(k) }));
    const stale = prof === 'spider' ? this.spiderStaleInfo() : null;
    const fmt = this.spiderFmt();
    const fields = LEVEL_FIELDS.map(k => ({ key: k, label: tr('spider.field_' + k), on: c.level.field === k, onClick: () => this.spiderSetLevelOption({ field: k }) }));
    const dirs = ['asc', 'desc'].map(k => ({ key: k, label: tr('spider.dir_' + k), on: c.level.direction === k, onClick: () => this.spiderSetLevelOption({ direction: k }) }));
    const rr = run ? {
      finish: fmt.dateLong(run.finish), workingH: Math.round(run.workingH * 100) / 100, cpmH: Math.round(run.cpmWorkingH * 100) / 100,
      links: run.links.length, rcCritical: run.resourceCritical.length, picked: run.picked ? tr('spider.picked', { field: tr('spider.field_' + run.picked.field), dir: tr('spider.dir_' + run.picked.direction) }) : null,
      variants: run.variants ? run.variants.map(v => ({ key: v.name, name: v.name, h: Math.round(v.workingUnits / (3600000 / run.unit) * 100) / 100 })) : null,
      title: run.picked ? tr('spider.level_best') : tr('spider.level_rsc'), hasDrag: !!run.drag,
    } : null;
    return {
      has, profile: prof, profileLabel: this.calcProfileLabel(prof), profiles, canSwitch: profiles.length > 1, active: prof === 'spider' && !!a && a.ok,
      varLoad: has ? spiderVariableLoad(p.spiderSource) : { n: 0, items: [] }, // assignments with a load that varies over time: not modelled, shown as a warning chip
      stamp: this.calcStamp(), stale, edits: a && a.ok ? a.edits : 0, warnings: a && a.ok ? (a.warnings || []).slice(0, 8) : [],
      error: a && !a.ok ? a.error : null,
      onProfile: (k) => this.setCalcProfile(k),
      onRebuild: () => this.spiderRebuild(), onUseDay: () => this.setCalcProfile('day'), onUndo: this._undo ? () => this.undo() : null,
      level: has ? {
        available: prof === 'spider' && !!a && a.ok, on: !!run, fields, dirs, run: rr,
        open: st.menu === 'level', onToggle: () => this.setState(s => ({ menu: s.menu === 'level' ? null : 'level', exportOpen: false, twOpen: false })),
        onAdvance: () => this.spiderLevelRun({ variant: 'advance' }), onBest: () => this.spiderLevelRun({ variant: 'best' }), onClear: () => this.spiderLevelClear(),
        onDrag: () => this.spiderRscDragRun(),
        dragJob: this._spDragJob ? { subscribe: this._spDragJob.subscribe, get: this._spDragJob.get, onCancel: () => this.spiderRscDragCancel() } : null,
        variant: c.level.variant,
      } : null,
    };
  },
  /** the Spider parity card of the Validation tab: the live calculation against the values Spider exported in the file (null: no Spider source).
   *  modes.cpm = the Spider CPM against the exported dates / floats / drag; modes.rsc = the Spider RSC plan against a file calculated with resource levelling */
  spiderParityVals() {
    const p = this.project;
    if (!p || !p.spiderSource) return null;
    const a = spiderAnalysis(p); if (!a || !a.ok) return null;
    const ds = this.spiderDragState();
    if (this._spPar && this._spPar.key === a && this._spPar.ds === ds && this._spPar.pending === ds.pending && this._spPar.disp === this.spiderFmt().disp) return this._spPar.val;
    const fmt = this.spiderFmt();
    const h2 = (x) => (Math.round(x * 100) / 100) + ' h';
    const show = (m) => (m.kind === 'date' ? (m.live == null ? '—' : fmt.dateLong(m.live)) : m.kind === 'flag' ? String(m.live) : h2(m.live));
    const showExp = (m) => (m.kind === 'date' ? fmt.dateLong(m.exp) : m.kind === 'flag' ? String(m.exp) : h2(m.exp));
    const shape = (par, extra = {}) => ({
      state: par.state, pct: par.pct, tolH: par.tolH, activities: par.activities, edits: par.edits, hasDrag: par.hasDrag, dragPending: !!extra.dragPending, error: par.error || null,
      fields: PARITY_FIELDS.map(f => ({ key: f, label: tr('spider.pf_' + f), ok: par.fields[f] ? par.fields[f][0] : 0, n: par.fields[f] ? par.fields[f][1] : 0 })).filter(x => x.n > 0),
      project: par.project.map(x => ({ key: x.f, label: tr('spider.pp_' + x.f), ok: x.ok, live: x.kind === 'date' ? fmt.dateLong(x.live) : h2(x.live), exp: x.kind === 'date' ? fmt.dateLong(x.exp) : h2(x.exp) })),
      misses: par.rows.filter(r => !r.ok).slice(0, 40).map(r => ({ key: r.code, code: r.code, name: r.name, misses: r.misses.map(m => ({ f: m.f, live: show(m), exp: showExp(m), d: m.kind === 'flag' ? '' : (Math.round(m.d * 100) / 100) + ' h' })) })),
      nMiss: par.rows.filter(r => !r.ok).length, ...extra,
    });
    const cpm = spiderParity(p, { tolH: 0.5, drag: ds.array || null });
    if (!cpm) return null;
    const rscPar = spiderParityRsc(p, { tolH: 0.5 });
    const modes = { cpm: shape(cpm, { dragPending: ds.pending }), rsc: rscPar ? shape(rscPar, { optionsLabel: tr('spider.parity_rsc_with', { field: tr('spider.field_' + rscPar.options.field), dir: tr('spider.dir_' + rscPar.options.direction) }) }) : null };
    // a file calculated with resource levelling is compared with the levelled plan; anything else with the CPM
    const mode = modes.rsc && modes.rsc.state === 'passed' && modes.cpm.state !== 'passed' ? 'rsc' : 'cpm';
    const val = { mode, modes };
    this._spPar = { key: a, ds, pending: ds.pending, disp: fmt.disp, val };
    return val;
  },
};

export { EDIT_KINDS };
