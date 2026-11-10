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
//   refRole(ref) -> 'document' | 'progress' | 'schedule' | 'table-context'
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
//     (app.project, app.state.startDate, app.schedule().cpm, understood = agent.js matchQuery / resolveEditIntent); a proposal goes through
//     app.schedule().propose (impact attached) and lands on reply.proposal without its `project`
//   applyProgressFix(project, fix) -> project   statusUpdate of the fix's rows on the project as it is at Accept (the Accept path's `edited`)
//   Every number in a reply is read from the file or computed by statusUpdate / the caller's CPM, and says which.
import { progressFromGrid } from './progressAttach.js';
import { parseProgress, progressAnswer } from './analysisLive.js';
import { statusUpdate } from '../analysis/progress/status.js';
import { addDaysIso, dmy } from '../analysis/forensics/rev.js';
import { sheetKind, refusal } from './fileRole.js';
import { dateOf } from './contextRead.js';
import { matchQuery, resolveEditIntent } from './agent.js';
import { routeAnswer } from './answers.js';
import { namedActs, delayCandidates, logProposal, eotAnswer } from './delayEvents.js';
import { bestEffort } from '../util/safe.js';
import { claimRoute } from './claims.js';

const md = (parts) => (parts || []).map(x => (typeof x === 'string' ? x : '**' + x.b + '**')).join('');
const rowsOf = (s) => (s && (s.rows || s.grid)) || [];
const ddmmyyyy = (iso) => dmy(iso);
const DATE_WORDS = /\b(?:as of|as at|status date|data date)\s*:?\s*([0-9]{1,4}[/.-][0-9]{1,2}[/.-][0-9]{1,4}|\d{1,2}(?:st|nd|rd|th)?\s+[a-z]{3,9}\.?,?\s+\d{4}|[a-z]{3,9}\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4})/i;

export function refRole(ref) {
  if (!ref) return 'table-context';
  if (ref.kind === 'document') return 'document';
  const kinds = (ref.sheets || []).map(s => sheetKind(rowsOf(s)));
  if (kinds.includes('task-table') || kinds.includes('activity-list')) return 'schedule';
  if (ref.kind === 'progress' || kinds.includes('progress')) return 'progress';
  return 'table-context';
}

// ------------------------------------------------------------------ progress
const FIELD = { actStart: 'actual start', actFinish: 'actual finish', pct: '% complete', remain: 'remaining (wd)', status: 'status', progDate: 'progress date' };
const valOf = (startDate) => (f, v) => (v == null ? '—' : f === 'actStart' || f === 'progDate' ? ddmmyyyy(addDaysIso(startDate, v)) : f === 'actFinish' ? ddmmyyyy(addDaysIso(startDate, v - 1)) : String(v));

/** progress from a request (the text parseProgress reads) -> the reply and the proposal, or the reply alone when nothing can be applied */
function progressTurn({ project, startDate, solve, request, source, notes = [] }) {
  const env = { project, meta: { startDate, rev: 'open schedule' }, schedule: { cpm: solve } };
  const a = progressAnswer(request, env);
  const parts = (a.text || []).filter(x => !(typeof x === 'string' && /^\n\nPreview only/.test(x)));
  const head = source + (notes.length ? '\n' + notes.map(n => '- ' + n).join('\n') : '') + '\n\n';
  if (a.state === 'unavailable' || !a.ids) return { tool: 'read', reply: { role: 'agent', text: head + md(parts) + '\n\nNothing is changed in the schedule.', chips: [], matches: [], mode: 'rules' } };
  const mode = /\bfull\b/i.test(request) ? 'full' : /\bauto\b/i.test(request) ? 'auto' : 'partial';
  const pr = parseProgress(request, project, startDate), u = statusUpdate(project, pr.rows, { mode, statusDay: pr.statusDay });
  const text = head + md(parts) + (a.meta ? '\n\n' + a.meta : '');
  if (!u.ok || !u.changes.length) return { tool: 'read', reply: { role: 'agent', text: text + '\n\nNothing to apply: the schedule already holds this update.', chips: [], matches: a.ids, mode: 'rules' } };
  const byId = new Map(project.activities.map(x => [x.id, x])), val = valOf(startDate);
  const edits = u.changes.map(c => ({ raw: true, activityId: c.id, activityName: (byId.get(c.id) || {}).name || '', field: FIELD[c.field] || c.field, before: val(c.field, c.from), after: val(c.field, c.to) }));
  // the reported % is kept in the change list (statusUpdate stores it as the remaining duration): one display row per activity that reported one
  const refused = new Set(u.refused.map(x => x.row)), changed = new Set(u.changes.map(c => c.id));
  for (const r of pr.rows) if (r.pct != null && !refused.has(r) && changed.has(r.id)) { const at = edits.findIndex(e => e.activityId === r.id); edits.splice(at, 0, { raw: true, activityId: r.id, activityName: (byId.get(r.id) || {}).name || '', field: '% complete (reported)', before: '—', after: String(r.pct) }); }
  const ids = [...new Set(u.changes.map(c => c.id))], matches = [{ label: 'progress update', count: ids.length, ids }];
  const summary = 'Progress as of ' + ddmmyyyy(addDaysIso(startDate, pr.statusDay));
  return {
    tool: 'propose',
    reply: { role: 'agent', text: text + '\n\nAccept applies the update as one step (Undo takes it back as a unit). Reject leaves the schedule as it is.', chips: [], matches, mode: 'rules' },
    proposal: { status: 'pending', kind: 'progress', summary, edits, fix: { kind: 'progress', rows: pr.rows, mode, statusDay: pr.statusDay }, project: u.project, matches, chips: [], scenarioName: summary, editCount: edits.length },
  };
}

const msgDate = (msg) => { const m = DATE_WORDS.exec(String(msg || '')); const iso = m && dateOf(m[1]); return iso ? ddmmyyyy(iso) : ''; };
const cell = (v) => (v == null ? '' : String(v));

function sheetProgress(ref, sheet, ctx) {
  const r = progressFromGrid(rowsOf(sheet), ref.name);
  if (!r.ok) return null;
  const notes = [], pcts = r.rows.filter(x => x.pct != null).map(x => x.pct);
  let rows = r.rows;
  if (pcts.length && pcts.every(p => p >= 0 && p <= 1) && pcts.some(p => p > 0 && p < 1)) { rows = rows.map(x => (x.pct == null ? x : { ...x, pct: Math.round(x.pct * 1000) / 10 })); notes.push('The % column holds fractions (0 to 1): read as percent (0.4 = 40 %).'); }
  const asked = msgDate(ctx.msg), sd = asked || r.statusDate;
  if (asked && r.statusDate && asked !== r.statusDate) notes.push(`Status date ${asked} from your message; the sheet says ${r.statusDate}.`);
  const map = Object.entries(r.columns || {}).map(([k, h]) => `${h} → ${k === 'pct' ? '% complete' : k === 'start' ? 'actual start' : k === 'finish' ? 'actual finish' : k === 'remain' ? 'remaining' : 'activity id'}`).join(', ');
  const request = [`Record progress${sd ? ' as of ' + sd : ''}${/\bfull\b/i.test(ctx.msg) ? ' full' : ''}`, 'id\tpct\tstart\tfinish\tremain', ...rows.map(x => [x.id, cell(x.pct), cell(x.start), cell(x.finish), cell(x.remain)].join('\t'))].join('\n');
  const source = `**Progress return: ${ref.name}** · sheet ${sheet.name} · ${rows.length} row${rows.length === 1 ? '' : 's'} reported. Columns: ${map}.`;
  return progressTurn({ ...ctx, request, source, notes });
}

const PROGRESS_ASK = /\b(progress|actuals?|statused?|status update|update the schedule|record)\b/i;
const PROGRESS_LINE = /\b(start(?:ed|s)?|finish(?:ed|es)?|complete[ds]?|\d{1,3}(?:\.\d+)?\s*%|remain(?:ing)?)\b/i;
const ANY_DATE = /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[/.]\d{1,2}[/.]\d{2,4}\b|\b\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?[a-z]{3,9}\.?,?\s+\d{4}\b|\b[a-z]{3,9}\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}\b/gi;
/** a daily report's lines that report progress, dates written dd/mm/yyyy (the form parseProgress reads) -> [{ line, page }] */
export function progressLines(text) {
  const out = []; let page = null;
  for (const part of String(text || '').split(/(\[page \d+\])/)) {
    const pm = /^\[page (\d+)\]$/.exec(part); if (pm) { page = +pm[1]; continue; }
    for (const l of part.split(/\n+|(?<=[.;])\s+(?=[A-Z0-9])/)) {
      const t = l.trim(); if (!t || !PROGRESS_LINE.test(t)) continue;
      const line = t.replace(ANY_DATE, (m) => { const iso = dateOf(m); return iso ? ddmmyyyy(iso) : m; });
      if (/\d{2}\/\d{2}\/\d{4}|%|remain/i.test(line)) out.push({ line, page });
    }
  }
  return out;
}
function docProgress(ref, ctx) {
  const lines = progressLines(ref.text);
  if (!lines.length) return null;
  const sd = msgDate(ctx.msg);
  const request = `Record progress${sd ? ' as of ' + sd : ''}:\n` + lines.map(x => x.line.replace(/[;,]/g, ' ')).join('\n');
  const pages = [...new Set(lines.map(x => x.page).filter(Boolean))];
  const source = `**Daily report: ${ref.name}**${pages.length ? ' · page' + (pages.length > 1 ? 's ' : ' ') + pages.join(', ') : ''} · ${lines.length} progress line${lines.length === 1 ? '' : 's'}:\n` + lines.slice(0, 8).map(x => '> ' + x.line + (x.page ? ` (p. ${x.page})` : '')).join('\n');
  return progressTurn({ ...ctx, request, source });
}

export function applyProgressFix(project, fix) {
  const r = statusUpdate(project, (fix && fix.rows) || [], { mode: (fix && fix.mode) || 'partial', statusDay: fix && fix.statusDay });
  return r.ok ? r.project : project;
}

// ------------------------------------------------------------------ the open schedule's view of an activity
function actLine(a, ctx) {
  let c = ctx.cpm;
  if (c === undefined) { try { c = ctx.cpm = ctx.solve ? ctx.solve(ctx.project) : null; } catch { c = ctx.cpm = null; } } // no CPM (a broken project): the line keeps the file's facts and the duration
  const S = c && c.ok && (c.S || c.ES), F = c && c.ok && (c.F || c.EF); // the scheduled start / exclusive finish on the day grid (the Gantt's dates)
  const when = S && F && S[a.id] != null ? ` · ${ddmmyyyy(addDaysIso(ctx.startDate, S[a.id]))} → ${ddmmyyyy(addDaysIso(ctx.startDate, Math.max(S[a.id], F[a.id] - 1)))}` : '';
  const cr = c && c.ok ? c.critical : null, isCrit = cr instanceof Set ? cr.has(a.id) : Array.isArray(cr) ? cr.includes(a.id) : null;
  const crit = isCrit == null ? '' : isCrit ? ' · critical' : ' · not critical';
  return `${a.id} ${a.name || ''} · ${a.dur} ${ctx.project.defaultCal === 'wd5' ? 'wd' : 'd'}${when}${crit}${a.status ? ' · ' + a.status : ''}`;
}
// ------------------------------------------------------------------ a document read as context
function docAnswer(ref, ctx) {
  const f = ref.facts || {}, ext = (/\.([^.]+)$/.exec(ref.name) || [, ''])[1].toLowerCase();
  const what = ext === 'pdf' ? `PDF${ref.pages ? ', ' + ref.pages + ' page' + (ref.pages === 1 ? '' : 's') : ''}` : ext === 'docx' ? 'Word document' : ext === 'eml' ? 'e-mail' : 'text';
  const pg = (p) => (p ? ` (p. ${p})` : '');
  const out = [`**${ref.name}** · ${what}${ref.truncated ? ' · read in part (the text is cut at the reading budget)' : ''}`];
  if (f.subject) out.push('Subject: ' + f.subject);
  out.push(f.dated ? `Dated **${ddmmyyyy(f.dated.iso)}** (written "${f.dated.text}").` : 'No letter date found in the text: time limits below are not counted to a date.');
  if ((f.periods || []).length) out.push('\n**Time limits**\n' + f.periods.map(p => `- "${p.text}"${pg(p.page)}${p.due ? ` → due **${ddmmyyyy(p.due.iso)}**: ${p.due.rule.replace(/\d{4}-\d{2}-\d{2}/g, (x) => ddmmyyyy(x))}.` : ''}\n  > ${p.quote}`).join('\n'));
  if ((f.obligations || []).length) out.push('\n**What it asks**\n' + f.obligations.slice(0, 6).map(o => `> ${o.quote}${pg(o.page)}`).join('\n'));
  if ((f.events || []).length) out.push('\n**Events it describes**\n' + f.events.slice(0, 6).map(o => `> ${o.quote}${pg(o.page)}`).join('\n'));
  if ((f.clauses || []).length) out.push('\nClauses cited: ' + f.clauses.join(', ') + '.');
  const acts = namedActs(ref.text, ctx.project);
  out.push(acts.length ? '\n**Activities of the open schedule it names**\n' + acts.map(a => '- ' + actLine(a, ctx)).join('\n') : '\nIt names no activity id or full activity name of the open schedule.');
  const other = (f.dates || []).filter(d => !f.dated || d.iso !== f.dated.iso).map(d => ddmmyyyy(d.iso)).filter((d, i, all) => all.indexOf(d) === i);
  if (other.length) out.push('Other dates in the text: ' + other.slice(0, 10).join(', ') + (other.length > 10 ? ` and ${other.length - 10} more` : '') + '.');
  return out.join('\n');
}

// ------------------------------------------------------------------ a workbook read as context
const ID_HEAD = /(^|\s)(id|activity|activity id|task id|code|ref|activity code)(\s|$)/i;
function tableAnswer(ref, ctx) {
  const sheets = ref.sheets || [], ids = new Map(((ctx.project && ctx.project.activities) || []).map(a => [String(a.id).toLowerCase(), a]));
  const out = [`**${ref.name}** · ${sheets.length} sheet${sheets.length === 1 ? '' : 's'}: ${sheets.map(s => `${s.name} (${rowsOf(s).length} rows)`).join(', ')}`];
  const found = new Map(), missing = new Map();
  for (const s of sheets) {
    const rows = rowsOf(s).map(r => Array.from(r || [], c => (c == null ? '' : String(c)))), head = rows.findIndex(r => r.filter(Boolean).length >= 3);
    const pair = (r) => r.filter(Boolean).length === 2 && r.length <= 3;
    out.push(`\n**${s.name}**` + (head >= 0 ? ' · columns: ' + rows[head].filter(Boolean).join(' | ') : ''));
    const body = rows.filter((r, i) => i !== head).slice(0, 8);
    out.push(body.map(r => '- ' + (pair(r) ? r.filter(Boolean).join(': ') : r.filter(Boolean).join(' | ')).slice(0, 200)).join('\n') + (rows.length - (head >= 0 ? 1 : 0) > 8 ? `\n- … ${rows.length - (head >= 0 ? 1 : 0) - 8} more rows` : ''));
    const idCol = head >= 0 ? rows[head].findIndex(h => ID_HEAD.test(h.trim())) : -1;
    rows.forEach((r, i) => {
      if (i <= head) return;
      r.forEach((c, j) => {
        const k = c.trim().toLowerCase(); if (!k) return;
        if (ids.has(k)) { if (!found.has(k)) found.set(k, { a: ids.get(k), row: r.filter(Boolean).join(' | '), sheet: s.name }); }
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
function aboutRefs(list, msg) {
  const m = String(msg || '').toLowerCase(), named = list.filter(r => m.includes(String(r.name).toLowerCase().replace(/\.[^.]+$/, '')));
  if (named.length) return named;
  const d = DOC_WORD.test(msg), t = TAB_WORD.test(msg), kind = d !== t ? list.filter(r => (refRole(r) === 'document') === d) : [];
  return kind.length ? kind : list;
}

export function contextTurn({ project, startDate, msg = '', refs = [], solve = null, live = false, understood = false, routed = false, events = [], now = 0 } = {}) {
  const list = (refs || []).filter(r => r && r.name);
  if (!list.length || (routed && !PROGRESS_ASK.test(msg))) return null; // routed: an answer route of agent/answers.js answers it, the files stay attached
  const hasPlan = !!(project && Array.isArray(project.activities) && project.activities.length && startDate);
  const ctx = { project, startDate, solve, msg }, asksProgress = PROGRESS_ASK.test(msg);
  if (hasPlan) {
    for (const r of list) if (refRole(r) === 'progress') for (const s of r.sheets || []) {
      if (sheetKind(rowsOf(s)) !== 'progress') continue;
      const t = sheetProgress(r, s, ctx);
      if (t && (t.proposal || asksProgress || !understood)) return t; // a return already applied gives way to a question the rules understand
    }
    if (asksProgress) for (const r of list) if (r.kind === 'document') { const t = docProgress(r, ctx); if (t) return t; }
  }
  if (understood) return null; // the rules understood the question (a query or an edit of the open schedule): they answer it, the files stay attached
  if (live) return null; // a ready model reads the files with the question (agent/docsBlock.js + the table references)
  const parts = aboutRefs(list, msg).map(r => {
    const role = refRole(r);
    if (role === 'document') return docAnswer(r, ctx);
    if (role === 'schedule') return refusal(r.name, { sheets: r.sheets }) || `**${r.name}** holds a task table: import it (drop it alone) to open it as a schedule.`;
    if (role === 'progress' && !hasPlan) return `**${r.name}** is a progress return. Open the schedule it updates first, then attach it again: Skedy previews the update and Accept applies it.`;
    return tableAnswer(r, ctx);
  });
  const docs = aboutRefs(list, msg).filter(r => refRole(r) === 'document');
  // WF-T10: the delay events the paperwork states -> one proposal "Add N delay events to the log" (Accept: answersApp.js actionDecide 'log_events')
  const cands = hasPlan ? docs.flatMap(r => delayCandidates(r, project)) : [], proposal = cands.length ? logProposal(cands, events, project, startDate, now) : null;
  const unsure = proposal ? cands.filter(c => c.uncertain.length).map(c => `- ${c.title}: ${c.uncertain.join('; ')}.`) : [];
  const tail = proposal ? `\n\n**${proposal.summary}** (below): Accept adds ${proposal.editCount === 1 ? 'it' : 'them'} to the delay event log (Forensics · TIA) as one step; Undo takes ${proposal.editCount === 1 ? 'it' : 'them'} back. Fields marked (?) are not stated as such in the paperwork:${unsure.length ? '\n' + unsure.join('\n') : ' none.'}\nAsk "what EoT do we get?" with the file attached to run the fragnet on the event.`
    : cands.length ? '\n\nThe delay events it states are already in the delay event log (Forensics · TIA). Ask "what EoT do we get?" to run the fragnet on them.' : '';
  return { tool: proposal ? 'propose' : 'read', ...(proposal ? { proposal } : {}), reply: { role: 'agent', text: parts.join('\n\n---\n\n') + tail + '\n\nRead by the rules from the files only; nothing is changed in the schedule.', chips: [], matches: [], mode: 'rules' } };
}

// the delay event log of the open project (the TIA event library the Drafts EoT letter reads): [] when it cannot be read
const logOf = (app) => import('../analysis/forensics/stores.js').then(m => m.tiaStoreFor(app.analysisCtx(app.renderVals())).events() || []).catch((e) => { bestEffort('chat: the delay event log is not readable, every event counts as new')(e); return []; });
export async function contextChatTurn(app, { msg = '', refs = [], live = false, events = null } = {}) {
  const p = app.project, startDate = app.state.startDate;
  // WF-T03 / T06: a plain question an answer route takes (agent/answers.js: first review, what changed, a draft) is the route's, even over a
  // progress return not applied yet; one that names the attached files ("review this letter", "use this reconciliation: why did the finish move?") stays with them
  const aboutFile = /\b(?:files?|letters?|documents?|attach\w*|sheets?|workbooks?|e-?mails?|pdf|minutes|reports?|reconciliation|context)\b/i.test(msg), route = routeAnswer(msg);
  const plan = !!(p && p.activities), routed = plan && !!route && (route === 'draft' || !aboutFile);
  const docs = plan && p.activities.length && startDate ? (refs || []).filter(r => r && r.name && r.kind === 'document') : [], log = docs.length ? (events || await logOf(app)) : [];
  // WF-T10: "what EoT do we get?" with the paperwork attached runs the fragnet on the event it states (deterministic, with or without a model)
  if (route === 'tia' && docs.length) {
    const cands = docs.flatMap(r => delayCandidates(r, p));
    if (cands.length) {
      const { factsOf } = await import('./answersApp.js'), f = factsOf(app), { sourceLine } = await import('./answers.js');
      const env = { schedule: app.schedule(), project: p, meta: { rev: f.rev, name: f.name, startDate, dataDate: f.dataDate } };
      const a = await eotAnswer(cands, { msg, events: log, env, facts: Object.fromEntries(docs.map(r => [r.name, r.facts || {}])), srcLine: sourceLine('TIA fragnet engine (analysis/forensics/tia.js)', f), now: Date.now() });
      return { tool: 'analysis', reply: { role: 'agent', text: a.text, chips: [], mode: 'rules', matches: a.ids.length ? [{ label: 'Fragnet and float used', count: a.ids.length, ids: a.ids }] : [], ...(a.visual ? { visual: a.visual } : {}), ...(a.proposal ? { proposal: a.proposal } : {}),
        refs: [{ kind: 'screen', label: 'Forensics · TIA', to: ['forensics', 'tia'] }, { kind: 'source', label: `Forensics · TIA · ${f.rev} · DD ${f.dataDate}` }] } };
    }
  }
  // WF-T11: a notice / key-date / claim question with the contract or letters attached reads them (agent/claimsApp.js), with or without a model
  const ck = claimRoute(msg); // agent/claims.js CLAIM_ROUTES: ahead of every answer route but the draft (as agent/answers.js orders them)
  if (ck && route !== 'draft' && docs.length) { const r = await import('./claimsApp.js').then(m => m.claimsReply(app, ck, msg, { refs: docs })); if (r) return { tool: 'q', reply: r }; }
  const understood = plan && !!(matchQuery(p, msg, {}) || resolveEditIntent(p, msg, null, null, { startDate }).kind !== 'unknown');
  const S = app.schedule(), c = contextTurn({ project: p, startDate, msg, refs, solve: (x) => S.cpm(x), live, understood, routed, events: log, now: Date.now() });
  if (!c) return null;
  if (!c.proposal) return { tool: c.tool, reply: c.reply };
  if (c.proposal.action) return { tool: c.tool, reply: { ...c.reply, proposal: c.proposal } }; // the delay event log: nothing in the schedule changes
  const { project: _drop, ...proposal } = S.propose({ id: 'pg' + Date.now(), ...c.proposal }); // the impact is measured on c.proposal.project; the thread keeps no project copy
  return { tool: c.tool, reply: { ...c.reply, proposal } };
}
