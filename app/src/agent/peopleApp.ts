// WF-T20 app glue of the people workflows (agent/peopleChat.js holds the wording and the texts). state/agentChat.ts agentSend calls peopleTurn
// before the answer routes. It reads: the chat's pending cards and the activity log (approvals), the P6 menu map and the glossary (vocabulary),
// the team comments on the server (F74), the review notes accepted in Publish (F65 ext.F65.notes) and the Spider parity check (Spider files).
// Nothing here edits the schedule: a note or comment that states a change becomes a proposal through agent.js resolveEditIntent, and only the
// planner's Accept applies it (the usual agentDecide path, one undo step).
//
// Contract
//   peopleTurn(app, msg, deps?) -> Promise<{ key, tool, reply } | null>   deps.comments(scheduleKey) -> Promise<{ ok, rows?, error? }> (tests);
//     null when no route of peopleChat.js takes the wording, or the route has nothing to answer from (the turn goes on as before)
//   noteEdit(project, id, text, startDate) -> resolveEditIntent result | null   the edit a note or comment states, only when it touches exactly
//     the activity it is filed on (tried as written, then with "#<id>" in front)
// Refusals: a server that does not answer gives its reason in the reply (never a silent empty list).
import * as Agent from './agent.js';
import { routePeople, routeOf, pendingProposals, queueText, p6Lookup, termLookup, vocabText, commentsText, notesText, spiderText, SHARE_TEXT } from './peopleChat.js';
import { bestEffort } from '../util/safe.js';

export interface PeopleTurnDeps {
  comments?: (scheduleKey: string) => Promise<{ ok: boolean; rows?: Record<string, any>[]; error?: string }>;
}

export interface PeopleTurnResult {
  key: string;
  tool: string;
  reply: Record<string, any>;
}

interface OfferItem {
  id: string;
  text: string;
  label: string;
  say: string;
}

interface OfferMatch extends OfferItem {
  e: Record<string, any>;
}

const MAX_OFFERS = 5;
export function noteEdit(project: Record<string, any>, id: string, text: string, startDate?: string): Record<string, any> | null {
  for (const t of [text, '#' + id + ' ' + text]) {
    const e = Agent.resolveEditIntent(project, t, null, null, { startDate });
    const touched = e && e.ok && e.proposal ? [...new Set((e.proposal.edits || []).map((x: { activityId: string }) => x.activityId))] : [];
    if (e.kind !== 'unknown' && e.ok && touched.length && touched.every(x => x === id)) return e;
  }
  return null;
}
// notes or comments that state a change: the first is the reply's proposal, the next ones are listed with the wording that proposes them
function offers(app: Record<string, any>, items: OfferItem[]): OfferMatch[] {
  const out: OfferMatch[] = [];
  for (const it of items) { if (out.length >= MAX_OFFERS) break; const e = noteEdit(app.project, it.id, it.text, app.state.startDate); if (e) out.push({ ...it, e }); }
  return out;
}
const offerLines = (o: OfferMatch[], what: string): string => (o.length ? '\n\n' + o.length + ' ' + what + (o.length === 1 ? ' states' : 's state') + ' a change the rules can apply. ' + o[0].label + ': ' + o[0].e.summary + ' (proposal below, Accept applies it; Undo takes it back).'
  + o.slice(1).map(x => '\n- ' + x.label + ': say "' + x.say + '" to get its proposal.').join('') : '\n\nNo ' + what + ' states a change the rules can apply directly, so nothing is proposed.');

const HANDLERS: Record<string, (app: Record<string, any>, msg: string, deps: PeopleTurnDeps) => Promise<Record<string, any> | null>> = {
  async queue(app) {
    const pending: Array<{ ids: string[] }> = pendingProposals(app.state.agent.msgs);
    let decided: Record<string, any>[] = [];
    try {
      const [{ createAuditLog, normalizeRow }] = await Promise.all([import('../projects/auditLog.js')]);
      const tag = app.agentProjectTag ? app.agentProjectTag() : {};
      decided = (app.auditLog || createAuditLog()).list(tag.project).map(normalizeRow).filter((r: Record<string, any> | null) => r && r.action === 'accept');
    } catch (e) { bestEffort('approval queue: the activity log is unreadable, the cards alone are listed')(e); }
    const ids = [...new Set(pending.flatMap(p => p.ids))];
    return { role: 'agent', mode: 'rules', chips: [], text: queueText(pending, decided), matches: ids.length ? [{ label: 'Activities in pending proposals', count: ids.length, ids: ids.slice(0, 40) }] : [], opens: [{ feature: 'F160' }] };
  },
  async vocab(_app, msg) {
    const [menu, glo] = await Promise.all([import('../workspace/p6mode/menu.js'), import('../workspace/logic/glossary.js')]);
    const p6ish = /\b(?:p6|primavera)\b|>|\b(?:shift|ctrl|alt)\+f\d|\b[a-z]{3,}\s+f[1-9]\b/i.test(msg) && !/\bspider\b/i.test(msg);
    const rows = p6ish ? p6Lookup(msg, menu.MENUS) : [], terms = termLookup(msg, glo.TERMS);
    const v = (vocabText as (m: string, o: Record<string, any>) => any)(msg, { rows: rows.slice(0, terms.length ? 1 : 2), terms, clash: menu.CLASH });
    return v ? { role: 'agent', mode: 'rules', chips: [], text: v.text, opens: v.opens.length ? v.opens : [{ feature: 'F27' }] } : null;
  },
  async comments(app, msg, deps) {
    const p = app.project; if (!p) return null;
    const { collabClient, orgRequest, scheduleKey } = await import('../workspace/logic/collab.js');
    const key = scheduleKey(app);
    let r: { ok: boolean; rows?: Record<string, any>[]; error?: string };
    if (deps.comments) r = await deps.comments(key);
    else { const { auditOrg } = await import('../projects/auditLog.js'); r = await collabClient(orgRequest(), auditOrg()).comments(key); }
    if (!r || !r.ok) return { role: 'agent', mode: 'rules', chips: [], opens: [{ feature: 'F74' }], text: 'The team comments live on the team server (Team, F74), and it did not answer' + (r && r.error ? ': ' + r.error : '') + '. Nothing is listed, so nothing is claimed to be open.\nA comment register as a file (Excel or CSV with an activity column) works offline: attach it and ask "answer these comments".' };
    const scope = (/\bon\s+(?:the\s+)?([A-Za-z][\w&-]*(?:\s+[A-Za-z][\w&-]*){0,3}?)(?:\s+(?:activities|works?|package))?\s*\??\s*$/i.exec(msg) || [])[1] || '';
    const c = (commentsText as (o: Record<string, any>) => any)({ rows: r.rows || [], project: p, scope: /^(?:it|this|that|my|our|schedule|activities)$/i.test(scope) ? '' : scope });
    // "apply Ahmad's duration comment": the open comments of that author, with that word when one is given
    const ap = /\bapply\b[^?.!]{0,30}?\b([A-Z][a-zA-Z-]+)'s?\b([^?.!]{0,30})\bcomment/.exec(msg), word = ap ? (/\b(duration|date|start|finish|logic|link|lag|float)\b/i.exec(ap[2]) || [])[1] : null;
    const pool: Record<string, any>[] = ap ? c.open.filter((x: Record<string, any>) => String(x.author || '').toLowerCase().startsWith(ap[1].toLowerCase()) && (!word || new RegExp('\\b' + word, 'i').test(x.body || ''))) : c.open;
    const items = pool.map(x => { const id = (/^activity:(.+)$/.exec(x.target || '') || [])[1]; return id ? { id, text: String(x.body || ''), label: 'The comment of ' + (x.author || '?') + ' on ' + id, say: '#' + id + ' ' + String(x.body || '').slice(0, 80) } : null; }).filter((x): x is OfferItem => x !== null);
    const o = offers(app, items);
    const reply: Record<string, any> = { role: 'agent', mode: 'rules', chips: o[0] ? o[0].e.chips || [] : [], opens: [{ feature: 'F74' }], text: c.text + (c.open.length || ap ? offerLines(o, 'comment') : ''),
      matches: c.ids.length ? [{ label: 'Activities with open comments', count: c.ids.length, ids: c.ids.slice(0, 40) }] : [] };
    if (ap && !pool.length) reply.text += '\n\nNo open comment of ' + ap[1] + (word ? ' about the ' + word : '') + ' was found.';
    if (o[0]) reply.proposal = app.schedule().propose(o[0].e.proposal);
    return reply;
  },
  async notes(app) {
    const p = app.project; if (!p) return null;
    const n = notesText((p.ext && p.ext.F65 && p.ext.F65.notes) || {}, p);
    const o = offers(app, n.rows.map((r: Record<string, any>) => ({ id: r.id, text: String(r.text || ''), label: 'The note of ' + (r.by || 'the reviewer') + ' on ' + r.id, say: '#' + r.id + ' ' + String(r.text || '').slice(0, 80) })));
    const reply: Record<string, any> = { role: 'agent', mode: 'rules', chips: o[0] ? o[0].e.chips || [] : [], opens: [{ feature: 'F65' }], text: n.text + (n.rows.length ? offerLines(o, 'note') + '\n\nSource: the review notes accepted in Publish (F65).' : ''),
      matches: n.ids.length ? [{ label: 'Activities with review notes', count: n.ids.length, ids: n.ids.slice(0, 40) }] : [] };
    if (o[0]) reply.proposal = app.schedule().propose(o[0].e.proposal);
    return reply;
  },
  async share(app) {
    const { factsOf } = await import('./answersApp.js'), f = app.project ? factsOf(app) : { rev: 'the open schedule' };
    return { role: 'agent', mode: 'rules', chips: [], text: SHARE_TEXT(f.rev === 'open schedule' ? 'the open schedule' : f.rev), opens: [{ feature: 'F65' }] };
  },
  async spider(app, msg) {
    const p = app.project; if (!p) return null;
    const [{ spiderParity, spiderParityRsc }, { spiderOnly }] = await Promise.all([import('../analysis/parity/spiderParity.js'), import('../workspace/logic/fidelity.js')]);
    const cpm = p.spiderSource ? spiderParity(p) : null;
    const rsc = cpm && cpm.state !== 'passed' || /\b(?:level\w*|rcs|rsc|resource)/i.test(msg) ? (p.spiderSource ? spiderParityRsc(p) : null) : null;
    return { role: 'agent', mode: 'rules', chips: [], text: (spiderText as (o: Record<string, any>) => string)({ name: p.name || 'The schedule', cpm, rsc, only: cpm ? spiderOnly(p) : null, warnings: cpm ? cpm.warnings : [] }), opens: [{ feature: 'F45' }],
      matches: cpm && cpm.rows.some((r: { ok: boolean }) => !r.ok) ? [{ label: 'Activities that differ from Spider', count: cpm.rows.filter((r: { ok: boolean }) => !r.ok).length, ids: cpm.rows.filter((r: { ok: boolean }) => !r.ok).map((r: { code: string }) => r.code).slice(0, 40) }] : [] };
  },
};

// an Open chip names its window (the feature registry's name), not its id alone
const named = (app: Record<string, any>, reply: Record<string, any>): Record<string, any> => {
  let fs: Array<{ id: string; name?: string }> = [];
  try { fs = app.wsFeatures ? app.wsFeatures() : []; } catch (e) { bestEffort('no feature list: the Open chips keep their ids')(e); }
  return reply.opens ? { ...reply, opens: reply.opens.map((o: { feature: string; name?: string }) => { const f = fs.find(x => x.id === o.feature); return f && f.name && !o.name ? { ...o, name: f.name } : o; }) } : reply;
};

export async function peopleTurn(app: Record<string, any>, msg: string, deps: PeopleTurnDeps = {}): Promise<PeopleTurnResult | null> {
  const key = routePeople(msg);
  if (!key) return null;
  const r0 = await HANDLERS[key](app, String(msg || ''), deps);
  if (!r0) return null;
  const reply = named(app, r0);
  return { key, tool: reply.proposal ? 'propose' : routeOf(key)!.tool, reply };
}
