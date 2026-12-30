// WF-T06 hand-in drafts from the chat and the F198 Drafts window: gather the inputs of the open project (saved versions, contract dates,
// delay events), then write one of the nine drafts (analysis/drafts). Read-only: nothing here changes the schedule, nothing is sent.
//
// Contract: draftInputs(app) -> Promise<{ revisions, contract, events, risks, ctxKey, pending, log }>   WF-T20: pending = the chat's pending cards
//   (agent/peopleChat.js pendingProposals), log = the accepted edits of the activity log (projects/auditLog.js normalizeRow), for the hand-over note
//   (never rejects: a store that cannot be read gives the open version alone, and the draft then names what is missing)
// Contract: buildDraft(kind, inputs, { eventId?, msg?, comments?, fixes? }) -> draft(...) result ({ ok, value } | { ok: false, code, error }); value.facts = the facts used
// Contract: draftReply(app, msg) -> Promise<agent reply | null>   null when the message does not ask for a draft (reviewDrafts.js reviewIntent,
//   then drafts.js draftIntent; WF-T20 'handover' is the hand-over note, analysis/drafts/handover.js)
//   reply = { role: 'agent', mode: 'rules', template: 'draft', text, chips: [], opens: [{ feature: 'F198', props: { kind, eventId } }], matches?, proposal? }
//   WF-T12: the month-end close and the baseline package carry the "save version" proposal (answersApp.js actionDecide 'save_version', the
//   planner's Accept); the review register's reply lists the first REPLY_ROWS rows (the whole register is in Drafts) and marks their activities.
// Contract: commentsReply(app, msg, refs) -> Promise<{ tool, reply } | null>   WF-T12 "answer these comments" with a comment register attached:
//   null when the message does not ask it or no attached file holds comments. Each comment is mapped to the activities it names; a comment
//   whose wording (or its required action) the rule parser reads as an edit of exactly those activities (agent.js resolveEditIntent) is a
//   fix; the first fix is the reply's proposal (Accept applies it, schedule().propose impact attached), the others are listed with the
//   wording that proposes them. The response table opens in Drafts with the text (props.text). Nothing changes before Accept.
import { draftFacts } from '../analysis/drafts/facts.ts';
import { draft, draftIntent, kindOf } from '../analysis/drafts/drafts.ts';
import { tiaRun } from '../analysis/forensics/tia.ts';
import { contractDates, loadRegister } from '../analysis/forensics/eot.ts';
import { tiaStoreFor, projectKey } from '../analysis/forensics/stores.ts';
import { loadRevisions } from '../analysis/forensics/revisions.ts';
import { bestEffort } from '../util/safe.ts';
import { reviewIntent, reviewDraft, isReviewKind, anyKindOf, actFacts } from '../analysis/drafts/reviewDrafts.ts';
import { reviewRegister } from '../analysis/drafts/review.ts';
import { readComments, mapComments, COMMENT_ASK } from '../analysis/drafts/comments.ts';
import { evaCompute } from '../workspace/logic/eva.ts';
import * as Agent from './agent.ts';
import { trendOverUpdates } from '../analysis/reports/controlKpis.ts';
import { proposeRisks } from '../analysis/risk/register.ts';
import { prep } from '../analysis/forensics/rev.ts';
import { pendingProposals } from './peopleChat.ts';
import { createAuditLog, normalizeRow } from '../projects/auditLog.ts';
import { HANDOVER_KIND, handoverTo } from '../analysis/drafts/handover.ts';

export async function draftInputs(app: any) {
  const ctx = app.analysisCtx(app.renderVals());
  const open = { label: (ctx.meta && ctx.meta.rev && ctx.meta.rev !== '—' ? ctx.meta.rev : (ctx.meta && ctx.meta.name) || 'Open version'), project: ctx.project, startDate: ctx.startDate };
  const revs = await loadRevisions(ctx).then((r: any[]) => r.filter(x => !x.tia), bestEffort('saved versions unreadable: the draft uses the open version alone'));
  const at = (revs || []).findIndex((r: any) => r.project === ctx.project);
  const revisions = revs && at >= 0 ? revs.slice(0, at + 1) : [open];
  const key = projectKey(ctx);
  let contract: any[] = [], events: any[] = [];
  try { contract = contractDates(loadRegister(key, ctx.project, ctx.startDate)); } catch (e) { bestEffort('no EoT register: contract dates stay missing')(e); }
  try { events = tiaStoreFor(ctx).events() || []; } catch (e) { bestEffort('no event library: the EoT letter names the event as missing')(e); }
  const risks = await import('../analysis/risk/runState.ts').then(m => { const st = m.regStore(ctx); return st ? st.list() : []; }, bestEffort('no risk register: the MPR names the risks as missing')) || [];
  const pack = await import('./claimsApp.ts').then(m => m.claimPackInputs(app, revisions)).then(x => x, (e) => { bestEffort('no claim pack inputs: the pack names what to log')(e); return null; });
  let pending: any[] = [], log: any[] = [];
  try { pending = pendingProposals(((app.state || {}).agent || {}).msgs); } catch (e) { bestEffort('no chat: the hand-over note lists no pending proposal')(e); }
  try { const tag = app.agentProjectTag ? app.agentProjectTag() : {}; log = (app.auditLog || createAuditLog()).list(tag.project).map(normalizeRow).filter((r: any) => r && r.action === 'accept').map((r: any) => ({ at: r.at, user: r.user, message: r.message || r.subject, before: r.detail && r.detail.before, after: r.detail && r.detail.after })); } catch (e) { bestEffort('activity log unreadable: the hand-over note says it holds no edit')(e); }
  return { revisions, contract, events, risks, ctxKey: key, pack, pending, log };
}

export function pickEvent(events: readonly any[] | null | undefined, eventId?: string | null, msg = ''): any {
  const evs = events || [];
  if (eventId) return evs.find(e => e.id === eventId) || null;
  const id = /\bEV-\d+\b/i.exec(msg); if (id) return evs.find(e => e.id.toUpperCase() === id[0].toUpperCase()) || null;
  const words = String(msg).toLowerCase().split(/\W+/).filter(w => w.length > 3);
  const hit = evs.find(e => String(e.title || '').toLowerCase().split(/\W+/).filter(w => w.length > 3).some(w => words.includes(w)));
  return hit || [...evs].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id)))[0] || null;
}

export function buildDraft(kind: string, inputs: Record<string, any>, { eventId = null, msg = '', comments = null, fixes = null }: { eventId?: string | null; msg?: string; comments?: any; fixes?: any } = {}): any {
  const fx: any = draftFacts({ revisions: inputs.revisions, contract: inputs.contract });
  if (!fx.ok) return fx;
  if (isReviewKind(kind)) return reviewBuild(kind, fx.value, inputs, { comments, fixes, msg });
  const f = fx.value, opts: Record<string, any> = {};
  if (kind === 'weekly-email' && /\bshorter\b/i.test(msg)) opts.short = true;
  if (kind === 'basis-of-schedule' && /\bconfirm\b/i.test(msg) && /\bassumption/i.test(msg)) opts.confirm = true;
  if (kind === 'meeting-slides' && /\bcritical\s+path\s+slide\b/i.test(msg)) opts.cpFirst = true;
  if (kind === 'eot-letter') {
    const ev = pickEvent(inputs.events, eventId, msg);
    if (ev) {
      const cur = inputs.revisions[inputs.revisions.length - 1];
      let run: any = null;
      try { run = tiaRun([cur], [ev], f.milestones.map((m: any) => m.id), 'single', 0); } catch (e: any) { run = { mip: 'MIP 3.6', rows: [{ ev, error: e && e.message }] }; }
      opts.event = ev; opts.row = run.rows[0]; opts.mip = run.mip;
      f.src = { ...f.src, event: 'Delay event ' + ev.id + ' in the event library (Forensics, TIA)', tia: 'Time impact analysis of ' + ev.id + ' into ' + f.version + ' (analysis/forensics/tia.js tiaRun, ' + run.mip + ')' };
    }
  }
  if (kind === 'handover') Object.assign(opts, { to: handoverTo(msg), pending: inputs.pending || [], log: inputs.log || [] });
  if (kind === 'steering-deck') { const t: any = trendOverUpdates(inputs.revisions); if (t.ok) { opts.trend = t.value; f.src = { ...f.src, trend: 'Trend over ' + t.value.rows.map((r: any) => r.label).join(', ') + ' in data-date order (analysis/reports/controlKpis.js trendOverUpdates)' }; } }
  if (kind === 'claim-pack') { opts.pack = inputs.pack || null; const id = eventId || (/\bEV-\d+\b/i.exec(msg) || [])[0]; opts.eventId = id ? id.toUpperCase() : null; }
  const d: any = draft(kind, f, opts);
  if (!d.ok) return d;
  const text = opts.cpFirst ? leadHeading(d.value.text, '## Critical path') : d.value.text;
  return { ok: true, value: { ...d.value, text, facts: f, eventId: opts.event ? opts.event.id : opts.eventId || null } };
}
function leadHeading(text: string, heading: string): string {
  const lines = String(text || '').split('\n'), start = lines.findIndex(l => l === heading || l.startsWith(heading + ' '));
  if (start < 0) return text;
  let end = start + 1; while (end < lines.length && !lines[end].startsWith('## ')) end++;
  const block = lines.slice(start, end), rest = lines.slice(0, start).concat(lines.slice(end));
  const titleAt = rest.findIndex(l => l.startsWith('# ')), at = titleAt >= 0 ? titleAt + 1 : 0;
  return rest.slice(0, at).concat([''], block, rest.slice(at)).join('\n').replace(/\n{3,}/g, '\n\n');
}

function reviewBuild(kind: string, f: any, inputs: Record<string, any>, { comments, fixes, msg = '' }: { comments?: any; fixes?: any; msg?: string }) {
  const revs = inputs.revisions, cur = revs[revs.length - 1], opts: Record<string, any> = {};
  if (kind === 'baseline-package' && /\bcover\s+narrative\b/i.test(msg)) opts.cover = true;
  if (kind === 'mpr') opts.risks = inputs.risks || [];
  if (kind === 'review-register' && revs.length >= 2) {
    const r: any = reviewRegister({ previous: revs[revs.length - 2], current: cur });
    if (!r.ok) return r;
    opts.review = r.value;
  }
  if (kind === 'comment-response' && comments) {
    opts.comments = comments; opts.fixes = fixes || {};
    try { opts.acts = actFacts(cur, [...new Set<string>(comments.rows.flatMap((r: any) => r.acts.map((a: any) => a.id)))]); } catch (e) { bestEffort('comment response: the open version does not calculate, no dates per comment')(e); }
  }
  if (kind === 'risk-workshop') { const r = prep(cur); opts.candidates = proposeRisks(r.project, r.cpm, null); opts.risks = inputs.risks || []; }
  if (kind === 'period-close') {
    const bac = (p: any) => { try { const e = evaCompute({ project: p, baseline: p, startDate: cur.startDate }); return e && e.ok && e.project ? e.project.bac : null; } catch (e) { bestEffort('month-end close: no BAC')(e); return null; } };
    const c = bac(cur.project);
    if (c != null) opts.bac = { cur: c, base: revs.length >= 2 ? bac(revs[0].project) : null, baseLabel: revs.length >= 2 ? revs[0].label : null };
  }
  const d: any = reviewDraft(kind, f, opts);
  return d.ok ? { ok: true, value: { ...d.value, facts: f, eventId: null, review: opts.review || null } } : d;
}

const REPLY_ROWS = 20;
const saveProposal = (app: any, f: any) => {
  const a = app.projActive ? app.projActive() : null, summary = a ? 'Save ' + a.project.code + ' as a new version' : 'Save ' + (f.name || 'the open schedule') + ' as a project';
  return { id: 'ac' + Date.now(), status: 'pending', summary, action: { kind: 'save_version', rebaseline: true }, editCount: 1, matches: [],
    edits: [{ raw: true, activityId: '—', activityName: summary, field: 'version', before: a ? a.cutoff.label : 'not saved', after: a ? 'next version' : 'new project, dated ' + f.ddIso }] };
};
function shortTable(text: string, head: string, max = REPLY_ROWS): string {
  const ls = text.split('\n'), at = ls.indexOf(head);
  if (at < 0) return text;
  let i = at + 1; while (i < ls.length && !ls[i].startsWith('|')) i++;
  const end = (() => { let j = i; while (j < ls.length && ls[j].startsWith('|')) j++; return j; })(), rows = end - i - 2;
  return rows <= max ? text : [...ls.slice(0, i + 2 + max), '', '... ' + (rows - max) + ' more rows in Drafts (open it to see and export the whole register).', ...ls.slice(end)].join('\n');
}
const DONE = 'Every number is cited to the calculation it came from; the [to fill] parts are not in the schedule. Open it in Drafts to edit, copy or export (';

export async function draftReply(app: any, msg: string) {
  const kind = reviewIntent(msg) || draftIntent(msg);
  if (!kind || !app.project) return null;
  const d = buildDraft(kind, await draftInputs(app), { msg });
  if (!d.ok) return { role: 'agent', mode: 'rules', template: 'draft', chips: [], text: d.error };
  const k: any = anyKindOf(kind) || kindOf(kind) || (kind === 'handover' ? HANDOVER_KIND : null), extra: Record<string, any> = {};
  let text = d.value.text;
  if (kind === 'review-register' && d.value.review) {
    const R = d.value.review, ids = new Set<string>(app.project.activities.map((a: any) => a.id)), hit = [...new Set<string>(R.rows.flatMap((r: any) => r.id.split(/,\s*/)).filter((id: string) => ids.has(id)))];
    if (hit.length) extra.matches = [{ label: 'Review findings', count: hit.length, ids: hit.slice(0, 40) }];
    text = shortTable(text, '## Comments register');
  }
  if ((kind === 'period-close' || kind === 'baseline-package') && app.projSaveOpen) extra.proposal = saveProposal(app, d.value.facts);
  const tail = extra.proposal ? '\n\nAccept below saves the open schedule as ' + (kind === 'period-close' ? 'the closed period\'s version' : 'the submitted baseline version') + ' (nothing is written before). Then say "set this as the baseline" to rebaseline on it.' : '';
  const inDrafts = !!(anyKindOf(kind) || kindOf(kind));
  return { role: 'agent', mode: 'rules', template: 'draft', chips: [], opens: inDrafts ? [{ feature: 'F198', props: { kind, eventId: d.value.eventId } }] : [], ...extra,
    text: 'Draft: ' + k.title + '. ' + (inDrafts ? DONE + k.formats.join(', ') + ').' : DONE.replace(/Open it in Drafts.*$/, 'Copy it from this reply (Copy, Copy MD) to edit it.')) + ' Nothing is sent.' + tail + '\n\n' + text };
}

export async function commentsReply(app: any, msg: string, refs?: readonly any[] | null) {
  const p = app.project;
  if (!COMMENT_ASK.test(msg) || !p || !(p.activities || []).length) return null;
  const found = (refs || []).map(readComments).find(Boolean);
  if (!found) return null;
  const startDate = app.state.startDate, rows = mapComments(found.rows, p), fixes: Record<string, any> = {}, offers: Array<{ no: any; text: string; e: any }> = [];
  for (const r of rows) {
    if (!r.acts.length) continue;
    const want = new Set(r.acts.map((a: any) => a.id));
    for (const t of [r.action, r.text].filter(Boolean)) {
      const e = Agent.resolveEditIntent(p, t, null, null, { startDate });
      const touched = e && e.ok && e.proposal ? [...new Set<string>((e.proposal.edits || []).map((x: any) => x.activityId))] : [];
      if (e.kind !== 'unknown' && e.ok && touched.length && touched.every(id => want.has(id))) { fixes[r.no] = e.summary; offers.push({ no: r.no, text: t, e }); break; }
    }
  }
  const inputs = await draftInputs(app), comments = { file: found.file, sheet: found.sheet, rows };
  const d = buildDraft('comment-response', inputs, { comments, fixes });
  if (!d.ok) return { tool: 'read', reply: { role: 'agent', mode: 'rules', chips: [], text: d.error } };
  const first = offers[0], more = offers.slice(1);
  const ids = [...new Set<string>(rows.flatMap((r: any) => r.acts.map((a: any) => a.id)))];
  const head = '**' + found.file + '**: ' + rows.length + ' comment' + (rows.length === 1 ? '' : 's') + ', ' + rows.filter((r: any) => r.acts.length).length + ' naming an activity of the open schedule. '
    + (first ? 'Comment ' + first.no + ' states a change the rules can apply: ' + first.e.summary + ' (proposal below, Accept applies it; Undo takes it back).' : 'No comment states a change the rules can apply directly, so nothing is proposed.')
    + (more.length ? '\n' + more.map(o => '- Comment ' + o.no + ': say "' + o.text + '" to get its proposal.').join('\n') : '')
    + '\nThe response table opens in Drafts (Excel or Word); then save the revised schedule as the next version.';
  const reply: Record<string, any> = { role: 'agent', mode: 'rules', template: 'draft', chips: first ? first.e.chips || [] : [], opens: [{ feature: 'F198', props: { kind: 'comment-response', text: d.value.text } }],
    matches: ids.length ? [{ label: 'Commented activities', count: ids.length, ids: ids.slice(0, 40) }] : [], text: head + '\n\n' + d.value.text };
  if (first) reply.proposal = app.schedule().propose(first.e.proposal);
  return { tool: first ? 'propose' : 'read', reply };
}
