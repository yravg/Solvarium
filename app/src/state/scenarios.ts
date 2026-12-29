// Updates feed, scenarios and change baseline persistence (per project + version), and schedule health from the active metric set. Mixed into App (T-08-01).
import * as Agent from '../agent/agent.js';
import { cpmWithCalc } from '../workspace/logic/calcEngine.js';
import { DS_LABEL, lsRead } from './shared.ts';
import { activeScheme } from '../analysis/quality/schemeStore.ts';
import { dcmaSummary, runHealth, schemeLabel } from '../agent/dcma.js';
import { loopBlock } from '../analysis/quality/integrity.ts';
import { logAudit } from '../projects/auditLog.ts';
import { scenarioLimit } from '../util/userPrefs.ts';
import { keepList, persistList } from '../workspace/logic/scenarioStore.js';
import { scenarioMeta } from '../workspace/logic/scenarioOps.js';
import { stripCarry, pickCarry } from '../workspace/logic/carry.js';
import { finishDayOf } from '../util/finishDay.js';
import { commitEdit } from './commit.ts';
import { tr } from '../i18n/index.js';
import {
  computeProposalValueMeta,
  evaluateProjectValue,
  evaluateValueDistribution,
  resolvePlan,
} from '../analysis/value/valueFunction.js';
import type { MethodGroup } from './mixin.ts';

export interface ChangeBaselineRow {
  dur: number;
  S: number | undefined;
  F: number | undefined;
  tf: number | undefined;
}

export interface ChangeBaseline {
  makespan: number;
  byId: Record<string, ChangeBaselineRow>;
  criticalIds: string[];
}

export interface DcmaCheckOutcome {
  blocked?: unknown;
  findings?: unknown[];
  c?: { pass: number; warn: number; fail: number; na?: number };
  label?: string;
}

function buildEditedProposalProject(baseProj: Record<string, any> | null | undefined, proposal: Record<string, any> | null | undefined): Record<string, any> | null {
  if (!baseProj || !proposal) return null;
  if (proposal.project) return proposal.project;
  if (proposal.structural) return Agent.applyStructural(baseProj, proposal.structural);
  if (Array.isArray(proposal.edits) && proposal.edits.length > 0) return Agent.applyEdits(baseProj, proposal.edits);
  return null;
}

export { pruneScenarios } from '../workspace/logic/scenarioStore.js'; // FEAT-28: one rule for the cap and the storage quota

export const scenarioActions: MethodGroup = {
  // ---------- updates feed (append-only, newest first) ----------
  // A recorded P6 parity result no longer describes the open version once its data changes.
  parityStale(this: any, reason: string): void {
    const c = this._custom && this._custom.proj;
    if (!c || !c.cutoffId || !this.projApi) return;
    try { if (this.projApi.markParityStale(c.cutoffId, reason)) this.projLoad(); } catch { /* version gone */ }
  },
  pushUpdate(this: any, kind: string, title: string, detail?: string, tag?: string): void { // tag: 'auto' marks an Accept the agent made itself (AGT-003), so the Changes views show auto vs accepted
    this.setState((s: any) => ({ updates: [{ t: Date.now() + Math.random(), kind, title, detail: detail || '', when: new Date(), ...(tag ? { tag } : {}) }, ...s.updates].slice(0, 60) }));
  },
  // ---------- scenarios (PlanLab-style named forks) ----------
  // Entry: { id, name, parent, creator ('user' | 'agent'), dataDate, createdAt, project, base, order, orderRule, changeBaseline, wasLeveled,
  //   prompt? (the agent's what-if sentence), and the Excel scenario book fields any creator may set (workspace/logic/scenarioOps.js scenarioBook):
  //   variantOf? (id of the scenario this one is the weather / monsoon variant of) + variant: 'weather', simop? (SIMOP note), note? (one-line description) }.
  // Stored per project + version. Calendars hold typed arrays, so they are
  // dropped and rebuilt on restore with the same wd5/all7 recipe accept uses.
  // The retained Spider source (project.spiderSource, io/spider.js) is dropped too: it can be large, and a scenario is an edited copy
  // that the Spider file no longer describes; the version it was forked from keeps the source.
  scenarioKey(this: any): string { const t = this.agentProjectTag(); return 'airl.scenarios.v1:' + t.project + '|' + t.version + '|' + this.project.name; },
  saveScenarios(this: any): void {
    // SCN-001: unlimited unless the user set a cap (F80); a full browser store drops the oldest and the F80 window says so (scenariosDropped).
    // FEAT-28: neither the cap nor the quota drops a pinned scenario, the active one, or one another scenario is forked from / a variant of;
    // what the cap drops is said once on the Updates feed instead of vanishing silently.
    const all: any[] = this.scenarios || [], list: any[] = keepList(all, scenarioLimit(), this.activeScenarioId);
    if (list.length < all.length) { const kept = new Set(list.map(s => s.id)), gone = all.filter(s => !kept.has(s.id)); this.scenarios = list; try { this.pushUpdate('data', tr('scenarios.pruned', { n: gone.length }), gone.map(s => s.name).join(', ')); } catch { /* no feed (node) */ } }
    const r = persistList(list, {
      key: this.scenarioKey(), activeId: this.activeScenarioId, write: (k: string, text: string) => localStorage.setItem(k, text),
      serialize: (l: any[]) => JSON.stringify(l.map(s => ({
        ...s, day0: s.day0 ?? s.project.calendars[s.project.defaultCal].day0, project: { ...s.project, calendars: undefined, spiderSource: undefined, ext: stripCarry(s.project.ext) },
      }))),
    });
    this.scenariosDropped = r.dropped;
  },
  loadScenarios(this: any): any[] { return lsRead(this.scenarioKey(), []); },
  cloneProject(p: Record<string, any>): Record<string, any> {
    return {
      ...p,
      activities: (p.activities || []).map((a: any) => ({
        ...a,
        preds: (a.preds || []).map((x: any) => ({ ...x })),
        req: { ...(a.req || {}) },
        codes: a.codes ? [...a.codes] : undefined,
        crash: a.crash ? { ...a.crash } : null,
      })),
      resources: (p.resources || []).map((r: any) => ({ ...r })),
    };
  },
  snapshotChangeBaseline(this: any, project: Record<string, any>, sched: Record<string, any>): ChangeBaseline {
    const byId: Record<string, ChangeBaselineRow> = {};
    const crit: Set<string> = this.baseline?.critical || new Set();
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
  computeFullProposalValueMeta(this: any, proposal: Record<string, any> | null | undefined, afterOverridePlan: any = null): any {
    if (!proposal || proposal.dash || proposal.action || !this.project) return null;
    const acts = this.project.activities || [];
    if (!acts.length || acts.length >= 500) return null;
    const edited = buildEditedProposalProject(this.project, proposal);
    if (!edited || !Array.isArray(edited.activities)) return null;
    const totalDur = edited.activities.reduce((s: number, a: any) => s + Math.max(0, Number(a.dur) || 0), 0);
    const horizon = Math.max(this.project.horizon || 0, Math.ceil(totalDur * 1.6) + 20);
    const propProj = { ...edited, horizon, calendars: this.project.calendars };
    try {
      const S = this.schedule ? this.schedule() : null;
      const basePlan = (this.leveled && this.leveled.ok && this.leveled.mode !== 'spider-rsc') ? this.leveled : ((this.baseline && this.baseline.ok) ? this.baseline : (S ? S.cpm(this.project) : null));
      const propPlan = afterOverridePlan || (S ? S.cpm(propProj) : null);
      return computeProposalValueMeta(this.project, basePlan, propProj, propPlan);
    } catch {
      return null;
    }
  },
  attachProposalImpact(this: any, proposal: Record<string, any> | null | undefined): any {
    if (!proposal || !this.project || !this.E) return proposal;
    const spImpact = this.spiderProposalImpact ? this.spiderProposalImpact(proposal) : null; // a Spider project: before / after from the Spider engine (state/spider.js)
    if (spImpact === 'later') return proposal; // NFR-003: a large Spider RSC plan: the impact arrives from the worker through patchProposalImpact
    if (spImpact) {
      const spVm = proposal.valueMeta || this.computeFullProposalValueMeta(proposal);
      return { ...proposal, impact: spImpact, ...(spVm ? { valueMeta: spVm } : {}) };
    }
    const unit = this.unit();
    // UX-17: cost and resource overload (resource-days above capacity) beside the finish, in the card's mini table
    const measure = (sched: any, proj: any): { cost: number | null; over: number } => {
      let cost: number | null = null; try { cost = Math.round(this.schedule().costs(proj, sched).total); } catch { cost = null; }
      let over = 0; for (const r of proj.resources || []) { const u = sched.usage && sched.usage[r.id]; if (u) for (let t = 0; t <= sched.makespan && t < u.length; t++) if (u[t] > r.cap) over++; } return { cost, over };
    };
    const est = Agent.estimateProposalImpact as (...args: any[]) => any;
    const impact = est(
      this.project, proposal, (proj: any) => this.schedule().cpm(proj), (res: any) => this.span(res), measure,
    );
    if (!impact) return proposal;
    impact.finishLabel = this.fmtDate(finishDayOf(impact.makespanAfter));
    impact.unit = unit;
    // UX-03: the planner is looking at the levelled plan (LEVELED · AIRL): quote the impact against it, CPM beside it. From 2,000 activities the
    // levelling would block the page (NFR-003), so the line stays CPM there and says so by carrying no `plan`.
    const lev = this.leveled && this.leveled.ok && this.leveled.mode !== 'spider-rsc' && this.project.activities.length < 2000 ? this.leveled : null;
    if (lev) {
      const S = this.schedule(), n = this.project.activities.length;
      let levAfter: any = null;
      const lv = est(this.project, proposal, (proj: any) => {
        if (proj === this.project) return lev;
        levAfter = S.level(proj.activities.length === n && (this.order || []).length === n ? this.order : S.order(proj, 'LST'), proj);
        return levAfter;
      }, (res: any) => this.span(res), measure);
      if (lv) {
        const vmLev = proposal.valueMeta || this.computeFullProposalValueMeta(proposal, levAfter);
        return { ...proposal, impact: { ...lv, finishLabel: this.fmtDate(finishDayOf(lv.makespanAfter)), unit, plan: 'AIRL', cpm: { before: impact.before, after: impact.after, delta: impact.delta } }, ...(vmLev ? { valueMeta: vmLev } : {}) };
      }
    }
    const valueMeta = proposal.valueMeta || this.computeFullProposalValueMeta(proposal);
    return { ...proposal, impact, ...(valueMeta ? { valueMeta } : {}) };
  },
  forkAgentProposalWhatIf(this: any, msgT: unknown): Record<string, any> | null {
    if (!this.project) return null;
    const msgs: any[] = (this.state && this.state.agent && this.state.agent.msgs) || [];
    const idx = msgs.findIndex((m) => m && m.proposal && (m.t === msgT || m.proposal.id === msgT));
    if (idx < 0) return null;
    const proposal = msgs[idx].proposal;
    if (proposal.dash || proposal.action) return null;
    const baseCopy = this.cloneProject(this.project);
    const edited = buildEditedProposalProject(baseCopy, proposal);
    if (!edited) return null;
    const totalDur = (edited.activities || []).reduce((s: number, a: any) => s + Math.max(0, Number(a.dur) || 0), 0);
    const horizon = Math.max(this.project.horizon || 0, Math.ceil(totalDur * 1.6) + 20);
    const forkedProject = { ...this.cloneProject(edited), horizon, calendars: this.project.calendars };
    const S = this.schedule ? this.schedule() : null;
    const solvedPlan = (S && typeof S.cpm === 'function') ? S.cpm(forkedProject) : resolvePlan(forkedProject, null);
    const list: any[] = Array.isArray(this.scenarios) ? this.scenarios : [];
    const startISO = (this.state && this.state.startDate) || this.project.startDate || '2026-06-15';
    const rawName = proposal.scenarioName || proposal.summary || 'What-If Fork';
    const meta = (scenarioMeta as (l: any[], o: Record<string, unknown>) => any)(list, {
      name: String(rawName).slice(0, 64),
      creator: 'agent',
      dataDate: startISO,
      parent: this.activeScenarioId || null,
    });
    const evNow = evaluateProjectValue(forkedProject, solvedPlan);
    const dist = (forkedProject.activities || []).length < 500
      ? evaluateValueDistribution(forkedProject, solvedPlan, {}, { iterations: 120 })
      : null;
    const vm = proposal.valueMeta || null;
    const entry = {
      ...meta,
      prompt: proposal.summary || rawName,
      note: proposal.summary || '',
      project: forkedProject,
      base: this.cloneProject(this.project).activities,
      order: ((solvedPlan && solvedPlan.order) || this.order || []).slice(),
      orderRule: this.orderRule || 'LST',
      changeBaseline: this.changeBaseline || null,
      wasLeveled: false,
      res: solvedPlan,
      valueEval: {
        expectedV: vm && Number.isFinite(vm.afterEV) ? vm.afterEV : (dist ? dist.expectedV : evNow.projections.joint.value),
        value: evNow.projections.joint.value,
        finishWd: evNow.finishWd,
        pTarget: vm && Number.isFinite(vm.afterPTarget) ? vm.afterPTarget : (dist ? dist.pTarget : 100),
        bufferPct: vm && Number.isFinite(vm.bufferPct) ? vm.bufferPct : (dist ? dist.bufferConsumedPct : 0),
      },
    };
    this.scenarios = [...list, entry];
    if (typeof this.saveScenarios === 'function') this.saveScenarios();
    if (typeof this.setState === 'function') {
      this.setState((s: any) => {
        const curMsgs = (s && s.agent && Array.isArray(s.agent.msgs)) ? s.agent.msgs.slice() : [];
        const hit = curMsgs.findIndex((m: any) => m && m.proposal && (m.t === msgT || m.proposal.id === msgT));
        if (hit >= 0) {
          curMsgs[hit] = {
            ...curMsgs[hit],
            proposal: {
              ...curMsgs[hit].proposal,
              forkedScenarioId: entry.id,
              forkedScenarioName: entry.name,
            },
          };
        }
        return {
          ...(s || {}),
          scenRev: ((s && s.scenRev) || 0) + 1,
          ...(s && s.agent ? { agent: { ...s.agent, msgs: curMsgs } } : {}),
        };
      });
    }
    if (typeof this.pushUpdate === 'function') {
      try { this.pushUpdate('data', tr('ws.vbp.fork_update_title'), entry.name); } catch { void 0; }
    }
    return entry;
  },
  /** the impact line of a pending proposal, when it was made off the page (state/spider.js spiderProposalImpact). The worker may answer before the
   *  reply is on the thread (agentReply holds it for the step animation): then the line waits here and agentPush puts it on the message. */
  patchProposalImpact(this: any, id: string, impact: unknown): void {
    this.setState((s: any) => {
      const i = s.agent.msgs.findIndex((m: any) => m.proposal && m.proposal.id === id);
      if (i < 0) { (this._lateImpact ||= new Map()).set(id, impact); return null; }
      if (s.agent.msgs[i].proposal.status !== 'pending') return null;
      const msgs = s.agent.msgs.slice();
      msgs[i] = { ...msgs[i], proposal: { ...msgs[i].proposal, impact } };
      return { agent: { ...s.agent, msgs } };
    });
  },
  lateProposalImpact(this: any, msg: Record<string, any>): Record<string, any> {
    const id = msg && msg.proposal && msg.proposal.id, late: Map<string, unknown> | undefined = this._lateImpact;
    if (!id || !late || !late.has(id)) return msg;
    const impact = late.get(id); late.delete(id);
    return msg.proposal.status === 'pending' && !msg.proposal.impact ? { ...msg, proposal: { ...msg.proposal, impact } } : msg;
  },
  restoreScenario(this: any, id: string): void {
    const sc = (this.scenarios || []).find((s: any) => s.id === id);
    if (!sc) return;
    const prev = this.project;
    if (!this.activeScenarioId) this._scenarioBase = { project: prev, order: (this.order || []).slice(), orderRule: this.orderRule, changeBaseline: this.changeBaseline || null }; // FEAT-28: the way back
    let proj = this.cloneProject(sc.project);
    // a scenario keeps no Spider source once stored (saveScenarios drops it): the open project's source follows the scenario's edits instead
    if (prev && prev.ext) proj = { ...proj, ext: { ...pickCarry(prev.ext), ...(proj.ext || {}) } }; // the table / JSON carry (workspace/logic/carry.js) is not stored with a scenario either
    if (prev && prev.spiderSource && !proj.spiderSource) proj = this.spiderSyncEdit({ ...proj, spiderSource: prev.spiderSource, spiderFp: prev.spiderFp, spiderFpR: prev.spiderFpR });
    if (!proj.calendars) {
      const h = proj.horizon, E = this.E;
      proj.calendars = { wd5: E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], sc.day0, h), all7: E.makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], sc.day0, h) };
    }
    // the one commit path (state/commit.ts): no undo step, the scenario's own order, no re-level, as before
    const r = commitEdit(this, 'Scenario restored', proj, {
      undo: false, sync: false, toast: false, relevel: false, order: (sc.order || []).slice(), orderRule: sc.orderRule || 'LST',
      view: (s) => ({ scenRev: (s.scenRev || 0) + 1 }), parity: 'scenario restored',
      update: (cpm) => ['accepted', 'Scenario restored · ' + sc.name, proj.activities.length + ' activities · CPM ' + this.span(cpm) + this.unit()],
    });
    if (!r.ok) { this.toastUndo('Scenario not restored: ' + r.error); return; }
    this.changeBaseline = sc.changeBaseline || null;
    this.activeScenarioId = id;
  },
  /** FEAT-28: back to the schedule that was open before the first scenario switch (no version reopen); false when there is none */
  restoreBase(this: any): boolean {
    const b = this._scenarioBase; if (!b || !this.activeScenarioId) return false;
    this.project = b.project; this.order = b.order; this.orderRule = b.orderRule || 'LST'; this.changeBaseline = b.changeBaseline;
    this.baseline = cpmWithCalc(this.project, this.E.solveCPM);
    this.leveled = null; this.levelEvents = null; this._opt = null; this._dragCache = {}; this._critCache = null; this._draft = null;
    this.activeScenarioId = null; this._scenarioBase = null;
    this.stopLoop();
    this.setState((s: any) => ({
      display: 'cpm', anim: { ...s.anim, phase: 'idle', playing: false, cursor: 0 }, editRev: s.editRev + 1, selection: null, draft: null, draftErrors: [],
      convRev: s.convRev + 1, scenRev: (s.scenRev || 0) + 1, lastMove: null, dragLab: { ...s.dragLab, zeroed: null, results: {} },
    }));
    this.parityStale('base schedule restored');
    this.pushUpdate('accepted', tr('scenarios.base_restored'), this.project.activities.length + ' activities · CPM ' + this.span(this.baseline) + this.unit());
    return true;
  },
  setChangeBaselineNow(this: any): void {
    if (!this.project || !this.baseline) return;
    if (this.wsBind) this.wsBind({ trigger: 'baseline_before' }); // script bindings (S-03): the save goes on at once
    this.changeBaseline = this.snapshotChangeBaseline(this.project, this.curSchedule());
    this.setState((s: any) => ({ scenRev: (s.scenRev || 0) + 1 }));
    this.pushUpdate('data', 'Change baseline set', 'Gantt Change column vs current schedule');
    if (this.wsBind) this.wsBind({ trigger: 'baseline_after' });
  },
  // ---------- schedule health = the active metric set (T-24-09, T-26-11) ----------
  activeScheme(this: any): any {
    const st = this.state, c = this._custom;
    return activeScheme({
      an: st.an, isDemo: st.datasetKey === 'construction' || !this.project, project: this.project,
      store: c && c.proj ? { openId: c.proj.id } : null, meta: { name: c && c.proj ? '' : st.datasetKey === 'custom' && c ? '⬆ ' + String(st.customName || 'imported').replace(/.[^.]*$/, '').slice(0, 12) + ' · ' + (st.customKind || 'SM') : DS_LABEL[st.datasetKey] || st.datasetKey },
    }); // = switchLabel, the Metrics view's attach key
  },
  // Audit trail row for a DCMA run (projects/auditLog.ts). Project / version are the open saved version when there is one. Never throws.
  auditDcma(this: any, label: string, findings: unknown[], c: { pass: number; warn: number; fail: number }): void {
    try {
      const pr = this._custom && this._custom.proj;
      logAudit('dcma', {
        project: pr ? pr.code : (this.project && this.project.name) || null, version: pr ? pr.label : null, subject: 'DCMA 14-point',
        result: c.fail ? 'fail' : c.warn ? 'warn' : 'pass', message: label + ' · ' + c.pass + ' pass · ' + c.warn + ' warn · ' + c.fail + ' fail', checks: findings.length,
      });
    } catch { /* the trail never blocks a run */ }
  },
  runDcmaChecks(this: any): DcmaCheckOutcome | undefined {
    if (!this.state.ready) return undefined;
    const blocked = loopBlock(this.project);
    if (blocked) {
      this.setState({ dcma: null, dcmaBlocked: true });
      this.pushUpdate('dcma', 'DCMA checks blocked', blocked.text);
      return { blocked };
    }
    const scheme = this.activeScheme(), label = schemeLabel(scheme);
    const findings = runHealth(this.project, this.cpmForView(), scheme, this.healthOpts()); // the Spider CPM and the Spider / RCS profile under the Spider profile
    const c = dcmaSummary(findings);
    this.setState({ dcma: findings, dcmaScheme: label, dcmaBlocked: false });
    this.pushUpdate('dcma', 'Health checks run · ' + label, `${c.pass} pass · ${c.warn} warn · ${c.fail} fail`);
    this.auditDcma(label, findings, c);
    return { findings, c, label };
  },
};
