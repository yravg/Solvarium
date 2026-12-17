// AGT-003: the Agent auto-apply setting (agent/autoApply.js, state/agentChat.js agentAutoApply) on the headless App (agent-harness.mjs).
//   default 'accept': nothing is applied without Accept; 'auto': a valid proposal in Agent mode goes through the SAME Accept path
//   (agentDecide), tagged auto; invalid / clarify / > AUTO_APPLY_MAX activities / Ask / Plan / viewer / no write access stay on Accept
//   with a reason; switching back to 'accept' mid-session stops it; compare scenarios are created, never merged.
// Pure logic, no DOM, no client data.
import fs from 'fs';
import { loadKit } from './agent-harness.mjs';
import { AUTO_APPLY_MAX, APPLY_MODES, autoApplyVerdict, readApplyMode, writeApplyMode } from '../src/agent/autoApply.js';

let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && got !== undefined ? '  → ' + got : '')); if (!c) fails++; };
const section = (s) => console.log(s);
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');

// per-user prefs live in localStorage: a Map stands in for it here
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
// agentReply keeps the processing log on screen for up to 1.8 s; the tests do not wait for it
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (f, ms, ...a) => realTimeout(f, Math.min(ms || 0, 1), ...a);

const { makeApp, E } = await loadKit();
const mk = (chatMode = 'agent') => {
  const app = makeApp(E.datasets.construction(), { startDate: '2024-07-01' });
  app.agentAnalysis = async () => null;
  app.state.agent.chatMode = chatMode;
  app.undos = []; app.snapUndo = (label) => app.undos.push(label);
  return app;
};
const ask = async (app, q) => { const n = app.state.agent.msgs.length; await app.agentSend(q); return app.state.agent.msgs.slice(n).filter(m => m.role === 'agent'); };
const propMsg = (app) => app.state.agent.msgs.find(m => m.proposal);
const Q = 'Add 20% to the duration of all #Piling activities';

section('The setting: two values, accept by default, stored per user');
{
  store.clear();
  ok(APPLY_MODES.join(',') === 'accept,auto', 'modes are accept | auto');
  ok(readApplyMode() === 'accept', 'default is accept (nothing stored)');
  writeApplyMode('auto');
  ok(readApplyMode() === 'auto' && store.has('airl.ws.agent.apply'), 'auto is kept in localStorage under airl.ws.agent.apply');
  writeApplyMode('bogus');
  ok(readApplyMode() === 'accept', 'an unknown value reads as accept');
  ok(AUTO_APPLY_MAX === 50, 'the bulk guard is 50 activities');
  store.clear();
  const app = mk();
  ok(app.agentApplyMode() === 'accept', 'App.agentApplyMode() reads the stored setting (accept)');
  app.agentApplySet('auto');
  ok(app.agentApplyMode() === 'auto' && app.state.agent.applyMode === 'auto', 'agentApplySet writes the setting and the state');
  app.agentApplySet('accept');
}

section('Default (accept): a proposal waits for Accept');
{
  store.clear();
  const app = mk(), p0 = app.project;
  const [m] = await ask(app, Q);
  ok(m && m.proposal && m.proposal.status === 'pending', 'the proposal card is pending');
  ok(app.project === p0 && app.undos.length === 0 && !app.updates.some(u => u.kind === 'accepted'), 'nothing applied, no undo step, no update');
  ok(!m.proposal.held, 'no "held" reason in accept mode');
}

section('Auto: a valid Agent-mode proposal is applied through the Accept path');
{
  store.clear(); writeApplyMode('auto');
  const app = mk(), p0 = app.project, span0 = app.span(app.curSchedule());
  const msgs = await ask(app, Q);
  const m = propMsg(app);
  ok(m && m.proposal.status === 'accepted' && m.proposal.auto === true, 'the proposal is accepted and tagged auto', m && m.proposal.status);
  ok(app.project !== p0 && app.span(app.curSchedule()) > span0, 'the project changed (duration grew)', app.span(app.curSchedule()) + ' vs ' + span0);
  ok(app.undos.length === 1 && /auto/i.test(app.undos[0]), 'one undo step, labelled as auto-apply', JSON.stringify(app.undos));
  const upd = app.updates.find(u => u.kind === 'accepted');
  ok(upd && upd.tag === 'auto' && /^Auto · /.test(upd.title), 'the updates feed entry is an Accept tagged auto', JSON.stringify(upd));
  ok(app.scenarios && app.scenarios.length === 1 && app.scenarios[0].creator === 'agent', 'AST-005 default destination: a new scenario named from the request', app.scenarios && app.scenarios.length);
  const last = msgs[msgs.length - 1];
  ok(/Applied automatically/.test(last.text) && (last.refs || []).some(r => r.kind === 'undo') && (last.refs || []).some(r => r.kind === 'apply'), 'the reply says applied automatically with Undo and a switch-back chip', last.text);
  ok(app.toasts.some(t => /Accepted/.test(t)), 'the Accept toast (with Undo) shows as on a manual Accept');
}

section('Fallbacks: the proposal stays on Accept with a one-line reason');
{
  // > 50 activities
  store.clear(); writeApplyMode('auto');
  const N = AUTO_APPLY_MAX + 70, wk5 = [1, 1, 1, 1, 1, 0, 0], HB = 2000;
  const big = { key: 'custom', name: 'chain', unit: 'wd', horizon: HB, defaultCal: 'wd5', calendars: { wd5: E.makeCalendar('wd5', '5-day', wk5, 0, HB) }, resources: [{ id: 'CREW', name: 'Crew', cap: 2 }],
    activities: Array.from({ length: N }, (_, i) => ({ id: 'A' + i, name: 'Act ' + i, dur: 5 + (i % 3), preds: i < 2 ? [] : [{ id: 'A' + (i - 2), type: 'FS', lag: 0 }], req: { CREW: 1 }, cal: 'wd5', wbs: 'Big' })) };
  const app = makeApp(big, { custom: true, startDate: '2024-07-01' }); app.agentAnalysis = async () => null; app.state.agent.chatMode = 'agent'; app.undos = []; app.snapUndo = (l) => app.undos.push(l);
  const p0 = app.project;
  await ask(app, 'Add 20% to the duration of all #Big activities');
  const m = propMsg(app);
  ok(m && m.proposal.status === 'pending' && /Held for Accept: 120 activities/.test(m.proposal.held || ''), '> 50 activities: held for Accept with the count', m && (m.proposal.held || m.proposal.status));
  ok(app.project === p0 && app.undos.length === 0, 'nothing applied');
  // Ask mode: no proposal at all; Plan mode: proposal is review only
  const a2 = mk('ask'); await ask(a2, Q);
  ok(!propMsg(a2) && a2.project && a2.undos.length === 0, 'Ask mode never applies (no proposal)');
  const a3 = mk('plan'), p3 = a3.project; await ask(a3, Q);
  const m3 = propMsg(a3);
  ok(m3 && m3.proposal.status === 'pending' && m3.proposal.planOnly && a3.project === p3 && a3.undos.length === 0, 'Plan mode never applies (plan only)');
  // viewer
  const a4 = mk(), p4 = a4.project; a4.state.role = 'viewer'; await ask(a4, Q);
  const m4 = propMsg(a4);
  ok(m4 && m4.proposal.status === 'pending' && /viewer/i.test(m4.proposal.held || '') && a4.project === p4, 'a viewer never auto-applies; the reason says so', m4 && m4.proposal.held);
  // F74 access rights: the acting user has no write access to the schedule group
  const a5 = mk(), p5 = a5.project;
  a5.project = { ...a5.project, ext: { F74: { org: { id: 'o1', name: 'Org', users: [{ id: 'u1', name: 'Ana', email: 'ana@x.io', role: 'approver' }], grants: [], groups: [], invites: [], audit: [], chat: { on: false, threads: [] } } } } };
  store.set('airl.ws.F74.by', JSON.stringify('u1'));
  await ask(a5, Q);
  const m5 = propMsg(a5);
  ok(m5 && m5.proposal.status === 'pending' && /access|sign-off|approver/i.test(m5.proposal.held || '') && a5.project.activities === p5.activities, 'an approver (reads, signs off, never writes) never auto-applies', m5 && m5.proposal.held);
  store.delete('airl.ws.F74.by');
  // clarify: a proposal with a question card attached stays on Accept
  const v = autoApplyVerdict({ applyMode: 'auto', chatMode: 'agent', proposal: { status: 'pending', edits: [{ activityId: 'A1' }], impact: { before: 1, after: 2 } }, card: { options: [] }, role: 'owner' });
  ok(!v.auto && /clarif/i.test(v.reason), 'a clarification pending holds the proposal', v.reason);
  const v2 = autoApplyVerdict({ applyMode: 'auto', chatMode: 'agent', proposal: { status: 'pending', edits: [{ activityId: 'A1' }] }, role: 'owner' });
  ok(!v2.auto && /impact/i.test(v2.reason), 'no impact estimate (attachProposalImpact) holds the proposal', v2.reason);
  const v3 = autoApplyVerdict({ applyMode: 'auto', chatMode: 'agent', proposal: { status: 'pending', structural: {}, rows: [{ field: 'duration' }, { field: 'warning' }], impact: { before: 1, after: 2 } }, role: 'owner' });
  ok(!v3.auto && /warning/i.test(v3.reason), 'structural warnings to review hold the proposal', v3.reason);
  const v4 = autoApplyVerdict({ applyMode: 'auto', chatMode: 'agent', proposal: { status: 'pending', edits: [{ activityId: 'A1' }], impact: { before: 1, after: 2 } }, role: 'owner', bigLeveled: true });
  ok(!v4.auto && /levell?ed/i.test(v4.reason), 'a levelled schedule of 2,000+ activities (re-plan off the page) holds the proposal', v4.reason);
  const v5 = autoApplyVerdict({ applyMode: 'accept', chatMode: 'agent', proposal: { status: 'pending', edits: [{ activityId: 'A1' }], impact: { before: 1, after: 2 } }, role: 'owner' });
  ok(!v5.auto && v5.reason == null, 'accept mode: no auto and no reason (the card is the normal one)');
  // validation inside agentDecide (CPM loop) leaves the card pending with the reason
  const a6 = mk(); { const S0 = a6.schedule(); let n = 0; a6.schedule = () => ({ ...S0, cpm: (p) => (++n > 2 && p !== a6.project ? { ok: false, error: 'loop A1→A1' } : S0.cpm(p)) }); } // the impact estimate solves (calls 1–2), the Accept path's solve of the edited project fails
  await ask(a6, Q);
  const m6 = propMsg(a6);
  ok(m6 && m6.proposal.status === 'pending' && /validation/i.test(m6.proposal.held || '') && a6.undos.length === 0, 'a proposal the Accept path refuses (CPM does not solve) stays pending with the reason', m6 && m6.proposal.held);
}

section('Switching back to accept mid-session stops auto-apply at once');
{
  store.clear(); writeApplyMode('auto');
  const app = mk();
  await ask(app, Q);
  ok(propMsg(app).proposal.status === 'accepted', 'first request: auto-applied');
  app.agentApplySet('accept');
  const p1 = app.project;
  await ask(app, 'Add 10% to the duration of all #Piling activities');
  const pend = app.state.agent.msgs.filter(m => m.proposal && m.proposal.status === 'pending');
  ok(pend.length === 1 && app.project === p1 && app.undos.length === 1, 'second request waits for Accept');
}

section('Compare / what-if scenarios: created, never merged into the open schedule');
{
  store.clear(); writeApplyMode('auto');
  const app = mk(), p0 = app.project;
  await ask(app, 'Compare: add 2 days to the duration of #A5 vs add 50% to the duration of #A6');
  ok((app.scenarios || []).length === 2 && app.project === p0 && app.undos.length === 0 && !app.state.agent.msgs.some(m => m.proposal && m.proposal.status === 'accepted'), 'two scenarios, open schedule unchanged, nothing accepted', (app.scenarios || []).length);
}

section('Model save clears an earlier refusal');
{
  const app = mk();
  let refuse = true;
  app.modelStore = { save: async () => { if (refuse) throw new Error('refused: link-local'); return { providers: {} }; } };
  await app.agentModelSet({ provider: { id: 'custom', baseUrl: 'http://169.254.169.254' } });
  ok(app.state.agent.modelTests.custom.ok === false, 'a refused Save shows its reason on the card');
  refuse = false;
  await app.agentModelSet({ provider: { id: 'custom', baseUrl: 'http://localhost:8080/v1' } });
  ok(!app.state.agent.modelTests.custom, 'a later successful Save drops the old refusal', JSON.stringify(app.state.agent.modelTests.custom));
}

section('Wiring');
{
  const chatSrc = (read('../src/state/agentChat.js') + read('../src/state/agentChatTurns.js')), agentSrc = read('../src/state/agent.js'), tab = read('../src/views/AgentTab.jsx'), models = read('../src/views/settings/aiPages.jsx');
  ok(agentSrc.includes('agentAutoApply(') && chatSrc.includes('agentAutoApply('), 'every chat reply passes the auto-apply check after the mode');
  ok(!/applyEdits\(|S\.commit\(/.test(chatSrc.split('agentAutoApply(t')[1] ? chatSrc.slice(chatSrc.indexOf('  agentAutoApply(t')).split('\n  },')[0] : 'applyEdits('), 'agentAutoApply has no second write path: it only calls agentDecide');
  ok(/<[sS]elect[^<]*data-testid="agent-apply-mode"/.test(tab), 'the composer has a real <select> agent-apply-mode next to the mode select');
  ok(/<Sel [^<]*testid="models-apply-mode"/.test(models) && /const Sel = [^;]*<select /.test(models), 'Settings › Agents (was the Models tab) has a real <select> models-apply-mode');
  const en = read('../src/i18n/en.json'), id = read('../src/i18n/id.json');
  for (const k of ['agenttab.apply', 'agenttab.apply_accept', 'agenttab.apply_auto', 'agenttab.apply_tip', 'agenttab.auto_applied', 'agenttab.auto_undo', 'agenttab.auto_switch_back', 'agenttab.held_for_accept', 'modelsetuptab.apply_explain']) ok(en.includes(`"${k}"`) && id.includes(`"${k}"`), 'EN + ID string ' + k);
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
