// DSH-030..032: the dashboard tools in the App's chat. state/agentChat.js loads this module for every turn and for a dashboard card's
// Accept / Discard (kept out of agentChat.js, which stays under the 800-line rule). The wording and the tools are agent/dashChat.js.
import { WANTS_DASH, dashTurn } from './dashChat.js';
import { dashHash, runDashTool } from '../dashboard/tools.js';
import { boardsOf } from '../dashboard/board.js';

/** the board context the Dashboard tab reads (state/dashboard.js dashBoard): the CPM, the plan on screen and their ctx, and ext.DASH */
function dashEnv(app) {
  const dd = app.displayData(), b = app.dashBoard(dd, app.baseline, [], app.state.dcma);
  return { project: b.project, schedule: b.schedule, shown: dd, ctx: b.ctx, dash: (app.project.ext || {}).DASH || null };
}

/** one chat turn -> { tool, reply } | null (not dashboard wording: the chat goes on) */
export function dashChatTurn(app, msg) {
  const d = WANTS_DASH.test(msg) ? dashTurn(dashEnv(app), msg) : null;
  return d && d.reply.proposal ? { ...d, reply: { ...d.reply, proposal: { ...d.reply.proposal, id: 'dsh' + Date.now() } } } : d;
}

/** canvas D11: the open proposal the Board draws as a ghost = the newest pending dashboard card made on the board as it is now
 *  (a stale card, which Accept would refuse, is not drawn). -> { t, dash } | null. msgs = app.state.agent.msgs, dash = ext.DASH */
export function openDashProposal(msgs, dash) {
  const now = dashHash(dash || null);
  for (let i = (msgs || []).length - 1; i >= 0; i--) { const p = msgs[i].proposal; if (p && p.dash && p.status === 'pending' && !p.expired && dashHash(p.dash.before) === now) return { t: msgs[i].t, dash: p.dash }; }
  return null;
}

/** canvas D11 Change…: the widget editor's description replaces the proposed widget (same id and cell); the card gets the new diff,
 *  the board still changes only on Accept. -> { ok } | { ok: false, error } */
export function dashRevise(app, msgT, desc) {
  const m = app.state.agent.msgs.find(x => x.t === msgT), d = m && m.proposal && m.proposal.status === 'pending' && m.proposal.dash;
  if (!d || !d.widget) return { ok: false, error: 'This proposal is no longer open.' };
  const pg = boardsOf(d.after).pages.find(p => p.id === d.page), old = pg && pg.widgets.find(w => w.id === d.widget);
  if (!old) return { ok: false, error: 'This proposal is no longer open.' };
  const page = boardsOf(d.before).pages.some(p => p.id === d.page) ? d.page : undefined; // add_widget on an empty board makes the same page again
  const r = d.tool === 'add_widget' ? runDashTool('add_widget', d.before, { page, description: { ...desc, id: d.widget, layout: old.layout } }, dashEnv(app))
    : runDashTool('set_query', d.before, { page, widget: d.widget, description: desc }, dashEnv(app));
  if (!r.ok) return r;
  const dash = { ...d, ...r.proposal, source: desc.query && desc.query.source, hash: dashHash(r.proposal.after) };
  app.setState(s => ({ dashEdit: null, agent: { ...s.agent, msgs: s.agent.msgs.map(x => (x.t === msgT ? { ...x, proposal: { ...x.proposal, summary: dash.title, dash } } : x)) } }));
  return { ok: true };
}

/** DSH-031: Accept writes the proposed ext.DASH as one named undo step (api.setExt, refused for a viewer); Discard and a stale card change nothing;
 *  'change' (canvas D11 Change…) opens the Dashboard with the widget editor on the proposed widget (state.dashEdit = the card) */
export function dashDecide(app, msgT, accept, prop) {
  if (accept === 'change') { app.setState({ tab: 'dash', menu: null, dashEdit: msgT }); return; }
  const mark = (status) => app.setState(s => { const msgs = s.agent.msgs.slice(), i = msgs.findIndex(m => m.t === msgT); if (i >= 0) msgs[i] = { ...msgs[i], proposal: { ...msgs[i].proposal, status } }; return { agent: { ...s.agent, msgs } }; });
  const say = (text, more = {}) => app.agentPush({ role: 'agent', mode: 'rules', chips: [], text, ...more });
  if (!accept) { mark('rejected'); say('Proposal discarded — dashboard unchanged.'); return; }
  const d = prop.dash;
  if (dashHash(((app.project && app.project.ext) || {}).DASH || null) !== dashHash(d.before)) { say('Not applied: the dashboard changed since this proposal. Ask again to get one for the board as it is now.', { warn: true }); return; }
  const r = app.wsApi().setExt('DASH', d.after, d.label);
  if (!r || r.ok === false) { say('Not applied: ' + ((r && r.error) || 'the dashboard could not be saved') + '.', { warn: true }); return; }
  mark('accepted');
  say('Done. One undo step: ' + d.label + '.', { refs: [{ kind: 'screen', label: 'Open Dashboard', to: ['dash'] }, { kind: 'undo', label: 'Undo' }] });
}
