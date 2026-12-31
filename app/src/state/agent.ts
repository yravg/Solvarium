// Scheduling agent: model setup and test, the accuracy benchmark, replies, chat sessions, forks, the knowledge network and query answering. Mixed into App (T-08-01).
import * as Agent from '../agent/agent.ts';
import { confirmDialog } from '../util/appDialog.ts';
import { MODES_SAMPLE } from '../agent/samples/modesSample.ts';
import { buildAssuranceNarrative, dcmaHealthScore, runHealth } from '../agent/dcma.js';
import { buildBrain, chipNodeIds, refsFor } from '../agent/brain.ts';
import { memoryRefs } from '../agent/memory/index.ts';
import { buildGrounding, normalizeArgs, providerFor } from '../agent/models.js';
import { buildProcessingSteps, modeReply } from '../agent/steps.ts';
import { buildProjectSummary } from '../agent/projectSummary.ts';
import { classifyQuery } from '../agent/templates.ts';
import { compressIntro, compressReduceLine, diagnoseDrivingWording } from '../agent/wording.ts';
import { answerSpiderQuery } from '../agent/spiderAnswers.ts';
import { scheduleApi } from '../agent/scheduleApi.ts';
import { finishDayOf, actFinishDay, actStartDay, spanDays } from '../util/finishDay.js';
import { tr } from '../i18n/index.js';
import type { MethodGroup } from './mixin.ts';

export interface AgentMessage {
  role: string;
  text?: string;
  chips?: Array<Record<string, any>>;
  refs?: Array<Record<string, any>>;
  proposal?: Record<string, any> | null;
  t?: number;
  [k: string]: any;
}

export const agentActions: MethodGroup = {
  // AGT-001: the agent reads, solves and writes the plan only through this object (agent/scheduleApi.js)
  schedule(this: any): any { return this._schedule || (this._schedule = scheduleApi(this)); },
  // ---------- scheduling agent (chat → deterministic proposals → replan) ----------
  agentPush(this: any, msg: AgentMessage): number {
    // functional updates throughout: several agent setStates land in one React
    // batch, so object-form updates computed from this.state would clobber
    // each other
    let m: AgentMessage = this.lateProposalImpact ? this.lateProposalImpact(msg) : msg; // NFR-003: an impact line the worker made while the reply was held
    if (msg.role === 'agent' && !msg.refs && this.lessons) {
      const tag = { ...this.agentProjectTag(), dataDate: this.agentDataDate() }; // WF-T07: the 'dd' of the version chip is the data date, not day 0
      const lessons = this.lessons.forNodes(chipNodeIds(tag.project, msg.chips || [])).filter((l: Record<string, any>) => l.session !== this.state.agent.sessionId).slice(-3);
      const text = lessons.length ? `Earlier on this scope: ${lessons.length} accepted change${lessons.length > 1 ? 's' : ''} (see references).\n` + msg.text : msg.text;
      m = { ...msg, text, refs: refsFor({ tag, chips: (msg.chips || []) as any, lessons, text: msg.text }) };
    }
    const isEditProposal = (p: Record<string, any> | null | undefined): boolean => !!(p && !p.action && !p.dash && !p.planOnly && (p.structural || (Array.isArray(p.edits) && p.edits.length > 0) || (Array.isArray(p.rows) && p.rows.length > 0)));
    const mem = (msg.role === 'agent' && isEditProposal(msg.proposal) && this._agentTurn && this._agentTurn.mem) || []; // agent memory: similar earlier edits on similar projects
    if (mem.length) m = { ...m, text: `Earlier on similar projects: ${mem.length} edit${mem.length > 1 ? 's' : ''} (see references).\n` + m.text, refs: [...(m.refs || []), ...memoryRefs(mem)] };
    const t = m.t || Date.now() + Math.random();
    this.setState((s: any) => ({ agent: { ...s.agent, msgs: [...s.agent.msgs, { ...m, t }] } }));
    // AGT-010 / AST-013: every number of the reply gets its source; a model's number that has none is flagged (agent/sources.js)
    if (m.role === 'agent') import('../agent/sources.ts').then((S) => S.annotate(this, t)).catch(() => {});
    return t;
  },
  // HOM-014 Stop, the one call of Home and Assist: the running turn ends now (agent/turn.js aborts its model call, drops its late replies)
  agentStop(this: any): boolean {
    const turn = this._agentTurn;
    if (!turn || !turn.stop) return false;
    turn.stop();
    this._agentTurn = null;
    this.setState((s: any) => ({ agent: { ...s.agent, busy: false, busySteps: [], stream: '' } }));
    this.agentPush({ role: 'agent', text: tr('ws.ag.stopped'), chips: [], refs: [], mode: 'rules', stopped: true });
    return true;
  },
  agentSetBusy(this: any, b: boolean): void { this.setState((s: any) => ({ agent: { ...s.agent, busy: b } })); },
  // Model layer: patch = { on, providerId, provider: { id, baseUrl, apiKey, model, disconnect } }.
  // A provider is usable once its Test succeeded (connected).
  async agentModelSet(this: any, patch: Record<string, any>): Promise<void> {
    try {
      const cfg = await this.modelStore.save(patch);
      // a model pick from a card: remember when, so the card can show "Model saved · hh:mm"
      const pm = patch.provider && patch.provider.model ? { modelSaved: { ...(this.state.agent.modelSaved || {}), [patch.provider.id]: { model: patch.provider.model, at: Date.now() } } } : {};
      // a Save that goes through clears the refusal of an earlier Save on the same card
      const id = (patch.provider || {}).id;
      this.setState((s: any) => {
        const tests = { ...(s.agent.modelTests || {}) };
        if (id && tests[id] && tests[id].ok === false && !tests[id].at) delete tests[id];
        return { agent: { ...s.agent, model: cfg, modelTests: tests, ...pm } };
      });
    } catch (e) {
      const id = (patch.provider || {}).id || patch.providerId;
      this.setState((s: any) => ({ agent: { ...s.agent, modelTests: { ...s.agent.modelTests, [id]: { ok: false, detail: e instanceof Error ? e.message : String(e) } } } }));
    }
  },
  async agentModelTest(this: any, id: string, patch?: Record<string, any>): Promise<Record<string, any>> {
    this.setState((s: any) => ({ agent: { ...s.agent, modelTests: { ...s.agent.modelTests, [id]: { busy: true } } } }));
    let r: Record<string, any>;
    try { r = await this.modelStore.test(id, patch); } catch (e) { r = { ok: false, detail: e instanceof Error ? e.message : String(e) }; }
    this.setState((s: any) => ({ agent: { ...s.agent, model: r.cfg || s.agent.model, modelTests: { ...s.agent.modelTests, [id]: { ok: r.ok, detail: r.detail || '', count: (r.models || []).length, account: r.account || '', at: Date.now() } } } }));
    return r;
  },
  // "Test chat" on a provider card: one real answer through the same route the chat uses (a sign-in or key check alone does not prove that)
  async agentModelPing(this: any, id: string): Promise<void> {
    const set = (ping: Record<string, unknown>) => this.setState((s: any) => ({ agent: { ...s.agent, modelTests: { ...s.agent.modelTests, [id]: { ...(s.agent.modelTests || {})[id], ping } } } }));
    set({ busy: true });
    const t = Date.now();
    try {
      const r = await this.modelStore.chat(id, '', 'Answer with one word.', [{ role: 'user', content: 'Say OK.' }]);
      set({ ok: true, s: ((Date.now() - t) / 1000).toFixed(1), text: String(r.text || JSON.stringify(r.toolArgs || '')).slice(0, 60) });
    } catch (e) { set({ ok: false, detail: e instanceof Error ? e.message : String(e) }); }
  },
  // Accuracy benchmark (evalset.js) on the built-in construction project:
  // the rule parser, the model alone (its tool args only), and the pipeline
  // the chat runs (model args checked by agent.js against the wording).
  async agentBench(this: any, id?: string): Promise<void> {
    const p = this.schedule().demo();
    const cpm = this.schedule().cpm(p);
    const edit = (r: any) => (r && r.ok ? { kind: r.kind, value: r.value, ids: [...new Set(r.proposal.edits.map((e: any) => e.activityId))] } : null);
    this.setState((s: any) => ({ agent: { ...s.agent, bench: { busy: true, id } } }));
    const [{ rulesAnswer, runEval }, { runBroad, broadRulesAnswer }] = await Promise.all([import('../agent/evalset.ts'), import('../agent/evalset.broad.ts')]);
    const rules = await runEval((q: string) => rulesAnswer(p, q));
    const broad = await runBroad((c: any) => broadRulesAnswer(p, c)); // the broad set (evalset.broad.js): rules path, scored apart from the 37 core cases
    let model: unknown = null, pipeline: unknown = null, error = '';
    if (id) {
      const prov = providerFor(this.state.agent.model, id);
      const replies: Record<string, any> = {};
      const ask = async (q: string) => {
        if (!(q in replies)) {
          const g = buildGrounding({ project: p, message: q, projectCode: 'CONSTRUCTION', cpm });
          replies[q] = await this.modelStore.chat(prov.id, prov.model, g.system, [{ role: 'user', content: q }]);
        }
        return replies[q];
      };
      try {
        model = await runEval(async (q: string) => {
          const out = await ask(q);
          if (!out.toolArgs) return null;
          const n = normalizeArgs(p, out.toolArgs, '');
          return edit(Agent.resolveEditIntent(p, '', n.filter, n));
        });
        pipeline = await runEval(async (q: string) => {
          const out = await ask(q);
          if (!out.toolArgs) return rulesAnswer(p, q);
          const n = normalizeArgs(p, out.toolArgs, q);
          return edit(Agent.resolveEditIntent(p, q, n.filter, n));
        });
      } catch (e) { error = e instanceof Error ? e.message : String(e); }
    }
    this.setState((s: any) => ({ agent: { ...s.agent, bench: { busy: false, id, rules, broad, model, pipeline, error } } }));
  },
  // PlanLab-style turn: the reply carries the template it was interpreted as,
  // the processing log and the elapsed time. A turn with a live trace (agentSend) keeps the steps it really ran, each ending where the
  // next began; other turns get the steps of their template.
  async agentReply(this: any, msg: AgentMessage, own: Record<string, any> | null = null): Promise<void> {
    msg = modeReply(msg, this.state.agent.chatMode);
    const turn = own || this._agentTurn;
    if (!turn) { this.agentPush(msg); return; }
    if (turn.stopped) return; // HOM-014
    const elapsedMs = Date.now() - turn.t0;
    const cls = classifyQuery(turn.text, { queryType: turn.queryType, structural: turn.structural, intentKind: turn.intentKind, hasProposal: !!msg.proposal });
    const tpl = buildProcessingSteps(turn.text, { templateId: cls.templateId, chips: msg.chips, hasProposal: !!msg.proposal, elapsedMs, structural: turn.structural, mode: msg.mode });
    const trList = turn.trace;
    const steps = trList ? [...trList.map((s: any, i: number) => ({ id: s.id, label: s.label, detail: s.detail, elapsedMs: Math.max(1, i + 1 < trList.length ? trList[i + 1].at : elapsedMs) })), ...tpl.filter((s: any) => s.team || s.merge).map((s: any) => ({ ...s, elapsedMs }))] : tpl;
    const t = this.agentPush({ ...msg, elapsedMs, template: cls.templateId, steps, tool: turn.tool, tier: turn.tier });
    if (msg.proposal && this.agentAutoApply) this.setState((s: any) => s, () => this.agentAutoApply(t)); // AGT-003: once the reply is in state (React batches agentPush), a valid Agent proposal goes through Accept in auto-apply mode
  },
  // ---------- agent sessions (history), forks, knowledge network ----------
  // Switching chats mid-reply would drop the pending reply into the other chat.
  agentSessionOpen(this: any, id: string): void {
    if (this.state.agent.busy) return;
    const s = this.sessions.get(id); if (!s) return;
    this.setState((st: any) => ({ agent: { ...st.agent, msgs: s.turns, sessionId: id, preset: s.preset || null, view: 'thread' } }));
  },
  // WF-T07: a Home drop + Send asks before the import is filed as a project; the session then carries the provisional tag ('custom') and its
  // proposals would read as expired. Filing the open file (state/projects.js) moves that session onto the filed project's tag.
  // the open schedule's data date as 'yyyy-mm-dd': the imported file's own (meta.dataDate, its day), else the open data day (state/projects.js), else day 0
  agentDataDate(this: any): string {
    const m = this.state.datasetKey === 'custom' && this._custom ? this._custom.meta || {} : {}, f = /^\d{4}-\d{2}-\d{2}/.test(String(m.dataDate || '')) ? String(m.dataDate).slice(0, 10) : '';
    return f || (this.projOpenDataIso && this.projOpenDataIso()) || this.state.startDate || '';
  },
  agentSessionRetag(this: any, prev: string): void {
    const id = this.state.agent.sessionId, s = id && this.sessions ? this.sessions.get(id) : null, tag = this.agentProjectTag();
    if (!s || s.project !== prev || tag.project === prev || !this.sessions.patch(id, { project: tag.project, version: tag.version })) return;
    this.setState((st: any) => ({ agent: { ...st.agent, sessRev: st.agent.sessRev + 1 } }));
  },
  agentSessionNew(this: any): any { return (!this.state.agent.busy && this.setState((s: any) => ({ homeRefs: [], homeCompare: null, agent: { ...s.agent, msgs: [], sessionId: null, preset: null, draft: '', draftRev: s.agent.draftRev + 1, draftRefs: [] } }))); },
  async agentSessionDelete(this: any, id: string): Promise<void> {
    if (this.state.agent.busy && this.state.agent.sessionId === id) return;
    if (!(await confirmDialog({ title: tr('ws.dlg.delete_chat_title'), message: tr('ws.dlg.delete_chat_msg'), confirmLabel: tr('ws.dlg.delete'), tone: 'danger', testid: 'agent-chat-delete' }))) return;
    if (this.state.agent.busy && this.state.agent.sessionId === id) return;
    this.sessions.remove(id);
    this.setState((s: any) => ({ agent: { ...s.agent, sessRev: s.agent.sessRev + 1, ...(s.agent.sessionId === id ? { msgs: [], sessionId: null, preset: null } : {}) } }));
  },
  agentSessionArchive(this: any, id: string, on: boolean): void {
    if (!this.sessions || !this.sessions.patch(id, { archived: !!on })) return;
    this.setState((s: any) => ({ agent: { ...s.agent, sessRev: s.agent.sessRev + 1 } }));
  },
  agentSessionTags(this: any, id: string, text: string): void {
    this.sessions.setTags(id, text);
    this.setState((s: any) => ({ agent: { ...s.agent, sessRev: s.agent.sessRev + 1 } }));
  },
  agentFork(this: any, msgT: number): void {
    const ag = this.state.agent;
    const idx = ag.msgs.findIndex((m: any) => m.t === msgT);
    if (idx < 0 || !ag.sessionId) return;
    const f = this.sessions.fork(ag.sessionId, idx);
    if (f) this.agentSessionOpen(f.id);
  },
  // The dock's History row: a copy of the whole chat, opened (agentFork copies the open chat up to one reply)
  agentSessionFork(this: any, id: string): void {
    const s = this.state.agent.busy ? null : this.sessions.get(id); if (!s) return;
    const f = this.sessions.fork(id, s.turns.length - 1);
    if (f) this.agentSessionOpen(f.id);
  },
  async agentBuildBrain(this: any): Promise<void> {
    const tag = this.agentProjectTag();
    const entries: Array<Record<string, any>> = [{ code: tag.project, name: this.project.name, version: tag.version || 'current', project: this.project }];
    for (const code of this.state.agent.grants) {
      const row = this.state.projRows.find((p: any) => p.code === code); if (!row || !row.cutoffs.length) continue;
      const cut = row.cutoffs[row.cutoffs.length - 1];
      try { entries.push({ code, name: row.name, version: cut.label, project: (await this.projApi.loadVersion(cut.id)).project }); } catch { /* version without data */ }
    }
    this._brain = buildBrain(entries, this.lessons.list());
    this._brainKey = this.state.agent.brainRev + '|' + this.state.agent.grants.join(',') + '|' + this.state.editRev + '|' + tag.project;
    this.setState((s: any) => ({ agent: { ...s.agent } })); // re-render with the new graph
  },
  curSchedule(this: any): any { return this.leveled && this.leveled.ok ? this.leveled : this.baseline; },
  // On a Spider project the answers come from the Spider minute CPM / RSC plan the Gantt shows (agent/spiderAnswers.js, state/spider.js agentSpider); anywhere
  // else, and when the Spider view is stale, from the day grid exactly as before.
  agentAnswerQuery(this: any, q: Record<string, any>): any {
    const stale = (out: any) => (out && out.text && this.agentSpiderStale() ? { ...out, text: out.text + ' (The Spider view is stale after an edit it cannot carry, so this is answered from the day grid.)' } : out);
    const out = this.agentAnswerQueryCore(q);
    return out && out.then ? out.then(stale) : stale(out); // a promise for Level on a large schedule (NFR-003) and DCMA on an XER (the Fuse library loads on demand)
  },
  agentSpiderAnswer(this: any, q: Record<string, any>, sv: Record<string, any>): any {
    const p = this.project;
    let group: any = null;
    if ((q.type === 'when' || q.type === 'float_of') && q.chip && q.chip.kind !== 'activity') {
      const c = q.chip;
      group = c.kind === 'wbs' ? p.activities.filter((a: any) => (c.ids || [c.id]).includes(a.wbs))
        : c.kind === 'resource' && q.type === 'when' ? p.activities.filter((a: any) => (a.req || {})[c.id] > 0)
        : p.activities.filter((a: any) => a.name.toLowerCase().includes(String(c.id).toLowerCase()));
    }
    return answerSpiderQuery(q, sv.view, p, { group });
  },
  agentLevelCommit(this: any, res: Record<string, any>, before: number): number { // the one levelling commit of the chat: a Full-mode answer and Simple mode's Apply both land here
    const unit = this.unit();
    this.schedule().commit({ label: 'Level resources', edits: [] }, { leveled: res, levelEvents: res.events }); this._critCache = null;
    this.setState({ display: 'airl', anim: { ...this.state.anim, phase: 'idle', playing: false, cursor: res.events.length } });
    const delayed = res.events.filter((e: any) => e.delayed > 0).length;
    this.pushUpdate('level', 'Leveled · AIRL (from chat)', `${before}${unit} → ${this.span(res)}${unit} · ${delayed} pushed`);
    return delayed;
  },
  agentAnswerQueryCore(this: any, q: Record<string, any>, res?: any): any {
    const p = this.project, S = this.schedule();
    const sv = this.agentSpider();
    if (sv) { const sp = this.agentSpiderAnswer(q, sv); if (sp) return sp; }
    const pb = sv ? null : this.p6Cpm(), base = pb || this.baseline; // P6 profile, parity passed: the P6 minute CPM the Gantt table shows (state/spider.js p6Cpm)
    const sched = sv ? sv.sched : (this.leveled && this.leveled.ok ? null : pb) || this.curSchedule();
    const unit = this.unit();
    const spanOf = (r: any): number => this.span(r);
    if (q.type === 'level') {
      const before = spanOf(sched), order = this.order;
      // NFR-003: from 2,000 activities the plan comes from the engine worker and the turn waits for it; a schedule that changed meanwhile drops it
      if (!res) return p.activities.length < 2000 ? this.agentAnswerQueryCore(q, S.level())
        : S.levelAsync().then((r: any) => (this.project === p && this.order === order ? this.agentAnswerQueryCore(q, r) : { text: 'The schedule changed while it was being levelled. Nothing was applied.' }));
      if (!sv && this.simpleOn && this.simpleOn()) return this.simpleLevelPropose(res, sched, before);
      const delayed = this.agentLevelCommit(res, before);
      return { text: `Applied AIRL resource leveling. Duration ${before}${unit} → ${spanOf(res)}${unit}; ${delayed} activities pushed for capacity. The plan is resource-feasible.`, changed: true };
    }
    if (q.type === 'dcma') {
      const { findings, c, blocked, label } = this.runDcmaChecks();
      if (blocked) return { text: `Health checks blocked: ${blocked.text}. Break the loop first; the Quality board lists it.` };
      const bad = findings.filter((f: any) => f.status !== 'pass').map((f: any) => `${f.status.toUpperCase()} — ${f.title}: ${f.message}`);
      const offer = (findings.some((f: any) => f.id === 'dcma-missing-logic' && f.status === 'fail')
        || findings.some((f: any) => f.id === 'dcma-missing-successors' && f.status === 'fail')
        || findings.some((f: any) => f.id === 'dcma-leads' && f.status === 'fail'))
        ? '\nSay “fix open ends” or “fix housekeeping” to propose repairs, or “show schedule assurance” for a float narrative.'
        : '';
      // NULLG-01: an unscored set renders "not scored", never a raw "score null/100" in the chat answer.
      const healthScore = dcmaHealthScore(findings);
      const body = ` (metric set: ${label}${healthScore == null ? ', not scored' : `, score ${healthScore}/100`}): ${c.pass} pass · ${c.warn} warn · ${c.fail} fail.` + (bad.length ? '\n' + bad.join('\n') : '\nAll checks clean.') + offer + '\nFull table on the Validation tab.';
      const cu = this._custom, bl = ((this.state.an || {}).fuse || {}).baseline;
      if (!(cu && cu.xer && p.key === 'custom')) return { text: 'Schedule health' + body };
      // an XER: Fuse's DCMA 14 Point (its own definition, P6's stored values) next to SchedMate's checks; the Fuse library loads on demand
      return import('../agent/fuseDcma.ts').then(({ fuseDcma14Line }) => { const fz = fuseDcma14Line(cu.xer, bl); return { text: 'Solvarium health checks' + body + (fz ? '\n' + fz + '. Full table under Assurance › Fuse.' : '') }; });
    }
    if (q.type === 'assurance') {
      const findings = runHealth(p, this.cpmForView(), this.activeScheme(), this.healthOpts());
      const text = buildAssuranceNarrative(p, this.cpmForView(), findings);
      this.setState({ dcma: findings });
      return { text };
    }
    if (q.type === 'fix_housekeeping') {
      const hk = Agent.buildHousekeepingProposal(p, this.cpmForView());
      if (!hk.ok) return { text: hk.summary };
      const proposal = S.propose(hk.proposal);
      return { text: hk.summary, proposal, matches: proposal.matches };
    }
    if (q.type === 'float_of') {
      const c = q.chip;
      if (c.kind === 'activity') {
        const a = p.activities.find((x: any) => x.id === c.id);
        if (!a) return { text: `Activity ${c.id} not found.`, chips: q.chips };
        const tf = base.TF[a.id];
        const ls = base.LS?.[a.id];
        return { text: `${a.id} ${a.name}: total float is ${tf}${unit}${tf === 0 ? ' — critical path' : ` (LS day ${ls})`}.`, chips: q.chips };
      }
      // For group scopes, report min/max
      const group = c.kind === 'wbs' ? p.activities.filter((a: any) => (c.ids || [c.id]).includes(a.wbs))
        : p.activities.filter((a: any) => a.name.toLowerCase().includes(String(c.id).toLowerCase()));
      if (!group.length) return { text: 'Nothing matches that scope.', chips: q.chips };
      const tfs = group.map((a: any) => ({ id: a.id, name: a.name, tf: base.TF[a.id] ?? 0 })).sort((x: any, y: any) => x.tf - y.tf);
      const rows = tfs.slice(0, 8).map((r: any) => `${r.id} ${r.name}: ${r.tf}${unit}`).join('\n');
      return { text: `Total float for ${c.label} (${group.length} activities):\n${rows}${tfs.length > 8 ? `\n(+${tfs.length - 8} more)` : ''}`, chips: q.chips };
    }
    if (q.type === 'overload_days') {
      const sc = sv ? sv.sched : this.leveled || this.baseline;
      let total = 0;
      const details: string[] = [];
      for (const r of p.resources) {
        const u = sc.usage?.[r.id];
        if (!u) continue;
        let rOver = 0;
        for (let t = 0; t <= sc.makespan; t++) if (u[t] > r.cap) rOver++;
        if (rOver) { total += rOver; details.push(`${r.name}: ${rOver} over-capacity days`); }
      }
      if (!total) return { text: 'Zero overloaded resource-days on the current schedule — plan is feasible.' };
      return { text: `${total} overloaded resource-days across ${details.length} resource${details.length > 1 ? 's' : ''}:\n${details.join('\n')}\nThe plan is not executable. Run "Level resources" to resolve.` };
    }
    if (q.type === 'rc_duration') {
      if (this.leveled) {
        const d = this.span(this.leveled);
        return { text: `Resource-constrained duration (AIRL): ${d}${unit}, finishing ${this.fmtDate(finishDayOf(this.leveled.makespan))}. CPM logic bound: ${this.span(base)}${unit}.` };
      }
      return { text: `No resource-leveled plan yet. The CPM logic bound is ${this.span(base)}${unit}. Run "Level resources" or "Optimize" to get the resource-constrained duration.` };
    }
    if (q.type === 'optimize_n' || q.type === 'optimize') {
      S.optimize(q.iters);
      return { text: 'Optimize started — the Levelling tab shows the live search. The result follows here.' };
    }
    if (q.type === 'modes_sample') {
      const pack = Agent.buildModesSampleProposal(p, MODES_SAMPLE);
      if (!pack.ok || !pack.proposal) return { text: pack.summary, warn: true };
      return {
        text: pack.summary,
        proposal: S.propose(pack.proposal),
        matches: pack.proposal.matches,
      };
    }
    if (q.type === 'compare_critical') {
      const critSrc = sv ? sv.sched.critical : base?.critical;
      const curCrit = p.activities.filter((a: any) => critSrc?.has(a.id)).map((a: any) => a.id);
      let baseCrit = curCrit;
      if (this.changeBaseline?.criticalIds?.length) baseCrit = this.changeBaseline.criticalIds;
      else if (this.changeBaseline?.byId) {
        // Approximate: activities that had TF=0 at baseline snapshot if stored; else same set note.
        baseCrit = Object.keys(this.changeBaseline.byId).filter((id) => this.changeBaseline.byId[id].tf === 0);
        if (!baseCrit.length) baseCrit = curCrit;
      }
      const cmp = Agent.compareCriticalPath(baseCrit, curCrit);
      const hint = (!this.changeBaseline)
        ? '\n(No Change baseline yet — set baseline from Gantt or Accept a proposal first for a real diff. Showing current critical set vs itself as a sample.)'
        : '';
      return { text: cmp.text + hint };
    }
    if (q.type === 'pdf_sample') {
      const html = Agent.buildScheduleSummaryPdfHtml(p, sched, { unit });
      try {
        const blob = new Blob([html], { type: 'text/html' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = (p.name || 'schedule').replace(/[^\w.-]+/g, '_') + '-summary-SAMPLE.pdf.html';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      } catch { /* ignore download failures in non-DOM */ }
      return {
        text: 'Downloaded a SAMPLE schedule summary (HTML renamed for print-to-PDF). This is not a full PDF engine — open the file and use Print → Save as PDF.',
      };
    }
    if (q.type === 'when') {
      const c = q.chip;
      const dateOf = (st: number, fi: number, a: any) => ({ s: this.fmtDate(actStartDay(a, st)), f: this.fmtDate(actFinishDay(a, fi)) });
      if (c.kind === 'activity') {
        const a = p.activities.find((x: any) => x.id === c.id);
        const d = dateOf(sched.S[a.id], sched.F[a.id], a);
        return { text: `${a.id} ${a.name} ${q.qtype === 'start' ? 'starts' : 'finishes'} on ${q.qtype === 'start' ? d.s : d.f} (${this.leveled ? 'AIRL leveled' : 'CPM'} schedule; start ${d.s}, finish ${d.f}).`, chips: q.chips };
      }
      const group = c.kind === 'wbs' ? p.activities.filter((a: any) => (c.ids || [c.id]).includes(a.wbs))
        : c.kind === 'resource' ? p.activities.filter((a: any) => (a.req || {})[c.id] > 0)
        : p.activities.filter((a: any) => a.name.toLowerCase().includes(String(c.id).toLowerCase()));
      if (!group.length) return { text: 'Nothing matches that scope.', chips: q.chips };
      const sp = spanDays(group, sched.S, sched.F);
      return { text: `${c.label}: ${group.length} activities, ${this.fmtDate(sp.start)} → ${this.fmtDate(sp.finish)} (${this.leveled ? 'AIRL leveled' : 'CPM'} schedule).`, chips: q.chips };
    }
    if (q.type === 'critical') {
      const crit = p.activities.filter((a: any) => base.critical.has(a.id));
      const names = crit.slice(0, 12).map((a: any) => a.id + ' ' + a.name).join(', ');
      const more = crit.length > 12 ? ` (+${crit.length - 12} more)` : '';
      return { text: `${crit.length} critical activities (CPM zero float). Project duration ${spanOf(sched)}${unit}, finish ${this.fmtDate(finishDayOf(sched.makespan))}.\nCritical: ${names}${more}` };
    }
    if (q.type === 'duration') {
      return { text: `Project duration is ${spanOf(sched)}${unit} (${sched.makespan} elapsed days), finishing ${this.fmtDate(finishDayOf(sched.makespan))} on the ${this.leveled ? 'AIRL leveled' : 'CPM'} schedule.` };
    }
    if (q.type === 'zerofloat') {
      const zero = p.activities.filter((a: any) => base.TF[a.id] === 0);
      const names = zero.slice(0, 12).map((a: any) => a.id).join(', ');
      return { text: `${zero.length} activities have zero total float: ${names}${zero.length > 12 ? ` (+${zero.length - 12} more)` : ''}.` };
    }
    if (q.type === 'drag') {
      const table = S.drag('cpm');
      if (table.pending) return { text: `The drag table of ${p.activities.length.toLocaleString('en-GB')} activities is being computed in the background (one CPM per activity); ask again in a moment, or open the Drag Lab.` };
      const top = table.rows.filter((r: any) => r.drag > 0).slice(0, 5);
      if (!top.length) return { text: 'No activity carries positive drag right now.' };
      const rows = top.map((r: any) => `${r.id} ${r.name}: +${this.project.defaultCal === 'wd5' ? r.dragWd : r.drag}${unit} (${this.fmtMoney(r.dragCost)})`).join('\n');
      return { text: `Highest removal-based drag (CPM):\n${rows}\nFull table in the Drag Lab.` };
    }
    if (q.type === 'resource') {
      const r = q.resource;
      const asg = p.activities.filter((a: any) => (a.req || {})[r.id] > 0);
      const u = sched.usage[r.id]; let peak = 0; for (let t = 0; t <= sched.makespan; t++) peak = Math.max(peak, u[t]);
      return { text: `${r.name} (${r.id}): capacity ${r.cap}/day at ${this.fmtMoney(r.rate)}/day, assigned to ${asg.length} activities, peak demand ${peak} on the current schedule.` };
    }
    if (q.type === 'count') {
      const filt = Agent.chipsToFilter(q.chips);
      const n = Agent.filterIsEmpty(filt) ? 0 : Agent.filterActivities(p, filt).length;
      return { text: `${n} activities match your filters.`, chips: q.chips };
    }
    if (q.type === 'diagnose_late') {
      const d = Agent.diagnoseLate(p, q, sched);
      if (!d.target) return { text: d.text, chips: q.chips };
      const targetLabel = `${d.target.name}`;
      const driverLabel = d.driver ? d.driver.activity.name : null;
      const text = driverLabel
        ? diagnoseDrivingWording(targetLabel, driverLabel)
        : d.text + ' Would you like to see the driving path?';
      this.setState((s: any) => ({ agent: { ...s.agent, lastDiagnoseId: d.target.id } }));
      return { text, chips: q.chips, matches: [{ label: targetLabel.toLowerCase(), count: d.targets.length }] };
    }
    if (q.type === 'driving_path') {
      const id = q.activityId || this.state.agent.lastDiagnoseId;
      if (!id) return { text: 'Ask why an activity starts late first, then I can show its driving path.' };
      const dp = Agent.drivingPath(p, id, sched);
      if (!dp.target || !dp.path.length) return { text: 'No driving path found for that activity.' };
      const lines = dp.path.map((a: any, i: number) => `${i + 1}. ${a.id} ${a.name} (${a.dur}${unit}${sched.S ? ', start ' + (sv && sv.view.start(a.id) ? sv.view.start(a.id) : this.fmtDate(sched.S[a.id])) : ''})`);
      return {
        text: `Driving path into ${dp.target.id} ${dp.target.name} (latest-finish predecessors first):\n` + lines.join('\n'),
        chips: q.chips,
      };
    }
    if (q.type === 'list_month') {
      const outRes = Agent.activitiesInMonth(p, sched, q.chips, q.monthOffset || 1);
      const n = outRes.activities.length;
      if (!n) return { text: 'No matching activities overlap the next-month window on the current schedule.', chips: q.chips };
      const rows = outRes.activities.slice(0, 12).map((a: any) => `${a.id} ${a.name} · ${sv && sv.view.start(a.id) ? sv.view.start(a.id) + ' → ' + sv.view.finish(a.id) : this.fmtDate(actStartDay(a, sched.S[a.id])) + ' → ' + this.fmtDate(actFinishDay(a, sched.F[a.id]))}`);
      const more = n > 12 ? `\n(+${n - 12} more)` : '';
      return {
        text: `${n} activit${n === 1 ? 'y' : 'ies'} in the next-month window (day ${outRes.window?.start ?? 0}–${outRes.window?.end ?? 0} from project start):\n` + rows.join('\n') + more,
        chips: q.chips,
        matches: [{ label: 'next month', count: n }],
      };
    }
    if (q.type === 'summary') {
      return { text: buildProjectSummary(p).text, chips: [] };
    }
    if (q.type === 'crash_advice') {
      const ranked = Agent.crashAdvice(p, (id: string, cut: number) => S.crashWhatIf(id, cut));
      if (!ranked.length) return { text: 'No activity has crash data (max cut and cost per day) — add it in the Data tab first.' };
      const lines = ranked.slice(0, 5).map((r: any) => `${r.actId} ${r.name}: cut ${r.cut}${unit} saves ${r.savedWd}${unit} · time + LD ${this.fmtMoney(r.timeSaving + r.penaltySaving)} − crash ${this.fmtMoney(r.crashCost)} = ${r.net >= 0 ? '+' : ''}${this.fmtMoney(r.net)}`);
      const best = ranked[0];
      if (best.net <= 0) return { text: 'No crash pays for itself on the current plan:\n' + lines.join('\n') + '\nCrash what-ifs are in the Drag Lab.' };
      const text = `Best crash on the current plan: ${best.actId} ${best.name}, net ${'+' + this.fmtMoney(best.net)}.\n` + lines.join('\n');
      const proposal = S.propose({
        id: 'crash' + Date.now(), status: 'pending', summary: text, kind: 'add_duration_days', chips: [],
        edits: [{ activityId: best.actId, activityName: best.name, field: 'duration', before: best.dur, after: best.dur - best.cut }],
        matches: [{ label: best.actId, count: 1, ids: [best.actId] }],
        scenarioName: `Crash ${best.actId} ${best.cut}d`, editCount: 1,
      });
      return { text, matches: proposal.matches, proposal };
    }
    if (q.type === 'compress_to') {
      const c = Agent.compressionCandidates(p, q, sv ? sv.sched : this.baseline || sched);
      if (!c.target) return { text: 'I need a clear milestone/activity to pull in (use #).', chips: q.chips };
      const targetLabel = c.target.id + ' ' + c.target.name;
      const lines = (c.edits || []).map((e: any) => compressReduceLine(e.activityId, e.before, e.after));
      const text = compressIntro(targetLabel) + (lines.length ? '\n' + lines.join('\n') : '\nNo upstream durations available to cut.');
      const proposal = c.edits.length ? S.propose({
        id: 'cmp' + Date.now(), status: 'pending', summary: text, kind: 'set_duration', edits: c.edits, chips: q.chips,
        matches: [{ label: (q.targetText || c.target.name).toLowerCase(), count: 1 }],
        scenarioName: `Pull in ${c.target.name} ${c.days}d`, editCount: c.edits.length,
      }) : null;
      return { text, chips: q.chips, matches: proposal?.matches, proposal };
    }
    return { text: this.agentExamples().map((e: string) => '- ' + e).join('\n'), pre: 'Try examples:' };
  },
};
