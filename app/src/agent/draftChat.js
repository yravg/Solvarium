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
import { draftFacts } from '../analysis/drafts/facts.js';
import { draft, draftIntent, kindOf } from '../analysis/drafts/drafts.js';
import { tiaRun } from '../analysis/forensics/tia.js';
import { contractDates, loadRegister } from '../analysis/forensics/eot.js';
import { tiaStoreFor, projectKey } from '../analysis/forensics/stores.js';
import { loadRevisions } from '../analysis/forensics/revisions.js';
import { bestEffort } from '../util/safe.js';
import { reviewIntent, reviewDraft, isReviewKind, anyKindOf, actFacts } from '../analysis/drafts/reviewDrafts.js';
import { reviewRegister } from '../analysis/drafts/review.js';
import { readComments, mapComments, COMMENT_ASK } from '../analysis/drafts/comments.js';
import { evaCompute } from '../workspace/logic/eva.js';
import * as Agent from './agent.js';
import { trendOverUpdates } from '../analysis/reports/controlKpis.js';
import { proposeRisks } from '../analysis/risk/register.js';
import { prep } from '../analysis/forensics/rev.js';
import { pendingProposals } from './peopleChat.js';
import { createAuditLog, normalizeRow } from '../projects/auditLog.js';
import { HANDOVER_KIND, handoverTo } from '../analysis/drafts/handover.js';

export async function draftInputs(app) {
  const ctx = app.analysisCtx(app.renderVals());
  const open = { label: (ctx.meta && ctx.meta.rev && ctx.meta.rev !== '—' ? ctx.meta.rev : (ctx.meta && ctx.meta.name) || 'Open version'), project: ctx.project, startDate: ctx.startDate };
  const revs = await loadRevisions(ctx).then(r => r.filter(x => !x.tia), bestEffort('saved versions unreadable: the draft uses the open version alone'));
  // the open version and the saved ones before it (a later saved version is not "previous"); loadRevisions puts the open one in date order
  const at = (revs || []).findIndex(r => r.project === ctx.project);
  const revisions = at >= 0 ? revs.slice(0, at + 1) : [open];
  const key = projectKey(ctx);
  let contract = [], events = [];
  try { contract = contractDates(loadRegister(key, ctx.project, ctx.startDate)); } catch (e) { bestEffort('no EoT register: contract dates stay missing')(e); }
  try { events = tiaStoreFor(ctx).events() || []; } catch (e) { bestEffort('no event library: the EoT letter names the event as missing')(e); }
  const risks = await import('../analysis/risk/runState.js').then(m => { const st = m.regStore(ctx); return st ? st.list() : []; }, bestEffort('no risk register: the MPR names the risks as missing')) || []; // WF-T12 the MPR risks
  const pack = await import('./claimsApp.js').then(m => m.claimPackInputs(app, revisions)).then(x => x, (e) => { bestEffort('no claim pack inputs: the pack names what to log')(e); return null; }); // WF-T11 claim pack
  let pending = [], log = []; // WF-T20 the hand-over note: the chat's pending cards and who accepted what
  try { pending = pendingProposals(((app.state || {}).agent || {}).msgs); } catch (e) { bestEffort('no chat: the hand-over note lists no pending proposal')(e); }
  try { const tag = app.agentProjectTag ? app.agentProjectTag() : {}; log = (app.auditLog || createAuditLog()).list(tag.project).map(normalizeRow).filter(r => r && r.action === 'accept').map(r => ({ at: r.at, user: r.user, message: r.message || r.subject, before: r.detail && r.detail.before, after: r.detail && r.detail.after })); } catch (e) { bestEffort('activity log unreadable: the hand-over note says it holds no edit')(e); }
  return { revisions, contract, events, risks, ctxKey: key, pack, pending, log };
}

/** A delay event by id (EV-01), else the one whose title words the message names, else the latest by date. */
export function pickEvent(events, eventId, msg = '') {
  const evs = events || [];
  if (eventId) return evs.find(e => e.id === eventId) || null;
  const id = /\bEV-\d+\b/i.exec(msg); if (id) return evs.find(e => e.id.toUpperCase() === id[0].toUpperCase()) || null;
  const words = String(msg).toLowerCase().split(/\W+/).filter(w => w.length > 3);
  const hit = evs.find(e => String(e.title || '').toLowerCase().split(/\W+/).filter(w => w.length > 3).some(w => words.includes(w)));
  return hit || [...evs].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id)))[0] || null;
}

export function buildDraft(kind, inputs, { eventId = null, msg = '', comments = null, fixes = null } = {}) {
  const fx = draftFacts({ revisions: inputs.revisions, contract: inputs.contract });
  if (!fx.ok) return fx;
  if (isReviewKind(kind)) return reviewBuild(kind, fx.value, inputs, { comments, fixes, msg });
  const f = fx.value, opts = {};
  if (kind === 'weekly-email' && /\bshorter\b/i.test(msg)) opts.short = true;
  if (kind === 'basis-of-schedule' && /\bconfirm\b/i.test(msg) && /\bassumption/i.test(msg)) opts.confirm = true;
  if (kind === 'meeting-slides' && /\bcritical\s+path\s+slide\b/i.test(msg)) opts.cpFirst = true;
  if (kind === 'eot-letter') {
    const ev = pickEvent(inputs.events, eventId, msg);
    if (ev) {
      const cur = inputs.revisions[inputs.revisions.length - 1];
      let run = null;
      try { run = tiaRun([cur], [ev], f.milestones.map(m => m.id), 'single', 0); } catch (e) { run = { mip: 'MIP 3.6', rows: [{ ev, error: e && e.message }] }; }
      opts.event = ev; opts.row = run.rows[0]; opts.mip = run.mip;
      f.src = { ...f.src, event: 'Delay event ' + ev.id + ' in the event library (Forensics, TIA)', tia: 'Time impact analysis of ' + ev.id + ' into ' + f.version + ' (analysis/forensics/tia.js tiaRun, ' + run.mip + ')' };
    }
  }
  if (kind === 'handover') Object.assign(opts, { to: handoverTo(msg), pending: inputs.pending || [], log: inputs.log || [] }); // WF-T20 (WORK-16)
  if (kind === 'steering-deck') { const t = trendOverUpdates(inputs.revisions); if (t.ok) { opts.trend = t.value; f.src = { ...f.src, trend: 'Trend over ' + t.value.rows.map(r => r.label).join(', ') + ' in data-date order (analysis/reports/controlKpis.js trendOverUpdates)' }; } }
  if (kind === 'claim-pack') { opts.pack = inputs.pack || null; const id = eventId || (/\bEV-\d+\b/i.exec(msg) || [])[0]; opts.eventId = id ? id.toUpperCase() : null; }
  const d = draft(kind, f, opts);
  if (!d.ok) return d;
  const text = opts.cpFirst ? leadHeading(d.value.text, '## Critical path') : d.value.text;
  return { ok: true, value: { ...d.value, text, facts: f, eventId: opts.event ? opts.event.id : opts.eventId || null } };
}
function leadHeading(text, heading) {
  const lines = String(text || '').split('\n'), start = lines.findIndex(l => l === heading || l.startsWith(heading + ' '));
  if (start < 0) return text;
  let end = start + 1; while (end < lines.length && !lines[end].startsWith('## ')) end++;
  const block = lines.slice(start, end), rest = lines.slice(0, start).concat(lines.slice(end));
  const titleAt = rest.findIndex(l => l.startsWith('# ')), at = titleAt >= 0 ? titleAt + 1 : 0;
  return rest.slice(0, at).concat([''], block, rest.slice(at)).join('\n').replace(/\n{3,}/g, '\n\n');
}

// WF-T12: the facts each review-cycle draft adds to the schedule facts (all from the app's own calculations; see reviewDrafts.js)
function reviewBuild(kind, f, inputs, { comments, fixes, msg = '' }) {
  const revs = inputs.revisions, cur = revs[revs.length - 1], opts = {};
  if (kind === 'baseline-package' && /\bcover\s+narrative\b/i.test(msg)) opts.cover = true;
  if (kind === 'mpr') opts.risks = inputs.risks || [];
  if (kind === 'review-register' && revs.length >= 2) {
    const r = reviewRegister({ previous: revs[revs.length - 2], current: cur });
    if (!r.ok) return r;
    opts.review = r.value;
  }
  if (kind === 'comment-response' && comments) {
    opts.comments = comments; opts.fixes = fixes || {};
    try { opts.acts = actFacts(cur, [...new Set(comments.rows.flatMap(r => r.acts.map(a => a.id)))]); } catch (e) { bestEffort('comment response: the open version does not calculate, no dates per comment')(e); }
  }
  if (kind === 'risk-workshop') { const r = prep(cur); opts.candidates = proposeRisks(r.project, r.cpm, null); opts.risks = inputs.risks || []; } // WF-T16: the Drafts window builds the workshop list itself
  if (kind === 'period-close') {
    const bac = (p) => { try { const e = evaCompute({ project: p, baseline: p, startDate: cur.startDate }); return e && e.ok && e.project ? e.project.bac : null; } catch (e) { bestEffort('month-end close: no BAC')(e); return null; } };
    const c = bac(cur.project);
    if (c != null) opts.bac = { cur: c, base: revs.length >= 2 ? bac(revs[0].project) : null, baseLabel: revs.length >= 2 ? revs[0].label : null };
  }
  const d = reviewDraft(kind, f, opts);
  return d.ok ? { ok: true, value: { ...d.value, facts: f, eventId: null, review: opts.review || null } } : d;
}

const REPLY_ROWS = 20;
const saveProposal = (app, f) => { // the WF-T03 "save version" action (answersApp.js actionDecide 'save_version'): a version of the open project, or a new project
  const a = app.projActive ? app.projActive() : null, summary = a ? 'Save ' + a.project.code + ' as a new version' : 'Save ' + (f.name || 'the open schedule') + ' as a project';
  return { id: 'ac' + Date.now(), status: 'pending', summary, action: { kind: 'save_version', rebaseline: true }, editCount: 1, matches: [],
    edits: [{ raw: true, activityId: '—', activityName: summary, field: 'version', before: a ? a.cutoff.label : 'not saved', after: a ? 'next version' : 'new project, dated ' + f.ddIso }] };
};
// the chat copy of a long register: the first REPLY_ROWS rows of its table, the rest named (Drafts holds them all)
function shortTable(text, head, max = REPLY_ROWS) {
  const ls = text.split('\n'), at = ls.indexOf(head);
  if (at < 0) return text;
  let i = at + 1; while (i < ls.length && !ls[i].startsWith('|')) i++;
  const end = (() => { let j = i; while (j < ls.length && ls[j].startsWith('|')) j++; return j; })(), rows = end - i - 2;
  return rows <= max ? text : [...ls.slice(0, i + 2 + max), '', '... ' + (rows - max) + ' more rows in Drafts (open it to see and export the whole register).', ...ls.slice(end)].join('\n');
}
const DONE = 'Every number is cited to the calculation it came from; the [to fill] parts are not in the schedule. Open it in Drafts to edit, copy or export (';

export async function draftReply(app, msg) {
  const kind = reviewIntent(msg) || draftIntent(msg);
  if (!kind || !app.project) return null;
  const d = buildDraft(kind, await draftInputs(app), { msg });
  if (!d.ok) return { role: 'agent', mode: 'rules', template: 'draft', chips: [], text: d.error };
  const k = anyKindOf(kind) || kindOf(kind) || (kind === 'handover' ? HANDOVER_KIND : null), extra = {};
  let text = d.value.text;
  if (kind === 'review-register' && d.value.review) {
    const R = d.value.review, ids = new Set(app.project.activities.map(a => a.id)), hit = [...new Set(R.rows.flatMap(r => r.id.split(/,\s*/)).filter(id => ids.has(id)))];
    if (hit.length) extra.matches = [{ label: 'Review findings', count: hit.length, ids: hit.slice(0, 40) }];
    text = shortTable(text, '## Comments register');
  }
  if ((kind === 'period-close' || kind === 'baseline-package') && app.projSaveOpen) extra.proposal = saveProposal(app, d.value.facts);
  const tail = extra.proposal ? '\n\nAccept below saves the open schedule as ' + (kind === 'period-close' ? 'the closed period\'s version' : 'the submitted baseline version') + ' (nothing is written before). Then say "set this as the baseline" to rebaseline on it.' : '';
  const inDrafts = !!(anyKindOf(kind) || kindOf(kind)); // WF-T20: the hand-over note opens in Drafts once its kind is in reviewDrafts.js ALL_KINDS; until then it is copied from the reply
  return { role: 'agent', mode: 'rules', template: 'draft', chips: [], opens: inDrafts ? [{ feature: 'F198', props: { kind, eventId: d.value.eventId } }] : [], ...extra,
    text: 'Draft: ' + k.title + '. ' + (inDrafts ? DONE + k.formats.join(', ') + ').' : DONE.replace(/Open it in Drafts.*$/, 'Copy it from this reply (Copy, Copy MD) to edit it.')) + ' Nothing is sent.' + tail + '\n\n' + text };
}

// ------------------------------------------------------------------ WF-T12 "answer these comments" with the comment register attached
export async function commentsReply(app, msg, refs) {
  const p = app.project;
  if (!COMMENT_ASK.test(msg) || !p || !(p.activities || []).length) return null;
  const found = (refs || []).map(readComments).find(Boolean);
  if (!found) return null;
  const startDate = app.state.startDate, rows = mapComments(found.rows, p), fixes = {}, offers = [];
  for (const r of rows) {
    if (!r.acts.length) continue;
    const want = new Set(r.acts.map(a => a.id));
    for (const t of [r.action, r.text].filter(Boolean)) {
      const e = Agent.resolveEditIntent(p, t, null, null, { startDate });
      const touched = e && e.ok && e.proposal ? [...new Set((e.proposal.edits || []).map(x => x.activityId))] : [];
      if (e.kind !== 'unknown' && e.ok && touched.length && touched.every(id => want.has(id))) { fixes[r.no] = e.summary; offers.push({ no: r.no, text: t, e }); break; } // only an edit of the activities the comment names
    }
  }
  const inputs = await draftInputs(app), comments = { file: found.file, sheet: found.sheet, rows };
  const d = buildDraft('comment-response', inputs, { comments, fixes });
  if (!d.ok) return { tool: 'read', reply: { role: 'agent', mode: 'rules', chips: [], text: d.error } };
  const first = offers[0], more = offers.slice(1);
  const ids = [...new Set(rows.flatMap(r => r.acts.map(a => a.id)))];
  const head = '**' + found.file + '**: ' + rows.length + ' comment' + (rows.length === 1 ? '' : 's') + ', ' + rows.filter(r => r.acts.length).length + ' naming an activity of the open schedule. '
    + (first ? 'Comment ' + first.no + ' states a change the rules can apply: ' + first.e.summary + ' (proposal below, Accept applies it; Undo takes it back).' : 'No comment states a change the rules can apply directly, so nothing is proposed.')
    + (more.length ? '\n' + more.map(o => '- Comment ' + o.no + ': say "' + o.text + '" to get its proposal.').join('\n') : '')
    + '\nThe response table opens in Drafts (Excel or Word); then save the revised schedule as the next version.';
  const reply = { role: 'agent', mode: 'rules', template: 'draft', chips: first ? first.e.chips || [] : [], opens: [{ feature: 'F198', props: { kind: 'comment-response', text: d.value.text } }],
    matches: ids.length ? [{ label: 'Commented activities', count: ids.length, ids: ids.slice(0, 40) }] : [], text: head + '\n\n' + d.value.text };
  if (first) reply.proposal = app.schedule().propose(first.e.proposal);
  return { tool: first ? 'propose' : 'read', reply };
}
