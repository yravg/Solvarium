// Agent chat: examples, send, analysis questions, proposals from analysis screens, accept/reject decisions and the Agent tab's values. Mixed into App (T-08-01).
import { ANALYSIS_PRESETS, presetQuestion } from '../agent/analysisIntents.ts';
import * as Agent from '../agent/agent.ts';
import AR_BEST from '../../autoresearch/best.json'; // autoresearch best score, bundled at build
import { LIVE_TRAIN_VERSION, writeLiveTrainOn } from '../agent/trainMeta.ts';
import { PRESETS, buildPrompt } from '../agent/presets.ts';
import { PROVIDER_PRESETS, LOGIN_PRESET, activeProvider, providerFor, providerReady, readModelConfig, isDecisionProvider } from '../agent/models.js';
import { loginVendorOf } from '../views/settings/model.ts';
import { runModelLogin, runModelLogout } from '../agent/modelLogin.ts';
import { agoLabel, historySections, providerOf } from '../agent/sessions.ts';
import { lastTurnSnippet } from '../chat/homeChat.ts';
import { buildMatchGroups, chatToMarkdown } from '../agent/steps.ts';
import { buildProjectSummary, inferSoftCodes } from '../agent/projectSummary.ts';
import { chipNodeIds, localGraph } from '../agent/brain.ts';
import { tr, getLocale } from '../i18n/index.js';
import { getPanels, togglePane, agentDockOn } from '../workspace/logic/panels.js';
import { ANALYSIS_TABS } from '../analysis/context.ts';
import { accessReason, autoApplyVerdict, readApplyMode, writeApplyMode } from '../agent/autoApply.ts';
import { getRole } from '../projects/role.ts';
import { memoryLabel } from '../agent/rosterChat.ts';
import { ROSTER, packInfo, rosterText } from '../agent/roster.ts';
import { readReplySpeed, writeReplySpeed } from '../agent/replySpeed.ts';
import { examplesFor, CONSTRUCTION_EXAMPLES } from '../agent/answerExamples.ts';
import { fwd } from './agentTurnsLoader.ts';
import '#agent-turns-preload'; // loads the turns: idle in the browser, up front in Node
import type { MethodGroup } from './mixin.ts';

export interface AnalysisProposalInput {
  summary: string;
  edits: Record<string, any>[];
  kind?: string;
  scenarioName?: string;
}

export interface EvalCaseCounts {
  e: number;
  b: number;
}

// The bench case counts need evalset (97 KB source): load it on first use, then re-render once.
let EVAL_N: EvalCaseCounts | null = null;
const evalCounts = (app: Record<string, any>): EvalCaseCounts => EVAL_N || (Promise.all([import('../agent/evalset.ts'), import('../agent/evalset.broad.ts')]).then(([a, b]) => { EVAL_N = { e: a.EVAL_CASES.length, b: b.BROAD_CASES.length }; app.forceUpdate(); }), { e: 0, b: 0 });

export const agentChatActions: MethodGroup = {
  agentSend: fwd('agentSend'),
  agentAskRoster: fwd('agentAskRoster'),
  agentKnowledge: fwd('agentKnowledge'),
  agentAnalysis: fwd('agentAnalysis'),
  agentDecide: fwd('agentDecide'),
  agentExamples(this: any): string[] { return this.state.datasetKey === 'construction' ? CONSTRUCTION_EXAMPLES : examplesFor(this.project, this.baseline); }, // WF-T03: ids of the OPEN project, never fixed ones
  agentMention(this: any, id: string): void {
    const text = '@' + id + ' ';
    const mention = { ...this.gtScope(), text };
    this.setState((s: Record<string, any>) => ({
      agent: { ...s.agent, drawerOpen: true, draft: text, draftRev: s.agent.draftRev + 1, draftRefs: [], mention },
    }));
  },
  // One home for the agent per screen: the Agent tab of the right dock on the Gantt, the floating drawer elsewhere. open true / false forces, else toggles.
  agentDock(this: any, open?: boolean | null): void {
    if (this.state.tab !== 'gantt') { this.setState((s: Record<string, any>) => ({ agent: { ...s.agent, drawerOpen: open == null ? !s.agent.drawerOpen : open } })); return; }
    const P = getPanels(), on = agentDockOn(P.get('insp'));
    if (on && open !== true) P.patch('insp', togglePane(P.get('insp'), 'agent'));
    else if (!on) { P.patchView('insp', 'gantt', { tab: 'agent' }); P.patch('insp', { open: true, folded: false }); }
  },
  agentAnswerCard(this: any, t: number, optionId: string): void { import('../agent/kbChat.ts').then(k => k.answerCardFor(this, t, optionId)); },
  agentOpenOutput(this: any, o: Record<string, any>): void { import('../agent/kbChat.ts').then(k => k.openOutput(this, o)); },
  // An analysis screen hands the agent a ready proposal (weather lag, acceleration plan): it lands as a normal
  // pending proposal card in the thread; nothing changes until the planner presses Accept.
  proposeFromAnalysis(this: any, { summary, edits, kind, scenarioName }: AnalysisProposalInput): boolean {
    if (!this.project || !edits || !edits.length) return false;
    const ids = [...new Set(edits.map(e => e.activityId))];
    const matches = [{ label: kind || 'analysis', count: ids.length, ids }];
    this.agentPush({ role: 'agent', text: summary, chips: [], mode: 'rules', matches,
      proposal: this.schedule().propose({ id: 'an' + Date.now(), status: 'pending', summary, kind: kind || 'analysis', edits, chips: [], matches, scenarioName: scenarioName || summary, editCount: edits.length }) });
    this.setState((s: Record<string, any>) => ({ tab: 'agent', menu: null, agent: { ...s.agent, view: 'thread' } }));
    return true;
  },
  // ---------- AGT-003 Agent auto-apply (agent/autoApply.js): a per-user setting, 'accept' (default) | 'auto' ----------
  agentReplySpeed(this: any): string { return (this.state.agent && this.state.agent.speed) || readReplySpeed(); },
  agentSpeedSet(this: any, speed: string): void { writeReplySpeed(speed); this.setState((s: Record<string, any>) => ({ agent: { ...s.agent, speed: readReplySpeed() } })); },
  agentApplyMode(this: any): string { return (this.state.agent && this.state.agent.applyMode) || readApplyMode(); },
  agentApplySet(this: any, applyMode: string): void { writeApplyMode(applyMode); this.setState((s: Record<string, any>) => ({ agent: { ...s.agent, applyMode: readApplyMode() } })); },
  // Called by agentReply after every proposal lands on the thread. In auto mode a valid Agent-mode proposal is applied through agentDecide,
  // the ONE Accept path (AST-005 destination: a new scenario, or the current draft when the planner chose so); anything else keeps the card
  // and says why in one line (proposal.held). Compare / what-if scenarios never come here: chatWire makes scenarios, no proposal.
  agentAutoApply(this: any, t: number): void {
    const ag = this.state.agent, idx = ag.msgs.findIndex((m: Record<string, any>) => m.t === t);
    if (idx < 0) return;
    const m = ag.msgs[idx], prop = m.proposal;
    const held = (reason: string) => this.setState((s: Record<string, any>) => { const msgs = s.agent.msgs.slice(), i = msgs.findIndex((x: Record<string, any>) => x.t === t); if (i >= 0) msgs[i] = { ...msgs[i], proposal: { ...msgs[i].proposal, held: tr('agenttab.held_for_accept', { reason }) } }; return { agent: { ...s.agent, msgs } }; });
    let by = ''; try { by = JSON.parse(localStorage.getItem('airl.ws.F74.by') || '""') || ''; } catch { /* none */ }
    const v = autoApplyVerdict({
      applyMode: this.agentApplyMode(), chatMode: ag.chatMode, proposal: prop, card: m.card,
      role: this.state.role === 'viewer' ? 'viewer' : getRole(), access: prop ? accessReason(this.project, prop, by) : null,
      bigLeveled: !!(this.leveled && this.leveled.ok && this.project.activities.length >= 2000),
    });
    if (!v.auto) { if (v.reason) held(v.reason); return; }
    const n0 = ag.msgs.length;
    this._autoApply = true;
    try { this.agentDecide(t, true, !!ag.applyDraft); } finally { this._autoApply = false; }
    this.setState((s: Record<string, any>) => s, () => { // after React commits the batch agentDecide wrote
      const after = this.state.agent.msgs, now = after.find((x: Record<string, any>) => x.t === t);
      if (!now || now.proposal.status !== 'accepted') { // the Accept path refused it (loop, CPM, another project): its warning is on the thread, the card stays
        const w = after.slice(n0).find((x: Record<string, any>) => x.warn);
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
  modelPresets(this: any): Record<string, any>[] { return PROVIDER_PRESETS.filter((x: Record<string, any>) => (x.kind !== 'claude-cli' && x.kind !== 'codex-cli') || this.state.agent.modelMode === 'server'); },
  agentModelLogin(this: any, vendor: string): Promise<any> { return runModelLogin(this, vendor); },
  agentModelLogout(this: any, vendor: string): Promise<any> { return runModelLogout(this, vendor); },
  agentVals(this: any, st: Record<string, any>, ready: boolean): Record<string, any> {
    const ag = st.agent;
    const out: Record<string, any> = {
      agentVisible: st.tab === 'agent', modelsVisible: st.tab === 'models',
      agMsgs: [], agBusy: ag.busy, agExamples: [], agUpdates: [],
      onAgentSend: this.agentSend, onAgentStop: this.agentStop, onAgentDecide: this.agentDecide, onAgentForkWhatIf: (t: number) => (this.forkAgentProposalWhatIf ? this.forkAgentProposalWhatIf(t) : null), onAgentCard: this.agentAnswerCard, onAgentOpenOutput: this.agentOpenOutput, onAgentDownload: this.downloadText,
      agChat: (() => {
        const cfg = ag.model || readModelConfig({ getItem: () => null });
        const prov = activeProvider(cfg), presets = this.modelPresets();
        return {
          value: cfg.on ? prov.id : 'rules', model: prov.model,
          models: [...new Set([prov.model, ...(prov.models || [])].filter(Boolean))],
          options: [{ id: 'rules', label: tr('ws.ag.rules_builtin'), ok: true }, ...presets.filter((x: Record<string, any>) => !isDecisionProvider(x)).map((x: Record<string, any>) => { // a decision model cannot chat: it has a card on the Models tab, not a place in this picker
            const ok = providerReady(providerFor(cfg, x.id));
            const vendor = loginVendorOf(x.id);
            const loginPreset = vendor ? (LOGIN_PRESET as Record<string, string>)[vendor] : '';
            const loginP = loginPreset ? providerFor(cfg, loginPreset) : null;
            const email = (loginP && loginP.email) || (vendor && ((ag.modelLogin || {})[vendor] || {}).email) || '';
            const signOnly = x.kind === 'codex-cli'; // Codex signs in but chat through it is not wired: shown, never selectable
            return {
              id: x.id, label: x.name + (signOnly && ok ? ' — sign-in only' : ok ? '' : ' — not connected'), ok: ok && !signOnly, signedIn: ok,
              canLogin: !!vendor, vendor, email, onLogin: vendor ? () => this.agentModelLogin(vendor) : undefined, onLogout: vendor ? () => this.agentModelLogout(vendor) : undefined,
            };
          })],
          onProvider: (id: string) => this.agentModelSet(id === 'rules' ? { on: false } : { on: true, providerId: id }),
          onModel: (model: string) => this.agentModelSet({ provider: { id: prov.id, model } }),
          mode: ag.chatMode || 'agent', onMode: (chatMode: string) => this.setState((s: Record<string, any>) => ({ agent: { ...s.agent, chatMode } })),
          apply: this.agentApplyMode(), onApply: (v: string) => this.agentApplySet(v), // AGT-003
          speed: this.agentReplySpeed(), onSpeed: (v: string) => this.agentSpeedSet(v),
        };
      })(),
      onAgOpenModels: () => this.setState({ tab: 'models' }),
      ms: (() => {
        const cfg = ag.model || readModelConfig({ getItem: () => null });
        const providers = this.modelPresets().map((x: Record<string, any>) => {
          const p = providerFor(cfg, x.id), vendor = loginVendorOf(p.id), loginPreset = vendor ? (LOGIN_PRESET as Record<string, string>)[vendor] : '';
          const linked = loginPreset ? providerFor(cfg, loginPreset) : null, loginState = (vendor && (ag.modelLogin || {})[vendor]) || {};
          return {
            id: p.id, name: p.name, kind: p.kind, note: p.note, baseUrl: p.baseUrl, model: p.model,
            models: p.models || [], needsKey: p.needsKey, keySet: p.keySet, keyHint: p.keyHint, connected: p.connected, email: p.email || (linked && linked.email) || loginState.email || '',
            storedIn: ag.modelMode === 'server' || ag.modelMode === 'hosted' ? ag.modelMode : 'browser', keyStore: p.keyStore,
            ready: providerReady(p), active: !!cfg.on && cfg.providerId === p.id, test: (ag.modelTests || {})[p.id], saved: (ag.modelSaved || {})[p.id],
            login: vendor ? { ...loginState, email: loginState.email || p.email || (linked && linked.email) || '' } : undefined,
            rev: [p.baseUrl, p.model, p.keyHint, p.connected, p.keyStore, p.email].join('|'),
            onSave: (f: Record<string, any>) => this.agentModelSet({ provider: { id: p.id, ...f } }),
            onTest: (f: Record<string, any>) => this.agentModelTest(p.id, f), onPing: isDecisionProvider(p) || p.kind === 'codex-cli' ? undefined : () => this.agentModelPing(p.id),
            onConnect: async (f: Record<string, any>) => {
              if (vendor && this.modelStore && this.modelStore.loginStart) { await this.agentModelLogin(vendor); return; }
              const r = await this.agentModelTest(p.id, { ...f, login: true }); if (r.ok && r.cfg && !r.cfg.on) this.agentModelSet({ on: true, providerId: p.id });
            },
            onDisconnect: () => this.agentModelSet({ provider: { id: p.id, disconnect: true }, ...(cfg.providerId === p.id ? { on: false } : {}) }),
            onUse: isDecisionProvider(p) || p.kind === 'codex-cli' ? undefined : () => this.agentModelSet({ on: true, providerId: p.id }),
            onForget: () => this.agentModelSet({ provider: { id: p.id, forget: true }, ...(cfg.providerId === p.id ? { on: false } : {}) }),
            onLogin: vendor ? (v?: string) => this.agentModelLogin(v || vendor) : undefined, onLogout: vendor ? (v?: string) => this.agentModelLogout(v || vendor) : undefined,
          };
        });
        const readyProvs = providers.filter((p: Record<string, any>) => p.ready);
        const act = providers.find((p: Record<string, any>) => p.active);
        return {
          lang: getLocale(), onMention: (id: string) => this.agentMention(id),
          applyMode: this.agentApplyMode(), onApplyMode: (mode: string) => this.agentApplySet(mode),
          agents: ROSTER.map((a: Record<string, any>) => ({ id: a.id, name: a.name, kind: a.kind, brand: a.brand, domain: a.domain, role: rosterText(a.role, getLocale()), memory: rosterText(a.memory, getLocale()), helps: a.helps, examples: a.examples, pack: packInfo(a.id), label: memoryLabel(a.id) })),
          providers, bench: ag.bench, benchCases: evalCounts(this).e, broadCases: evalCounts(this).b, autoresearch: AR_BEST, onBench: (id: string) => this.agentBench(id),
          readiness: [
            { label: 'Rule parser', ok: true, detail: 'Built in and always available; answers when no model is connected or a model call fails.' },
            { label: tr('models.key_storage'), ok: true, detail: ag.modelMode === 'hosted' ? tr('models.key_storage_hosted') : ag.modelMode === 'server' ? tr('models.key_storage_server') : tr('models.key_storage_browser') },
            ...(ag.aiUsage ? [{ label: tr('models.ai_usage'), ok: ag.aiUsage.used < ag.aiUsage.limit, detail: tr('models.ai_usage_detail', { used: ag.aiUsage.used, limit: ag.aiUsage.limit, time: new Date(ag.aiUsage.resetsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }) }] : []),
            { label: 'Models connected', ok: readyProvs.length > 0, detail: readyProvs.length ? readyProvs.map((p: Record<string, any>) => p.name).join(', ') : 'None yet. Fill a card and press Save & test.' },
            ...(readyProvs.some((p: Record<string, any>) => p.kind === 'systemone') ? [{ label: 'Decision route (Jev)', ok: true, detail: 'On: a paraphrased edit the rules miss goes to Jev first (one call, confidence-gated). The number comes from your wording and you still Accept.' }] : []),
            { label: 'Chat default', ok: !cfg.on || !!(act && act.ready), detail: !cfg.on ? tr('ws.ag.rules_builtin') + '.' : act && act.ready ? act.name + ' · ' + act.model : (act ? act.name : 'Provider') + ' is not connected, so the chat falls back to rules.' },
          ],
        };
      })(),
      agLiveTrainOn: ag.liveTrainOn !== false, agLiveTrainVersion: LIVE_TRAIN_VERSION,
      ...(() => {
        const on = !!(ag.model && ag.model.on), prov = on ? activeProvider(ag.model) : null, isReady = on && providerReady(prov);
        return {
          agStatus: !on || !prov ? 'RULES · TRAIN ' + LIVE_TRAIN_VERSION + (ag.liveTrainOn !== false ? ' · AUTO' : ' · MANUAL')
            : isReady ? prov.name.toUpperCase().replace(/ \(.*\)/, '') + ' · ' + (prov.model || '?')
            : prov.name.toUpperCase().replace(/ \(.*\)/, '') + ' NOT CONNECTED → RULES',
          agStatusColor: isReady ? '#2F6B4F' : on ? '#C88A2D' : '#636363',
        };
      })(),
      onAgLiveTrainToggle: () => { const on = !(this.state.agent.liveTrainOn !== false); writeLiveTrainOn(on); this.setState((s: Record<string, any>) => ({ agent: { ...s.agent, liveTrainOn: on } })); },
      agLiveTrainNote: (ag.liveTrainOn !== false)
        ? ('Live train apply ON · current pack ' + LIVE_TRAIN_VERSION + '. Learned agent.js updates auto-snapshot under src/agent/versions/ with a log. Schedule edits still need Accept.')
        : ('Live train apply OFF · pack ' + LIVE_TRAIN_VERSION + ' is loaded, but new trained packs stay as proposals until you turn this on.'),
    };
    if (!ready) return out;
    out.agExamples = this.agentExamples(); out.agProject = this.project; // the template card fills its prompts from the open project
    const p = this.project;
    // IMP-007: the project summary, soft codes and WBS entities read every activity: built when the summary card or the # picker reads them, once per project
    out.agSummary = () => this.memo('agSum', [p], () => buildProjectSummary(p).text);
    const ents = () => this.memo('agEnts', [p], () => ({ wbs: Agent.wbsEntities(p), code: inferSoftCodes(p).map((c: Record<string, any>) => ({
      key: 'c' + c.id, kind: 'code', label: c.label || c.id, insert: '#' + c.id, detail: (c.short ? c.short + ' · ' : '') + c.count + ' activities',
    })) }));
    const unit = this.unit();
    out.agEntityGroups = {
      // built when the # picker reads it, not on every render: one object per activity (GNT-017)
      get activity() { return p.activities.map((a: Record<string, any>) => ({ key: 'a' + a.id, kind: 'activity', label: a.id + ' ' + a.name, insert: '#' + a.id, detail: a.dur + unit + (a.wbs ? ', under ' + ((p.wbsNames && p.wbsNames[a.wbs]) || a.wbs) : '') })); },
      get wbs() { return ents().wbs; },
      get code() { return ents().code; },
    };
    out.builder = this.builderView();
    const tag = this.agentProjectTag(), sessNow = ag.sessionId && this.sessions ? this.sessions.get(ag.sessionId) : null, sessProject = sessNow ? sessNow.project : '';
    out.agBusySteps = ag.busySteps || [];
    out.agStream = ag.stream || '';
    out.onAgMatchFocus = (id: string) => {
      if (!id) return;
      if (this.state.tab === 'home' && this.wsOpen) { this.setState({ selection: id }); this.wsOpen('F203', { view: 'gantt' }); return; }
      this.setState({ tab: 'gantt', selection: id });
    };
    // AGT-010: a number of a reply opens the activity or the screen it comes from (agent/sources.js)
    out.onAgNum = (n: Record<string, any>) => {
      if (n.id) return out.onAgMatchFocus(n.id);
      if (n.to && this.state.tab === 'home' && this.wsOpen && ['gantt', 'data', 'dash', 'sim'].includes(n.to[0])) return this.wsOpen('F203', { view: n.to[0] });
      return n.to ? this.setState((s: Record<string, any>) => ({ tab: n.to[0], menu: null, sub: n.to[1] ? { ...s.sub, [n.to[0]]: n.to[1] } : s.sub })) : null;
    };
    out.onAgSaveChat = () => {
      if (!ag.msgs.length) return;
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      this.downloadText(`agent-chat-${stamp}.md`, chatToMarkdown(ag.msgs, { project: tag.project }), 'text/markdown;charset=utf-8');
    };
    out.agMsgs = ag.msgs.map((m: Record<string, any>) => ({
      key: m.t, role: m.role, text: m.text, warn: !!m.warn, mode: m.mode || '', agentLabel: m.agentLabel || '',
      t: m.t, elapsedMs: m.elapsedMs || 0, template: m.template || null, steps: m.steps || [],
      matchGroups: buildMatchGroups(m.proposal ? (m.proposal.matches || m.matches) : m.matches, p),
      matches: m.matches || [], scenarioLine: m.scenarioLine || null, feedback: m.feedback || null,
      card: m.card || null, raw: m, nums: m.nums || null,
      chips: (m.chips || []).map((c: Record<string, any>) => ({ key: c.kind + c.id, label: '#' + c.label, kind: c.kind })),
      refs: (m.refs || []).map((r: Record<string, any>, i: number) => ({
        key: r.kind + i, kind: r.kind, label: r.label,
        onClick: r.kind === 'activity' && r.id ? () => out.onAgMatchFocus(r.id)
          : r.kind === 'lesson' && r.session ? () => this.agentSessionOpen(r.session)
          : r.kind === 'screen' && r.to ? () => this.setState((s: Record<string, any>) => ({ tab: r.to[0], menu: null, sub: r.to[1] ? { ...s.sub, [r.to[0]]: r.to[1] } : s.sub }))
          : r.kind === 'mcCrit' ? () => import('../workspace/logic/chatWire.ts').then(cw => cw.showMcCriticality(this, r.id)) // T-04-08: Gantt criticality colouring from the chat's Monte Carlo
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
        structural: !!m.proposal.structural, dash: m.proposal.dash ? (({ title, diff, words, source, widget, tool }: Record<string, any>) => ({ title, diff, words, source, widget, tool }))(m.proposal.dash) : null, /* D11 card: words line, Change… */ planOnly: !!m.proposal.planOnly, held: m.proposal.held || null, auto: !!m.proposal.auto,
        matches: m.proposal.matches || m.matches || [],
        scenarioName: m.proposal.scenarioName || null,
        impact: m.proposal.impact || null,
        valueMeta: m.proposal.valueMeta || null,
        forkedScenarioId: m.proposal.forkedScenarioId || null,
        forkedScenarioName: m.proposal.forkedScenarioName || null,
        // Exclude warning rows from edit count (PlanLab polish)
        editCount: m.proposal.structural
          ? (m.proposal.rows || []).filter((r: Record<string, any>) => r.field !== 'warning').length
          : (m.proposal.edits || []).length,
        edits: m.proposal.structural
          ? (m.proposal.rows || []).filter((r: Record<string, any>) => r.field !== 'warning')
          : (m.proposal.edits || []).map((e: Record<string, any>, i: number) => (e.raw ? { key: 'e' + i, activityId: e.activityId, name: e.activityId + ' ' + (e.activityName || ''), field: e.field, before: e.before, after: e.after } : {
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
    const KIND_LBL: Record<string, string> = { accepted: 'ACCEPT', rejected: 'REJECT', level: 'LEVEL', optimize: 'OPTIMIZE', dcma: 'DCMA', data: 'DATA', loaded: 'LOAD', reset: 'RESET' };
    const KIND_CLR: Record<string, string> = { accepted: '#2F6B4F', rejected: '#6B6B6B', level: '#3E7CB1', optimize: '#C2410C', dcma: '#7D5BA6', data: '#C88A2D', loaded: '#636363', reset: '#636363' };
    out.agUpdates = st.updates.slice(0, 30).map((u: Record<string, any>) => ({
      key: u.t, title: u.title, detail: u.detail,
      kind: u.tag === 'auto' ? 'AUTO' : KIND_LBL[u.kind] || u.kind.toUpperCase(), color: KIND_CLR[u.kind] || '#636363', tag: u.tag || null,
      time: String(u.when.getHours()).padStart(2, '0') + ':' + String(u.when.getMinutes()).padStart(2, '0'),
    }));
    const scenarios = this.scenarios || [];
    out.agScenarios = scenarios.map((s: Record<string, any>) => ({
      key: s.id, id: s.id, name: s.name, active: s.id === this.activeScenarioId,
      onClick: () => this.restoreScenario(s.id),
    })).concat(this.crashScenRows());
    out.agActiveScenarioId = this.activeScenarioId;
    out.onAgRestoreScenario = this.restoreScenario;
    out.onAgSetBaseline = this.setChangeBaselineNow;
    out.onAgentFeedback = (msgKey: number, vote: string) => {
      try {
        const list = JSON.parse(localStorage.getItem('airl.agent.feedback') || '[]');
        list.push({ t: Date.now(), msgKey, vote, version: LIVE_TRAIN_VERSION });
        localStorage.setItem('airl.agent.feedback', JSON.stringify(list.slice(-200)));
      } catch { /* ignore */ }
      import('../agent/agentCards.ts').then(c => this.setState((s: Record<string, any>) => ({ agent: { ...s.agent, msgs: c.setFeedback(s.agent.msgs, msgKey, vote) } })));
    };
    // ----- history (sessions) -----
    if (this.sessions) {
      if (this._sessRev !== ag.sessRev) { this._sessList = this.sessions.list(); this._sessRev = ag.sessRev; }
      const now = Date.now();
      const shown = (this._sessList || []).filter((s: Record<string, any>) => s.turns.length || s.id === ag.sessionId);
      out.agSessionCount = shown.length;
      out.agSessionQuery = ag.sessQuery;
      out.onAgSessionQuery = (e: { target: { value: string } }) => { const q = e.target.value; this.setState((s: Record<string, any>) => ({ agent: { ...s.agent, sessQuery: q } })); };
      const section = (list: Record<string, any>[]) => historySections(list, ag.sessQuery, now).map((g: Record<string, any>) => ({
        label: g.label, collapsed: !!g.collapsed,
        items: g.items.map((s: Record<string, any>) => ({
          id: s.id, title: s.title || 'New chat', snippet: lastTurnSnippet(s), active: s.id === ag.sessionId, archived: !!s.archived,
          meta: `${agoLabel(s.updated, now)} · ${providerOf(s)} · ${s.turns.length} turns${s.project ? ' · ' + s.project : ''}`,
          tags: s.tags || [], onTags: (text: string) => this.agentSessionTags(s.id, text),
          onOpen: () => this.agentSessionOpen(s.id), onDelete: () => this.agentSessionDelete(s.id),
          onArchive: () => this.agentSessionArchive(s.id, true), onRestore: () => this.agentSessionArchive(s.id, false),
        })),
      }));
      // Kit-style history: free chats and preset-started tasks in their own sections.
      out.agHistory = [
        { key: 'chats', label: 'Chats', groups: section(shown.filter((s: Record<string, any>) => !s.preset)) },
        { key: 'tasks', label: 'Tasks', groups: section(shown.filter((s: Record<string, any>) => s.preset)) },
      ].map(sec => ({ ...sec, count: sec.groups.reduce((n: number, g: Record<string, any>) => n + g.items.length, 0) }));
      out.agSessions = out.agHistory.flatMap((sec: Record<string, any>) => sec.groups);
      out.onAgSessionNew = this.agentSessionNew;
      out.onAgFork = this.agentFork;
    }
    // ----- presets, draft, grants, network, composer bar -----
    out.agProjectCode = tag.project;
    out.agPresetQuery = ag.presetQuery || '';
    out.onAgPresetQuery = (e: { target: { value: string } }) => { const q = e.target.value; this.setState((s: Record<string, any>) => ({ agent: { ...s.agent, presetQuery: q } })); };
    const pk = (pr: Record<string, any>) => String(pr.id).replace(/-/g, '_'), pl = (pr: Record<string, any>) => tr('ws.ag.p_' + pk(pr)), ph = (pr: Record<string, any>) => tr('ws.ag.h_' + pk(pr)); // T-17-14: the label and hint follow the UI language; the preset text sent to the parser stays English
    out.agPresets = PRESETS.filter((pr: Record<string, any>) => !out.agPresetQuery || (pr.label + ' ' + pr.hint + ' ' + pl(pr) + ' ' + ph(pr)).toLowerCase().includes(out.agPresetQuery.toLowerCase())).map((pr: Record<string, any>) => ({
      id: pr.id, label: pl(pr), hint: ph(pr), on: ag.preset === pr.label,
      onClick: () => this.startPreset(pr),
    }));
    out.agAnalysisPresets = ANALYSIS_PRESETS.map((pr: Record<string, any>) => ({ id: 'an-' + pr.key, label: tr('agent.preset_' + pr.key), hint: presetQuestion(pr, this.project), onClick: () => this.agentSend(presetQuestion(pr, this.project)) }));
    out.agDraft = ag.draft; out.agDraftRev = ag.draftRev; out.agDraftRefs = ag.draftRefs || [];
    out.agView = ag.view;
    out.onAgView = (view: string) => this.setState((s: Record<string, any>) => ({ agent: { ...s.agent, view } }));
    out.agGrants = ag.grants.map((code: string) => ({ code, onRemove: () => this.setState((s: Record<string, any>) => ({ agent: { ...s.agent, grants: s.agent.grants.filter((c: string) => c !== code), brainRev: s.agent.brainRev + 1 } })) }));
    out.agGrantOptions = st.projRows.map((pr: Record<string, any>) => pr.code).filter((c: string) => c !== tag.project && !ag.grants.includes(c));
    out.onAgGrantAdd = (e: { target: { value: string } }) => { const code = e.target.value; if (!code) return; this.setState((s: Record<string, any>) => (s.agent.grants.includes(code) ? null : { agent: { ...s.agent, grants: [...s.agent.grants, code], brainRev: s.agent.brainRev + 1 } })); e.target.value = ''; };
    const focus = ag.focus && this._brain && this._brain.nodes.some((n: Record<string, any>) => n.id === ag.focus) ? ag.focus : 'p:' + tag.project;
    out.agGraph = this._brain ? (() => { const g = localGraph(this._brain, focus, 1); return { nodes: g.nodes.map((n: Record<string, any>) => ({ ...n, focus: n.id === focus })), edges: g.edges }; })() : null;
    out.onAgFocus = (id: string) => this.setState((s: Record<string, any>) => ({ agent: { ...s.agent, focus: id } }));
    out.onAgCopyPrompt = async (text: string) => {
      const chips = Agent.collectChips(this.project, text);
      const lessons = this.lessons.forNodes(chipNodeIds(tag.project, chips));
      const prompt = buildPrompt({ summary: buildProjectSummary(this.project).text, refs: ([...(ag.draftRefs || []), ...chips.map((c: Record<string, any>) => ({ kind: c.kind, label: c.label || c.id }))] as any), lessons, text });
      try { await navigator.clipboard.writeText(prompt); } catch { /* clipboard blocked: the system line still reports the size */ }
      this.agentPush({ role: 'agent', text: `Prompt copied · ${prompt.length} characters.`, chips: [], mode: 'rules', refs: [] });
    };
    out.onAgAttach = (e: { target: { files: FileList | null; value: string } }) => { const fs = Array.from(e.target.files || []); e.target.value = ''; this.importPicked(fs); }; // several files: state/io.js importPicked
    out.agDrawerOpen = ag.drawerOpen;
    const scope = ag.mention ? this.gtScope() : null;
    if (scope && ag.mention.user === scope.user && ag.mention.project === scope.project) {
      out.agMention = ag.mention.text;
      out.onAgMentionApplied = () => this.setState((s: Record<string, any>) =>
        s.agent.mention === ag.mention ? { agent: { ...s.agent, mention: null } } : null);
    }
    out.onAgDrawer = () => this.setState((s: Record<string, any>) => ({ agent: { ...s.agent, drawerOpen: !s.agent.drawerOpen } }));
    // Analysis screens and Projects open the drawer from an inline pill in their sub-strip, as the design boards draw them.
    const inlineTab = st.tab === 'projects' || ANALYSIS_TABS.includes(st.tab);
    out.agFabInline = ready && inlineTab;
    out.agFabVisible = ready && !inlineTab && st.tab !== 'agent' && st.tab !== 'gantt' && !(st.tab === 'sim' && st.tour >= 0);
    return out;
  },
};
