// Agent chat: examples, send, analysis questions, proposals from analysis screens, accept/reject decisions and the Agent tab's values. Mixed into App (T-08-01).
import { ANALYSIS_PRESETS, analysisLesson, answerAnalysis, answerRisksWithModel, compareEarlier, detectAnalysisIntent, earlierRuns, presetQuestion, riskHistoryFrom } from '../agent/analysisTools.js';
import * as Agent from '../agent/agent.js';
import { DEMO_TAG } from '../analysis/reports/demoInputs.js';
import { EVAL_CASES } from '../agent/evalset.js';
import { BROAD_CASES } from '../agent/evalset.broad.js';
import AR_BEST from '../../autoresearch/best.json'; // autoresearch best score, bundled at build
import { LIVE_TRAIN_VERSION, writeLiveTrainOn } from '../agent/trainMeta.js';
import { PRESETS, buildPrompt } from '../agent/presets.js';
import { PROVIDER_PRESETS, LOGIN_PRESET, activeProvider, buildGrounding, chatHistory, normalizeArgs, providerFor, providerReady, readModelConfig, generativeFromModel, isDecisionProvider } from '../agent/models.js';
import { loginVendorOf } from '../views/settings/model.js';
import { jevEdit } from '../agent/jevEdit.js';
import { openTurn, turnRefs } from '../agent/turn.js';
import { memoryLine } from '../agent/memory/index.js';
import { memFor, memLink, memRecordFor } from '../agent/memoryChat.js';
import { agoLabel, historySections, providerOf } from '../agent/sessions.js';
import { lastTurnSnippet } from '../chat/homeChat.js';
import { buildMatchGroups, chatToMarkdown } from '../agent/steps.js';
import { buildProjectSummary, inferSoftCodes } from '../agent/projectSummary.js';
import { chipNodeIds, localGraph } from '../agent/brain.js';
import { applyProposals as cleanseApply } from '../analysis/quality/cleanse.js';
import { crashSlopes } from '../analysis/timecost/model.js';
import { createAuditLog, diffProjects } from '../projects/auditLog.js';
import { acceptInto, editsAcceptedLine } from '../agent/wording.js';
import { loadRevisions } from '../views/analysis/forensics/useRevisions.js';
import { loopBlock } from '../analysis/quality/integrity.js';
import { runPeriod } from '../analysis/forensics/monthly.js';
import { tickOnboarding } from '../onboarding/checklist.js';
import { TIER_LABEL, toolGate } from '../agent/tiers.js';
import { tr } from '../i18n/index.js';
import { growCalendars } from './shared.js';
import { commitEdit } from './commit.js';
import { getPanels, togglePane, agentDockOn } from '../workspace/logic/panels.js';
import { ANALYSIS_TABS } from '../analysis/context.js';
import { collectFindings } from '../analysis/reports/collect.js';
import { readRegister } from '../analysis/forensics/eot.js';
import { accessReason, autoApplyVerdict, readApplyMode, writeApplyMode } from '../agent/autoApply.js';
import { getRole } from '../projects/role.js';
import { WANTS_GENERATIVE } from '../workspace/logic/generativeGate.js';
import { finishDayOf } from '../util/finishDay.js';
import { routeMention, answerAsAgent, memoryLabel } from '../agent/rosterChat.js';
import { ROSTER, packInfo, rosterText } from '../agent/roster.js';
import { getLocale } from '../i18n/index.js';
import { readReplySpeed, writeReplySpeed } from '../agent/replySpeed.js';
import { examplesFor, routeAnswer, CONSTRUCTION_EXAMPLES } from '../agent/answers.js';

// Schedule-agent answers that have an analysis screen behind them get a chip that opens it.
const SCREEN_OF = {
  dcma: { label: 'Assurance · Quality', to: ['assurance', 'quality'] },
  assurance: { label: 'Assurance · Quality', to: ['assurance', 'quality'] },
  crash_advice: { label: 'Time–Cost · Crash', to: ['timecost', 'crash'] },
  driving_path: { label: 'Risk · Paths', to: ['risk', 'paths'] },
  compare_critical: { label: 'Risk · Paths', to: ['risk', 'paths'] },
};

export const agentChatActions = {
  agentExamples() { return this.state.datasetKey === 'construction' ? CONSTRUCTION_EXAMPLES : examplesFor(this.project, this.baseline); }, // WF-T03: ids of the OPEN project, never fixed ones
  async agentSend(text, by = 'planner', o = {}) { // o.refs: chat references of this turn (Home composer, chatRefs.js turnRefs): a ready model reads them (the early rules answer is skipped), else the first reply names them
    const msg = String(text || '').trim();
    if (!msg || this.state.agent.busy || !this.state.ready) return;
    const p = this.project, mod0 = this.state.agent.model, refs = turnRefs(o && o.refs, !!(mod0 && mod0.on && providerReady(activeProvider(mod0)))), refsTxt = refs.text; // synchronous: the composer reads the pushed user message right after the call
    const history = chatHistory(this.state.agent.msgs);
    this.agentPush({ role: 'user', text: msg });
    tickOnboarding('agent');
    const busySteps = [{ id: 'read', label: 'Reading your message', at: 0 }]; this.setState(s => ({ agent: { ...s.agent, busy: true, busySteps } }));
    const turn = this._agentTurn = Object.assign(openTurn(), { t0: Date.now(), text: msg, trace: busySteps, mem: memFor(this, p, msg) }), reply = (m) => (turn.stopped ? null : this.agentReply(refs.take(m), turn)); // HOM-014: a stopped turn's replies are dropped
    const step = (id, label, detail = null) => { if (turn.stopped || this._agentTurn !== turn) return; turn.trace = [...turn.trace, { id, label, detail, at: Date.now() - turn.t0 }]; this.setState(s => ({ agent: { ...s.agent, busySteps: turn.trace } })); }; // the busy log: what this turn really does, in order, at its real times; agentReply keeps it
    // AGT-002: every turn names its tool before it runs; a caller below the tool's tier gets a refusal, nothing runs (agent/tiers.js)
    const gate = (tool) => { const g = toolGate(tool, by); Object.assign(turn, { tool, tier: g.tier }); if (!g.ok) throw g; };
    try {
      { const cc = await import('../agent/costControlChat.js').then(m => m.costControlTurn(this, { msg, refs: refs.list })); if (cc) { gate(cc.tool); step('ans', 'Answering from the cost', cc.key); if (refs.list.length) refs.done(); await reply(cc.reply); return; } } // WF-T14: a priced variation, EAC by method, cash flow, cash-in, and with a budget / PO register / payment schedule attached: reconcile, commitments, cost loading (agent/costControlChat.js)
      { const fx = await import('../agent/forensicApp.js').then(m => m.forensicTurn(this, msg, refs.list)); if (fx) { gate(fx.tool); turn.mem = []; if (refs.list.length) refs.done(); step('ans', 'Answering from the schedule', fx.key); await reply(fx.reply); return; } } // WF-T16 / WF-T19: risk register, P-dates with nothing set, workshop list, weather, windows, as-built, collapse, measured mile, recovery, what-if (agent/forensicApp.js)
      if (refs.list.length) { const c = await import('../agent/costChat.js').then(m => m.costChatTurn(this, { msg, refs: refs.list })) || await import('../agent/contextAnswer.js').then(m => m.contextChatTurn(this, { msg, refs: refs.list, live: refs.live })); if (c) { gate(c.tool); step('ctx', 'Reading the attached files'); refs.done(); await reply(c.reply); return; } } // WF-T08: a cost report -> an actual-cost proposal; WF-T02: a progress return -> a proposal (Accept applies it); offline, letters and workbooks are answered from the files
      // @handle: a roster agent answers in-app (agent/rosterChat.js); the pills never reach the rule parser below
      const rt = routeMention(msg);
      if (rt) { gate('kb_answer'); await this.agentAskRoster(rt, history, reply); return; }
      // several what-ifs in one prompt, "what if X", strategies, "make a TL chart": workspace/logic/chatWire.js, loaded on those wordings only (GEN-013/GEN-014: the generative alternation is chatWire.WANTS_GENERATIVE itself, imported, so new phrasings need one edit)
      if (/^\s*(compare|what\s+if)\b.*(\svs\.?\s|\sversus\s|;)|\b(tl|time[- ]location)\s+chart\b/i.test(msg) || WANTS_GENERATIVE.test(msg)) {
        const w = await import('../workspace/logic/chatWire.js').then(m => gate('scenarios') || m.chatWire(this, msg), () => null); // a refused gate throws past the load-failure handler
        if (w) { await reply(w); return; }
      }
      { const c = await import('../agent/controlChat.js').then(m => m.controlTurn(this, msg)); if (c) { gate(c.tool); turn.mem = []; step('ans', 'Answering from the schedule', c.key); await reply(c.reply); return; } } // WF-T15: KPIs, trend over the updates, MTA, S-curve, peaks, portfolio, warning rules (agent/controlAnswers.js); not an edit, so no edit memory on its card
      if (routeAnswer(msg)) { const pa = await import('../agent/answersApp.js').then(m => m.answerTurn(this, msg), () => null); if (pa) { gate(pa.tool); step('ans', 'Answering from the schedule', pa.key); await reply(pa.reply); return; } } // WF-T03: plain questions get the number or the analysis (agent/answers.js ANSWER_ROUTES)
      { const d = await import('../agent/dashApp.js').then(m => m.dashChatTurn(this, msg)); if (d) { gate(d.tool); step('dash', 'Reading the dashboard'); await reply(d.reply); return; } } /* DSH-030..032: dashboard wording -> a proposal card for ext.DASH, a tile explained, or the code-tile refusal */ { const x = (this._xTools && this._xTools.size ? await import('../plugins/agentTools.js').then(m => m.agentExtTurn(this, msg, { by })) : null) || (/\b(make|create|build|draft|write|buat\w*)\b[^.?!]{0,20}\bmod\b/i.test(msg) ? await import('../plugins/makeModChat.js').then(m => m.makeModTurn(this, msg)) : null) || (/\b(community|forum|komunitas)\b/i.test(msg) ? await import('../community/agentSearch.js').then(m => m.agentCommunityTurn(msg)).catch(() => null) : null); if (x) { await reply(x); return; } } // PLG-052 extension agent tools, MOD-009 make a mod (a draft, plugins/makeModChat.js), then community search (read only) { const m = await import('../analysis/newschedule/intent.js'), w = this.wsOpen && m.newScheduleIntent(msg); if (w) { gate('help'); step('build', 'Opening New schedule'); this.wsOpen('F190', { prefill: w }); await reply(m.prefillReply(w)); return; } } // NS-09: "new schedule for a 12 km pipeline starting 5 Jan" opens the wizard prefilled; rules only, writes nothing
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
      const struct = Agent.parseStructural(p, msg);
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
            matches: sp.matches || [], scenarioName: sp.scenarioName, editCount: (sp.rows || []).filter(r => r.field !== 'warning').length,
          }),
        });
        return;
      }
      step('kb', 'Looking in the knowledge base'); const kb = await this.agentKnowledge(msg);
      if (kb) { gate('kb_answer'); await reply(kb); return; }
      if (detectAnalysisIntent(msg)) gate('analysis');
      step('an', 'Checking the schedule analyses'); const an = await this.agentAnalysis(msg, q);
      if (an) { await reply(an); return; }
      const ag = this.state.agent, cat = /* HUB-021 / 022: a where / how / what-is wording loads the catalogue (agent/catalogueApp.js); no model, it answers; a model, it grounds it */ !q && /^\s*(where|how|what|which|is there|open|di\s*mana|bagaimana|cara|apa|buka)\b/i.test(msg) ? await import('../agent/catalogueApp.js').then(m => m.catalogueFor(this, msg, getLocale()), () => null) : null;
      if (cat && (cat.go || !(ag.model && ag.model.on && providerReady(activeProvider(ag.model))))) { gate(cat.go ? 'edit' : 'kb_answer'); await reply(cat.go ? cat.go(this) : cat.reply); return; } // HUB-025: "open <feature> and <edit>" opens it and proposes once, an edit (T1)
      // Jev (System One, a decision model): classifies a paraphrased edit the rules missed, in one call; confidence-gated, the number comes from the wording, the planner still Accepts (agent/jevEdit.js)
      const jev = ag.model && this.modelStore && this.modelStore.decide ? providerFor(ag.model, 'typesafe') : null;
      if (jev && providerReady(jev) && !q && !cat) {
        gate('propose_edits');
        step('jev', 'Classifying the edit', jev.model); const j = await jevEdit({ project: p, message: msg, ask: (st, qs) => this.modelStore.decide(jev.id, st, qs) });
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
          const grounding = buildGrounding({ project: p, message: msg, projectCode: tag.project, brain: this._brain, lessons, memory: (turn.mem || []).map(memoryLine), trainVersion: LIVE_TRAIN_VERSION, cpm: this.agentCpm(), xTools: this._xTools, catalogue: cat ? cat.lines : '' });
          // NFR-007: the text shows while the model writes it (at most one paint per 60 ms); JSON meant for the rules is not shown
          let said = '', due = 0;
          const onDelta = (t) => {
            if (!said) step('write', 'Writing the answer'); said += t;
            if (turn.stopped || /^\s*[{[`]/.test(said) || Date.now() < due) return;
            due = Date.now() + 60;
            this.setState(s => ({ agent: { ...s.agent, stream: said } }));
          };
          const out = await this.modelStore.chat(prov.id, prov.model, grounding.system, [...history, { role: 'user', content: refsTxt ? refsTxt + '\nQuestion: ' + msg : msg }], onDelta, turn.signal).finally(() => this.refreshAiUsage());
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
              const w = await import('../workspace/logic/chatWire.js').then(m => m.chatIntentScenario(this, gi, msg), () => null);
              if (w) { await reply({ ...w, mode: modeTag }); return; }
            }
            await reply(cat ? (await import('../agent/catalogue.js')).modelAnswer(this._catalogue, cat, out.text, modeTag) /* HUB-022: unknown feature -> offline answer */ : { role: 'agent', text: out.text, chips: grounding.chips, mode: modeTag, opens: [...new Set(out.text.match(/\bF\d{2,3}\b/g) || [])].map(feature => ({ feature })) }); // HUB-024: a feature the model names gets its Open chip (Home opens it in the work pane)
            return;
          }
        } catch (e) {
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
        const to = SCREEN_OF[q.type];
        await reply({ role: 'agent', text: a.text, chips: a.chips || [], matches: a.matches || [], mode: 'rules', ...(to ? { refs: [{ kind: 'screen', label: to.label, to: to.to }] } : {}) });
        return;
      }
      if (cat) { gate('kb_answer'); await reply(cat.reply); return; } // the model said nothing usable: the catalogue answer stands
      const IN = p && p.activities && p.activities.length ? await import('../agent/insights.js') : null, ov = !!(IN && IN.wantsOverview(msg)); gate(ov ? 'query' : 'help'); if (ov) { step('ov', 'Answering from the schedule', 'overview'); await reply({ role: 'agent', text: (await IN.buildInsights({ project: p, answer: (x) => this.agentAnswerQuery(x), pick: IN.OVERVIEW_PICK })).markdown, chips: [], mode: 'rules' }); return; } // "Analyze this schedule": the insights, not the help text (read only)
      await reply({ role: 'agent', text: 'I can query the schedule or propose edits. Use # to mention activities, WBS, or activity codes.\n\nTry:\n' + this.agentExamples().map(e => '- ' + e).join('\n'), chips: [], mode: 'rules' });
    } catch (g) {
      if (!g || !g.max) throw g;
      await reply({ role: 'agent', text: `This is a ${TIER_LABEL[g.tier]} step (${g.tier}); this caller may go no further than ${TIER_LABEL[g.max]} (${g.max}). Nothing was run. The planner asks for it in the chat.`, chips: [], mode: 'rules', warn: true });
    } finally {
      if (this._agentTurn === turn) { this._agentTurn = null; this.setState(s => ({ agent: { ...s.agent, busy: false, busySteps: [], stream: '' } })); } // after Stop the next turn owns busy
    }
  },
  // @handle routing: persona + knowledge pack + project summary go to the connected model; no model = quote the pack. The model never edits:
  // its PROPOSE line is parsed and validated by the rule engine like a typed request, and the user still has to Accept.
  async agentAskRoster(rt, history, reply = (m) => this.agentReply(m)) {
    const ag = this.state.agent, p = this.project;
    const prov = ag.model && ag.model.on ? activeProvider(ag.model) : null;
    const live = !!(prov && providerReady(prov) && this.modelStore);
    const pack = rt.agent.kind === 'app' ? (await import('../agent/knowledge/packs.js')).PACKS[rt.agent.id] || '' : '';
    const r = await answerAsAgent(rt, {
      chat: live ? (system, messages) => this.modelStore.chat(prov.id, prov.model, system, messages).finally(() => this.refreshAiUsage()) : null,
      pack, summaryText: buildProjectSummary(p).text, history, lang: getLocale(),
    });
    const msg = { role: 'agent', text: r.text, chips: [], mode: r.mode, agentLabel: r.label };
    if (r.propose) {
      const e = Agent.resolveEditIntent(p, r.propose, null, null, { startDate: this.state.startDate });
      if (e.kind !== 'unknown' && e.ok) { msg.text += '\n\nProposed change (checked by the rule engine, needs Accept): ' + e.summary; msg.chips = e.chips; msg.matches = e.matches; msg.proposal = this.schedule().propose(e.proposal); }
      else msg.text += '\n\nThe agent suggested a change but the rule engine could not validate it, so nothing is proposed.';
    }
    await reply(msg);
  },
  // Models tab: put @handle in the composer and open the chat drawer (open first: a fresh drawer ignores a draft written in the same update)
  agentMention(id) {
    const write = () => this.setState(s => ({ agent: { ...s.agent, draft: '@' + id + ' ', draftRev: s.agent.draftRev + 1, draftRefs: [] } }));
    if (this.state.agent.drawerOpen) write();
    else this.setState(s => ({ agent: { ...s.agent, drawerOpen: true } }), () => setTimeout(write, 60));
  },
  // One home for the agent per screen: the Agent tab of the right dock on the Gantt, the floating drawer elsewhere. open true / false forces, else toggles.
  agentDock(open) {
    if (this.state.tab !== 'gantt') { this.setState(s => ({ agent: { ...s.agent, drawerOpen: open == null ? !s.agent.drawerOpen : open } })); return; }
    const P = getPanels(), on = agentDockOn(P.get('insp'));
    if (on && open !== true) P.patch('insp', togglePane(P.get('insp'), 'agent'));
    else if (!on) { P.patchView('insp', 'gantt', { tab: 'agent' }); P.patch('insp', { open: true, folded: false }); }
  },
  // Knowledge base (KB-005) and chat-triggered skills (SKL-001): logic in agent/kbChat.js, loaded only when the user has a wiki.
  async agentKnowledge(msg) {
    let raw = null; try { raw = localStorage.getItem('airl.wiki.v1'); } catch { /* no storage */ }
    return raw ? (await import('../agent/kbChat.js')).kbReply(msg) : null;
  },
  agentAnswerCard(t, optionId) { import('../agent/kbChat.js').then(k => k.answerCardFor(this, t, optionId)); },
  agentOpenOutput(o) { import('../agent/kbChat.js').then(k => k.openOutput(this, o)); },
  // F39: analysis questions (P-dates, quality score, trace, least-cost crash, monthly metrics) by agent/analysisTools.js; ones the schedule agent matches keep their path
  async agentAnalysis(msg, q) {
    const key = detectAnalysisIntent(msg);
    if (!key || (q && q.type !== 'count' && !(key === 'openends' && q.type === 'fix_housekeeping')) || msg.includes('#')) return null;
    if (key === 'trace' && !/\btrace\b/i.test(msg)) return null;
    const p = this.project;
    if (Agent.resolveEditIntent(p, msg).kind !== 'unknown') return null;
    const ctx = this.analysisCtx(this.renderVals());
    const meta = { ...ctx.meta, startDate: ctx.startDate };
    const env = { schedule: this.schedule(), project: p, meta, parity: ctx.parity, crash: ctx.isDemo ? [] : crashSlopes(ctx), isDemo: ctx.isDemo, demo: ctx.demo, F: null, sim: null, monthly: null };
    // T-08-11: the Scorecard screen and the report facts are lazy chunks; this answer loads them when it needs them
    const { scorecardModel } = key === 'health' ? await import('../views/analysis/quality/Scorecard.jsx') : {};
    const { facts: anFacts, simFacts: anSimFacts } = !ctx.isDemo && p ? await import('../analysis/reports/pack.js') : {};
    if (key === 'health') env.sc = scorecardModel(ctx); // T-28-11: the same model the Scorecard screen shows
    if (!ctx.isDemo && p) {
      const risk = this.state.an.risk || {};
      if (key === 'quality' || key === 'trace') env.F = anFacts({ solveCPM: env.schedule.cpm, wdBetween: env.schedule.wdBetween }, p, ctx.startDate, null);
      env.sim = anSimFacts(risk.mode === 'post' ? risk.resultPost : risk.result, ctx.startDate);
      if ((key === 'forensic' || key === 'report') && ctx.store && ctx.store.api && ctx.store.api.loadRecords) {
        const row = (ctx.store.rows || []).find(r => r.id === ctx.store.openId), cuts = row ? [...row.cutoffs].sort((x, y) => x.cutoff_date.localeCompare(y.cutoff_date)) : [];
        const cut = cuts.find(c => c.id === ctx.store.openCutoffId) || cuts[cuts.length - 1];
        if (cut) {
          env.findings = collectFindings(ctx.store.api, cut.id, { rev: ctx.meta.rev, startDate: ctx.startDate });
          try { env.eot = readRegister(ctx.store.api, cut.id); } catch { env.eot = null; }
        }
      }
      if (key === 'monthly' || key === 'diff') {
        const revs = (await loadRevisions(ctx)).filter(r => !r.tia);
        if (key === 'diff') env.revs = revs;
        else if (revs.length > 1) { try { env.monthly = runPeriod(revs); } catch (e) { env.monthly = { error: e.message }; } }
      }
      if (/pdate|drivers|fragnet|progress/.test(key)) await import('../agent/kbChat.js').then(k => k.live(this, key, msg, env, ctx)).catch(() => {});
    }
    let a;
    if (key === 'risks' && !ctx.isDemo && p) {
      // Identify risks: rule rows plus history (lessons, earlier register decisions) and, when a provider is ready,
      // model suggestions. The model only proposes; nothing reaches the register until the planner accepts a row there.
      const risk = this.state.an.risk || {};
      env.lessons = this.lessons ? this.lessons.list() : [];
      env.projectCode = this.agentProjectTag().project;
      env.register = risk.register || [];
      env.decided = risk.decided || [];
      try {
        const row = ctx.store && (ctx.store.rows || []).find(r => r.id === ctx.store.openId);
        const cuts = row ? [...row.cutoffs].sort((x, y) => x.cutoff_date.localeCompare(y.cutoff_date)) : [];
        env.riskHistory = ctx.store && ctx.store.api ? riskHistoryFrom(ctx.store.api, cuts.map(c => ({ id: c.id, label: c.label })), { skip: ctx.store.openCutoffId }) : [];
      } catch { env.riskHistory = []; }
      const ag = this.state.agent, prov = ag.model && ag.model.on ? activeProvider(ag.model) : null;
      a = prov && providerReady(prov)
        ? await answerRisksWithModel(msg, env, (system, messages) => this.modelStore.chat(prov.id, prov.model, system, messages).finally(() => this.refreshAiUsage()), prov.model)
        : answerAnalysis(msg, env);
    } else a = answerAnalysis(msg, env);
    if (!a) return null;
    const md = (parts) => (parts || []).map(x => (typeof x === 'string' ? x : '**' + x.b + '**')).join('');
    const R = a.record, tag = this.agentProjectTag();
    const refs = [...(a.ref ? [{ kind: 'screen', label: a.ref.label, to: a.ref.to }] : []),
      ...(R.demo ? [{ kind: 'demo', label: DEMO_TAG }] : []),
      { kind: 'source', label: `${R.module} · ${R.rev} · DD ${R.dataDate}` }, { kind: 'parity', label: 'P6 parity: ' + R.parity },
      ...R.ids.map(id => ({ kind: 'activity', id, label: id }))];
    let earlier = null;
    if (this.lessons && !ctx.isDemo && R.headline) {
      earlier = compareEarlier(R, earlierRuns(this.lessons.list(), tag.project, a.key));
      if (earlier) refs.push({ kind: 'lesson', id: earlier.lesson.id, session: earlier.lesson.session, label: 'Earlier · ' + earlier.lesson.record.rev + ' · ' + earlier.lesson.record.headline });
      this.lessons.add(analysisLesson(tag, R, this.state.agent.sessionId));
      this.setState(s => ({ agent: { ...s.agent, brainRev: s.agent.brainRev + 1 } }));
    }
    const tail = (a.warn ? '\n\n' + a.warn : '') + (earlier ? '\n\n' + earlier.text : '');
    const out = { role: 'agent', chips: [], mode: 'rules', refs, analysis: a.key, record: R, q: msg, warn: !!a.warn || a.state === 'blocked', visual: a.visual };
    if (a.traceId) this.setState(s => ({ an: { ...s.an, reports: { ...(s.an.reports || {}), traceId: a.traceId } } }));
    if (!a.proposal) return { ...out, text: md(a.text) + (a.meta ? '\n\n' + a.meta : '') + tail + (R.demo ? '\n\nDemo data: not this project.' : '') };
    const P = a.proposal, byId = new Map((p ? p.activities : []).map(x => [x.id, x]));
    const lines = P.cuts ? P.cuts.map(c => `- ${c.id} ${c.name}: −${c.wd} wd`).join('\n')
      : P.rows.slice(0, 12).map(r => `- ${r.name.startsWith(r.id) ? r.name : r.id + ' ' + r.name}: ${r.after}`).join('\n') + (P.rows.length > 12 ? `\n- … ${P.rows.length - 12} more` : '');
    const guard = P.guard ? '\n\nLogic guards: no loops' + (P.guard.warnings ? `, ${P.guard.warnings} warning${P.guard.warnings > 1 ? 's' : ''} to review` : '') + '.' : '';
    const text = `${P.title}:\n${lines}\n\n${md(P.summary)}${P.placeholder ? ' ' + P.placeholder : ''}${guard}${tail}`;
    if (P.review) return { ...out, text: text + `\n\nReview only: apply the ranges in ${a.ref.label}.` };
    if (P.props && !P.demo) {
      const edits = P.rows.map(r => ({ raw: true, activityId: r.id, activityName: r.name.startsWith(r.id) ? r.name.slice(r.id.length).trim() : r.name, field: r.what, before: r.before || '—', after: r.after }));
      const ids = [...new Set(edits.map(e => e.activityId))], matches = [{ label: P.title.toLowerCase(), count: ids.length, ids }];
      const { project: _drop, ...prop } = this.schedule().propose({ id: 'cl' + Date.now(), status: 'pending', summary: text, kind: 'cleanse', edits, fix: { kind: 'cleanse', props: P.props }, project: P.project, chips: [], matches, scenarioName: P.title, editCount: edits.length });
      return { ...out, text, matches, proposal: prop };
    }
    const edits = (P.cuts || []).filter(c => byId.has(c.id)).map(c => { const x = byId.get(c.id); return { activityId: c.id, activityName: x.name, field: 'duration', before: x.dur, after: Math.max(0, x.dur - c.wd) }; });
    if (P.demo || !edits.length) return { ...out, text: text + '\n\nDemo data: nothing to accept on this project.' };
    const matches = [{ label: 'least-cost crash', count: edits.length, ids: edits.map(e => e.activityId) }];
    return {
      ...out, text, matches,
      proposal: this.schedule().propose({ id: 'lc' + Date.now(), status: 'pending', summary: text, kind: 'set_duration', edits, chips: [], matches, scenarioName: 'Crash to least cost', editCount: edits.length }),
    };
  },
  // An analysis screen hands the agent a ready proposal (weather lag, acceleration plan): it lands as a normal
  // pending proposal card in the thread; nothing changes until the planner presses Accept.
  proposeFromAnalysis({ summary, edits, kind, scenarioName }) {
    if (!this.project || !edits || !edits.length) return false;
    const ids = [...new Set(edits.map(e => e.activityId))];
    const matches = [{ label: kind || 'analysis', count: ids.length, ids }];
    this.agentPush({ role: 'agent', text: summary, chips: [], mode: 'rules', matches,
      proposal: this.schedule().propose({ id: 'an' + Date.now(), status: 'pending', summary, kind: kind || 'analysis', edits, chips: [], matches, scenarioName: scenarioName || summary, editCount: edits.length }) });
    this.setState(s => ({ tab: 'agent', menu: null, agent: { ...s.agent, view: 'thread' } }));
    return true;
  },
  agentDecide(msgT, accept, draft = false, by = 'planner', plan) {
    if (!toolGate(accept ? 'accept' : 'reject', by).ok) return; // AGT-002: Accept is the planner's (T2)
    const ag = this.state.agent;
    const idx = ag.msgs.findIndex(m => m.t === msgT);
    if (idx < 0) return;
    const prop = ag.msgs[idx].proposal;
    if (!prop || prop.status !== 'pending') return;
    if (accept && prop.planOnly) return; // AGT-003: a Plan proposal is for review only
    const sess = ag.sessionId && this.sessions ? this.sessions.get(ag.sessionId) : null;
    if (sess && sess.project && sess.project !== this.agentProjectTag().project) return; // expired: asked on another project
    if (this._stream === 1) return; if (prop.dash) return import('../agent/dashApp.js').then(m => m.dashDecide(this, msgT, accept, prop)); // a large set is streaming in (Cancel is on its progress bar); DSH-031: a dashboard proposal writes ext.DASH only
    if (prop.action && /^fx_/.test(prop.action.kind)) { const who = this._autoApply ? 'auto' : by; return import('../agent/forensicApp.js').then(m => m.forensicDecide(this, msgT, accept, prop, who)); } // WF-T16 / WF-T19: register rows, risk ranges, scenarios; the planner's own Accept only
    if (prop.action && prop.action.kind === 'kpi_thresholds') { const who = this._autoApply ? 'auto' : by; return import('../agent/controlChat.js').then(m => m.controlDecide(this, msgT, accept, prop, who)); } // WF-T15: warning rules, the planner's own Accept only
    if (prop.action) { const who = this._autoApply ? 'auto' : by; return import('../agent/answersApp.js').then(m => m.actionDecide(this, msgT, accept, prop, who)); } // WF-T03: set baseline / export to P6 (agent/answersApp.js), the planner's own Accept only
    if (!accept) {
      this.setState(s => {
        const msgs = s.agent.msgs.slice();
        const i = msgs.findIndex(m => m.t === msgT);
        if (i >= 0) msgs[i] = { ...msgs[i], proposal: { ...msgs[i].proposal, status: 'rejected' } };
        return { agent: { ...s.agent, msgs } };
      });
      memRecordFor(this, prop, ag, idx, 'rejected');
      this.agentPush({ role: 'agent', text: 'Proposal rejected — schedule unchanged.', chips: [], mode: 'rules' });
      this.pushUpdate('rejected', 'Proposal rejected', prop.summary);
      return;
    }
    if (!this._stream && !plan && !prop.fix && !prop.structural && (prop.edits || []).length >= 100 && !this.agentSpider()) { // BLK-006: a large set shows up live, chunk by chunk, then Accept runs as usual
      this._stream = 1; import('../workspace/logic/editStream.js').then(m => m.streamAccept(this, prop.edits)).catch(() => true)
        .then(go => { this._stream = go ? 2 : 0; if (go) try { this.agentDecide(msgT, true, draft, by); } finally { this._stream = 0; } });
      return;
    }
    // Snapshot change baseline BEFORE accept (Gantt Δ vs this).
    const preChange = this.snapshotChangeBaseline(this.project, this.curSchedule());
    const S = this.schedule(), cs = { label: String(prop.summary || prop.kind || 'Accept'), edits: prop.edits || prop.rows || [] };
    let before = this.span(this.curSchedule());
    const wasLeveled = !!(this.leveled && this.leveled.ok);
    let unit = this.unit();
    const spSv = this.agentSpider(); // a Spider project: the numbers are the Spider view's (working days, finish with the time), before and after
    const spBefore = spSv ? this.spiderHeadline(spSv.sd.kind) : null;
    const ctxFix = prop.fix && (prop.fix.kind === 'progress' || prop.fix.kind === 'cost'); // WF-T02 a progress proposal applies one statusUpdate; WF-T08 a cost report sets a.actCost
    if (ctxFix && !this._ctxFix) return Promise.all([import('../agent/contextAnswer.js'), import('../agent/costActuals.js')]).then(([a, c]) => { this._ctxFix = { progress: a.applyProgressFix, cost: c.applyCostFix }; this.agentDecide(msgT, accept, draft, by, plan); });
    const edited = ctxFix ? this._ctxFix[prop.fix.kind](this.project, prop.fix) : prop.fix ? cleanseApply(this.project, prop.fix.props).project : prop.structural ? Agent.applyStructural(this.project, prop.structural) : Agent.applyEdits(this.project, prop.edits);
    if (prop.calendars || (prop.project && prop.project.calendars)) edited.calendars = prop.calendars || prop.project.calendars;
    const loop = prop.fix || prop.kind === 'analysis' ? loopBlock(edited) : null;
    if (loop) {
      this.agentPush({ role: 'agent', text: 'Not applied: the edits would create a logic loop (' + loop.text + ').\nProposal left pending — schedule unchanged.', chips: [], mode: 'rules', warn: true });
      return;
    }
    const totalDur = edited.activities.reduce((s, a) => s + a.dur, 0);
    const horizon = Math.max(this.project.horizon, Math.ceil(totalDur * 1.6) + 20);
    const baseCals = edited.calendars || this.project.calendars; // a calendar the proposal changed (rule path, prop.calendars) survives Accept
    const day0 = (baseCals[edited.defaultCal || this.project.defaultCal] || this.project.calendars[this.project.defaultCal]).day0;
    // every calendar the project has stays (an imported schedule runs on its own, holidays included); each is rebuilt from its own
    // week and exception days when the horizon grows, and the built-in 5-day / 24/7 ones are added only when an added activity names them
    const proj = {
      ...edited, horizon,
      calendars: growCalendars({ makeCalendar: S.calendar }, baseCals, horizon, day0, edited.activities.some(a => a.cal === 'wd5' || a.cal === 'all7')),
    };
    const cpm = S.cpm(proj);
    if (!cpm.ok) {
      // Leave proposal pending — do not mark accepted.
      this.agentPush({ role: 'agent', text: 'Could not apply the edits: ' + cpm.error + '\nProposal left pending — schedule unchanged.', chips: [], mode: 'rules', warn: true });
      return;
    }
    // NFR-003: the re-level of a large levelled schedule is made in the engine worker first; Accept then runs as usual with that plan in hand
    // (the AIRL plan in the engine worker, or the Spider RSC run of the edited project in the Spider one)
    if (!plan && wasLeveled && proj.activities.length >= 2000) {
      if (this._relevel) return;
      const p0 = this.project, o0 = this.order, order = prop.structural ? S.order(proj, 'LST') : o0;
      this._relevel = 1; this.toastUndo('Levelling ' + proj.activities.length + ' activities…', 60000);
      (this.spiderRunOf(this.leveled) && this.spiderOn() ? S.levelSpiderAsync(this.spiderSyncEdit(proj)) : S.levelAsync(order, proj).catch(() => S.level(order, proj))).then(r => { this._relevel = 0; if (this.project === p0 && this.order === o0) this.agentDecide(msgT, true, draft, by, r); });
      return;
    }
    const auto = !!this._autoApply; // AGT-003: the same path, called by agentAutoApply instead of the Accept button
    const auditChanges = diffProjects(this.project, proj);
    const hadSpiderPlan = !!this.spiderRunOf(this.leveled);
    const preEdit = this.cloneProject(this.project).activities; // the scenario's base for Review edits / merge (workspace F80)
    // the one commit path (state/commit.js); AGT-001: the plan is written through S.commit, the Spider source follows the edit (io/spiderEdit.js).
    // The re-level, view, toast and feed are the Accept's own (below); a structural accept rebuilds the order LST in a second commit, as before.
    const write = ({ order, orderRule, ...edit }) => { S.commit(cs, edit, by); if (order) S.commit(cs, { order, orderRule }, by); };
    const done = commitEdit(this, 'Accept', proj, { cpm, undo: auto ? 'Auto-apply' : 'Accept', order: prop.structural ? S.order(proj, 'LST') : null, write, toast: false, relevel: false, view: false, parity: false, update: false });
    if (done && done.ok === false) { // D2: commitEdit refuses edits that add an error (NaN, negative, duplicate id ...) before anything moves
      this.agentPush({ role: 'agent', text: 'Could not apply the edits: ' + done.error + '\nProposal left pending — schedule unchanged.', chips: [], mode: 'rules', warn: true });
      return;
    }
    this._wsAccepts = (this._wsAccepts | 0) + 1; // counted in the unsaved-changes prompt (F02)
    let after, kind;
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
    let finishText = null;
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
    const nEdits = prop.structural ? (prop.rows || []).filter(r => r.field !== 'warning').length : (prop.edits || []).length;
    this.setState(s => {
      const msgs = s.agent.msgs.slice();
      const i = msgs.findIndex(m => m.t === msgT);
      if (i >= 0) msgs[i] = { ...msgs[i], proposal: { ...msgs[i].proposal, status: 'accepted', scenarioName: landed, ...(auto ? { auto: true } : {}) } };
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
    // Scenario line only on the accept message (not duplicated on ProposalCard).
    this.agentPush({
      role: 'agent',
      text: `${editsAcceptedLine(nEdits)}. ${kind} schedule replanned.\nTime impact: ${before}${unit} → ${after}${unit} (${d >= 0 ? '+' : '−'}${Math.abs(d)}${unit}), finish ${finishText || this.fmtDate(finishDayOf(this.curSchedule().makespan))}.`,
      chips: [], mode: 'rules', scenarioLine: landed,
    });
    this.parityStale('agent proposal accepted');
    this.pushUpdate('accepted', (auto ? 'Auto · ' : '') + (draft ? 'Draft · ' : 'Scenario · ') + landed, `${prop.summary} · ${before}${unit} → ${after}${unit}`, auto ? 'auto' : undefined);
    { const t = this.agentProjectTag(); (this.auditLog || (this.auditLog = createAuditLog())).append({ user: 'local user', project: t.project, version: t.version, text: prop.summary, before: before + unit, after: after + unit, changes: auditChanges, ...(auto ? { tag: 'auto' } : {}) }); }
    let lesson = null;
    if (this.lessons) {
      const userMsg = ag.msgs.slice(0, idx).reverse().find(m => m.role === 'user');
      const tag = this.agentProjectTag();
      lesson = this.lessons.add({
        project: tag.project, version: tag.version, session: ag.sessionId,
        request: userMsg ? userMsg.text : prop.summary, summary: prop.summary,
        impact: `${before}${unit} → ${after}${unit} (${d >= 0 ? '+' : '−'}${Math.abs(d)}${unit})`,
        nodes: chipNodeIds(tag.project, ag.msgs[idx].chips || []), ...(auto ? { tag: 'auto' } : {}),
      });
      this.setState(s => ({ agent: { ...s.agent, brainRev: s.agent.brainRev + 1 } }));
    }
    memLink(this, memRecordFor(this, prop, ag, idx, 'accepted', { before: { finish: before }, after: { finish: after }, unit }, lesson && lesson.id), auto ? 'Auto-apply' : 'Accept');
    if (this.state.dcma) this.runDcmaChecks();
  },
  // ---------- AGT-003 Agent auto-apply (agent/autoApply.js): a per-user setting, 'accept' (default) | 'auto' ----------
  agentReplySpeed() { return (this.state.agent && this.state.agent.speed) || readReplySpeed(); },
  agentSpeedSet(speed) { writeReplySpeed(speed); this.setState(s => ({ agent: { ...s.agent, speed: readReplySpeed() } })); },
  agentApplyMode() { return (this.state.agent && this.state.agent.applyMode) || readApplyMode(); },
  agentApplySet(applyMode) { writeApplyMode(applyMode); this.setState(s => ({ agent: { ...s.agent, applyMode: readApplyMode() } })); },
  // Called by agentReply after every proposal lands on the thread. In auto mode a valid Agent-mode proposal is applied through agentDecide,
  // the ONE Accept path (AST-005 destination: a new scenario, or the current draft when the planner chose so); anything else keeps the card
  // and says why in one line (proposal.held). Compare / what-if scenarios never come here: chatWire makes scenarios, no proposal.
  agentAutoApply(t) {
    const ag = this.state.agent, idx = ag.msgs.findIndex(m => m.t === t);
    if (idx < 0) return;
    const m = ag.msgs[idx], prop = m.proposal;
    const held = (reason) => this.setState(s => { const msgs = s.agent.msgs.slice(), i = msgs.findIndex(x => x.t === t); if (i >= 0) msgs[i] = { ...msgs[i], proposal: { ...msgs[i].proposal, held: tr('agenttab.held_for_accept', { reason }) } }; return { agent: { ...s.agent, msgs } }; });
    let by = ''; try { by = JSON.parse(localStorage.getItem('airl.ws.F74.by')) || ''; } catch { /* none */ }
    const v = autoApplyVerdict({
      applyMode: this.agentApplyMode(), chatMode: ag.chatMode, proposal: prop, card: m.card,
      role: this.state.role === 'viewer' ? 'viewer' : getRole(), access: prop ? accessReason(this.project, prop, by) : null,
      bigLeveled: !!(this.leveled && this.leveled.ok && this.project.activities.length >= 2000),
    });
    if (!v.auto) { if (v.reason) held(v.reason); return; }
    const n0 = ag.msgs.length;
    this._autoApply = true;
    try { this.agentDecide(t, true, !!ag.applyDraft); } finally { this._autoApply = false; }
    this.setState(s => s, () => { // after React commits the batch agentDecide wrote
      const after = this.state.agent.msgs, now = after.find(x => x.t === t);
      if (!now || now.proposal.status !== 'accepted') { // the Accept path refused it (loop, CPM, another project): its warning is on the thread, the card stays
        const w = after.slice(n0).find(x => x.warn);
        held(w ? 'validation (' + String(w.text).split('\n')[0] + ')' : 'validation');
        return;
      }
      this.agentPush({
        role: 'agent', mode: 'rules', chips: [], text: tr('agenttab.auto_applied'),
        refs: [{ kind: 'undo', label: tr('agenttab.auto_undo') }, { kind: 'apply', label: tr('agenttab.auto_switch_back') }],
      });
    });
  },
  // Claude (login) runs the Claude Code CLI of this computer: only the local dev / preview server offers it
  modelPresets() { return PROVIDER_PRESETS.filter(x => (x.kind !== 'claude-cli' && x.kind !== 'codex-cli') || this.state.agent.modelMode === 'server'); },
  async agentModelLogin(vendor) {
    const store = this.modelStore;
    if (!store || !store.loginStart) return;
    const setLogin = (patch) => this.setState(s => ({ agent: { ...s.agent, modelLogin: { ...(s.agent.modelLogin || {}), [vendor]: { ...(s.agent.modelLogin || {})[vendor], ...patch } } } }));
    setLogin({ busy: true, phase: 'starting', error: '' });
    try {
      let st = await store.loginStart(vendor);
      setLogin({ phase: st.phase, email: st.email || '', error: st.error || '', busy: st.phase === 'starting' || st.phase === 'waiting' });
      const settled = new Set(['signedIn', 'failed', 'cancelled']);
      let n = 0;
      while (!settled.has(st.phase) && n++ < 60) {
        st = await store.loginStatus({ afterRevision: st.revision || 0, provider: vendor });
        setLogin({ phase: st.phase, email: st.email || '', error: st.error || '', busy: !settled.has(st.phase) });
        if (st.cfg) this.setState(s => ({ agent: { ...s.agent, model: st.cfg } }));
      }
      if (st.cfg) this.setState(s => ({ agent: { ...s.agent, model: st.cfg } }));
      if (st.phase === 'signedIn') {
        const preset = LOGIN_PRESET[vendor];
        if (preset && vendor === 'claude' && st.cfg && !st.cfg.on) await this.agentModelSet({ on: true, providerId: preset });
      }
      setLogin({ busy: false, phase: st.phase, email: st.email || '', error: st.error || '' });
      return st;
    } catch (e) {
      setLogin({ busy: false, phase: 'failed', error: e.message });
      return { phase: 'failed', error: e.message };
    }
  },
  async agentModelLogout(vendor) {
    const store = this.modelStore;
    if (!store || !store.loginRemove) return;
    const setLogin = (patch) => this.setState(s => ({ agent: { ...s.agent, modelLogin: { ...(s.agent.modelLogin || {}), [vendor]: { ...(s.agent.modelLogin || {})[vendor], ...patch } } } }));
    setLogin({ busy: true });
    try {
      const st = await store.loginRemove(vendor);
      if (st.cfg) this.setState(s => ({ agent: { ...s.agent, model: st.cfg } }));
      setLogin({ busy: false, phase: 'removed', email: '', error: '' });
      return st;
    } catch (e) {
      setLogin({ busy: false, phase: 'failed', error: e.message });
      return { phase: 'failed', error: e.message };
    }
  },
  agentVals(st, ready) {
    const ag = st.agent;
    const out = {
      agentVisible: st.tab === 'agent',
      modelsVisible: st.tab === 'models',
      agMsgs: [], agBusy: ag.busy, agExamples: [], agUpdates: [],
      onAgentSend: this.agentSend, onAgentStop: this.agentStop, onAgentDecide: this.agentDecide, onAgentCard: this.agentAnswerCard, onAgentOpenOutput: this.agentOpenOutput, onAgentDownload: this.downloadText,
      agChat: (() => {
        const cfg = ag.model || readModelConfig({ getItem: () => null });
        const prov = activeProvider(cfg), PROVIDER_PRESETS = this.modelPresets();
        return {
          value: cfg.on ? prov.id : 'rules', model: prov.model,
          models: [...new Set([prov.model, ...(prov.models || [])].filter(Boolean))],
          options: [{ id: 'rules', label: tr('ws.ag.rules_builtin'), ok: true }, ...PROVIDER_PRESETS.filter(x => !isDecisionProvider(x)).map(x => { // a decision model cannot chat: it has a card on the Models tab, not a place in this picker
            const ok = providerReady(providerFor(cfg, x.id));
            const vendor = loginVendorOf(x.id);
            const loginPreset = vendor ? LOGIN_PRESET[vendor] : '';
            const loginP = loginPreset ? providerFor(cfg, loginPreset) : null;
            const email = (loginP && loginP.email) || ((ag.modelLogin || {})[vendor] || {}).email || '';
            const signOnly = x.kind === 'codex-cli'; // Codex signs in but chat through it is not wired: shown, never selectable
            return {
              id: x.id, label: x.name + (signOnly && ok ? ' — sign-in only' : ok ? '' : ' — not connected'), ok: ok && !signOnly, signedIn: ok,
              canLogin: !!vendor, vendor, email,
              onLogin: vendor ? () => this.agentModelLogin(vendor) : undefined,
              onLogout: vendor ? () => this.agentModelLogout(vendor) : undefined,
            };
          })],
          onProvider: (id) => this.agentModelSet(id === 'rules' ? { on: false } : { on: true, providerId: id }),
          onModel: (model) => this.agentModelSet({ provider: { id: prov.id, model } }),
          mode: ag.chatMode || 'agent', onMode: (chatMode) => this.setState(s => ({ agent: { ...s.agent, chatMode } })),
          apply: this.agentApplyMode(), onApply: (v) => this.agentApplySet(v), // AGT-003
          speed: this.agentReplySpeed(), onSpeed: (v) => this.agentSpeedSet(v),
        };
      })(),
      onAgOpenModels: () => this.setState({ tab: 'models' }),
      ms: (() => {
        const cfg = ag.model || readModelConfig({ getItem: () => null });
        const providers = this.modelPresets().map(x => {
          const p = providerFor(cfg, x.id);
          const vendor = loginVendorOf(p.id);
          const loginPreset = vendor ? LOGIN_PRESET[vendor] : '';
          const linked = loginPreset ? providerFor(cfg, loginPreset) : null;
          const loginState = (ag.modelLogin || {})[vendor] || {};
          return {
            id: p.id, name: p.name, kind: p.kind, note: p.note, baseUrl: p.baseUrl, model: p.model,
            models: p.models || [], needsKey: p.needsKey, keySet: p.keySet, keyHint: p.keyHint, connected: p.connected, email: p.email || (linked && linked.email) || loginState.email || '',
            storedIn: ag.modelMode === 'server' || ag.modelMode === 'hosted' ? ag.modelMode : 'browser', keyStore: p.keyStore,
            ready: providerReady(p), active: !!cfg.on && cfg.providerId === p.id, test: (ag.modelTests || {})[p.id], saved: (ag.modelSaved || {})[p.id],
            login: vendor ? { ...loginState, email: loginState.email || p.email || (linked && linked.email) || '' } : undefined,
            rev: [p.baseUrl, p.model, p.keyHint, p.connected, p.keyStore, p.email].join('|'),
            onSave: (f) => this.agentModelSet({ provider: { id: p.id, ...f } }),
            // Claude (login): checks the sign-in of Claude Code (starts its browser login when signed out); the first connected model becomes the chat default
            onTest: (f) => this.agentModelTest(p.id, f), onPing: isDecisionProvider(p) || p.kind === 'codex-cli' ? undefined : () => this.agentModelPing(p.id), // a decision model cannot chat: no Test chat, no "use for chat"
            onConnect: async (f) => {
              if (vendor && this.modelStore && this.modelStore.loginStart) { await this.agentModelLogin(vendor); return; }
              const r = await this.agentModelTest(p.id, { ...f, login: true }); if (r.ok && r.cfg && !r.cfg.on) this.agentModelSet({ on: true, providerId: p.id });
            },
            onDisconnect: () => this.agentModelSet({ provider: { id: p.id, disconnect: true }, ...(cfg.providerId === p.id ? { on: false } : {}) }),
            onUse: isDecisionProvider(p) || p.kind === 'codex-cli' ? undefined : () => this.agentModelSet({ on: true, providerId: p.id }), // make this connection the chat default from its own card
            onForget: () => this.agentModelSet({ provider: { id: p.id, forget: true }, ...(cfg.providerId === p.id ? { on: false } : {}) }), // QA-07: drop the browser-held key, keep the remember / session choice
            onLogin: vendor ? (v) => this.agentModelLogin(v || vendor) : undefined,
            onLogout: vendor ? (v) => this.agentModelLogout(v || vendor) : undefined,
          };
        });
        const ready = providers.filter(p => p.ready);
        const act = providers.find(p => p.active);
        return {
          lang: getLocale(), onMention: (id) => this.agentMention(id),
          agents: ROSTER.map(a => ({ id: a.id, name: a.name, kind: a.kind, brand: a.brand, domain: a.domain, role: rosterText(a.role, getLocale()), memory: rosterText(a.memory, getLocale()), helps: a.helps, examples: a.examples, pack: packInfo(a.id), label: memoryLabel(a.id) })),
          providers, bench: ag.bench, benchCases: EVAL_CASES.length, broadCases: BROAD_CASES.length, autoresearch: AR_BEST, onBench: (id) => this.agentBench(id),
          readiness: [
            { label: 'Rule parser', ok: true, detail: 'Built in and always available; answers when no model is connected or a model call fails.' },
            { label: tr('models.key_storage'), ok: true, detail: ag.modelMode === 'hosted' ? tr('models.key_storage_hosted') : ag.modelMode === 'server' ? tr('models.key_storage_server') : tr('models.key_storage_browser') },
            ...(ag.aiUsage ? [{ label: tr('models.ai_usage'), ok: ag.aiUsage.used < ag.aiUsage.limit, detail: tr('models.ai_usage_detail', { used: ag.aiUsage.used, limit: ag.aiUsage.limit, time: new Date(ag.aiUsage.resetsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }) }] : []),
            { label: 'Models connected', ok: ready.length > 0, detail: ready.length ? ready.map(p => p.name).join(', ') : 'None yet. Fill a card and press Save & test.' },
            ...(ready.some(p => p.kind === 'systemone') ? [{ label: 'Decision route (Jev)', ok: true, detail: 'On: a paraphrased edit the rules miss goes to Jev first (one call, confidence-gated). The number comes from your wording and you still Accept.' }] : []),
            { label: 'Chat default', ok: !cfg.on || !!(act && act.ready), detail: !cfg.on ? tr('ws.ag.rules_builtin') + '.' : act && act.ready ? act.name + ' · ' + act.model : (act ? act.name : 'Provider') + ' is not connected, so the chat falls back to rules.' },
          ],
        };
      })(),
      agLiveTrainOn: ag.liveTrainOn !== false, agLiveTrainVersion: LIVE_TRAIN_VERSION,
      ...(() => {
        const on = !!(ag.model && ag.model.on), prov = on ? activeProvider(ag.model) : null, ready = on && providerReady(prov);
        return {
          agStatus: !on ? 'RULES · TRAIN ' + LIVE_TRAIN_VERSION + (ag.liveTrainOn !== false ? ' · AUTO' : ' · MANUAL')
            : ready ? prov.name.toUpperCase().replace(/ \(.*\)/, '') + ' · ' + (prov.model || '?')
            : prov.name.toUpperCase().replace(/ \(.*\)/, '') + ' NOT CONNECTED → RULES',
          agStatusColor: ready ? '#2F6B4F' : on ? '#C88A2D' : '#636363',
        };
      })(),
      onAgLiveTrainToggle: () => {
        const on = !(this.state.agent.liveTrainOn !== false);
        writeLiveTrainOn(on);
        this.setState(s => ({ agent: { ...s.agent, liveTrainOn: on } }));
      },
      agLiveTrainNote: (ag.liveTrainOn !== false)
        ? ('Live train apply ON · current pack ' + LIVE_TRAIN_VERSION + '. Learned agent.js updates auto-snapshot under src/agent/versions/ with a log. Schedule edits still need Accept.')
        : ('Live train apply OFF · pack ' + LIVE_TRAIN_VERSION + ' is loaded, but new trained packs stay as proposals until you turn this on.'),
    };
    if (!ready) return out;
    out.agExamples = this.agentExamples(); out.agProject = this.project; // the template card fills its prompts from the open project
    const p = this.project;
    // IMP-007: the project summary, soft codes and WBS entities read every activity: built when the summary card or the # picker reads them, once per project
    out.agSummary = () => this.memo('agSum', [p], () => buildProjectSummary(p).text);
    const ents = () => this.memo('agEnts', [p], () => ({ wbs: Agent.wbsEntities(p), code: inferSoftCodes(p).map(c => ({
      key: 'c' + c.id, kind: 'code', label: c.label || c.id,
      insert: '#' + c.id,
      detail: (c.short ? c.short + ' · ' : '') + c.count + ' activities',
    })) }));
    const unit = this.unit();
    out.agEntityGroups = {
      // built when the # picker reads it, not on every render: one object per activity (GNT-017)
      get activity() { return p.activities.map(a => ({ key: 'a' + a.id, kind: 'activity', label: a.id + ' ' + a.name, insert: '#' + a.id, detail: a.dur + unit + (a.wbs ? ', under ' + ((p.wbsNames && p.wbsNames[a.wbs]) || a.wbs) : '') })); },
      get wbs() { return ents().wbs; },
      get code() { return ents().code; },
    };
    out.builder = this.builderView();
    const tag = this.agentProjectTag();
    const sessNow = ag.sessionId && this.sessions ? this.sessions.get(ag.sessionId) : null;
    const sessProject = sessNow ? sessNow.project : '';
    out.agBusySteps = ag.busySteps || [];
    out.agStream = ag.stream || '';
    out.onAgMatchFocus = (id) => { if (id) this.setState({ tab: 'gantt', selection: id }); };
    // AGT-010: a number of a reply opens the activity or the screen it comes from (agent/sources.js)
    out.onAgNum = (n) => (n.id ? out.onAgMatchFocus(n.id) : n.to ? this.setState(s => ({ tab: n.to[0], menu: null, sub: n.to[1] ? { ...s.sub, [n.to[0]]: n.to[1] } : s.sub })) : null);
    out.onAgSaveChat = () => {
      if (!ag.msgs.length) return;
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      this.downloadText(`agent-chat-${stamp}.md`, chatToMarkdown(ag.msgs, { project: tag.project }), 'text/markdown;charset=utf-8');
    };
    out.agMsgs = ag.msgs.map(m => ({
      key: m.t, role: m.role, text: m.text, warn: !!m.warn, mode: m.mode || '', agentLabel: m.agentLabel || '',
      t: m.t, elapsedMs: m.elapsedMs || 0, template: m.template || null, steps: m.steps || [],
      matchGroups: buildMatchGroups(m.proposal ? (m.proposal.matches || m.matches) : m.matches, p),
      matches: m.matches || [], scenarioLine: m.scenarioLine || null, feedback: m.feedback || null,
      card: m.card || null, raw: m, nums: m.nums || null,
      chips: (m.chips || []).map(c => ({ key: c.kind + c.id, label: '#' + c.label, kind: c.kind })),
      refs: (m.refs || []).map((r, i) => ({
        key: r.kind + i, kind: r.kind, label: r.label,
        onClick: r.kind === 'activity' && r.id ? () => this.setState({ tab: 'gantt', selection: r.id })
          : r.kind === 'lesson' && r.session ? () => this.agentSessionOpen(r.session)
          : r.kind === 'screen' && r.to ? () => this.setState(s => ({ tab: r.to[0], menu: null, sub: r.to[1] ? { ...s.sub, [r.to[0]]: r.to[1] } : s.sub }))
          : r.kind === 'mcCrit' ? () => import('../workspace/logic/chatWire.js').then(m => m.showMcCriticality(this, r.id)) // T-04-08: Gantt criticality colouring from the chat's Monte Carlo
          : r.kind === 'undo' ? () => this.undo() // AGT-003: the auto-applied change
          : r.kind === 'apply' ? () => this.agentApplySet('accept') : r.kind === 'say' && r.text ? () => this.agentSend(r.text) // say: an AUTO-DASH A04 choice chip sends its answer
          : null,
      })),
      onFork: m.role === 'agent' && ag.sessionId ? () => this.agentFork(m.t) : null,
      onRerun: m.role === 'agent' && m.analysis && m.q ? () => this.agentSend(m.q) : null,
      proposal: m.proposal ? {
        t: m.t, status: m.proposal.status, summary: m.proposal.summary,
        expired: m.proposal.status === 'pending' && !!sessProject && sessProject !== tag.project,
        from: sessProject,
        structural: !!m.proposal.structural, dash: m.proposal.dash ? (({ title, diff, words, source, widget, tool }) => ({ title, diff, words, source, widget, tool }))(m.proposal.dash) : null, /* D11 card: words line, Change… */ planOnly: !!m.proposal.planOnly, held: m.proposal.held || null, auto: !!m.proposal.auto,
        matches: m.proposal.matches || m.matches || [],
        scenarioName: m.proposal.scenarioName || null,
        impact: m.proposal.impact || null,
        // Exclude warning rows from edit count (PlanLab polish)
        editCount: m.proposal.structural
          ? (m.proposal.rows || []).filter(r => r.field !== 'warning').length
          : (m.proposal.edits || []).length,
        edits: m.proposal.structural
          ? (m.proposal.rows || []).filter(r => r.field !== 'warning')
          : (m.proposal.edits || []).map((e, i) => (e.raw ? { key: 'e' + i, activityId: e.activityId, name: e.activityId + ' ' + (e.activityName || ''), field: e.field, before: e.before, after: e.after } : {
            key: 'e' + i, activityId: e.activityId || null, name: (e.activityId ? e.activityId + ' ' : '') + (e.activityName || e.name || ''),
            field: e.field === 'duration' ? 'duration'
              : e.field === 'lag_after' ? 'lag → ' + e.relatedId
              : e.field === 'lag_before' ? 'lag ← ' + e.relatedId
              : e.field === 'add_predecessor' ? 'pred ← ' + e.relatedId
              : e.field === 'resource' ? 'crew · ' + (e.relatedName || e.relatedId)
              : e.field,
            before: e.field === 'add_predecessor' || e.field === 'resource' ? String(e.before)
              : (e.before + (e.field === 'duration' ? this.unit() : 'd')),
            after: e.field === 'add_predecessor' || e.field === 'resource' ? String(e.after)
              : (e.after + (e.field === 'duration' ? this.unit() : 'd')),
          })),
      } : null,
    }));
    const KIND_LBL = { accepted: 'ACCEPT', rejected: 'REJECT', level: 'LEVEL', optimize: 'OPTIMIZE', dcma: 'DCMA', data: 'DATA', loaded: 'LOAD', reset: 'RESET' };
    const KIND_CLR = { accepted: '#2F6B4F', rejected: '#6B6B6B', level: '#3E7CB1', optimize: '#C2410C', dcma: '#7D5BA6', data: '#C88A2D', loaded: '#636363', reset: '#636363' };
    out.agUpdates = st.updates.slice(0, 30).map(u => ({
      key: u.t, title: u.title, detail: u.detail,
      kind: u.tag === 'auto' ? 'AUTO' : KIND_LBL[u.kind] || u.kind.toUpperCase(), color: KIND_CLR[u.kind] || '#636363', tag: u.tag || null,
      time: String(u.when.getHours()).padStart(2, '0') + ':' + String(u.when.getMinutes()).padStart(2, '0'),
    }));
    const scenarios = this.scenarios || [];
    out.agScenarios = scenarios.map(s => ({
      key: s.id, id: s.id, name: s.name, active: s.id === this.activeScenarioId,
      onClick: () => this.restoreScenario(s.id),
    })).concat(this.crashScenRows());
    out.agActiveScenarioId = this.activeScenarioId;
    out.onAgRestoreScenario = this.restoreScenario;
    out.onAgSetBaseline = this.setChangeBaselineNow;
    out.onAgentFeedback = (msgKey, vote) => {
      try {
        const list = JSON.parse(localStorage.getItem('airl.agent.feedback') || '[]');
        list.push({ t: Date.now(), msgKey, vote, version: LIVE_TRAIN_VERSION });
        localStorage.setItem('airl.agent.feedback', JSON.stringify(list.slice(-200)));
      } catch { /* ignore */ }
      import('../agent/agentCards.js').then(c => this.setState(s => ({ agent: { ...s.agent, msgs: c.setFeedback(s.agent.msgs, msgKey, vote) } })));
    };
    // ----- history (sessions) -----
    if (this.sessions) {
      if (this._sessRev !== ag.sessRev) { this._sessList = this.sessions.list(); this._sessRev = ag.sessRev; }
      const now = Date.now();
      const shown = (this._sessList || []).filter(s => s.turns.length || s.id === ag.sessionId);
      out.agSessionCount = shown.length;
      out.agSessionQuery = ag.sessQuery;
      out.onAgSessionQuery = (e) => { const q = e.target.value; this.setState(s => ({ agent: { ...s.agent, sessQuery: q } })); };
      const section = (list) => historySections(list, ag.sessQuery, now).map(g => ({
        label: g.label, collapsed: !!g.collapsed,
        items: g.items.map(s => ({
          id: s.id, title: s.title || 'New chat', snippet: lastTurnSnippet(s), active: s.id === ag.sessionId, archived: !!s.archived,
          meta: `${agoLabel(s.updated, now)} · ${providerOf(s)} · ${s.turns.length} turns${s.project ? ' · ' + s.project : ''}`,
          tags: s.tags || [], onTags: (text) => this.agentSessionTags(s.id, text),
          onOpen: () => this.agentSessionOpen(s.id), onDelete: () => this.agentSessionDelete(s.id),
          onArchive: () => this.agentSessionArchive(s.id, true), onRestore: () => this.agentSessionArchive(s.id, false),
        })),
      }));
      // Kit-style history: free chats and preset-started tasks in their own sections.
      out.agHistory = [
        { key: 'chats', label: 'Chats', groups: section(shown.filter(s => !s.preset)) },
        { key: 'tasks', label: 'Tasks', groups: section(shown.filter(s => s.preset)) },
      ].map(sec => ({ ...sec, count: sec.groups.reduce((n, g) => n + g.items.length, 0) }));
      out.agSessions = out.agHistory.flatMap(sec => sec.groups);
      out.onAgSessionNew = this.agentSessionNew;
      out.onAgFork = this.agentFork;
    }
    // ----- presets, draft, grants, network, composer bar -----
    out.agProjectCode = tag.project;
    out.agPresetQuery = ag.presetQuery || '';
    out.onAgPresetQuery = (e) => { const q = e.target.value; this.setState(s => ({ agent: { ...s.agent, presetQuery: q } })); };
    const pk = (pr) => String(pr.id).replace(/-/g, '_'), pl = (pr) => tr('ws.ag.p_' + pk(pr)), ph = (pr) => tr('ws.ag.h_' + pk(pr)); // T-17-14: the label and hint follow the UI language; the preset text sent to the parser stays English
    out.agPresets = PRESETS.filter(pr => !out.agPresetQuery || (pr.label + ' ' + pr.hint + ' ' + pl(pr) + ' ' + ph(pr)).toLowerCase().includes(out.agPresetQuery.toLowerCase())).map(pr => ({
      id: pr.id, label: pl(pr), hint: ph(pr), on: ag.preset === pr.label,
      onClick: () => this.startPreset(pr),
    }));
    out.agAnalysisPresets = ANALYSIS_PRESETS.map(pr => ({ id: 'an-' + pr.key, label: tr('agent.preset_' + pr.key), hint: presetQuestion(pr, this.project), onClick: () => this.agentSend(presetQuestion(pr, this.project)) }));
    out.agDraft = ag.draft; out.agDraftRev = ag.draftRev; out.agDraftRefs = ag.draftRefs || [];
    out.agView = ag.view;
    out.onAgView = (view) => this.setState(s => ({ agent: { ...s.agent, view } }));
    out.agGrants = ag.grants.map(code => ({ code, onRemove: () => this.setState(s => ({ agent: { ...s.agent, grants: s.agent.grants.filter(c => c !== code), brainRev: s.agent.brainRev + 1 } })) }));
    out.agGrantOptions = st.projRows.map(p => p.code).filter(c => c !== tag.project && !ag.grants.includes(c));
    out.onAgGrantAdd = (e) => { const code = e.target.value; if (!code) return; this.setState(s => ({ agent: { ...s.agent, grants: [...s.agent.grants, code], brainRev: s.agent.brainRev + 1 } })); e.target.value = ''; };
    const focus = ag.focus && this._brain && this._brain.nodes.some(n => n.id === ag.focus) ? ag.focus : 'p:' + tag.project;
    out.agGraph = this._brain ? (() => { const g = localGraph(this._brain, focus, 1); return { nodes: g.nodes.map(n => ({ ...n, focus: n.id === focus })), edges: g.edges }; })() : null;
    out.onAgFocus = (id) => this.setState(s => ({ agent: { ...s.agent, focus: id } }));
    out.onAgCopyPrompt = async (text) => {
      const chips = Agent.collectChips(this.project, text);
      const lessons = this.lessons.forNodes(chipNodeIds(tag.project, chips));
      const prompt = buildPrompt({ summary: buildProjectSummary(this.project).text, refs: [...(ag.draftRefs || []), ...chips.map(c => ({ kind: c.kind, label: c.label || c.id }))], lessons, text });
      try { await navigator.clipboard.writeText(prompt); } catch { /* clipboard blocked: the system line still reports the size */ }
      this.agentPush({ role: 'agent', text: `Prompt copied · ${prompt.length} characters.`, chips: [], mode: 'rules', refs: [] });
    };
    out.onAgAttach = (e) => { const fs = Array.from(e.target.files || []); e.target.value = ''; this.importPicked(fs); }; // several files: state/io.js importPicked
    out.agDrawerOpen = ag.drawerOpen;
    out.onAgDrawer = () => this.setState(s => ({ agent: { ...s.agent, drawerOpen: !s.agent.drawerOpen } }));
    // Analysis screens and Projects open the drawer from an inline pill in their sub-strip, as the design boards draw them.
    const inlineTab = st.tab === 'projects' || ANALYSIS_TABS.includes(st.tab);
    out.agFabInline = ready && inlineTab;
    out.agFabVisible = ready && !inlineTab && st.tab !== 'agent' && st.tab !== 'gantt' && !(st.tab === 'sim' && st.tour >= 0);
    return out;
  },
};
