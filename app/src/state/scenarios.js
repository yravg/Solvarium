// Updates feed, scenarios and change baseline persistence (per project + version), and schedule health from the active metric set. Mixed into App (T-08-01).
import * as Agent from '../agent/agent.js';
import { DS_LABEL, lsRead, lsWrite } from './shared.js';
import { activeScheme } from '../analysis/quality/schemeStore.js';
import { dcmaSummary, runHealth, schemeLabel } from '../agent/dcma.js';
import { loopBlock } from '../analysis/quality/integrity.js';
import { logAudit } from '../projects/auditLog.js';
import { userPref } from '../util/userPrefs.js';
import { stripCarry, pickCarry } from '../workspace/logic/carry.js';

export const scenarioActions = {
  // ---------- updates feed (append-only, newest first) ----------
  // A recorded P6 parity result no longer describes the open version once its data changes.
  parityStale(reason) {
    const c = this._custom && this._custom.proj;
    if (!c || !c.cutoffId || !this.projApi) return;
    try { if (this.projApi.markParityStale(c.cutoffId, reason)) this.projLoad(); } catch { /* version gone */ }
  },
  pushUpdate(kind, title, detail, tag) { // tag: 'auto' marks an Accept the agent made itself (AGT-003), so the Changes views show auto vs accepted
    this.setState(s => ({ updates: [{ t: Date.now() + Math.random(), kind, title, detail: detail || '', when: new Date(), ...(tag ? { tag } : {}) }, ...s.updates].slice(0, 60) }));
  },
  // ---------- scenarios (PlanLab-style named forks) ----------
  // Entry: { id, name, parent, creator ('user' | 'agent'), dataDate, createdAt, project, base, order, orderRule, changeBaseline, wasLeveled,
  //   prompt? (the agent's what-if sentence), and the Excel scenario book fields any creator may set (workspace/logic/scenarioOps.js scenarioBook):
  //   variantOf? (id of the scenario this one is the weather / monsoon variant of) + variant: 'weather', simop? (SIMOP note), note? (one-line description) }.
  // Stored per project + version. Calendars hold typed arrays, so they are
  // dropped and rebuilt on restore with the same wd5/all7 recipe accept uses.
  // The retained Spider source (project.spiderSource, io/spider.js) is dropped too: it can be large, and a scenario is an edited copy
  // that the Spider file no longer describes; the version it was forked from keeps the source.
  scenarioKey() { const t = this.agentProjectTag(); return 'airl.scenarios.v1:' + t.project + '|' + t.version + '|' + this.project.name; },
  saveScenarios() {
    lsWrite(this.scenarioKey(), (this.scenarios || []).slice(-Math.max(1, Math.min(50, userPref('backups', 10) | 0))).map(s => ({
      ...s, day0: s.day0 ?? s.project.calendars[s.project.defaultCal].day0, project: { ...s.project, calendars: undefined, spiderSource: undefined, ext: stripCarry(s.project.ext) },
    })));
  },
  loadScenarios() { return lsRead(this.scenarioKey(), []); },
  cloneProject(p) {
    return {
      ...p,
      activities: (p.activities || []).map(a => ({
        ...a,
        preds: (a.preds || []).map(x => ({ ...x })),
        req: { ...(a.req || {}) },
        codes: a.codes ? [...a.codes] : undefined,
        crash: a.crash ? { ...a.crash } : null,
      })),
      resources: (p.resources || []).map(r => ({ ...r })),
    };
  },
  snapshotChangeBaseline(project, sched) {
    const byId = {};
    const crit = this.baseline?.critical || new Set();
    const tfMap = this.baseline?.TF || {};
    for (const a of project.activities || []) {
      byId[a.id] = { dur: a.dur, S: sched.S?.[a.id], F: sched.F?.[a.id], tf: tfMap[a.id] };
    }
    return {
      makespan: sched.makespan,
      byId,
      criticalIds: [...crit],
    };
  },
  attachProposalImpact(proposal) {
    if (!proposal || !this.project || !this.E) return proposal;
    const spImpact = this.spiderProposalImpact ? this.spiderProposalImpact(proposal) : null; // a Spider project: before / after from the Spider engine (state/spider.js)
    if (spImpact === 'later') return proposal; // NFR-003: a large Spider RSC plan: the impact arrives from the worker through patchProposalImpact
    if (spImpact) return { ...proposal, impact: spImpact };
    const unit = this.unit();
    // UX-17: cost and resource overload (resource-days above capacity) beside the finish, in the card's mini table
    const measure = (sched, proj) => { let cost = null; try { cost = Math.round(this.schedule().costs(proj, sched).total); } catch { /* no cost model */ }
      let over = 0; for (const r of proj.resources || []) { const u = sched.usage && sched.usage[r.id]; if (u) for (let t = 0; t <= sched.makespan && t < u.length; t++) if (u[t] > r.cap) over++; } return { cost, over }; };
    const impact = Agent.estimateProposalImpact(
      this.project, proposal, (proj) => this.schedule().cpm(proj), (res) => this.span(res), measure,
    );
    if (!impact) return proposal;
    impact.finishLabel = this.fmtDate(impact.makespanAfter);
    impact.unit = unit;
    // UX-03: the planner is looking at the levelled plan (LEVELED · AIRL): quote the impact against it, CPM beside it. From 2,000 activities the
    // levelling would block the page (NFR-003), so the line stays CPM there and says so by carrying no `plan`.
    const lev = this.leveled && this.leveled.ok && this.leveled.mode !== 'spider-rsc' && this.project.activities.length < 2000 ? this.leveled : null;
    if (lev) {
      const S = this.schedule(), n = this.project.activities.length;
      const lv = Agent.estimateProposalImpact(this.project, proposal, (proj) => (proj === this.project ? lev : S.level(proj.activities.length === n && (this.order || []).length === n ? this.order : S.order(proj, 'LST'), proj)), (res) => this.span(res), measure);
      if (lv) return { ...proposal, impact: { ...lv, finishLabel: this.fmtDate(lv.makespanAfter), unit, plan: 'AIRL', cpm: { before: impact.before, after: impact.after, delta: impact.delta } } };
    }
    return { ...proposal, impact };
  },
  /** the impact line of a pending proposal, when it was made off the page (state/spider.js spiderProposalImpact). The worker may answer before the
   *  reply is on the thread (agentReply holds it for the step animation): then the line waits here and agentPush puts it on the message. */
  patchProposalImpact(id, impact) {
    this.setState(s => {
      const i = s.agent.msgs.findIndex(m => m.proposal && m.proposal.id === id);
      if (i < 0) { (this._lateImpact ||= new Map()).set(id, impact); return null; }
      if (s.agent.msgs[i].proposal.status !== 'pending') return null;
      const msgs = s.agent.msgs.slice();
      msgs[i] = { ...msgs[i], proposal: { ...msgs[i].proposal, impact } };
      return { agent: { ...s.agent, msgs } };
    });
  },
  lateProposalImpact(msg) {
    const id = msg && msg.proposal && msg.proposal.id, late = this._lateImpact;
    if (!id || !late || !late.has(id)) return msg;
    const impact = late.get(id); late.delete(id);
    return msg.proposal.status === 'pending' && !msg.proposal.impact ? { ...msg, proposal: { ...msg.proposal, impact } } : msg;
  },
  restoreScenario(id) {
    const sc = (this.scenarios || []).find(s => s.id === id);
    if (!sc) return;
    const prev = this.project;
    this.project = this.cloneProject(sc.project);
    // a scenario keeps no Spider source once stored (saveScenarios drops it): the open project's source follows the scenario's edits instead
    if (prev && prev.ext) this.project = { ...this.project, ext: { ...pickCarry(prev.ext), ...(this.project.ext || {}) } }; // the table / JSON carry (workspace/logic/carry.js) is not stored with a scenario either
    if (prev && prev.spiderSource && !this.project.spiderSource) this.project = this.spiderSyncEdit({ ...this.project, spiderSource: prev.spiderSource, spiderFp: prev.spiderFp, spiderFpR: prev.spiderFpR });
    if (!this.project.calendars) {
      const h = this.project.horizon, E = this.E;
      this.project.calendars = { wd5: E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], sc.day0, h), all7: E.makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], sc.day0, h) };
    }
    this.baseline = this.E.solveCPM(this.project);
    this.order = (sc.order || []).slice();
    this.orderRule = sc.orderRule || 'LST';
    this.leveled = null; this.levelEvents = null; this._opt = null; this._dragCache = {}; this._critCache = null;
    this.changeBaseline = sc.changeBaseline || null;
    this.activeScenarioId = id;
    this.stopLoop();
    this.setState(s => ({
      display: 'cpm',
      anim: { ...s.anim, phase: 'idle', playing: false, cursor: 0 },
      editRev: s.editRev + 1, selection: null, draft: null, draftErrors: [],
      convRev: s.convRev + 1, scenRev: (s.scenRev || 0) + 1, lastMove: null,
      dragLab: { ...s.dragLab, zeroed: null, results: {} },
    }));
    this.parityStale('scenario restored');
    this.pushUpdate('accepted', 'Scenario restored · ' + sc.name, this.project.activities.length + ' activities · CPM ' + this.span(this.baseline) + this.unit());
  },
  setChangeBaselineNow() {
    if (!this.project || !this.baseline) return;
    this.changeBaseline = this.snapshotChangeBaseline(this.project, this.curSchedule());
    this.setState(s => ({ scenRev: (s.scenRev || 0) + 1 }));
    this.pushUpdate('data', 'Change baseline set', 'Gantt Change column vs current schedule');
  },
  // ---------- schedule health = the active metric set (T-24-09, T-26-11) ----------
  activeScheme() {
    const st = this.state, c = this._custom;
    return activeScheme({ an: st.an, isDemo: st.datasetKey === 'construction' || !this.project, project: this.project,
      store: c && c.proj ? { openId: c.proj.id } : null, meta: { name: c && c.proj ? '' : st.datasetKey === 'custom' && c ? '⬆ ' + String(st.customName || 'imported').replace(/.[^.]*$/, '').slice(0, 12) + ' · ' + (st.customKind || 'SM') : DS_LABEL[st.datasetKey] || st.datasetKey } }); // = switchLabel, the Metrics view's attach key
  },
  // Audit trail row for a DCMA run (projects/auditLog.js). Project / version are the open saved version when there is one. Never throws.
  auditDcma(label, findings, c) {
    try {
      const pr = this._custom && this._custom.proj;
      logAudit('dcma', { project: pr ? pr.code : (this.project && this.project.name) || null, version: pr ? pr.label : null, subject: 'DCMA 14-point',
        result: c.fail ? 'fail' : c.warn ? 'warn' : 'pass', message: label + ' · ' + c.pass + ' pass · ' + c.warn + ' warn · ' + c.fail + ' fail', checks: findings.length });
    } catch { /* the trail never blocks a run */ }
  },
  runDcmaChecks() {
    if (!this.state.ready) return;
    const blocked = loopBlock(this.project);
    if (blocked) {
      this.setState({ dcma: null, dcmaBlocked: true });
      this.pushUpdate('dcma', 'DCMA checks blocked', blocked.text);
      return { blocked };
    }
    const scheme = this.activeScheme(), label = schemeLabel(scheme);
    const findings = runHealth(this.project, this.cpmForView(), scheme); // the Spider CPM under the Spider profile
    const c = dcmaSummary(findings);
    this.setState({ dcma: findings, dcmaScheme: label, dcmaBlocked: false });
    this.pushUpdate('dcma', 'Health checks run · ' + label, `${c.pass} pass · ${c.warn} warn · ${c.fail} fail`);
    this.auditDcma(label, findings, c);
    return { findings, c, label };
  },
};
