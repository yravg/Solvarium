// WF-T02: the chat turn for files handed to Skedy with a question (chat references, workspace/logic/chatRefs.js shape). Rules only, no model:
//   - a progress return (a sheet, or progress lines of a daily report when the question asks for progress) -> a progress proposal: the preview
//     of agent/analysisLive.js progressAnswer (statusUpdate on the open project), and one Accept applies it as one undo step;
//   - a letter, minutes, clause or e-mail -> what it states: letter date, time limits with the due date counted from the letter, what it asks,
//     the events it describes, the clauses it cites and the open schedule's activities it names (quoted, with pages);
//   - a workbook with no task table -> its sheets, header and first rows, and each activity id in it checked against the open schedule;
//   - an activity list without dates -> the path that opens it (File > Import wizard, File > Import from text).
// Pure: no React, no DOM, no storage, no engine (the caller passes `solve`, the open App's CPM). Nothing is applied here.
//
// Contract
//   refRole(ref) -> 'document' | 'progress' | 'schedule' | 'table-context' | 'photo'
//   WF-T13: the progress of the turn's files (returns merged, daily reports, quantities, rules of credit, photos) is agent/progressFiles.js
//     progressRefsTurn; a proposal with a fix `op` (data date, out-of-sequence links, rule of credit, photo evidence) is applied by progressChat.js applyOp
//   contextTurn({ project, startDate, msg, refs, solve, live = false, understood = false, routed = false, events = [], now = 0 }) -> null | { tool, reply: { role: 'agent', text, chips: [], matches, mode: 'rules' }, proposal? }
//     WF-T10: a document read-out whose paperwork states delay events carries the proposal "Add N delay events to the log" (agent/delayEvents.js
//     logProposal, events = the log already kept: those are not offered again); its Accept is agent/answersApp.js actionDecide 'log_events'
//     understood: the rules read the message as a query or an edit of the open schedule ("show critical path" with a letter attached): then
//     null (the rules answer), except a progress question or a progress return not applied yet. routed: an answer route of agent/answers.js
//     takes the question (first review, what changed, a draft; contextChatTurn decides): null even over a pending progress return
//     proposal (when present): { status: 'pending', kind: 'progress', summary, edits: [{ raw: true, activityId, activityName, field, before, after }],
//       fix: { kind: 'progress', rows, mode, statusDay }, project, matches, chips: [], scenarioName, editCount } -- the caller adds `id`, passes
//       it through schedule().propose and drops `project` (as the cleanse proposal does). live: a model is ready and reads the files itself
//       (agent/docsBlock.js beside the table references), so only the progress proposal is answered here.
//   contextChatTurn(app, { msg, refs, live, events? }) -> Promise<null | { tool, reply }>   the glue for state/agentChat.js agentSend: contextTurn on the open App
//     (WF-T10: an EoT question (answers.js route 'tia') with paperwork that states a delay event -> delayEvents.js eotAnswer, the fragnet on it,
//     with or without a model; events: the delay event log, read from the TIA store when not given)
//     (WF-T12: "answer these comments" with a comment register attached -> agent/draftChat.js commentsReply first)
//     (app.project, app.state.startDate, app.schedule().cpm, understood = agent.js matchQuery / resolveEditIntent); a proposal goes through
//     app.schedule().propose (impact attached) and lands on reply.proposal without its `project`
//   applyProgressFix(project, fix) -> project   statusUpdate of the fix's rows on the project as it is at Accept (the Accept path's `edited`)
//   Every number in a reply is read from the file or computed by statusUpdate / the caller's CPM, and says which.
import { parseProgress, progressAnswer } from './analysisLive.ts';
import { statusUpdate } from '../analysis/progress/status.ts';
import { addDaysIso, dmy } from '../analysis/forensics/rev.ts';
import { spanDays } from '../util/finishDay.js';
import { sheetKind, refusal } from './fileRole.js';
import { matchQuery, resolveEditIntent } from './agent.ts';
import { routeAnswer } from './answers.ts';
import { namedActs, delayCandidates, logProposal, eotAnswer } from './delayEvents.ts';
import { bestEffort } from '../util/safe.ts';
import { progressRefsTurn } from './progressFiles.ts';
import { applyOp } from './progressChat.ts';
import { COMMENT_ASK } from '../analysis/drafts/comments.ts';
import { claimRoute } from './claims.ts';

export type ChatRefRole = 'document' | 'progress' | 'schedule' | 'table-context' | 'photo';

export interface ContextTurnInput {
  project?: Record<string, any> | null;
  startDate?: string;
  msg?: string;
  refs?: ReadonlyArray<Record<string, any>>;
  solve?: ((p: Record<string, any>) => any) | null;
  live?: boolean;
  understood?: boolean;
  routed?: boolean;
  events?: Array<Record<string, any>>;
  now?: number;
}

const md = (parts: ReadonlyArray<string | { b: string }> | null | undefined): string => (parts || []).map((x) => (typeof x === 'string' ? x : '**' + x.b + '**')).join('');
const rowsOf = (s: Record<string, any> | null | undefined): any[][] => (s && (s.rows || s.grid)) || [];
const ddmmyyyy = (iso: string): string => dmy(iso);

export function refRole(ref: Record<string, any> | null | undefined): ChatRefRole {
  if (!ref) return 'table-context';
  if (ref.kind === 'document') return 'document';
  if (ref.kind === 'photo') return 'photo';
  const kinds = (ref.sheets || []).map((s: any) => sheetKind(rowsOf(s)));
  if (kinds.includes('task-table') || kinds.includes('activity-list')) return 'schedule';
  if (ref.kind === 'progress' || kinds.includes('progress')) return 'progress';
  return 'table-context';
}

// ------------------------------------------------------------------ progress
const FIELD: Record<string, string> = { actStart: 'actual start', actFinish: 'actual finish', pct: '% complete', remain: 'remaining (wd)', status: 'status', progDate: 'progress date' };
const valOf = (startDate: string) => (f: string, v: unknown): string => (v == null ? '—' : f === 'actStart' || f === 'progDate' ? ddmmyyyy(addDaysIso(startDate, v as number)) : f === 'actFinish' ? ddmmyyyy(addDaysIso(startDate, (v as number) - 1)) : String(v));

/** progress from a request (the text parseProgress reads) -> the reply and the proposal, or the reply alone when nothing can be applied */
function progressTurn({ project, startDate, solve, request, source, notes = [] }: Record<string, any>): Record<string, any> {
  const env = { project, meta: { startDate, rev: 'open schedule' }, schedule: { cpm: solve } };
  const a = progressAnswer(request, env);
  const parts = (a.text || []).filter((x: any) => !(typeof x === 'string' && /^\n\nPreview only/.test(x)));
  const head = source + (notes.length ? '\n' + (notes as string[]).map((n) => '- ' + n).join('\n') : '') + '\n\n';
  if (a.state === 'unavailable' || !a.ids) return { tool: 'read', reply: { role: 'agent', text: head + md(parts) + '\n\nNothing is changed in the schedule.', chips: [], matches: [], mode: 'rules' } };
  const mode = /\bfull\b/i.test(request) ? 'full' : /\bauto\b/i.test(request) ? 'auto' : 'partial';
  const pr = parseProgress(request, project, startDate), u: any = statusUpdate(project, pr.rows, { mode, statusDay: pr.statusDay } as any);
  const text = head + md(parts) + (a.meta ? '\n\n' + a.meta : '');
  if (!u.ok || !u.changes.length) return { tool: 'read', reply: { role: 'agent', text: text + '\n\nNothing to apply: the schedule already holds this update.', chips: [], matches: a.ids, mode: 'rules' } };
  const byId = new Map<string, Record<string, any>>(project.activities.map((x: any) => [x.id, x])), val = valOf(startDate);
  const edits: Array<Record<string, any>> = u.changes.map((c: any) => ({ raw: true, activityId: c.id, activityName: (byId.get(c.id) || {}).name || '', field: FIELD[c.field] || c.field, before: val(c.field, c.from), after: val(c.field, c.to) }));
  // the reported % is kept in the change list (statusUpdate stores it as the remaining duration): one display row per activity that reported one
  const refused = new Set(u.refused.map((x: any) => x.row)), changed = new Set(u.changes.map((c: any) => c.id));
  for (const r of pr.rows) if (r.pct != null && !refused.has(r) && changed.has(r.id)) { const at = edits.findIndex((e) => e.activityId === r.id); edits.splice(at, 0, { raw: true, activityId: r.id, activityName: (byId.get(r.id) || {}).name || '', field: '% complete (reported)', before: '—', after: String(r.pct) }); }
  const ids = [...new Set<string>(u.changes.map((c: any) => c.id))], matches = [{ label: 'progress update', count: ids.length, ids }];
  const summary = 'Progress as of ' + ddmmyyyy(addDaysIso(startDate, pr.statusDay!));
  return {
    tool: 'propose',
    reply: { role: 'agent', text: text + '\n\nAccept applies the update as one step (Undo takes it back as a unit). Reject leaves the schedule as it is.', chips: [], matches, mode: 'rules' },
    proposal: { status: 'pending', kind: 'progress', summary, edits, fix: { kind: 'progress', rows: pr.rows, mode, statusDay: pr.statusDay }, project: u.project, matches, chips: [], scenarioName: summary, editCount: edits.length },
  };
}

const PROGRESS_ASK = /\b(progress|actuals?|statused?|status update|update the schedule|record)\b/i;
export { progressLines } from './progressFiles.ts'; // WF-T13: the file-read progress (returns, daily reports, photos) lives there

export function applyProgressFix(project: Record<string, any>, fix: Record<string, any> | null | undefined): Record<string, any> {
  if (fix && fix.op) return applyOp(project, fix); // WF-T13 (agent/progressChat.js)
  const r: any = statusUpdate(project, (fix && fix.rows) || [], { mode: (fix && fix.mode) || 'partial', statusDay: fix && fix.statusDay } as any);
  return r.ok ? r.project : project;
}

// ------------------------------------------------------------------ the open schedule's view of an activity
function actLine(a: Record<string, any>, ctx: Record<string, any>): string {
  let c = ctx.cpm;
  if (c === undefined) { try { c = ctx.cpm = ctx.solve ? ctx.solve(ctx.project) : null; } catch { c = ctx.cpm = null; } } // no CPM (a broken project): the line keeps the file's facts and the duration
  const S = c && c.ok && (c.S || c.ES), F = c && c.ok && (c.F || c.EF); // the scheduled start / exclusive finish on the day grid (the Gantt's dates)
  const sp = S && F && S[a.id] != null ? spanDays([a], S, F) : null, when = sp ? ` · ${ddmmyyyy(addDaysIso(ctx.startDate, sp.start))} → ${ddmmyyyy(addDaysIso(ctx.startDate, sp.finish))}` : '';
  const cr = c && c.ok ? c.critical : null, isCrit = cr instanceof Set ? cr.has(a.id) : Array.isArray(cr) ? cr.includes(a.id) : null;
  const crit = isCrit == null ? '' : isCrit ? ' · critical' : ' · not critical';
  return `${a.id} ${a.name || ''} · ${a.dur} ${ctx.project.defaultCal === 'wd5' ? 'wd' : 'd'}${when}${crit}${a.status ? ' · ' + a.status : ''}`;
}
// ------------------------------------------------------------------ a document read as context
function docAnswer(ref: Record<string, any>, ctx: Record<string, any>): string {
  const f = ref.facts || {}, ext = (/\.([^.]+)$/.exec(ref.name) || ['', ''])[1].toLowerCase();
  const what = ext === 'pdf' ? `PDF${ref.pages ? ', ' + ref.pages + ' page' + (ref.pages === 1 ? '' : 's') : ''}${ref.ocr ? ', a scan read by OCR at about ' + ref.ocr.confidence + '% confidence (check figures against the page' + (ref.ocr.lowPages.length ? '; low on page ' + ref.ocr.lowPages.join(', ') : '') + ')' : ''}` : ext === 'docx' ? 'Word document' : ext === 'eml' ? 'e-mail' : 'text';
  const pg = (p: number | null | undefined) => (p ? ` (p. ${p})` : '');
  const out = [`**${ref.name}** · ${what}${ref.truncated ? ' · read in part (the text is cut at the reading budget)' : ''}`];
  if (f.subject) out.push('Subject: ' + f.subject);
  out.push(f.dated ? `Dated **${ddmmyyyy(f.dated.iso)}** (written "${f.dated.text}").` : 'No letter date found in the text: time limits below are not counted to a date.');
  if ((f.periods || []).length) out.push('\n**Time limits**\n' + f.periods.map((p: any) => `- "${p.text}"${pg(p.page)}${p.due ? ` → due **${ddmmyyyy(p.due.iso)}**: ${p.due.rule.replace(/\d{4}-\d{2}-\d{2}/g, (x: string) => ddmmyyyy(x))}.` : ''}\n  > ${p.quote}`).join('\n'));
  if ((f.obligations || []).length) out.push('\n**What it asks**\n' + f.obligations.slice(0, 6).map((o: any) => `> ${o.quote}${pg(o.page)}`).join('\n'));
  if ((f.events || []).length) out.push('\n**Events it describes**\n' + f.events.slice(0, 6).map((o: any) => `> ${o.quote}${pg(o.page)}`).join('\n'));
  if ((f.clauses || []).length) out.push('\nClauses cited: ' + f.clauses.join(', ') + '.');
  const acts = namedActs(ref.text, ctx.project);
  out.push(acts.length ? '\n**Activities of the open schedule it names**\n' + acts.map((a) => '- ' + actLine(a, ctx)).join('\n') : '\nIt names no activity id or full activity name of the open schedule.');
  const other = (f.dates || []).filter((d: any) => !f.dated || d.iso !== f.dated.iso).map((d: any) => ddmmyyyy(d.iso)).filter((d: string, i: number, all: string[]) => all.indexOf(d) === i);
  if (other.length) out.push('Other dates in the text: ' + other.slice(0, 10).join(', ') + (other.length > 10 ? ` and ${other.length - 10} more` : '') + '.');
  return out.join('\n');
}

// ------------------------------------------------------------------ a workbook read as context
const ID_HEAD = /(^|\s)(id|activity|activity id|task id|code|ref|activity code)(\s|$)/i;
function tableAnswer(ref: Record<string, any>, ctx: Record<string, any>): string {
  const sheets: Array<Record<string, any>> = ref.sheets || [], ids = new Map<string, Record<string, any>>(((ctx.project && ctx.project.activities) || []).map((a: any) => [String(a.id).toLowerCase(), a]));
  const out = [`**${ref.name}** · ${sheets.length} sheet${sheets.length === 1 ? '' : 's'}: ${sheets.map((s) => `${s.name} (${rowsOf(s).length} rows)`).join(', ')}`];
  const found = new Map<string, { a: Record<string, any>; row: string; sheet: string }>(), missing = new Map<string, { id: string; sheet: string }>();
  for (const s of sheets) {
    const rows = rowsOf(s).map((r) => Array.from(r || [], (c) => (c == null ? '' : String(c)))), head = rows.findIndex((r) => r.filter(Boolean).length >= 3);
    const pair = (r: string[]) => r.filter(Boolean).length === 2 && r.length <= 3;
    out.push(`\n**${s.name}**` + (head >= 0 ? ' · columns: ' + rows[head].filter(Boolean).join(' | ') : ''));
    const body = rows.filter((_r, i) => i !== head).slice(0, 8);
    out.push(body.map((r) => '- ' + (pair(r) ? r.filter(Boolean).join(': ') : r.filter(Boolean).join(' | ')).slice(0, 200)).join('\n') + (rows.length - (head >= 0 ? 1 : 0) > 8 ? `\n- … ${rows.length - (head >= 0 ? 1 : 0) - 8} more rows` : ''));
    const idCol = head >= 0 ? rows[head].findIndex((h) => ID_HEAD.test(h.trim())) : -1;
    rows.forEach((r, i) => {
      if (i <= head) return;
      r.forEach((c, j) => {
        const k = c.trim().toLowerCase(); if (!k) return;
        if (ids.has(k)) { if (!found.has(k)) found.set(k, { a: ids.get(k)!, row: r.filter(Boolean).join(' | '), sheet: s.name }); }
        else if (j === idCol && /^[a-z]{0,6}[-_.]?\d{2,}[a-z0-9._-]*$/i.test(c.trim()) && !missing.has(k)) missing.set(k, { id: c.trim(), sheet: s.name });
      });
    });
  }
  if (found.size || missing.size) {
    out.push('\n**Checked against the open schedule**');
    for (const x of [...found.values()].slice(0, 15)) out.push(`- ${x.a.id} · file (${x.sheet}): ${x.row.slice(0, 160)}\n  schedule now: ${actLine(x.a, ctx)}`);
    for (const x of [...missing.values()].slice(0, 15)) out.push(`- ${x.id} (${x.sheet}) · not in the open schedule`);
    if (found.size + missing.size > 30) out.push(`- … ${found.size + missing.size - 30} more ids`);
  } else out.push('\nNo cell of this file is an activity id of the open schedule.');
  return out.join('\n');
}

// ------------------------------------------------------------------ the turn
// the files a read-out question is about: those it names, else the kind it names ("the letter" -> documents, "the workbook" -> tables), else all
const DOC_WORD = /\b(?:letters?|documents?|pdf|e-?mails?|minutes|notices?|memos?)\b/i, TAB_WORD = /\b(?:workbooks?|sheets?|spreadsheets?|reconciliation|tables?|xlsx|excel|csv)\b/i;
function aboutRefs(list: ReadonlyArray<Record<string, any>>, msg: string): Array<Record<string, any>> {
  const m = String(msg || '').toLowerCase(), named = list.filter((r) => m.includes(String(r.name).toLowerCase().replace(/\.[^.]+$/, '')));
  if (named.length) return named;
  const d = DOC_WORD.test(msg), t = TAB_WORD.test(msg), kind = d !== t ? list.filter((r) => (refRole(r) === 'document') === d) : [];
  return kind.length ? kind : [...list];
}

export function contextTurn({ project, startDate, msg = '', refs = [], solve = null, live = false, understood = false, routed = false, events = [], now = 0 }: ContextTurnInput = {}): Record<string, any> | null {
  const list = (refs || []).filter((r) => r && r.name);
  if (!list.length || (routed && !PROGRESS_ASK.test(msg))) return null; // routed: an answer route of agent/answers.js answers it, the files stay attached
  const hasPlan = !!(project && Array.isArray(project.activities) && project.activities.length && startDate);
  const ctx = { project: project!, startDate: startDate || '', solve, msg }, asksProgress = PROGRESS_ASK.test(msg);
  if (hasPlan) { const t = progressRefsTurn(list, ctx, { asksProgress, understood, progressTurn, refRole }); if (t) return t; } // WF-T13: returns, daily reports, photos (agent/progressFiles.js)
  if (understood) return null; // the rules understood the question (a query or an edit of the open schedule): they answer it, the files stay attached
  if (live) return null; // a ready model reads the files with the question (agent/docsBlock.js + the table references)
  const parts = aboutRefs(list, msg).map((r) => {
    const role = refRole(r);
    if (role === 'document') return docAnswer(r, ctx);
    if (role === 'schedule') return refusal(r.name, { sheets: r.sheets }) || `**${r.name}** holds a task table: import it (drop it alone) to open it as a schedule.`;
    if (role === 'photo') return `**${r.name}** is a site photo${r.date ? ` dated ${ddmmyyyy(r.date)} (${r.dateFrom === 'exif' ? 'EXIF date taken' : 'file date'})` : ''}. Open the schedule it shows, then attach it again with the activity id in the file name or the message: Accept keeps it as evidence. No % is read from a picture.`;
    if (role === 'progress' && !hasPlan) return `**${r.name}** is a progress return. Open the schedule it updates first, then attach it again: Skedy previews the update and Accept applies it.`;
    return tableAnswer(r, ctx);
  });
  const docs = aboutRefs(list, msg).filter((r) => refRole(r) === 'document');
  // WF-T10: the delay events the paperwork states -> one proposal "Add N delay events to the log" (Accept: answersApp.js actionDecide 'log_events')
  const cands = hasPlan ? docs.flatMap((r) => delayCandidates(r, project!)) : [], proposal = cands.length ? logProposal(cands, events, project!, startDate!, now) : null;
  const unsure = proposal ? cands.filter((c) => c.uncertain.length).map((c) => `- ${c.title}: ${c.uncertain.join('; ')}.`) : [];
  const tail = proposal ? `\n\n**${proposal.summary}** (below): Accept adds ${proposal.editCount === 1 ? 'it' : 'them'} to the delay event log (Forensics · TIA) as one step; Undo takes ${proposal.editCount === 1 ? 'it' : 'them'} back. Fields marked (?) are not stated as such in the paperwork:${unsure.length ? '\n' + unsure.join('\n') : ' none.'}\nAsk "what EoT do we get?" with the file attached to run the fragnet on the event.`
    : cands.length ? '\n\nThe delay events it states are already in the delay event log (Forensics · TIA). Ask "what EoT do we get?" to run the fragnet on them.' : '';
  return { tool: proposal ? 'propose' : 'read', ...(proposal ? { proposal } : {}), reply: { role: 'agent', text: parts.join('\n\n---\n\n') + tail + '\n\nRead by the rules from the files only; nothing is changed in the schedule.', chips: [], matches: [], mode: 'rules' } };
}

// the delay event log of the open project (the TIA event library the Drafts EoT letter reads): [] when it cannot be read
const logOf = (app: Record<string, any>) => import('../analysis/forensics/stores.ts').then((m) => m.tiaStoreFor(app.analysisCtx(app.renderVals())).events() || []).catch((e) => { bestEffort('chat: the delay event log is not readable, every event counts as new')(e); return []; });
export async function contextChatTurn(app: Record<string, any>, { msg = '', refs = [], live = false, events = null }: { msg?: string; refs?: ReadonlyArray<Record<string, any>>; live?: boolean; events?: Array<Record<string, any>> | null } = {}): Promise<Record<string, any> | null> {
  const p = app.project, startDate = app.state.startDate;
  { const pl = await import('./planApp.ts').then((m) => m.planDocTurn(app, msg, [...refs])); if (pl) return pl; } // WF-T17: a PDF Gantt, a scope / ITB PDF, a BoQ, a coding dictionary or a holiday list (agent/planApp.js)
  // WF-T12: "answer these comments" with a comment register attached -> the response table, the first fix as a proposal (agent/draftChat.js commentsReply)
  if (COMMENT_ASK.test(msg)) { const c = await import('./draftChat.ts').then((m) => m.commentsReply(app, msg, refs)); if (c) return c; }
  // WF-T03 / T06: a plain question an answer route takes (agent/answers.js: first review, what changed, a draft) is the route's, even over a
  // progress return not applied yet; one that names the attached files ("review this letter", "use this reconciliation: why did the finish move?") stays with them
  const aboutFile = /\b(?:files?|letters?|documents?|attach\w*|sheets?|workbooks?|e-?mails?|pdf|minutes|reports?|reconciliation|context)\b/i.test(msg), route = routeAnswer(msg);
  const plan = !!(p && p.activities), routed = plan && !!route && (route === 'draft' || !aboutFile);
  const docs = plan && p.activities.length && startDate ? (refs || []).filter((r) => r && r.name && r.kind === 'document') : [], log = docs.length ? (events || await logOf(app)) : [];
  // WF-T10: "what EoT do we get?" with the paperwork attached runs the fragnet on the event it states (deterministic, with or without a model)
  if (route === 'tia' && docs.length) {
    const cands = docs.flatMap((r) => delayCandidates(r, p));
    if (cands.length) {
      const { factsOf } = await import('./answersApp.ts'), f = factsOf(app), { sourceLine } = await import('./answers.ts');
      const env = { schedule: app.schedule(), project: p, meta: { rev: f.rev, name: f.name, startDate, dataDate: f.dataDate } };
      const a = await eotAnswer(cands, { msg, events: log, env, facts: Object.fromEntries(docs.map((r) => [r.name, r.facts || {}])), srcLine: sourceLine('TIA fragnet engine (analysis/forensics/tia.js)', f), now: Date.now() });
      return { tool: 'analysis', reply: { role: 'agent', text: a.text, chips: [], mode: 'rules', matches: a.ids.length ? [{ label: 'Fragnet and float used', count: a.ids.length, ids: a.ids }] : [], ...(a.visual ? { visual: a.visual } : {}), ...(a.proposal ? { proposal: a.proposal } : {}),
        refs: [{ kind: 'screen', label: 'Forensics · TIA', to: ['forensics', 'tia'] }, { kind: 'source', label: `Forensics · TIA · ${f.rev} · DD ${f.dataDate}` }] } };
    }
  }
  // WF-T11: a notice / key-date / claim question with the contract or letters attached reads them (agent/claimsApp.js), with or without a model
  const ck = claimRoute(msg); // agent/claims.js CLAIM_ROUTES: ahead of every answer route but the draft (as agent/answers.js orders them)
  if (ck && route !== 'draft' && docs.length) { const r = await import('./claimsApp.ts').then((m) => m.claimsReply(app, ck, msg, { refs: docs })); if (r) return { tool: 'q', reply: r }; }
  const understood = plan && !!(matchQuery(p, msg, {}) || resolveEditIntent(p, msg, null, null, { startDate }).kind !== 'unknown');
  const S = app.schedule(), c = contextTurn({ project: p, startDate, msg, refs, solve: (x) => S.cpm(x), live, understood, routed, events: log, now: Date.now() });
  if (!c) return null;
  if (!c.proposal) return { tool: c.tool, reply: c.reply };
  if (c.proposal.action) return { tool: c.tool, reply: { ...c.reply, proposal: c.proposal } }; // the delay event log: nothing in the schedule changes
  const { project: _drop, ...proposal } = S.propose({ id: 'pg' + Date.now(), ...c.proposal }); // the impact is measured on c.proposal.project; the thread keeps no project copy
  return { tool: c.tool, reply: { ...c.reply, proposal } };
}
