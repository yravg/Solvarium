// DSH-030..032: the dashboard tools in the App's chat. state/agentChat.ts loads this module for every turn and for a dashboard card's
// Accept / Discard (kept out of agentChat.ts, which stays under the 800-line rule). The wording and the tools are agent/dashChat.js.
import { WANTS_DASH, dashTurn, parseDashIntent } from './dashChat.ts';
import { autoDash } from '../dashboard/autoDash.ts';
import { draftTemplate } from '../dashboard/draftGen.ts';
import { activeProvider, providerReady } from './models.js';
import { dashHash, runDashTool } from '../dashboard/tools.js';
import { boardsOf } from '../dashboard/board.ts';

export interface DashEnv {
  project: Record<string, any>;
  schedule: Record<string, any>;
  shown: Record<string, any>;
  ctx: Record<string, any>;
  dash: Record<string, any> | null;
}

export interface DashDoorOptions {
  model?: ((msgs: unknown[]) => Promise<string>) | null;
  lessons?: unknown[];
}

export interface DashDoorResult {
  tool: string;
  reply: Record<string, any>;
  remember?: string;
}

/** the board context the Dashboard tab reads (state/dashboard.ts dashBoard): the CPM, the plan on screen and their ctx, and ext.DASH */
function dashEnv(app: Record<string, any>): DashEnv {
  const dd = app.displayData(), b = app.dashBoard(dd, app.baseline, [], app.state.dcma);
  return { project: b.project, schedule: b.schedule, shown: dd, ctx: b.ctx, dash: (app.project.ext || {}).DASH || null };
}

// "make me a dashboard (for the client)" names no question: the auto dashboard (step 7). More words than that ("a dashboard on crane
// clashes") are a question no template answers: the model drafts one (AD-20) when a provider is ready, else the auto dashboard.
const FILLER = /\b(?:please|make|create|build|set|up|give|start|generate|prepare|new|me|us|a|an|the|my|our|this|for|of|dashboards?|boards?|pages?|project|one|planners?|pms?|clients?|executives?|exec|building|infrastructure|plant|shutdown|portfolio|can|you|i|want|need|to|with|on|about)\b/gi;
const AUD: Array<[RegExp, string]> = [[/\bplanners?\b/i, 'planner'], [/\bpms?\b|project\s+managers?/i, 'pm'], [/\bclients?\b|\bowners?\b/i, 'client'], [/\bexec(?:utive)?s?\b|\bboard\s+members?\b/i, 'executive']];

/** the dashboard door, pure: env as dashEnv, opt = { model?: async (msgs) -> text, lessons? } -> { tool, reply } | null */
export async function dashDoor(env: DashEnv, msg: string, opt: DashDoorOptions = {}): Promise<DashDoorResult | null> {
  const p = parseDashIntent(env.project, msg);
  if (p && p.tool === 'create_from_template' && !(p.args as Record<string, any>).template) {
    const rest = String(msg).replace(FILLER, ' ').replace(/[^a-z0-9 ]/gi, ' ').trim().split(/\s+/).filter(w => w.length > 2);
    if (rest.length >= 2 && opt.model) return { tool: 'dash', reply: (await draftTemplate(env, msg, opt.model)).reply };
    const aud = (AUD.find(([re]) => re.test(msg)) || [])[1];
    const r = autoDash(env, { audience: aud, lessons: opt.lessons, ask: true });
    return { tool: 'dash', reply: r.reply, ...(aud && r.ok && !r.profile?.audience ? { remember: aud } : {}) }; // A04: the answer to "Who reads it?" is remembered
  }
  return dashTurn(env, msg);
}

/** one chat turn -> { tool, reply } | null (not dashboard wording: the chat goes on) */
export async function dashChatTurn(app: Record<string, any>, msg: string): Promise<DashDoorResult | null> {
  if (!WANTS_DASH.test(msg)) return null;
  const ag = app.state.agent, prov = ag.model && ag.model.on ? activeProvider(ag.model) : null;
  const model = prov && providerReady(prov) && app.modelStore ? (msgs: unknown[]) => app.modelStore.chat(prov.id, prov.model, 'You draft dashboard pages as JSON.', msgs).then((r: { text: string }) => r.text).finally(() => app.refreshAiUsage && app.refreshAiUsage()) : null;
  const d = await dashDoor(dashEnv(app), msg, { model, lessons: app.lessons ? app.lessons.list() : [] });
  if (d && d.remember && app.lessons) app.lessons.add({ kind: 'dash', project: app.project.code, record: { audience: d.remember } });
  return d && d.reply.proposal ? { ...d, reply: { ...d.reply, proposal: { ...d.reply.proposal, id: 'dsh' + Date.now() } } } : d;
}

/** canvas D11: the open proposal the Board draws as a ghost = the newest pending dashboard card made on the board as it is now
 *  (a stale card, which Accept would refuse, is not drawn). -> { t, dash } | null. msgs = app.state.agent.msgs, dash = ext.DASH */
export function openDashProposal(msgs: Array<Record<string, any>> | null | undefined, dash: Record<string, any> | null): { t: unknown; dash: Record<string, any> } | null {
  const now = dashHash(dash || null);
  for (let i = (msgs || []).length - 1; i >= 0; i--) { const p = msgs![i].proposal; if (p && p.dash && p.status === 'pending' && !p.expired && dashHash(p.dash.before) === now) return { t: msgs![i].t, dash: p.dash }; }
  return null;
}

/** canvas D11 Change…: the widget editor's description replaces the proposed widget (same id and cell); the card gets the new diff,
 *  the board still changes only on Accept. -> { ok } | { ok: false, error } */
export function dashRevise(app: Record<string, any>, msgT: unknown, desc: Record<string, any>): { ok: boolean; error?: string } {
  const m = app.state.agent.msgs.find((x: { t: unknown }) => x.t === msgT), d = m && m.proposal && m.proposal.status === 'pending' && m.proposal.dash;
  if (!d || !d.widget) return { ok: false, error: 'This proposal is no longer open.' };
  const pg = boardsOf(d.after).pages.find((p: { id: string }) => p.id === d.page), old = pg && pg.widgets.find((w: { id: string }) => w.id === d.widget);
  if (!old) return { ok: false, error: 'This proposal is no longer open.' };
  const page = boardsOf(d.before).pages.some((p: { id: string }) => p.id === d.page) ? d.page : undefined; // add_widget on an empty board makes the same page again
  const r = d.tool === 'add_widget' ? runDashTool('add_widget', d.before, { page, description: { ...desc, id: d.widget, layout: old.layout } }, dashEnv(app))
    : runDashTool('set_query', d.before, { page, widget: d.widget, description: desc }, dashEnv(app));
  if (!r.ok) return r;
  const dash = { ...d, ...r.proposal, source: desc.query && desc.query.source, hash: dashHash(r.proposal.after) };
  app.setState((s: Record<string, any>) => ({ dashEdit: null, agent: { ...s.agent, msgs: s.agent.msgs.map((x: Record<string, any>) => (x.t === msgT ? { ...x, proposal: { ...x.proposal, summary: dash.title, dash } } : x)) } }));
  return { ok: true };
}

/** DSH-031: Accept writes the proposed ext.DASH as one named undo step (api.setExt, refused for a viewer); Discard and a stale card change nothing;
 *  'change' (canvas D11 Change…) opens the Dashboard with the widget editor on the proposed widget (state.dashEdit = the card) */
export function dashDecide(app: Record<string, any>, msgT: unknown, accept: boolean | 'change', prop: Record<string, any>): void {
  if (accept === 'change') { app.setState({ tab: 'dash', menu: null, dashEdit: msgT }); return; }
  const mark = (status: string) => app.setState((s: Record<string, any>) => { const msgs = s.agent.msgs.slice(), i = msgs.findIndex((m: { t: unknown }) => m.t === msgT); if (i >= 0) msgs[i] = { ...msgs[i], proposal: { ...msgs[i].proposal, status } }; return { agent: { ...s.agent, msgs } }; });
  const say = (text: string, more: Record<string, any> = {}) => app.agentPush({ role: 'agent', mode: 'rules', chips: [], text, ...more });
  if (!accept) { mark('rejected'); say('Proposal discarded — dashboard unchanged.'); return; }
  const d = prop.dash;
  if (dashHash(((app.project && app.project.ext) || {}).DASH || null) !== dashHash(d.before)) { say('Not applied: the dashboard changed since this proposal. Ask again to get one for the board as it is now.', { warn: true }); return; }
  const r = app.wsApi().setExt('DASH', d.after, d.label);
  if (!r || r.ok === false) { say('Not applied: ' + ((r && r.error) || 'the dashboard could not be saved') + '.', { warn: true }); return; }
  mark('accepted');
  if (d.auto && app.lessons) app.lessons.add({ kind: 'dash', project: app.project.code, record: { audience: d.auto.audience } }); // step 7: the next auto dashboard remembers the audience
  say('Done. One undo step: ' + d.label + '.', { refs: [{ kind: 'screen', label: 'Open Dashboard', to: ['dash'] }, { kind: 'undo', label: 'Undo' }] });
}
