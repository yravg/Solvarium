// WF-T13 "progress from every source the site sends": the chat turns on progress that are not a file read (agent/contextAnswer.js reads the
// files): what is due but not reported (UPDATE-17), the progress request sheets per discipline (UPDATE-12), rules of credit (CONTROL-12),
// move the data date and reschedule (UPDATE-06), out-of-sequence clean-up (UPDATE-09) and site photos as evidence (UPDATE-18).
// Every change is a proposal of fix kind 'progress' with an `op`: the Accept path (state/agentChat.js agentDecide -> contextAnswer.js
// applyProgressFix -> applyOp here) applies it as one undo step. Nothing here edits the open schedule.
//
// Contract (pure: no React, no DOM, no storage; `solve` is the caller's CPM, defaults to the engine's solveCPM with the calculation options)
//   disciplineOf(project, a) -> string           the activity's top-level WBS (its name when the project names it), else 'Unassigned'
//   dueNotReported(project, { statusDay }) -> [{ id, name, why, planned, discipline }]   statusUpdate 'full' with no rows: work the logic
//       had due by statusDay (planned start before it, or a running activity planned to finish by it) and no actual; ordered by planned day
//   missingText(rows, { statusIso, startDate, source }) -> markdown   grouped by discipline, with ids
//   requestSheets(project, { startDate, statusDay, solve }) -> [{ name, rows }]   one sheet per discipline of its open activities (not complete),
//       blank Actual Start / Actual Finish / % Complete / Remaining / Installed qty / Total qty / Remarks; the header row reads back as a
//       progress return (agent/fileRole.js sheetKind 'progress')
//   dataDateAsk(msg, project, startDate, earlier?) -> { day, iso, logic } | { error }   "to Friday" = the first Friday after the current data date;
//       a written date (03/02/2025, 7 Feb 2025); logic: 'Retained logic' | 'Progress override' | null; `earlier`: a previous sentence's weekday or date
//   dataDateTurn(project, { startDate, day, logic, solve }) -> { text, proposal } | { text }   proposal fix { kind: 'progress', op: 'datadate', day, logic }
//   oosPlan(project) -> { fixes: [{ from, to, type, lag, newType, newLag, why }], check: [{ from, to, type, reason }] }
//       a link the actual dates contradict becomes SS (or keeps its type) with the lag the actual dates show, in working days of the
//       predecessor's calendar; a link whose predecessor has no actual date the successor needs is listed to check, not changed
//   oosTurn(project, { startDate, msg? }) -> { text, proposal? }   proposal fix { kind: 'progress', op: 'oos', fixes }; "fix the first one" names the first link
//   actualsTurn / chaseTurn / qtyTurn (UPDATE-11, -12, -14): actuals on the open schedule, progress not returned, installed ÷ total × 100
//   creditTurn(project, msg) -> { text, proposal? }   "set rules of credit for piping: erect 60, weld 30, test 10"; fix { op: 'credit', key, steps }
//   photoTurn(project, refs, msg, startDate) -> { text, proposal? } | null   photo references (kind 'photo') -> evidence rows per activity
//       (the activity id in the file name, else the one id the message names); fix { op: 'evidence', rows: [{ id, file, date, dateFrom }] }.
//       No % is read from a picture: the reply says so.
//   applyOp(project, fix) -> project   the Accept of an op (an unknown op returns the project unchanged)
//   PROGRESS_ROUTES: [{ key, tool, test(msg) }]   the rows agent/answers.js ANSWER_ROUTES spreads in before 'review' (so "what should have
//       finished but is not reported" is the missing list, not the finish answer); PROGRESS_KEYS: their keys (agent/progressApp.js answers them)
// Refusals: nothing throws; a turn with nothing to propose says why in its text.
import { statusUpdate } from '../analysis/progress/status.ts';
import { outOfSequence } from '../analysis/forensics/oos.ts';
import { cpmWithCalc, calcEngineOptions, setCalcEngineOptions } from '../workspace/logic/calcEngine.js';
import { addDaysIso, daysBetweenIso, dmy } from '../analysis/forensics/rev.ts';
import { dateOf } from './contextRead.js';
import { solveCPM, wdBefore } from '../engine/engine.js';
import { parseCreditRule, withCreditRule, rulesOf, qtyPct } from '../analysis/progress/credit.ts';

export interface ProgressRoute {
  key: string;
  tool: string;
  test: (m: string) => boolean;
}

export interface DueNotReportedRow {
  id: string;
  name: string;
  why: string;
  planned: number;
  discipline: string;
}

export interface OosFix {
  from: string;
  to: string;
  type: string;
  lag: number;
  newType: string;
  newLag: number;
  why: string;
}

export interface OosCheck {
  from: string;
  to: string;
  type: string;
  lag: number;
  reason: string;
}

export type DataDateAskResult =
  | { day: number; iso: string; logic: 'Retained logic' | 'Progress override' | null }
  | { error: string };

// ------------------------------------------------------------------ the chat routes (wording only)
const PROG_MISSING = /\b(?:due|overdue|late|should\s+have\s+(?:started|finished))\b[^?.!]{0,60}\b(?:not\s+(?:been\s+|yet\s+)?(?:reported|statused|progressed|updated)|unreported|no\s+(?:progress|actuals?))\b|\bmissing\s+(?:progress|actuals?)\b|\bwhat\s+should\s+have\s+(?:started|finished)\b|\bnot\s+reported\s+but\s+due\b/i;
const PROG_SHEETS = /\bprogress\s+(?:request|return)\s+(?:sheets?|templates?|forms?|workbooks?)\b|\b(?:request|return)\s+sheets?\b[^?.!]{0,40}\bdisciplines?\b|\bprogress\s+(?:sheets?|requests?)\s+(?:per|by|for\s+each)\s+discipline\b/i;
const CREDIT = /\brules?\s+of\s+credit\b/i;
const DATA_DATE = /\b(?:move|set|roll|advance|change|bring|shift)\b[^?.!]{0,25}\b(?:data|status)\s+date\b|\breschedule\b[^?.!]{0,40}\b(?:retained\s+logic|progress\s+override)\b|\bstatus\s+(?:as\s+of|at)\b[^?.!]{0,40}\b(?:retained\s+logic|progress\s+override)\b/i;
const OOS = /\bout[- ]of[- ]sequence\b|\bOOS\b/;
const NAV = /^\s*(?:where|how\s+(?:do|can|to)|which\s+(?:screen|window|tab|menu)|open)\b/i; // "where is the out-of-sequence window" is the catalogue's
const ACTUALS_Q = /\bactual\s+starts?\b|\bdaily\s+progress\s+reports?\b/i;
const NOT_IN_SCHED = /\bnot\s+in\s+the\s+schedule\s+yet\b/i;
const CHASE_Q = /\bchase\b[^?.!]{0,80}\b(?:discipline|progress|return|e-?mail)|\bnot\s+returned\b|\bdraft\b[^?.!]{0,50}\bchase\b|\bcut-?off\b[^?.!]{0,40}\bthursday\b/i;
const AS_LIST = /\bput\s+them\s+in\s+the\s+update\s+as\s+a\s+list\b/i;
const QTY_Q = /\binstalled\s+quantit|\b\d+\s+of\s+\d+\s+cubic|\bsteel\s+tonnes?\b|\bsame\s+rule\b[^?.!]{0,40}\btonnes?\b/i;
const QTY_NOT = /\bboq\b|\bproductivity\b|\bnorms?\b/i;
const OVERRIDE_INSTEAD = /\bwhat\s+about\s+progress\s+override\b|\bprogress\s+override\s+instead\b/i;
const OOS_FIRST = /\bfix\s+the\s+first\b[^?.!]{0,60}\bprogress\s+override\b/i;
export const asksActuals = (m: string): boolean => (NOT_IN_SCHED.test(m) || ACTUALS_Q.test(m)) && !PROG_MISSING.test(m) && !CHASE_Q.test(m) && !AS_LIST.test(m);
export const asksChase = (m: string): boolean => CHASE_Q.test(m) && !PROG_MISSING.test(m) && !asksActuals(m);
export const asksList = (m: string): boolean => AS_LIST.test(m);
export const asksQty = (m: string): boolean => QTY_Q.test(m) && !CREDIT.test(m) && !QTY_NOT.test(m);
export const PROGRESS_ROUTES: ProgressRoute[] = [
  { key: 'progmissing', tool: 'q', test: (m) => PROG_MISSING.test(m) || asksActuals(m) || asksChase(m) || asksList(m) },
  { key: 'progsheets', tool: 'q', test: (m) => PROG_SHEETS.test(m) },
  { key: 'credit', tool: 'propose', test: (m) => CREDIT.test(m) || asksQty(m) },
  { key: 'datadate', tool: 'propose', test: (m) => DATA_DATE.test(m) || OVERRIDE_INSTEAD.test(m) },
  { key: 'oos', tool: 'propose', test: (m) => (OOS.test(m) || OOS_FIRST.test(m)) && !NAV.test(m) },
];
export const PROGRESS_KEYS: Set<string> = new Set(PROGRESS_ROUTES.map(r => r.key));

const isWork = (a: any): boolean => a.kind !== 'LOE' && a.kind !== 'WBS';
const plural = (n: number, one: string, many: string = one + 's'): string => `${n} ${n === 1 ? one : many}`;
const solver = (solve?: ((p: any) => any) | null) => solve || ((p: any) => cpmWithCalc(p, solveCPM));
const iso = (startDate: string, t: number): string => addDaysIso(startDate, t);
const calOf = (p: any, a: any) => p.calendars[(a && a.cal) || p.defaultCal] || p.calendars[p.defaultCal];
const edit = (activityId: string, activityName: string, field: string, before: string, after: string) => ({ raw: true as const, activityId, activityName, field, before, after });
const progProposal = (summary: string, edits: any[], fix: Record<string, any>, project: any, ids: string[]) => ({
  status: 'pending', kind: 'progress', summary, edits, fix: { kind: 'progress', ...fix }, project,
  matches: ids.length ? [{ label: summary.toLowerCase(), count: ids.length, ids }] : [], chips: [], scenarioName: summary, editCount: edits.length,
});

// ------------------------------------------------------------------ disciplines
export function disciplineOf(project: any, a: any): string {
  const w = String((a && a.wbs) || '').trim();
  if (!w) return 'Unassigned';
  const names = (project && project.wbsNames) || {}, top = names[w] ? w.split('.')[0] : w;
  return names[top] || names[w] || top;
}

// ------------------------------------------------------------------ UPDATE-17 due but not reported
export function dueNotReported(project: any, { statusDay }: { statusDay?: number } = {}): DueNotReportedRow[] {
  const r: any = statusUpdate(project, [], { mode: 'full', statusDay } as any);
  if (!r.ok) return [];
  const byId = new Map<string, any>(project.activities.map((a: any) => [a.id, a]));
  return (r.missing || []).map((m: any) => ({ id: m.id, name: m.name || '', why: m.why, planned: m.why === 'should have started' ? m.plannedStart : m.plannedFinish, discipline: disciplineOf(project, byId.get(m.id)) }))
    .sort((x: DueNotReportedRow, y: DueNotReportedRow) => x.planned - y.planned || String(x.id).localeCompare(String(y.id)));
}
export function missingText(rows: DueNotReportedRow[], { statusIso, startDate, source }: { statusIso: string; startDate: string; source: string }): string {
  if (!rows.length) return `**Nothing is due and unreported** at the status date ${dmy(statusIso)}: every activity the logic had due to start or finish by then carries an actual.\n\n${source}`;
  const by = new Map<string, DueNotReportedRow[]>();
  for (const r of rows) { if (!by.has(r.discipline)) by.set(r.discipline, []); by.get(r.discipline)!.push(r); }
  const when = (r: DueNotReportedRow) => (r.why === 'should have started' ? `planned start ${dmy(iso(startDate, r.planned))}` : `planned finish ${dmy(iso(startDate, Math.max(0, r.planned - 1)))}`);
  return [`**Due but not reported at ${dmy(statusIso)}:** ${plural(rows.length, 'activity', 'activities')} in ${plural(by.size, 'discipline')} (the logic had them due; no actual is recorded).`,
    ...[...by].map(([d, xs]) => `\n**${d}** (${xs.length})\n` + xs.slice(0, 15).map(r => `- ${r.id} ${r.name}: ${r.why} (${when(r)})`).join('\n') + (xs.length > 15 ? `\n- … ${xs.length - 15} more` : '')),
    '', 'Next: say "make progress request sheets per discipline" for the return sheets, or attach the returns with "update progress from these".', '', source].join('\n');
}

// ------------------------------------------------------------------ UPDATE-12 request sheets per discipline
export const REQUEST_HEAD = ['Activity ID', 'Activity Name', 'Planned dates', 'Actual Start', 'Actual Finish', '% Complete', 'Remaining', 'Installed qty', 'Total qty', 'Remarks'];
export function requestSheets(project: any, { startDate, statusDay, solve }: { startDate?: string; statusDay?: number; solve?: ((p: any) => any) | null } = {}): Array<{ name: string; rows: any[][] }> {
  const c = solver(solve)(project), S = c && c.ok ? (c.S || c.ES) : {}, F = c && c.ok ? (c.F || c.EF) : {}, by = new Map<string, any[]>();
  for (const a of project.activities) {
    if (!isWork(a) || a.status === 'Complete') continue;
    const d = disciplineOf(project, a);
    if (!by.has(d)) by.set(d, []);
    by.get(d)!.push(a);
  }
  const sd = statusDay != null && startDate ? dmy(iso(startDate, statusDay)) : '';
  const used = new Set<string>();
  return [...by].map(([d, acts]) => {
    let name = d.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31).trim() || 'Discipline', k = 2;
    while (used.has(name.toLowerCase())) name = name.slice(0, 28) + ' ' + k++;
    used.add(name.toLowerCase());
    acts.sort((x, y) => (S[x.id] ?? 0) - (S[y.id] ?? 0));
    const planned = (a: any) => (S[a.id] == null || !startDate ? '' : `${dmy(iso(startDate, S[a.id]))} → ${dmy(iso(startDate, Math.max(S[a.id], (F[a.id] ?? S[a.id] + 1) - 1)))}`);
    return { name, rows: [[`Progress request · ${d}`], ['Status date', sd], ['Return by filling the blank columns; leave a row blank when nothing changed.'], REQUEST_HEAD,
      ...acts.map(a => [a.id, a.name || '', planned(a), a.actStart != null && startDate ? dmy(iso(startDate, a.actStart)) : '', '', '', '', '', '', ''])] };
  });
}

// ------------------------------------------------------------------ UPDATE-06 move the data date
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DATE_IN = /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[/.]\d{1,2}[/.]\d{2,4}\b|\b\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?[a-z]{3,9}\.?,?\s+\d{4}\b|\b[a-z]{3,9}\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}\b/i;
export function dataDateAsk(msg: any, project: any, startDate: string, earlier = ''): DataDateAskResult {
  const curMsg = String(msg || ''), blob = earlier ? curMsg + '\n' + String(earlier) : curMsg, cur = project.dataDate | 0;
  const logic: 'Retained logic' | 'Progress override' | null = /\bprogress\s+override\b/i.test(curMsg) ? 'Progress override' : /\bretained(?:\s+logic)?\b/i.test(curMsg) ? 'Retained logic' : /\bprogress\s+override\b/i.test(blob) ? 'Progress override' : /\bretained(?:\s+logic)?\b/i.test(blob) ? 'Retained logic' : null;
  const written = DATE_IN.exec(blob), wIso = written && dateOf(written[0]);
  let day: number | null = null;
  if (wIso) day = daysBetweenIso(startDate, wIso);
  else {
    const wd = WEEKDAYS.findIndex(w => new RegExp('\\b' + w + '\\b', 'i').test(blob));
    if (wd < 0) return { error: 'no date: write the new data date (for example "move the data date to 07/02/2025") or a weekday ("to Friday")' };
    const curIso = iso(startDate, cur), now = new Date(curIso + 'T00:00:00Z').getUTCDay();
    day = cur + (((wd - now + 7) % 7) || 7);
  }
  if (day == null || day < 0) return { error: `${dmy(iso(startDate, day ?? 0))} is before the project start ${dmy(startDate)}` };
  return { day, iso: iso(startDate, day), logic };
}
export function dataDateTurn(project: any, { startDate = '', day = 0, logic, solve }: { startDate?: string; day?: number; logic?: string | null; solve?: ((p: any) => any) | null } = {}): { text: string; proposal?: any } {
  const S = solver(solve), cur = project.dataDate | 0, opt = calcEngineOptions(project), to = logic || opt.progress;
  let next = { ...project, dataDate: day };
  if (logic && logic !== opt.progress) next = setCalcEngineOptions(next, { progress: logic });
  const c0 = S(project), c1 = S(next), fin = (c: any) => (c && c.ok ? dmy(iso(startDate, Math.max(0, c.makespan - 1))) : '—');
  const due = dueNotReported(project, { statusDay: day }), oos = outOfSequence(next);
  const lines = [`**Move the data date ${dmy(iso(startDate, cur))} → ${dmy(iso(startDate, day))}** and reschedule (${to}${logic ? '' : ', the option set on this schedule'}).`];
  if (day === cur && to === opt.progress) return { text: lines[0] + '\n\nThe data date is already there and the progress logic is unchanged: nothing to apply.' };
  if (day < cur) lines.push(`- The new data date is **before** the current one: actuals after ${dmy(iso(startDate, day))} would lie past the data date.`);
  lines.push(`- Finish ${fin(c0)} → **${fin(c1)}**${c0 && c0.ok && c1 && c1.ok ? ` (${c1.makespan - c0.makespan >= 0 ? '+' : '−'}${Math.abs(c1.makespan - c0.makespan)} d)` : ''}.`);
  lines.push(due.length ? `- ${plural(due.length, 'activity', 'activities')} would have work left before the new data date with no actual (the engine moves that work to the data date): ${due.slice(0, 8).map(r => `${r.id} (${r.why})`).join(', ')}${due.length > 8 ? ` and ${due.length - 8} more` : ''}. Record their progress first ("what is due but not reported?").`
    : '- No activity has work left before the new data date without an actual.');
  if (oos.length) lines.push(`- ${plural(oos.length, 'out-of-sequence link')}: ${to === 'Retained logic' ? 'retained logic holds the successors\' remaining work until the predecessors finish' : 'progress override lets the started successors run on, ignoring the open links'}. Say "clean up out-of-sequence progress" to fix the links instead.`);
  lines.push('', 'Accept moves the data date' + (logic && logic !== opt.progress ? ` and sets the progress logic to ${logic}` : '') + ' as one step and reschedules (Undo takes it back). Reject leaves the schedule as it is.',
    '', 'Source: CPM of the open schedule with the calculation options (workspace/logic/calcEngine.js), the progress status check (analysis/progress/status.ts) and the out-of-sequence check (analysis/forensics/oos.ts).');
  const edits = [edit('—', 'Data date', 'data date', dmy(iso(startDate, cur)), dmy(iso(startDate, day)))];
  if (logic && logic !== opt.progress) edits.push(edit('—', 'Progress logic', 'progress logic', opt.progress, logic));
  return { text: lines.join('\n'), proposal: progProposal(`Data date ${dmy(iso(startDate, day))}`, edits, { op: 'datadate', day, logic: logic && logic !== opt.progress ? logic : null }, next, due.map(r => r.id)) };
}

// ------------------------------------------------------------------ UPDATE-09 out-of-sequence clean-up
export function oosPlan(project: any): { fixes: OosFix[]; check: OosCheck[] } {
  const by = new Map<string, any>(project.activities.map((a: any) => [a.id, a])), dd = project.dataDate, fixes: OosFix[] = [], check: OosCheck[] = [];
  const seen = (x: any): number | null => (x != null && (dd == null || x <= dd) ? x : null);
  for (const r of outOfSequence(project)) {
    const a = by.get(r.from), b = by.get(r.to), cal = calOf(project, a), wd = (x: number) => wdBefore(cal, x);
    const ps = seen(a.actStart), pf = seen(a.actFinish), ss = seen(b.actStart), sf = seen(b.actFinish);
    const row = { from: r.from, to: r.to, type: r.type, lag: r.lag };
    if (r.type === 'FS' || r.type === 'SS') {
      if (ss != null && pf != null && r.type === 'FS' && ss >= pf) fixes.push({ ...row, newType: 'FS', newLag: wd(ss) - wd(pf), why: `${r.to} started ${wd(ss) - wd(pf)} wd after ${r.from} finished, not ${r.lag}` });
      else if (ss != null && ps != null && ss >= ps) fixes.push({ ...row, newType: 'SS', newLag: wd(ss) - wd(ps), why: `${r.to} started ${wd(ss) - wd(ps)} wd after ${r.from} started${pf == null ? ', before it finished' : ''}` });
      else check.push({ ...row, reason: ps == null ? `${r.from} has no actual start, yet ${r.to} started: check the actual dates` : `${r.to} started before ${r.from} started: check the actual dates` });
    } else {
      if (sf != null && pf != null && r.type === 'FF' && sf >= pf) fixes.push({ ...row, newType: 'FF', newLag: wd(sf) - wd(pf), why: `${r.to} finished ${wd(sf) - wd(pf)} wd after ${r.from} finished, not ${r.lag}` });
      else check.push({ ...row, reason: (r.type === 'FF' ? pf : ps) == null ? `${r.to} finished while ${r.from} has no actual ${r.type === 'FF' ? 'finish' : 'start'}: check the actual dates` : `${r.to} finished too early for the link: check the actual dates` });
    }
  }
  return { fixes, check };
}
const linkTxt = (t: string, l: number): string => `${t}${l ? (l > 0 ? ' +' : ' −') + Math.abs(l) : ''}`;
export function oosTurn(project: any, { startDate = '', msg }: { startDate?: string; msg?: string } = {}): { text: string; proposal?: any } {
  if (OOS_FIRST.test(msg || '')) {
    const { fixes, check } = oosPlan(project), first = fixes[0] || check[0];
    if (!first) return { text: '**No out-of-sequence link for a progress override.** The check is clean, so there is no first one to fix.' };
    const head = `**Progress override for the first out-of-sequence link** ${first.from} → ${first.to} (${linkTxt(first.type, first.lag)}). Progress override lets that started successor run on; retained logic would hold its remaining work. The link stays as it is.`;
    const turn = dataDateTurn(project, { startDate, day: project.dataDate | 0, logic: 'Progress override' });
    return { text: head + '\n\n' + turn.text, ...(turn.proposal ? { proposal: turn.proposal } : {}) };
  }
  const { fixes, check } = oosPlan(project), n = fixes.length + check.length, by = new Map<string, any>(project.activities.map((a: any) => [a.id, a]));
  const src = `Source: out-of-sequence check (analysis/forensics/oos.ts, the F111 window) on the open schedule at the data date ${dmy(iso(startDate, project.dataDate | 0))}.`;
  if (!n) return { text: `**No out-of-sequence progress:** every started or finished activity's links allow its actual dates at the data date.\n\n${src}` };
  const lines = [`**Out-of-sequence progress: ${plural(n, 'link')}.**`];
  if (fixes.length) lines.push(`\n**Proposed link changes** (${fixes.length}), so the logic matches what happened on site:`, ...fixes.map(f => `- ${f.from} → ${f.to}: ${linkTxt(f.type, f.lag)} → **${linkTxt(f.newType, f.newLag)}** (${f.why})`));
  if (check.length) lines.push(`\n**To check, not changed** (${check.length}): the actual dates themselves look wrong`, ...check.map(c => `- ${c.from} → ${c.to} ${linkTxt(c.type, c.lag)}: ${c.reason}`));
  lines.push('', fixes.length ? 'Accept changes these links as one step (Undo takes it back); Reject keeps them. To keep the links and let progress run on instead, say "move the data date to … with progress override".' : 'Nothing to change automatically: correct the actual dates, or reschedule with progress override.', '', src);
  if (!fixes.length) return { text: lines.join('\n') };
  const next = applyOos(project, fixes), edits = fixes.map(f => edit(f.to, (by.get(f.to) || {}).name || '', 'link from ' + f.from, linkTxt(f.type, f.lag), linkTxt(f.newType, f.newLag)));
  return { text: lines.join('\n'), proposal: progProposal(`Fix ${plural(fixes.length, 'out-of-sequence link')}`, edits, { op: 'oos', fixes: fixes.map(({ from, to, type, lag, newType, newLag }) => ({ from, to, type, lag, newType, newLag })) }, next, [...new Set(fixes.flatMap(f => [f.from, f.to]))]) };
}
function applyOos(project: any, fixes: any[]): any {
  const by = new Map<string, any[]>();
  for (const f of fixes || []) { if (!by.has(f.to)) by.set(f.to, []); by.get(f.to)!.push(f); }
  return { ...project, activities: project.activities.map((a: any) => {
    const fs = by.get(a.id);
    if (!fs) return a;
    return { ...a, preds: (a.preds || []).map((l: any) => { const f = fs.find((x: any) => x.from === l.id && x.type === (l.type || 'FS') && x.lag === (l.lag || 0)); return f ? { ...l, type: f.newType, lag: f.newLag } : l; }) };
  }) };
}

export function actualsTurn(project: any, { startDate = '', msg }: { startDate?: string; msg?: string } = {}): { text: string } {
  const idNum = (id: any) => { const n = /(\d+)$/.exec(String(id)); return n ? +n[1] : 0; };
  const acts = ((project && project.activities) || []).filter(isWork).slice().sort((x: any, y: any) => idNum(x.id) - idNum(y.id) || String(x.id).localeCompare(String(y.id)));
  const have = acts.filter((a: any) => a.actStart != null || a.actFinish != null), none = acts.filter((a: any) => a.actStart == null && a.actFinish == null);
  const when = (a: any, k: string) => dmy(iso(startDate, a[k]));
  if (NOT_IN_SCHED.test(msg || '')) {
    const lines = [`**Not in the schedule yet:** ${plural(none.length, 'activity', 'activities')} have no actual start and no actual finish, so a line from a daily report that names one of them is not matched.`];
    lines.push(...none.slice(0, 15).map((a: any) => `- ${a.id} ${a.name || ''}`));
    if (none.length > 15) lines.push(`- … ${none.length - 15} more`);
    if (have.length) lines.push('', `${plural(have.length, 'activity', 'activities')} already ${have.length === 1 ? 'has' : 'have'} an actual start or finish: ${have.map((a: any) => a.id).join(', ')}.`);
    return { text: lines.join('\n') };
  }
  const lines = [`**Actual starts and finishes** on the open schedule: ${plural(have.length, 'activity', 'activities')}.`];
  lines.push(...(have.length ? have.slice(0, 20).map((a: any) => `- ${a.id} ${a.name || ''}: ${a.actStart != null ? 'actual start ' + when(a, 'actStart') : 'no actual start'}${a.actFinish != null ? ', actual finish ' + when(a, 'actFinish') : ', no actual finish'}`) : ['No actual start or actual finish is recorded.']));
  return { text: lines.join('\n') };
}
function cutOffDay(project: any, startDate: string, msg: any): number {
  const wd = WEEKDAYS.find(w => new RegExp('\\b' + w + '\\b', 'i').test(String(msg || ''))), cur = project.dataDate | 0;
  if (!wd) return cur;
  const now = new Date(iso(startDate, cur) + 'T00:00:00Z').getUTCDay();
  if (now === WEEKDAYS.indexOf(wd)) return cur;
  const a = dataDateAsk('move the data date to ' + wd, project, startDate);
  return 'error' in a ? cur : a.day;
}
export function chaseTurn(project: any, { startDate = '', msg = '', earlier = '' }: { startDate?: string; msg?: string; earlier?: string } = {}): { text: string } {
  const email = /\b(?:e-?mail|draft)\b/i.test(msg || '');
  const blob = /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(msg || '') || !earlier ? msg : earlier + '\n' + msg;
  const day = cutOffDay(project, startDate, blob);
  const rows = day > 0 ? dueNotReported(project, { statusDay: day }) : [], by = new Map<string, DueNotReportedRow[]>();
  for (const r of rows) { if (!by.has(r.discipline)) by.set(r.discipline, []); by.get(r.discipline)!.push(r); }
  const cut = dmy(iso(startDate, day)), thu = /\bthursday\b/i.test(blob || '') ? 'Thursday ' : '';
  const when = (r: DueNotReportedRow) => (r.why === 'should have started' ? `planned start ${dmy(iso(startDate, r.planned))}` : `planned finish ${dmy(iso(startDate, Math.max(0, r.planned - 1)))}`);
  const body = rows.length ? [...by].map(([d, xs]) => `**${d}** (${xs.length}) — not returned\n` + xs.slice(0, 15).map(r => `- ${r.id} ${r.name}: ${r.why} (${when(r)})`).join('\n')).join('\n\n') : 'No discipline has progress due and not returned.';
  if (email) {
    const to = by.size ? [...by.keys()].join(', ') : 'discipline leads';
    return { text: [`**Draft chase email**`, '', `To: ${to}`, `Subject: Chase — progress return due ${thu}${cut}`, '', `Please return progress for the activities below. The cut-off is ${thu}${cut}.`, '', body].join('\n') };
  }
  return { text: [`**Chase: who has not returned progress** by ${thu}${cut}. ${rows.length ? `${plural(rows.length, 'activity', 'activities')} in ${plural(by.size, 'discipline')} due, not returned.` : 'Every discipline has returned the progress that is due.'}`, '', body].join('\n') };
}
export function qtyTurn(project: any, msg: any): { text: string } {
  const m = String(msg || '');
  if (/\btonnes?\b/i.test(m) && !/\d+\s+of\s+\d+/.test(m)) {
    const steel = ((project && project.activities) || []).filter((a: any) => /\bsteel\b/i.test(a.name || ''));
    const named = steel.length ? steel.map((a: any) => `${a.id} ${a.name}`).join(', ') : 'no activity is named steel';
    const note = steel.length && steel.every((a: any) => !(Number.isFinite(+a.qty) && +a.qty > 0)) ? `${named}: no tonne quantity is stored, so no percent is set.` : named + '.';
    return { text: `**Same quantity rule for steel tonnes:** percent complete = installed tonnes ÷ total tonnes × 100 (installed quantity ÷ total quantity). ${note}` };
  }
  const q = /(\d+(?:\.\d+)?)\s+of\s+(\d+(?:\.\d+)?)/.exec(m);
  if (!q) return { text: '**Quantity to percent:** name the installed quantity and the total, for example 300 of 500 cubic metres.' };
  const pct = qtyPct(+q[1], +q[2]), pours = ((project && project.activities) || []).filter((a: any) => /\bpour\b/i.test(a.name || ''));
  const who = pours.length ? 'Pour activities: ' + pours.map((a: any) => `${a.id} ${a.name}`).join(', ') + '.' : 'No activity named pour is on the open schedule.';
  return { text: `**${pct}% complete** from the installed quantity: ${q[1]} of ${q[2]} = ${pct} percent (installed quantity ÷ total × 100). ${who}` };
}

// ------------------------------------------------------------------ CONTROL-12 rules of credit
export function creditTurn(project: any, msg: any): { text: string; proposal?: any } {
  const body = String(msg || '').replace(/^.*?\brules?\s+of\s+credit\b\s*(?:for\s+)?/i, '');
  const r = parseCreditRule(body), have = rulesOf(project);
  const set = Object.entries(have).map(([k, s]: [string, any]) => `- ${k}: ${s.map((x: any) => x.name + ' ' + x.w).join(' / ')}`);
  if (!r.ok) return { text: `No rule of credit set: ${r.reason}.${set.length ? '\n\nRules set on this project:\n' + set.join('\n') : ''}` };
  const was = have[r.key], txt = (s: any[]) => s.map(x => x.name + ' ' + x.w).join(' / ');
  const lines = [`**Rule of credit "${r.key}":** ${txt(r.steps)} (weights add up to 100).`,
    `- It applies to the activities whose discipline (top-level WBS), WBS, name or codes contain the word "${r.key}".`,
    '- A progress return with a "Steps done" column (for example "erect, weld 50%") then gives the % complete: the sum of each step\'s weight times the share done.',
    '', 'Accept saves the rule on the project as one step (Undo takes it back). It is saved with the next version.'];
  return { text: lines.join('\n'), proposal: progProposal(`Rule of credit ${r.key}`, [edit('—', 'Rule of credit ' + r.key, 'steps / weights', was ? txt(was) : '—', txt(r.steps))], { op: 'credit', key: r.key, steps: r.steps }, withCreditRule(project, r.key, r.steps), []) };
}

// ------------------------------------------------------------------ UPDATE-18 site photos as evidence
const evidenceOf = (project: any): any[] => (project && project.ext && project.ext.evidence) || [];
export function photoTurn(project: any, refs: any[], msg: any, startDate: string): { text: string; proposal?: any } | null {
  const photos = (refs || []).filter(r => r && r.kind === 'photo');
  if (!photos.length) return null;
  const ids = new Map<string, any>(project.activities.map((a: any) => [String(a.id).toLowerCase(), a]));
  const idIn = (s: string) => { const hits = String(s || '').split(/[^A-Za-z0-9._-]+|[_\s]+/).map(w => ids.get(w.toLowerCase())).filter(Boolean); return [...new Set(hits)]; };
  const named = idIn(String(msg || '').replace(/#/g, ' ')), rows: any[] = [], loose: any[] = [];
  for (const ph of photos) {
    const inName = idIn(ph.name.replace(/\.[^.]+$/, '')), a = inName.length === 1 ? inName[0] : !inName.length && named.length === 1 ? named[0] : null;
    if (!a) { loose.push(ph); continue; }
    rows.push({ id: a.id, name: a.name || '', file: ph.name, date: ph.date || null, dateFrom: ph.dateFrom || null });
  }
  const when = (r: any) => (r.date ? `${dmy(r.date)} (${r.dateFrom === 'exif' ? 'EXIF date taken' : 'file date'})` : 'no date readable');
  const lines = [`**Site photos: ${plural(photos.length, 'file')}.** Skedy does not look at the pictures, so no % complete is read from them: they are kept as dated evidence beside the activity, and the % comes from the progress return or the daily report.`];
  if (rows.length) lines.push('', ...rows.map(r => `- ${r.id} ${r.name}: ${r.file}, ${when(r)}`));
  if (loose.length) lines.push('', `Not matched to an activity (${loose.length}): ${loose.map(p => p.name).join(', ')}. Put the activity id in the file name (A12_pour.jpg) or name one activity in the message ("evidence for #A12").`);
  const dd = project.dataDate | 0, late = rows.filter(r => r.date && startDate && daysBetweenIso(startDate, r.date) > dd);
  if (late.length) lines.push('', `Dated after the data date ${dmy(iso(startDate, dd))}: ${late.map(r => r.file).join(', ')}.`);
  if (!rows.length) return { text: lines.join('\n') + '\n\nNothing to attach.' };
  lines.push('', 'Accept attaches them to the activities as evidence (saved on the project, one undo step). Nothing else in the schedule changes.');
  const next = { ...project, ext: { ...(project.ext || {}), evidence: [...evidenceOf(project).filter(e => !rows.some(r => r.id === e.id && r.file === e.file)), ...rows.map(({ id, file, date, dateFrom }) => ({ id, file, date, dateFrom }))] } };
  return { text: lines.join('\n'), proposal: progProposal(`Attach ${plural(rows.length, 'photo')} as evidence`, rows.map(r => edit(r.id, r.name, 'photo evidence', '—', `${r.file} · ${r.date ? dmy(r.date) : 'undated'}`)), { op: 'evidence', rows: rows.map(({ id, file, date, dateFrom }) => ({ id, file, date, dateFrom })) }, next, [...new Set(rows.map(r => r.id))]) };
}

// ------------------------------------------------------------------ the Accept of an op
export function applyOp(project: any, fix: any): any {
  const f = fix || {};
  if (f.op === 'datadate' && Number.isInteger(f.day) && f.day >= 0) { const p = { ...project, dataDate: f.day }; return f.logic ? setCalcEngineOptions(p, { progress: f.logic }) : p; }
  if (f.op === 'oos') return applyOos(project, f.fixes);
  if (f.op === 'credit' && f.key && Array.isArray(f.steps)) return withCreditRule(project, f.key, f.steps);
  if (f.op === 'evidence' && Array.isArray(f.rows)) return { ...project, ext: { ...(project.ext || {}), evidence: [...evidenceOf(project).filter(e => !f.rows.some((r: any) => r.id === e.id && r.file === e.file)), ...f.rows] } };
  return project;
}
