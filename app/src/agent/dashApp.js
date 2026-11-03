// DSH-030..032: the dashboard tools in the App's chat. state/agentChat.js loads this module for every turn and for a dashboard card's
// Accept / Discard (kept out of agentChat.js, which stays under the 800-line rule). The wording and the tools are agent/dashChat.js.
import { WANTS_DASH, dashTurn } from './dashChat.js';
import { dashHash } from '../dashboard/tools.js';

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

/** DSH-031: Accept writes the proposed ext.DASH as one named undo step (api.setExt, refused for a viewer); Discard and a stale card change nothing */
export function dashDecide(app, msgT, accept, prop) {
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
