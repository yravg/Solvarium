// WF-T13 app glue of the progress answers (agent/answers.js routes progmissing, progsheets, credit, datadate, oos; the pure turns are
// agent/progressChat.js). agent/answersApp.js answerTurn hands a route key without a handler of its own to progressReply. A proposal goes through
// app.schedule().propose (impact attached) and lands on the reply without its project copy; Accept is state/agentChat.ts agentDecide -> fix kind
// 'progress' -> contextAnswer.js applyProgressFix -> progressChat.js applyOp, one undo step. The request sheets are a download, nothing changes.
//
// Contract: progressReply(app, key, msg, f) -> Promise<reply | null>   f = answersApp.js factsOf(app); null for a key not answered here (progressChat.js PROGRESS_KEYS)
import { dueNotReported, missingText, requestSheets, dataDateAsk, dataDateTurn, oosTurn, creditTurn, actualsTurn, chaseTurn, qtyTurn, asksActuals, asksChase, asksList, asksQty, PROGRESS_KEYS } from './progressChat.ts';
import { sourceLine } from './answers.ts';
import { dateOf } from './contextRead.js';
import { daysBetweenIso, dmy, addDaysIso } from '../analysis/forensics/rev.js';

export interface ProgressChatReply {
  role: 'agent';
  text: string;
  chips: unknown[];
  mode: 'rules';
  proposal?: Record<string, any>;
  matches?: Record<string, any>[];
  refs?: Array<{ kind: string; label: string; to: string[] }>;
}

const reply = (text: string, extra: Partial<ProgressChatReply> = {}): ProgressChatReply => ({ role: 'agent', text, chips: [], mode: 'rules', ...extra });
const screen = (label: string, to: string[]) => ({ kind: 'screen', label, to });
const AS_OF = /\b(?:as of|as at|status date|data date|by)\s*:?\s*(\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}(?:st|nd|rd|th)?\s+[a-z]{3,9}\.?,?\s+\d{4})/i;
function propose(app: Record<string, any>, t: { text: string; proposal?: Record<string, any> }): ProgressChatReply {
  if (!t.proposal) return reply(t.text);
  const { project: _drop, ...proposal } = app.schedule().propose({ id: 'pg' + Date.now(), ...t.proposal });
  return reply(t.text, { proposal, matches: proposal.matches || [] });
}

export async function progressReply(app: Record<string, any>, key: string, msg: string, f: Record<string, any>): Promise<ProgressChatReply | null> {
  if (!PROGRESS_KEYS.has(key)) return null;
  const p = f.p, startDate = f.startDate;
  if (key === 'progmissing') {
    if (asksActuals(msg)) return reply(actualsTurn(p, { startDate, msg }).text);
    if (asksChase(msg)) {
      const users = ((app.state && app.state.agent && app.state.agent.msgs) || []).filter((x: Record<string, any>) => x && x.role === 'user').map((x: Record<string, any>) => x.text);
      return reply((chaseTurn as (p: any, o: any) => any)(p, { startDate, msg, earlier: users.slice(0, -1).join('\n') }).text);
    }
    const m = AS_OF.exec(msg), asIso = m && dateOf(m[1]), day = asIso ? daysBetweenIso(startDate, asIso) : p.dataDate | 0;
    const src = sourceLine('progress status check (analysis/progress/status.js, the logic\'s planned dates from the data date)', f);
    if (day <= 0) return reply((asksList(msg) ? '**List for the update.** ' : '') + `The data date of ${f.rev} is the project start (${dmy(startDate)}), so nothing can be due yet. Ask with a status date ("what is due but not reported as of ${dmy(addDaysIso(startDate, 28))}?") or record progress first.\n\n${src}`);
    const rows = dueNotReported(p, { statusDay: day });
    const text = missingText(rows, { statusIso: addDaysIso(startDate, day), startDate, source: src });
    return reply(asksList(msg) ? text.replace('**', '**List — ') : text, { matches: rows.length ? [{ label: 'Due but not reported', count: rows.length, ids: rows.map((r: { id: string }) => r.id) }] : [], refs: [screen('Projects · Portfolio · progress round', ['projects', 'portfolio'])] });
  }
  if (key === 'progsheets') {
    const sheets = requestSheets(p, { startDate, statusDay: p.dataDate | 0 });
    if (!sheets.length) return reply('Every activity is complete: there is nothing to request progress for.\n\n' + sourceLine('the open schedule', f));
    const { writeXlsx } = await import('../analysis/quality/xlsx.js'), buf = writeXlsx(sheets);
    const name = (app.exportBase ? app.exportBase() : 'schedule') + '-progress-request.xlsx';
    if (app.downloadBlob && typeof Blob !== 'undefined') app.downloadBlob(name, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const n = sheets.reduce((t: number, s: { rows: unknown[] }) => t + s.rows.length - 4, 0);
    return reply([`**Progress request workbook downloaded: ${name}** · ${sheets.length} sheet${sheets.length === 1 ? '' : 's'} (one per discipline, the top-level WBS), ${n} open activit${n === 1 ? 'y' : 'ies'}:`,
      ...sheets.map((s: { name: string; rows: unknown[] }) => `- ${s.name}: ${s.rows.length - 4}`),
      '', 'Each lead fills Actual Start, Actual Finish, % Complete or Remaining (or Installed qty with Total qty) and sends the sheet back. Attach the returned sheets together with "update progress from these": they merge into one update you Accept or Reject.',
      '', sourceLine('the open schedule, status date = data date', f)].join('\n'));
  }
  if (key === 'credit') return asksQty(msg) ? reply(qtyTurn(p, msg).text) : propose(app, creditTurn(p, msg));
  if (key === 'datadate') {
    let a = dataDateAsk(msg, p, startDate);
    if ('error' in a && /\bprogress\s+override\b|\bretained\b/i.test(msg)) {
      const users = ((app.state && app.state.agent && app.state.agent.msgs) || []).filter((x: Record<string, any>) => x && x.role === 'user').map((x: Record<string, any>) => x.text);
      const earlier = users.slice(0, -1).join('\n');
      if (earlier) a = dataDateAsk(msg, p, startDate, earlier);
    }
    if ('error' in a) return reply(`The data date is not moved: ${a.error}.`);
    return propose(app, dataDateTurn(p, { startDate, day: a.day, logic: a.logic }));
  }
  return propose(app, oosTurn(p, { startDate, msg }));
}
