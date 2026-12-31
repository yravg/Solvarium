import { checkReply } from '../agent/checkReply.ts';
// Agent chat: examples, send, analysis questions, proposals from analysis screens, accept/reject decisions and the Agent tab's values. Mixed into App (T-08-01).
import { detectAnalysisIntent } from '../agent/analysisIntents.ts';
import { preloadAgentWasm } from '../engine/agentWasmBridge.ts';
import * as Agent from '../agent/agent.ts';
import { DEMO_TAG } from '../analysis/reports/demoInputs.ts';
import { LIVE_TRAIN_VERSION } from '../agent/trainMeta.ts';
import { activeProvider, buildGrounding, chatHistory, normalizeArgs, providerFor, providerReady, generativeFromModel } from '../agent/models.js';
import { jevEdit } from '../agent/jevEdit.ts';
import { openTurn, turnRefs } from '../agent/turn.ts';
import { memoryLine } from '../agent/memory/index.ts';
import { memFor, memLink, memRecordFor } from '../agent/memoryChat.ts';
import { buildProjectSummary } from '../agent/projectSummary.ts';
import { chipNodeIds } from '../agent/brain.ts';
import { applyProposals as cleanseApply } from '../analysis/quality/cleanse.ts';
import { crashSlopes } from '../analysis/timecost/model.ts';
import { createAuditLog, diffProjects } from '../projects/auditLog.ts';
import { acceptInto, editsAcceptedLine } from '../agent/wording.ts';
import { loadRevisions } from '../views/analysis/forensics/useRevisions.ts';
import { loopBlock } from '../analysis/quality/integrity.ts';
import { runPeriod } from '../analysis/forensics/monthly.ts';
import { tickOnboarding } from '../onboarding/checklist.js';
import { TIER_LABEL, toolGate } from '../agent/tiers.ts';
import { tr, getLocale } from '../i18n/index.js';
import { growCalendars } from './shared.ts';
import { commitEdit } from './commit.ts';
import { collectFindings } from '../analysis/reports/collect.ts';
import { readRegister } from '../analysis/forensics/eot.ts';
import { WANTS_GENERATIVE } from '../workspace/logic/generativeGate.ts';
import { finishDayOf } from '../util/finishDay.js';
import { routeMention, answerAsAgent } from '../agent/rosterChat.ts';
import type { MethodGroup } from './mixin.ts';

export interface AgentSendOptions {
  refs?: unknown[];
  skills?: string;
}

export interface ScreenRefTarget {
  label: string;
  to: [string, string];
}

// Schedule-agent answers that have an analysis screen behind them get a chip that opens it.
const SCREEN_OF = {
  dcma: { label: 'Assurance · Quality', to: ['assurance', 'quality'] },
  assurance: { label: 'Assurance · Quality', to: ['assurance', 'quality'] },
  crash_advice: { label: 'Time–Cost · Crash', to: ['timecost', 'crash'] },
  driving_path: { label: 'Risk · Paths', to: ['risk', 'paths'] },
  compare_critical: { label: 'Risk · Paths', to: ['risk', 'paths'] },
} satisfies Record<string, ScreenRefTarget>;

export const agentChatTurns: MethodGroup = {
  async agentSend(this: any, text: string, by = 'planner', o: AgentSendOptions = {}): Promise<void> { // o.refs: chat references of this turn (Home composer, chatRefs.js turnRefs): a ready model reads them (the early rules answer is skipped), else the first reply names them
    const msg = String(text || '').trim();
    if (!msg || this.state.agent.busy || !this.state.ready) return;
    const p = this.project, mod0 = this.state.agent.model, refs: Record<string, any> = turnRefs(o && o.refs as any, !!(mod0 && mod0.on && providerReady(activeProvider(mod0)))), refsTxt = refs.text; // synchronous: the composer reads the pushed user message right after the call
    const history = chatHistory(this.state.agent.msgs);
    this.agentPush({ role: 'user', text: msg });
    tickOnboarding('agent');
    const busySteps: Record<string, any>[] = [{ id: 'read', label: 'Reading your message', at: 0 }]; this.setState((s: Record<string, any>) => ({ agent: { ...s.agent, busy: true, busySteps } }));
    const turn: Record<string, any> = this._agentTurn = Object.assign(openTurn(), { t0: Date.now(), text: msg, trace: busySteps, mem: memFor(this, p, msg) }), reply = (m: Record<string, any>) => (turn.stopped ? null : this.agentReply(refs.take(m), turn)); // HOM-014: a stopped turn's replies are dropped
    const step = (id: string, label: string, detail: string | null = null) => { if (turn.stopped || this._agentTurn !== turn) return; turn.trace = [...turn.trace, { id, label, detail, at: Date.now() - turn.t0 }]; this.setState((s: Record<string, any>) => ({ agent: { ...s.agent, busySteps: turn.trace } })); }; // the busy log: what this turn really does, in order, at its real times; agentReply keeps it
    // AGT-002: every turn names its tool before it runs; a caller below the tool's tier gets a refusal, nothing runs (agent/tiers.js)
    const gate = (tool: string) => { const g = toolGate(tool, by); Object.assign(turn, { tool, tier: g.tier }); if (!g.ok) throw g; };
    try {
      if (/\b(make|create|build|draft|write|buat\w*)\b[^.?!]{0,20}\bmod\b/i.test(msg)) {
        const draft = await import('../plugins/makeModChat.ts').then(m => m.makeModTurn(this, msg));
        if (draft) { await reply(draft); return; }
      }
      { const cc = await import('../agent/costControlChat.ts').then(m => m.costControlTurn(this, { msg, refs: refs.list })); if (cc) { gate(cc.tool); step('ans', 'Answering from the cost', cc.key); if (refs.list.length) refs.done(); await reply(cc.reply); return; } } // WF-T14: a priced variation, EAC by method, cash flow, cash-in, and with a budget / PO register / payment schedule attached: reconcile, commitments, cost loading (agent/costControlChat.js)
      { const fx = await import('../agent/forensicApp.ts').then(m => m.forensicTurn(this, msg, refs.list)); if (fx) { gate(fx.tool); turn.mem = []; if (refs.list.length) refs.done(); step('ans', 'Answering from the schedule', fx.key); await reply(fx.reply); return; } } // WF-T16 / WF-T19: risk register, P-dates with nothing set, workshop list, weather, windows, as-built, collapse, measured mile, recovery, what-if (agent/forensicApp.js)
      if (refs.list.length) { const c = await import('../agent/costChat.ts').then(m => m.costChatTurn(this, { msg, refs: refs.list })) || await import('../agent/contextAnswer.ts').then(m => m.contextChatTurn(this, { msg, refs: refs.list, live: refs.live })); if (c) { gate(c.tool); step('ctx', 'Reading the attached files'); refs.done(); await reply(c.reply); return; } } // WF-T08: a cost report -> an actual-cost proposal; WF-T02: a progress return -> a proposal (Accept applies it); offline, letters and workbooks are answered from the files
      // @handle: a roster agent answers in-app (agent/rosterChat.js); the pills never reach the rule parser below
      const rt = routeMention(msg);
      if (rt) { gate('kb_answer'); await this.agentAskRoster(rt, history, reply); return; }
      // several what-ifs in one prompt, "what if X", strategies, "make a TL chart": workspace/logic/chatWire.js, loaded on those wordings only (GEN-013/GEN-014: the generative alternation is chatWire.WANTS_GENERATIVE itself, imported, so new phrasings need one edit)
      if (/^\s*(compare|what\s+if)\b.*(\svs\.?\s|\sversus\s|;)|\b(tl|time[- ]location)\s+chart\b/i.test(msg) || WANTS_GENERATIVE.test(msg)) {
        const w = await import('../workspace/logic/chatWire.ts').then((m): any => { gate('scenarios'); return m.chatWire(this, msg); }, () => null); // a refused gate throws past the load-failure handler
        if (w) { await reply(w); return; }
      }
      { const c = await import('../agent/controlChat.ts').then(m => m.controlTurn(this, msg)); if (c) { gate(c.tool); turn.mem = []; step('ans', 'Answering from the schedule', String(c.key)); await reply(c.reply); return; } } // WF-T15: KPIs, trend over the updates, MTA, S-curve, peaks, portfolio, warning rules (agent/controlAnswers.js); not an edit, so no edit memory on its card
      { const A = await import('../agent/answers.ts'), ak = (await import('../agent/followUp.ts')).answerKey(this.state.agent.msgs, msg, A.routeAnswer, (k: any) => !!A.routeOf(k)); if (ak) { const pa: Record<string, any> | null = await import('../agent/answersApp.ts').then(m => m.answerTurn(this, msg, { key: String(ak) }), () => null); if (pa) { gate(pa.tool); step('ans', 'Answering from the schedule', String(pa.key)); await reply(pa.reply); return; } } } // WF-T03: plain questions get the number or the analysis (agent/answers.js ANSWER_ROUTES)
      { const d = await import('../agent/dashApp.ts').then(m => m.dashChatTurn(this, msg)); if (d) { gate(d.tool); step('dash', 'Reading the dashboard'); await reply(d.reply); return; } } /* DSH-030..032: dashboard wording -> a proposal card for ext.DASH, a tile explained, or the code-tile refusal */ { const x = (this._xTools && this._xTools.size ? await import('../plugins/agentTools.ts').then(m => m.agentExtTurn(this, msg, { by })) : null) || (/\b(community|forum|komunitas)\b/i.test(msg) ? await import('../community/agentSearch.ts').then(m => m.agentCommunityTurn(msg)).catch(() => null) : null); if (x) { await reply(x); return; } } // PLG-052 extension agent tools and community search (read only) { const m = await import('../analysis/newschedule/intent.ts'), w = this.wsOpen && m.newScheduleIntent(msg); if (w) { gate('help'); step('build', 'Opening New schedule'); this.wsOpen('F190', { prefill: w }); await reply(m.prefillReply(w)); return; } } // NS-09: "new schedule for a 12 km pipeline starting 5 Jan" opens the wizard prefilled; rules only, writes nothing
      if (/\b(?:create|build|make|generate|draft|prepare|set\s+up|buat(?:kan)?|bikin|susun)\b[^.?!]{0,40}\b(?:schedules?|programmes?|jadwal)\b[^.?!]{0,20}\b(?:of|for|untuk)\b|\bnew\s+(?:schedule|project)\s+(?:of|for)\b/i.test(msg)) { gate('help'); step('build', 'Opening the Schedule Builder'); await reply({ role: 'agent', text: 'I can build it with the **Schedule Builder**: your description is filled in, then up to six scope questions (each can be skipped), a detail level, and Generate. The engine checks the schedule before anything opens, and you choose to open it as a new project or a version.', chips: [], mode: 'rules', builder: { describe: msg } }); return; } // GEN: "create a schedule of / for X" is a new schedule, not an edit of the open one; the reply opens the builder (agent/scheduleBuilder.js)
      const q = Agent.matchQuery(p, msg, { lastDiagnoseId: this.state.agent.lastDiagnoseId }); if (q) turn.queryType = q.type;
      if (q && q.type !== 'count' && q.type !== 'fix_housekeeping' && !refsTxt) {
        gate('q:' + q.type);
        step('q', 'Answering from the schedule', q.type); const a = await this.agentAnswerQuery(q);
        await reply({
          role: 'agent',
          text: (a.pre ? a.pre + '\n' : '') + a.text,
          chips: a.chips || [], matches: a.matches || [],
          proposal: a.proposal ? this.schedule().propose(a.proposal) : null, mode: 'rules',
        });
        return;
      }
      const struct: Record<string, any> | null = Agent.parseStructural(p, msg);
      if (struct) {
        gate('struct');
        turn.structural = struct.type || 'add';
        if (struct.error) {
          await reply({ role: 'agent', text: struct.error, chips: [], mode: 'rules', warn: true });
          return;
        }
        const sp = Agent.buildStructuralProposal(p, struct);
        await reply({
          role: 'agent',
          text: sp.summary,
          chips: [], mode: 'rules', matches: sp.matches || [],
          proposal: this.schedule().propose({
            id: 'sp' + Date.now(), status: 'pending', summary: sp.summary, structural: sp.structural, rows: sp.rows,
            matches: sp.matches || [], scenarioName: sp.scenarioName, editCount: (sp.rows || []).filter((r: Record<string, any>) => r.field !== 'warning').length,
          }),
        });
        return;
      }
      step('kb', 'Looking in the knowledge base'); const kb = await this.agentKnowledge(msg);
      if (kb) { gate('kb_answer'); await reply(kb); return; }
      if (detectAnalysisIntent(msg)) gate('analysis');
      step('an', 'Checking the schedule analyses'); const an = await this.agentAnalysis(msg, q);
      if (an) { await reply(an); return; }
      const ag = this.state.agent, cat: Record<string, any> | null = /* HUB-021 / 022: a where / how / what-is wording loads the catalogue (agent/catalogueApp.js); no model, it answers; a model, it grounds it */ !q && /(?:^\s*|[.?!]\s+)(where|how|what|which|is there|open|di\s*mana|bagaimana|cara|apa|buka)\b/i.test(msg) ? await import('../agent/catalogueApp.ts').then(m => m.catalogueFor(this, msg, getLocale()), () => null) : null;
      if (cat && (cat.go || !(ag.model && ag.model.on && providerReady(activeProvider(ag.model))))) { gate(cat.go ? 'edit' : 'kb_answer'); await reply(cat.go ? cat.go(this) : cat.reply); return; } // HUB-025: "open <feature> and <edit>" opens it and proposes once, an edit (T1)
      // Jev (System One, a decision model): classifies a paraphrased edit the rules missed, in one call; confidence-gated, the number comes from the wording, the planner still Accepts (agent/jevEdit.js)
      const jev = ag.model && this.modelStore && this.modelStore.decide ? providerFor(ag.model, 'typesafe') : null;
      if (jev && providerReady(jev) && !q && !cat) {
        gate('propose_edits');
        step('jev', 'Classifying the edit', jev.model); const j = await jevEdit({ project: p, message: msg, ask: (st: any, qs: any) => this.modelStore.decide(jev.id, st, qs) });
        if (j) {
          turn.intentKind = j.r.kind;
          await reply({ role: 'agent', text: j.r.summary, chips: j.r.chips, matches: j.r.matches, proposal: this.schedule().propose(j.r.proposal), mode: 'llm:' + jev.id + '/' + j.model });
          return;
        }
      }
      // Fast reply: when the rules already find an edit or a query, answer from them below and skip the model (slow, the default, asks it first)
      const rulesFirst = !refsTxt && this.agentReplySpeed() === 'fast' && (!!q || Agent.resolveEditIntent(p, msg, null, null, { startDate: this.state.startDate }).kind !== 'unknown');
      if (!rulesFirst && ag.model && ag.model.on && providerReady(activeProvider(ag.model))) {
        const prov = activeProvider(ag.model);
        gate('propose_edits');
        step('llm', 'Asking ' + prov.name, prov.model); try {
          const tag = this.agentProjectTag();
          const lessons = this.lessons ? this.lessons.forNodes(chipNodeIds(tag.project, Agent.collectChips(p, msg))).slice(-5) : [];
          const startAtAsk = this.state.startDate;
          const grounding = buildGrounding({ project: p, message: msg, projectCode: tag.project, brain: this._brain, lessons, memory: (turn.mem || []).map(memoryLine), trainVersion: LIVE_TRAIN_VERSION, cpm: this.agentCpm(), xTools: this._xTools, catalogue: cat ? cat.lines : '' });
          // NFR-007: the text shows while the model writes it (at most one paint per 60 ms); JSON meant for the rules is not shown
          let said = '', due = 0;
          const onDelta = (t: string) => {
            if (!said) step('write', 'Writing the answer'); said += t;
            if (/\p{N}/u.test(said) || turn.stopped || /^\s*[{[`]/.test(said) || Date.now() < due) return;
            due = Date.now() + 60;
            this.setState((s: Record<string, any>) => ({ agent: { ...s.agent, stream: said } }));
          };
          const out = await this.modelStore.chat(prov.id, prov.model, o && typeof o.skills === 'string' && o.skills ? grounding.system + '\n\n--- PLANNER SKILLS (the planner\'s own instructions for this kind of question; follow them unless they conflict with the rules above) ---\n' + o.skills.slice(0, 8000) : grounding.system, [...history, { role: 'user', content: refsTxt ? refsTxt + '\nQuestion: ' + msg : msg }], onDelta, turn.signal).finally(() => this.refreshAiUsage());
          const modeTag = 'llm:' + (out.via || prov.id) + '/' + (out.viaModel || prov.model); // AI Capabilities fallback: name the provider that answered
          if (out.toolArgs) {
            // The model phrases the edit; agent.js decides it (wording and #mentions win).
            const norm = normalizeArgs(p, out.toolArgs, msg, this.state.startDate);
            const r = Agent.resolveEditIntent(p, msg, norm.filter, norm, { startDate: this.state.startDate });
            if (r.ok) {
              step('prop', 'Building the proposal'); await reply({
                role: 'agent', text: r.summary, chips: r.chips, matches: r.matches,
                proposal: this.schedule().propose(r.proposal), mode: modeTag,
              });
              return;
            }
          } else if (out.text) {
            // GEN-013: a generative JSON answer is validated (known ids, no cycle, CPM solves) and lands as a scenario, never as a direct edit
            const gi = generativeFromModel(out.text);
            if (gi) {
              const w = await import('../workspace/logic/chatWire.ts').then(m => m.chatIntentScenario(this, gi, msg), () => null);
              if (w) { await reply({ ...w, mode: modeTag }); return; }
            }
            if (p !== this.project || startAtAsk !== this.state.startDate) { await reply({ role: 'agent', text: 'The schedule changed. Ask again for current figures.', warn: true, mode: modeTag }); return; }
            const warning = checkReply(out.text, p, this.agentCpm(), startAtAsk);
            if (warning) { await reply({ role: 'agent', text: warning, warn: true, chips: [], mode: modeTag }); return; }
            await reply(cat ? (await import('../agent/catalogue.ts')).modelAnswer(this._catalogue, cat, out.text, modeTag) /* HUB-022: unknown feature -> offline answer */ : { role: 'agent', text: out.text, chips: grounding.chips, mode: modeTag, opens: [...new Set((out.text as string).match(/\bF\d{2,3}\b/g) || [])].map(feature => ({ feature })) }); // HUB-024: a feature the model names gets its Open chip (Home opens it in the work pane)
            return;
          }
        } catch (e: any) {
          await reply({ role: 'agent', text: e.resetsAt ? tr('models.ai_limit', { time: new Date(e.resetsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }) : prov.name + ' unavailable (' + e.message + ') — using the rule-based agent.', chips: [], mode: 'rules', warn: true, providerError: true, down: true }); // HOM-062: not an answer by itself
        }
      }
      step('rules', 'Reading the request as an edit'); const r = Agent.resolveEditIntent(p, msg, null, null, { startDate: this.state.startDate }); // FEAT-13: calendar dates count from the start date
      if (r.kind !== 'unknown') {
        gate('edit');
        turn.intentKind = r.kind;
        if (r.ok) {
          step('prop', 'Building the proposal'); await reply({
            role: 'agent', text: r.summary, chips: r.chips, matches: r.matches,
            proposal: this.schedule().propose(r.proposal), mode: 'rules',
          });
        } else {
          await reply({ role: 'agent', text: 'I need a clearer scope. ' + (r.warnings || []).join(' ') + '\nExample: ' + this.agentExamples()[0], chips: r.chips || [], mode: 'rules', warn: true });
        }
        return;
      }
      if (q) {
        gate('q:' + q.type);
        step('q', 'Answering from the schedule', q.type); const a = await this.agentAnswerQuery(q); // a promise for Level on a large schedule and DCMA on an XER
        const to = (SCREEN_OF as Record<string, ScreenRefTarget>)[q.type];
        await reply({ role: 'agent', text: a.text, chips: a.chips || [], matches: a.matches || [], mode: 'rules', ...(to ? { refs: [{ kind: 'screen', label: to.label, to: to.to }] } : {}) });
        return;
      }
      if (cat) { gate('kb_answer'); await reply(cat.reply); return; } // the model said nothing usable: the catalogue answer stands
      const IN = p && p.activities && p.activities.length ? await import('../agent/insights.ts') : null, ov = !!(IN && IN.wantsOverview(msg)); gate(ov ? 'query' : 'help'); if (ov) { step('ov', 'Answering from the schedule', 'overview'); await reply({ role: 'agent', text: (await IN!.buildInsights({ project: p, answer: (x: any) => this.agentAnswerQuery(x), pick: IN!.OVERVIEW_PICK })).markdown, chips: [], mode: 'rules' }); return; } // "Analyze this schedule": the insights, not the help text (read only)
      await reply({ role: 'agent', text: 'I can query the schedule or propose edits. Use # to mention activities, WBS, or activity codes.\n\nTry:\n' + this.agentExamples().map((e: string) => '- ' + e).join('\n'), chips: [], mode: 'rules' });
    } catch (g: any) {
      if (!g || !g.max) throw g;
      const tl = TIER_LABEL as Record<string, string>;
      await reply({ role: 'agent', text: `This is a ${tl[g.tier]} step (${g.tier}); this caller may go no further than ${tl[g.max]} (${g.max}). Nothing was run. The planner asks for it in the chat.`, chips: [], mode: 'rules', warn: true });
    } finally {
      if (this._agentTurn === turn) { this._agentTurn = null; this.setState((s: Record<string, any>) => ({ agent: { ...s.agent, busy: false, busySteps: [], stream: '' } })); } // after Stop the next turn owns busy
    }
  },
  // @handle routing: persona + knowledge pack + project summary go to the connected model; no model = quote the pack. The model never edits: its PROPOSE line is parsed and validated by the rule engine like a typed request, and the user still has to Accept.
  async agentAskRoster(this: any, rt: Record<string, any>, history: Record<string, any>[], reply: (m: Record<string, any>) => any = (m) => this.agentReply(m)): Promise<void> {
    const ag = this.state.agent, p = this.project;
    const prov = ag.model && ag.model.on ? activeProvider(ag.model) : null;
    const live = !!(prov && providerReady(prov) && this.modelStore);
    const pack = rt.agent.kind === 'app' ? ((await import('../agent/knowledge/packs.ts')).PACKS as Record<string, string>)[rt.agent.id] || '' : '';
    const r = await answerAsAgent(rt, {
      chat: live ? (system: string, messages: unknown[]) => this.modelStore.chat(prov.id, prov.model, system, messages).finally(() => this.refreshAiUsage()) : null,
      pack, summaryText: buildProjectSummary(p).text, history, lang: getLocale(),
    });
    const msg: Record<string, any> = { role: 'agent', text: r.text, chips: [], mode: r.mode, agentLabel: r.label };
    if (r.propose) {
      const e = Agent.resolveEditIntent(p, r.propose, null, null, { startDate: this.state.startDate });
      if (e.kind !== 'unknown' && e.ok) { msg.text += '\n\nProposed change (checked by the rule engine, needs Accept): ' + e.summary; msg.chips = e.chips; msg.matches = e.matches; msg.proposal = this.schedule().propose(e.proposal); }
      else msg.text += '\n\nThe agent suggested a change but the rule engine could not validate it, so nothing is proposed.';
    }
    await reply(msg);
  },
  // Models tab: put @handle in the composer and open the chat drawer (open first: a fresh drawer ignores a draft written in the same update). Knowledge base (KB-005) and chat-triggered skills (SKL-001): logic in agent/kbChat.js, loaded only when the user has a wiki.
  async agentKnowledge(this: any, msg: string): Promise<Record<string, any> | null> {
    let raw: string | null = null; try { raw = localStorage.getItem('airl.wiki.v1'); } catch { /* no storage */ }
    return raw ? (await import('../agent/kbChat.ts')).kbReply(msg) : null;
  },
  // F39: analysis questions (P-dates, quality score, trace, least-cost crash, monthly metrics) by agent/analysisTools.js; ones the schedule agent matches keep their path
  async agentAnalysis(this: any, msg: string, q: Record<string, any> | null): Promise<Record<string, any> | null> {
    await preloadAgentWasm();
    const key = detectAnalysisIntent(msg);
    if (!key || (q && q.type !== 'count' && !(key === 'openends' && q.type === 'fix_housekeeping')) || msg.includes('#')) return null;
    if (key === 'trace' && !/\btrace\b/i.test(msg)) return null;
    const p = this.project;
    if (Agent.resolveEditIntent(p, msg).kind !== 'unknown') return null;
    const { analysisLesson, answerAnalysis, answerRisksWithModel, compareEarlier, earlierRuns, riskHistoryFrom } = await import('../agent/analysisTools.ts'); // the answers and the reports pack load on first use
    const ctx = this.analysisCtx(this.renderVals());
    const meta = { ...ctx.meta, startDate: ctx.startDate };
    const env: Record<string, any> = { schedule: this.schedule(), project: p, meta, parity: ctx.parity, crash: ctx.isDemo ? [] : crashSlopes(ctx), isDemo: ctx.isDemo, demo: ctx.demo, F: null, sim: null, monthly: null };
    // T-08-11: the Scorecard screen and the report facts are lazy chunks; this answer loads them when it needs them
    const { scorecardModel } = (key === 'health' ? await import('../views/analysis/quality/Scorecard.tsx') : {}) as { scorecardModel?: (ctx: any) => any };
    const packMod = !ctx.isDemo && p ? await import('../analysis/reports/pack.ts') : null;
    if (key === 'health' && scorecardModel) env.sc = scorecardModel(ctx); // T-28-11: the same model the Scorecard screen shows
    if (!ctx.isDemo && p && packMod) {
      const risk = this.state.an.risk || {};
      if (key === 'quality' || key === 'trace') env.F = packMod.facts({ solveCPM: env.schedule.cpm, wdBetween: env.schedule.wdBetween }, p, ctx.startDate, null);
      env.sim = packMod.simFacts(risk.mode === 'post' ? risk.resultPost : risk.result, ctx.startDate);
      if ((key === 'forensic' || key === 'report') && ctx.store && ctx.store.api && ctx.store.api.loadRecords) {
        const row = (ctx.store.rows || []).find((r: Record<string, any>) => r.id === ctx.store.openId), cuts = row ? [...row.cutoffs].sort((x: Record<string, any>, y: Record<string, any>) => x.cutoff_date.localeCompare(y.cutoff_date)) : [];
        const cut = cuts.find((c: Record<string, any>) => c.id === ctx.store.openCutoffId) || cuts[cuts.length - 1];
        if (cut) {
          env.findings = collectFindings(ctx.store.api, cut.id, { rev: ctx.meta.rev, startDate: ctx.startDate });
          try { env.eot = readRegister(ctx.store.api, cut.id); } catch { env.eot = null; }
        }
      }
      if (key === 'monthly' || key === 'diff') {
        const revs = (await loadRevisions(ctx)).filter((r: Record<string, any>) => !r.tia);
        if (key === 'diff') env.revs = revs;
        else if (revs.length > 1) { try { env.monthly = runPeriod(revs); } catch (e: any) { env.monthly = { error: e.message }; } }
      }
      if (/pdate|drivers|fragnet|progress/.test(key)) await import('../agent/kbChat.ts').then(k => k.live(this, key, msg, env, ctx)).catch(() => {});
    }
    let a: Record<string, any> | null;
    if (key === 'risks' && !ctx.isDemo && p) {
      // Identify risks: rule rows plus history (lessons, earlier register decisions) and, when a provider is ready, model suggestions. The model only proposes; nothing reaches the register until the planner accepts a row there.
      const risk = this.state.an.risk || {};
      env.lessons = this.lessons ? this.lessons.list() : [];
      env.projectCode = this.agentProjectTag().project;
      env.register = risk.register || [];
      env.decided = risk.decided || [];
      try {
        const row = ctx.store && (ctx.store.rows || []).find((r: Record<string, any>) => r.id === ctx.store.openId);
        const cuts = row ? [...row.cutoffs].sort((x: Record<string, any>, y: Record<string, any>) => x.cutoff_date.localeCompare(y.cutoff_date)) : [];
        env.riskHistory = ctx.store && ctx.store.api ? riskHistoryFrom(ctx.store.api, cuts.map((c: Record<string, any>) => ({ id: c.id, label: c.label })), { skip: ctx.store.openCutoffId }) : [];
      } catch { env.riskHistory = []; }
      const ag = this.state.agent, prov = ag.model && ag.model.on ? activeProvider(ag.model) : null;
      a = prov && providerReady(prov)
        ? await answerRisksWithModel(msg, env, (system: string, messages: unknown[]) => this.modelStore.chat(prov.id, prov.model, system, messages).finally(() => this.refreshAiUsage()), prov.model)
        : answerAnalysis(msg, env);
    } else a = answerAnalysis(msg, env);
    if (!a) return null;
    const md = (parts: (string | { b: string })[]) => (parts || []).map(x => (typeof x === 'string' ? x : '**' + x.b + '**')).join('');
    const R: { ids: string[]; [k: string]: any } = a.record, tag = this.agentProjectTag();
    const refs: Record<string, any>[] = [...(a.ref ? [{ kind: 'screen', label: a.ref.label, to: a.ref.to }] : []),
      ...(R.demo ? [{ kind: 'demo', label: DEMO_TAG }] : []),
      { kind: 'source', label: `${R.module} · ${R.rev} · DD ${R.dataDate}` }, { kind: 'parity', label: 'P6 parity: ' + R.parity },
      ...R.ids.map(id => ({ kind: 'activity', id, label: id }))];
    let earlier: Record<string, any> | null = null;
    if (this.lessons && !ctx.isDemo && R.headline) {
      earlier = compareEarlier(R, earlierRuns(this.lessons.list(), tag.project, a.key));
      if (earlier) refs.push({ kind: 'lesson', id: earlier.lesson.id, session: earlier.lesson.session, label: 'Earlier · ' + earlier.lesson.record.rev + ' · ' + earlier.lesson.record.headline });
      this.lessons.add(analysisLesson(tag, R, this.state.agent.sessionId));
      this.setState((s: Record<string, any>) => ({ agent: { ...s.agent, brainRev: s.agent.brainRev + 1 } }));
    }
    const tail = (a.warn ? '\n\n' + a.warn : '') + (earlier ? '\n\n' + earlier.text : '');
    const out = { role: 'agent', chips: [], mode: 'rules', refs, analysis: a.key, record: R, q: msg, warn: !!a.warn || a.state === 'blocked', visual: a.visual };
    if (a.traceId) this.setState((s: Record<string, any>) => ({ an: { ...s.an, reports: { ...(s.an.reports || {}), traceId: a.traceId } } }));
    if (!a.proposal) return { ...out, text: md(a.text) + (a.meta ? '\n\n' + a.meta : '') + tail + (R.demo ? '\n\nDemo data: not this project.' : '') };
    const P = a.proposal, byId = new Map<string, Record<string, any>>((p ? p.activities : []).map((x: Record<string, any>) => [x.id, x]));
    const lines = P.cuts ? P.cuts.map((c: Record<string, any>) => `- ${c.id} ${c.name}: −${c.wd} wd`).join('\n')
      : P.rows.slice(0, 12).map((r: Record<string, any>) => `- ${r.name.startsWith(r.id) ? r.name : r.id + ' ' + r.name}: ${r.after}`).join('\n') + (P.rows.length > 12 ? `\n- … ${P.rows.length - 12} more` : '');
    const guard = P.guard ? '\n\nLogic guards: no loops' + (P.guard.warnings ? `, ${P.guard.warnings} warning${P.guard.warnings > 1 ? 's' : ''} to review` : '') + '.' : '';
    const text = `${P.title}:\n${lines}\n\n${md(P.summary)}${P.placeholder ? ' ' + P.placeholder : ''}${guard}${tail}`;
    if (P.review) return { ...out, text: text + `\n\nReview only: apply the ranges in ${a.ref.label}.` };
    if (P.props && !P.demo) {
      const edits = P.rows.map((r: Record<string, any>) => ({ raw: true, activityId: r.id, activityName: r.name.startsWith(r.id) ? r.name.slice(r.id.length).trim() : r.name, field: r.what, before: r.before || '—', after: r.after }));
      const ids = [...new Set(edits.map((e: Record<string, any>) => e.activityId))], matches = [{ label: P.title.toLowerCase(), count: ids.length, ids }];
      const { project: _drop, ...prop } = this.schedule().propose({ id: 'cl' + Date.now(), status: 'pending', summary: text, kind: 'cleanse', edits, fix: { kind: 'cleanse', props: P.props }, project: P.project, chips: [], matches, scenarioName: P.title, editCount: edits.length });
      return { ...out, text, matches, proposal: prop };
    }
    const edits = (P.cuts || []).filter((c: Record<string, any>) => byId.has(c.id)).map((c: Record<string, any>) => { const x = byId.get(c.id)!; return { activityId: c.id, activityName: x.name, field: 'duration', before: x.dur, after: Math.max(0, x.dur - c.wd) }; });
    if (P.demo || !edits.length) return { ...out, text: text + '\n\nDemo data: nothing to accept on this project.' };
    const matches = [{ label: 'least-cost crash', count: edits.length, ids: edits.map((e: Record<string, any>) => e.activityId) }];
    return {
      ...out, text, matches,
      proposal: this.schedule().propose({ id: 'lc' + Date.now(), status: 'pending', summary: text, kind: 'set_duration', edits, chips: [], matches, scenarioName: 'Crash to least cost', editCount: edits.length }),
    };
  },
  agentDecide(this: any, msgT: number, accept: boolean, draft = false, by = 'planner', plan?: Record<string, any>, rationale?: string): any {
    if (!toolGate(accept ? 'accept' : 'reject', by).ok) return; // AGT-002: Accept is the planner's (T2)
    const ag = this.state.agent;
    const idx = ag.msgs.findIndex((m: Record<string, any>) => m.t === msgT);
    if (idx < 0) return;
    const prop = ag.msgs[idx].proposal;
    if (!prop || prop.status !== 'pending') return;
    if (accept && prop.planOnly) return; // AGT-003: a Plan proposal is for review only
    const sess = ag.sessionId && this.sessions ? this.sessions.get(ag.sessionId) : null;
    if (sess && sess.project && sess.project !== this.agentProjectTag().project) return; // expired: asked on another project
    if (this._stream === 1) return; if (prop.dash) return import('../agent/dashApp.ts').then(m => m.dashDecide(this, msgT, accept, prop)); // a large set is streaming in (Cancel is on its progress bar); DSH-031: a dashboard proposal writes ext.DASH only
    if (prop.action && /^fx_/.test(prop.action.kind)) { const who = this._autoApply ? 'auto' : by; return import('../agent/forensicApp.ts').then(m => m.forensicDecide(this, msgT, accept, prop, who)); } // WF-T16 / WF-T19: register rows, risk ranges, scenarios; the planner's own Accept only
    if (prop.action && prop.action.kind === 'kpi_thresholds') { const who = this._autoApply ? 'auto' : by; return import('../agent/controlChat.ts').then(m => m.controlDecide(this, msgT, accept, prop, who)); } // WF-T15: warning rules, the planner's own Accept only
    if (prop.action) { const who = this._autoApply ? 'auto' : by; return import('../agent/answersApp.ts').then(m => m.actionDecide(this, msgT, accept, prop, who)); } // WF-T03: set baseline / export to P6 (agent/answersApp.js), the planner's own Accept only
    if (!accept) {
      this.setState((s: Record<string, any>) => {
        const msgs = s.agent.msgs.slice();
        const i = msgs.findIndex((m: Record<string, any>) => m.t === msgT);
        if (i >= 0) msgs[i] = { ...msgs[i], proposal: { ...msgs[i].proposal, status: 'rejected' } };
        return { agent: { ...s.agent, msgs } };
      });
      memRecordFor(this, prop, ag, idx, 'rejected');
      this.agentPush({ role: 'agent', text: 'Proposal rejected — schedule unchanged.', chips: [], mode: 'rules' });
      this.pushUpdate('rejected', 'Proposal rejected', prop.summary);
      return;
    }
    if (!this._stream && !plan && !prop.fix && !prop.structural && (prop.edits || []).length >= 100 && !this.agentSpider()) { // BLK-006: a large set shows up live, chunk by chunk, then Accept runs as usual
      this._stream = 1; import('../workspace/logic/editStream.ts').then(m => m.streamAccept(this, prop.edits)).catch(() => true)
      .then(go => { this._stream = go ? 2 : 0; if (go) try { this.agentDecide(msgT, true, draft, by, undefined, rationale); } finally { this._stream = 0; } });
      return;
    }
    const preChange = this.snapshotChangeBaseline(this.project, this.curSchedule());
    const S = this.schedule(), cs = { label: String(prop.summary || prop.kind || 'Accept'), edits: prop.edits || prop.rows || [] };
    let before = this.span(this.curSchedule());
    const wasLeveled = !!(this.leveled && this.leveled.ok);
    let unit = this.unit();
    const spSv = this.agentSpider(); // a Spider project: the numbers are the Spider view's (working days, finish with the time), before and after
    const spBefore = spSv ? this.spiderHeadline(spSv.sd.kind) : null;
    const ctxFix = prop.fix && (prop.fix.kind === 'progress' || prop.fix.kind === 'cost'); // WF-T02 a progress proposal applies one statusUpdate; WF-T08 a cost report sets a.actCost
    if (ctxFix && !this._ctxFix) return Promise.all([import('../agent/contextAnswer.ts'), import('../agent/costActuals.ts')]).then(([a, c]) => { this._ctxFix = { progress: a.applyProgressFix, cost: c.applyCostFix }; this.agentDecide(msgT, accept, draft, by, plan, rationale); });
    const edited = ctxFix ? this._ctxFix[prop.fix.kind](this.project, prop.fix) : prop.fix ? cleanseApply(this.project, prop.fix.props).project : prop.structural ? Agent.applyStructural(this.project, prop.structural) : Agent.applyEdits(this.project, prop.edits);
    if (prop.calendars || (prop.project && prop.project.calendars)) edited.calendars = prop.calendars || prop.project.calendars;
    const loop = prop.fix || prop.kind === 'analysis' ? loopBlock(edited) : null;
    if (loop) {
      this.agentPush({ role: 'agent', text: 'Not applied: the edits would create a logic loop (' + loop.text + ').\nProposal left pending — schedule unchanged.', chips: [], mode: 'rules', warn: true });
      return;
    }
    const totalDur = edited.activities.reduce((s: number, a: Record<string, any>) => s + a.dur, 0);
    const horizon = Math.max(this.project.horizon, Math.ceil(totalDur * 1.6) + 20);
    const baseCals = edited.calendars || this.project.calendars; // a calendar the proposal changed (rule path, prop.calendars) survives Accept
    const day0 = (baseCals[edited.defaultCal || this.project.defaultCal] || this.project.calendars[this.project.defaultCal]).day0;
    // every calendar the project has stays (an imported schedule runs on its own, holidays included); each is rebuilt from its own week and exception days when the horizon grows, and the built-in 5-day / 24/7 ones are added only when an added activity names them
    const proj = {
      ...edited, horizon,
      calendars: growCalendars({ makeCalendar: S.calendar }, baseCals, horizon, day0, edited.activities.some((a: Record<string, any>) => a.cal === 'wd5' || a.cal === 'all7')),
    };
    const cpm = S.cpm(proj);
    if (!cpm.ok) {
      this.agentPush({ role: 'agent', text: 'Could not apply the edits: ' + cpm.error + '\nProposal left pending — schedule unchanged.', chips: [], mode: 'rules', warn: true });
      return;
    }
    // NFR-003: the re-level of a large levelled schedule is made in the engine worker first; Accept then runs as usual with that plan in hand (the AIRL plan in the engine worker, or the Spider RSC run of the edited project in the Spider one)
    if (!plan && wasLeveled && proj.activities.length >= 2000) {
      if (this._relevel) return;
      const p0 = this.project, o0 = this.order, order = prop.structural ? S.order(proj, 'LST') : o0;
      this._relevel = 1; this.toastUndo('Levelling ' + proj.activities.length + ' activities…', 60000);
      (this.spiderRunOf(this.leveled) && this.spiderOn() ? S.levelSpiderAsync(this.spiderSyncEdit(proj)) : S.levelAsync(order, proj).catch(() => S.level(order, proj))).then((r: Record<string, any>) => { this._relevel = 0; if (this.project === p0 && this.order === o0) this.agentDecide(msgT, true, draft, by, r, rationale); });
      return;
    }
    const auto = !!this._autoApply; // AGT-003: the same path, called by agentAutoApply instead of the Accept button
    const auditChanges = diffProjects(this.project, proj);
    const hadSpiderPlan = !!this.spiderRunOf(this.leveled);
    const preEdit = this.cloneProject(this.project).activities; // the scenario's base for Review edits / merge (workspace F80)
    // the one commit path (state/commit.ts); AGT-001: the plan is written through S.commit, the Spider source follows the edit (io/spiderEdit.js). The re-level, view, toast and feed are the Accept's own (below); a structural accept rebuilds the order LST in a second commit, as before.
    const write = ({ order, orderRule, ...edit }: Record<string, any>) => { S.commit(cs, edit, by); if (order) S.commit(cs, { order, orderRule }, by); };
    const done = commitEdit(this, 'Accept', proj, { cpm, undo: auto ? 'Auto-apply' : 'Accept', order: prop.structural ? S.order(proj, 'LST') : null, write, toast: false, relevel: false, view: false, parity: false, update: false });
    if (done && done.ok === false) { // D2: commitEdit refuses edits that add an error (NaN, negative, duplicate id ...) before anything moves
      this.agentPush({ role: 'agent', text: 'Could not apply the edits: ' + done.error + '\nProposal left pending — schedule unchanged.', chips: [], mode: 'rules', warn: true });
      return;
    }
    this._wsAccepts = (this._wsAccepts | 0) + 1; // counted in the unsaved-changes prompt (F02)
    let after: number, kind: string;
    if (wasLeveled && hadSpiderPlan && this.spiderOn()) {
      S.relevelSpider(cs, by, plan); // the Spider plan is levelled again on the edited project
      after = this.span(this.leveled); kind = 'Spider RSC leveled';
    } else if (wasLeveled) {
      const res = plan || S.level(this.order, proj);
      S.commit(cs, { leveled: res, levelEvents: res.events }, by);
      after = this.span(res); kind = 'AIRL leveled';
    } else {
      after = this.span(cpm); kind = 'CPM';
    }
    this.changeBaseline = preChange;
    let finishText: string | null = null;
    if (spBefore) { // the same view after the edit: the Spider CPM, or the Spider RSC plan levelled again
      const spAfter = this.spiderHeadline(kind === 'Spider RSC leveled' ? 'rsc' : 'cpm');
      if (spAfter && spAfter.kind === spBefore.kind) { before = spBefore.dur; after = spAfter.dur; unit = 'wd'; finishText = spAfter.finishText; }
    }
    const scenarioName = prop.scenarioName || prop.structural?.scenarioName || 'Agent edits';
    const scId = 'sc' + Date.now() + Math.random().toString(36).slice(2, 6);
    const entry = {
      id: scId,
      name: scenarioName,
      project: this.cloneProject(this.project),
      order: (this.order || []).slice(),
      orderRule: this.orderRule,
      changeBaseline: preChange,
      createdAt: Date.now(),
      base: preEdit, parent: this.activeScenarioId || null, creator: 'agent', dataDate: this.state.startDate || null, // SCN-001 (workspace/logic/scenarioOps.js)
      wasLeveled,
    };
    const into = acceptInto(this.scenarios, this.activeScenarioId, entry, draft); // AST-005: a new scenario, or the current draft when the user chose so
    this.scenarios = into.scenarios; this.activeScenarioId = into.activeId;
    const landed = draft ? into.name || 'Current draft' : scenarioName;
    this.saveScenarios();
    const nEdits = prop.structural ? (prop.rows || []).filter((r: Record<string, any>) => r.field !== 'warning').length : (prop.edits || []).length;
    this.setState((s: Record<string, any>) => {
      const msgs = s.agent.msgs.slice();
      const i = msgs.findIndex((m: Record<string, any>) => m.t === msgT);
      if (i >= 0) { const why = rationale != null ? String(rationale).trim().slice(0, 500) : ''; msgs[i] = { ...msgs[i], proposal: { ...msgs[i].proposal, status: 'accepted', scenarioName: landed, ...(why ? { rationale: why } : {}), ...(auto ? { auto: true } : {}) } }; }
      return {
        agent: { ...s.agent, msgs },
        display: wasLeveled ? 'airl' : 'cpm',
        anim: { ...s.anim, phase: 'idle', playing: false, cursor: this.levelEvents ? this.levelEvents.length : 0 },
        editRev: s.editRev + 1, selection: null, draft: null, draftErrors: [],
        convRev: s.convRev + 1, scenRev: (s.scenRev || 0) + 1, lastMove: null,
        dragLab: { ...s.dragLab, zeroed: null, results: {} },
      };
    });
    const d = Math.round((after - before) * 10) / 10;
    this.toastUndo('Accepted · ' + before + ' → ' + after + ' ' + unit);
    this.agentPush({ role: 'agent', text: `${editsAcceptedLine(nEdits)}. ${kind} schedule replanned.\nTime impact: ${before}${unit} → ${after}${unit} (${d >= 0 ? '+' : '−'}${Math.abs(d)}${unit}), finish ${finishText || this.fmtDate(finishDayOf(this.curSchedule().makespan))}.`, chips: [], mode: 'rules', scenarioLine: landed });
    this.parityStale('agent proposal accepted');
    this.pushUpdate('accepted', (auto ? 'Auto · ' : '') + (draft ? 'Draft · ' : 'Scenario · ') + landed, `${prop.summary} · ${before}${unit} → ${after}${unit}`, auto ? 'auto' : undefined);
    { const t = this.agentProjectTag(); const why = rationale != null ? String(rationale).trim().slice(0, 500) : ''; (this.auditLog || (this.auditLog = createAuditLog())).append({ user: 'local user', project: t.project, version: t.version, text: prop.summary, before: before + unit, after: after + unit, changes: auditChanges, ...(why ? { rationale: why } : {}), ...(auto ? { tag: 'auto' } : {}) }); }
    let lesson: Record<string, any> | null = null;
    if (this.lessons) {
      const userMsg = ag.msgs.slice(0, idx).reverse().find((m: Record<string, any>) => m.role === 'user');
      const tag = this.agentProjectTag();
      lesson = this.lessons.add({
        project: tag.project, version: tag.version, session: ag.sessionId,
        request: userMsg ? userMsg.text : prop.summary, summary: prop.summary,
        impact: `${before}${unit} → ${after}${unit} (${d >= 0 ? '+' : '−'}${Math.abs(d)}${unit})`,
        nodes: chipNodeIds(tag.project, ag.msgs[idx].chips || []), ...(auto ? { tag: 'auto' } : {}),
      });
      this.setState((s: Record<string, any>) => ({ agent: { ...s.agent, brainRev: s.agent.brainRev + 1 } }));
    }
    memLink(this, memRecordFor(this, prop, ag, idx, 'accepted', { before: { finish: before }, after: { finish: after }, unit }, lesson && lesson.id), auto ? 'Auto-apply' : 'Accept');
    if (this.state.dcma) this.runDcmaChecks();
  },
};
