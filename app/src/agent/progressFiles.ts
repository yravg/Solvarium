// WF-T13 progress read from the files of one chat turn (moved out of agent/contextAnswer.js, which calls progressRefsTurn on the open
// schedule): progress returns, daily reports and site photos become ONE progress proposal (Accept / Reject). Pure: no React, no DOM, no
// storage; the proposal itself is built by contextAnswer.js progressTurn (statusUpdate on the open project), handed in as a dependency.
//
// Contract
//   progressRefsTurn(list, ctx, { asksProgress, understood, progressTurn, refRole }) -> turn | null
//     ctx = { project, startDate, solve, msg }; list = the turn's chat references. In order:
//     1. every progress sheet of the turn (one return, or the returns of each discipline lead) merged into one request (UPDATE-12): a row in
//        two sheets with other values keeps the first and names the clash; different status dates are said, the message's "as of" wins;
//        a row without a % but with an installed quantity (of the sheet's total or the activity's planned quantity) or steps done under the
//        project's rule of credit gets its % (analysis/progress/credit.js rowPct, UPDATE-14 / CONTROL-12), the basis named per row;
//        a sheet already applied gives way to a question the rules understand (understood) unless the message asks for progress
//     2. asksProgress: a daily report (document) read line by line (UPDATE-11): a line naming an activity by its name gets its id (withIds),
//        "120 of 300 m3" reads as 40 % (the quantity quoted); then a daily report kept as a workbook with no progress table, the same way
//     3. site photos (refs of kind 'photo') -> agent/progressChat.js photoTurn: dated evidence, no % (UPDATE-18)
//   progressLines(text) -> [{ line, page }]   a report's lines that report progress, dates written dd/mm/yyyy (the form parseProgress reads)
//   withIds(line, project) -> line   the id of the activity the line names in front ('' change when the line has an id or the name is ambiguous)
// Refusals: nothing throws; nothing to read gives null (contextAnswer.js answers the files as context).
import { progressFromGrid } from './progressAttach.ts';
import { sheetKind } from './fileRole.js';
import { dateOf } from './contextRead.js';
import { dmy } from '../analysis/forensics/rev.ts';
import { rowPct, qtyPct } from '../analysis/progress/credit.ts';
import { disciplineOf, photoTurn } from './progressChat.ts';

export interface ProgressLineEntry {
  line: string;
  page: number | null;
}

export interface ProgressRefsCtx {
  project: Record<string, any>;
  startDate: string;
  solve?: unknown;
  msg: string;
  [k: string]: any;
}

export interface ProgressRefsDeps {
  asksProgress?: boolean;
  understood?: boolean;
  progressTurn: (ctx: Record<string, any>) => Record<string, any> | null;
  refRole: (r: Record<string, any>) => string;
}

const rowsOf = (s: Record<string, any> | null | undefined): any[][] => (s && (s.rows || s.grid)) || [];
const cell = (v: unknown): string => (v == null ? '' : String(v));
const DATE_WORDS = /\b(?:as of|as at|status date|data date)\s*:?\s*([0-9]{1,4}[/.-][0-9]{1,2}[/.-][0-9]{1,4}|\d{1,2}(?:st|nd|rd|th)?\s+[a-z]{3,9}\.?,?\s+\d{4}|[a-z]{3,9}\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4})/i;
const msgDate = (msg: string): string => { const m = DATE_WORDS.exec(String(msg || '')); const iso = m && dateOf(m[1]); return iso ? dmy(iso) : ''; };
const requestOf = (sd: string, msg: string, rows: Array<Record<string, any>>): string => [`Record progress${sd ? ' as of ' + sd : ''}${/\bfull\b/i.test(msg) ? ' full' : ''}`, 'id\tpct\tstart\tfinish\tremain', ...rows.map((x) => [x.id, cell(x.pct), cell(x.start), cell(x.finish), cell(x.remain)].join('\t'))].join('\n');

// ------------------------------------------------------------------ progress sheets
const COL_NAME: Record<string, string> = { pct: '% complete', start: 'actual start', finish: 'actual finish', remain: 'remaining', qty: 'installed quantity', qtyTotal: 'total quantity', steps: 'steps done', id: 'activity id' };
function sheetRows(ref: Record<string, any>, sheet: Record<string, any>, ctx: ProgressRefsCtx) {
  const r = progressFromGrid(rowsOf(sheet), ref.name);
  if (!r.ok) return null;
  const notes: string[] = [], pcts = r.rows.filter((x) => x.pct != null).map((x) => x.pct as number), byId = new Map<string, Record<string, any>>(((ctx.project && ctx.project.activities) || []).map((a: any) => [String(a.id).toLowerCase(), a]));
  let rows: Array<Record<string, any>> = r.rows;
  if (pcts.length && pcts.every((p) => p >= 0 && p <= 1) && pcts.some((p) => p > 0 && p < 1)) { rows = rows.map((x) => (x.pct == null ? x : { ...x, pct: Math.round(x.pct * 1000) / 10 })); notes.push('The % column holds fractions (0 to 1): read as percent (0.4 = 40 %).'); }
  rows = rows.map((x) => {
    const a = byId.get(String(x.id).toLowerCase()), c = rowPct(x, ctx.project, a as any, a ? disciplineOf(ctx.project, a) : '');
    if (c) { notes.push(`${x.id}: ${c.pct} % from ${c.basis}.`); return { ...x, pct: c.pct }; }
    if (x.pct == null && (x.qty != null || x.steps) && !['start', 'finish', 'remain'].some((k) => x[k] != null)) notes.push(`${x.id}: ${x.qty != null ? 'no total quantity in the sheet and no planned quantity on the activity' : 'no rule of credit matches the activity ("set rules of credit for <discipline>: step weight, ...")'}, so no % is derived.`);
    return x;
  });
  const map = Object.entries(r.columns || {}).map(([k, h]) => `${h} → ${COL_NAME[k] || k}`).join(', ');
  return { rows, notes, statusDate: r.statusDate, source: `**Progress return: ${ref.name}** · sheet ${sheet.name} · ${rows.length} row${rows.length === 1 ? '' : 's'} reported. Columns: ${map}.` };
}
const rowKey = (x: Record<string, any>): string => [x.pct, x.start, x.finish, x.remain].map(cell).join('|');
function sheetsTurn(parts: Array<{ rows: Array<Record<string, any>>; notes: string[]; statusDate?: string | null; source: string; name: string }>, ctx: ProgressRefsCtx, progressTurn: ProgressRefsDeps['progressTurn']) {
  const notes: string[] = [], rows: Array<Record<string, any>> = [], at = new Map<string, { x: Record<string, any>; from: string }>(), dates = [...new Set(parts.map((p) => p.statusDate).filter((d): d is string => Boolean(d)))];
  for (const p of parts) {
    notes.push(...p.notes.map((x) => (parts.length > 1 ? `${p.name}: ${x}` : x)));
    for (const x of p.rows) {
      const k = String(x.id).toLowerCase(), had = at.get(k);
      if (!had) { at.set(k, { x, from: p.name }); rows.push(x); } else if (rowKey(had.x) !== rowKey(x)) notes.push(`${x.id} is reported in ${had.from} and in ${p.name} with different values: ${had.from} is kept; check the other.`);
    }
  }
  const asked = msgDate(ctx.msg), sd = asked || dates[0] || '';
  if (asked && dates.some((d) => d !== asked)) notes.push(`Status date ${asked} from your message; the sheet${dates.length > 1 ? 's say' : ' says'} ${dates.join(', ')}.`);
  else if (!asked && dates.length > 1) notes.push(`The sheets state different status dates (${dates.join(', ')}): ${dates[0]} is used.`);
  const source = parts.length === 1 ? parts[0].source : `**${parts.length} progress returns merged into one update** (${rows.length} row${rows.length === 1 ? '' : 's'}):\n` + parts.map((p) => '- ' + p.source.replace(/^\*\*Progress return: ([^*]+)\*\*/, '$1')).join('\n');
  return progressTurn({ ...ctx, request: requestOf(sd, ctx.msg, rows), source, notes });
}

// ------------------------------------------------------------------ daily reports
const UNIT = '(?:m3|m2|m|lm|km|t|tons?|tonnes?|kg|nos?|pcs|units?|joints?|ea)';
const PROGRESS_LINE = new RegExp('\\b(start(?:ed|s)?|finish(?:ed|es)?|complete[ds]?|\\d{1,3}(?:\\.\\d+)?\\s*%|remain(?:ing)?|\\d+(?:\\.\\d+)?\\s*(?:of|/)\\s*\\d+(?:\\.\\d+)?\\s*' + UNIT + ')\\b', 'i');
const QTY_LINE = new RegExp('\\b(\\d+(?:\\.\\d+)?)\\s*(?:of|/)\\s*(\\d+(?:\\.\\d+)?)\\s*(' + UNIT + ')\\b', 'i');
const ANY_DATE = /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[/.]\d{1,2}[/.]\d{2,4}\b|\b\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?[a-z]{3,9}\.?,?\s+\d{4}\b|\b[a-z]{3,9}\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}\b/gi;
export function progressLines(text: string): ProgressLineEntry[] {
  const out: ProgressLineEntry[] = []; let page: number | null = null;
  for (const part of String(text || '').split(/(\[page \d+\])/)) {
    const pm = /^\[page (\d+)\]$/.exec(part); if (pm) { page = +pm[1]; continue; }
    for (const l of part.split(/\n+|(?<=[.;])\s+(?=[A-Z0-9])/)) {
      const t = l.trim(); if (!t || !PROGRESS_LINE.test(t)) continue;
      let line = t.replace(ANY_DATE, (m) => { const iso = dateOf(m); return iso ? dmy(iso) : m; });
      if (!/\d\s*%/.test(line)) line = line.replace(QTY_LINE, (m, i, of, u) => { const pc = qtyPct(i, of); return pc == null ? m : `${pc}% (${i} of ${of} ${u})`; }); // UPDATE-14: installed of total
      if (/\d{2}\/\d{2}\/\d{4}|%|remain/i.test(line)) out.push({ line, page });
    }
  }
  return out;
}
const words = (s: unknown): string => ' ' + String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
export function withIds(line: string, project: Record<string, any> | null | undefined): string {
  const acts: Array<Record<string, any>> = (project && project.activities) || [], w = words(line);
  if (acts.some((a) => w.includes(' ' + String(a.id).toLowerCase() + ' '))) return line;
  const hits = acts.filter((a) => a.name && a.name.length > 3 && w.includes(words(a.name))).sort((x, y) => words(y.name).length - words(x.name).length);
  return hits.length && (hits.length === 1 || words(hits[0].name).length > words(hits[1].name).length) ? hits[0].id + ' ' + line : line;
}
function docTurn(ref: Record<string, any>, ctx: ProgressRefsCtx, progressTurn: ProgressRefsDeps['progressTurn']) {
  const lines = progressLines(ref.text);
  if (!lines.length) return null;
  const sd = msgDate(ctx.msg), pages = [...new Set(lines.map((x) => x.page).filter(Boolean))];
  const request = `Record progress${sd ? ' as of ' + sd : ''}:\n` + lines.map((x) => withIds(x.line, ctx.project).replace(/[;,]/g, ' ')).join('\n');
  const source = `**Daily report: ${ref.name}**${pages.length ? ' · page' + (pages.length > 1 ? 's ' : ' ') + pages.join(', ') : ''} · ${lines.length} progress line${lines.length === 1 ? '' : 's'}:\n` + lines.slice(0, 8).map((x) => '> ' + x.line + (x.page ? ` (p. ${x.page})` : '')).join('\n');
  return progressTurn({ ...ctx, request, source });
}

// ------------------------------------------------------------------ the turn
export function progressRefsTurn(list: ReadonlyArray<Record<string, any>>, ctx: ProgressRefsCtx, { asksProgress = false, understood = false, progressTurn, refRole }: ProgressRefsDeps): Record<string, any> | null {
  const parts: Array<{ rows: Array<Record<string, any>>; notes: string[]; statusDate?: string | null; source: string; name: string }> = [];
  for (const r of list) if (refRole(r) === 'progress') for (const s of r.sheets || []) if (sheetKind(rowsOf(s)) === 'progress') { const x = sheetRows(r, s, ctx); if (x) parts.push({ ...x, name: r.name + ((r.sheets || []).length > 1 ? ' · ' + s.name : '') }); }
  if (parts.length) { const t = sheetsTurn(parts, ctx, progressTurn); if (t && (t.proposal || asksProgress || !understood)) return t; }
  if (asksProgress) {
    for (const r of list) if (r.kind === 'document') { const t = docTurn(r, ctx, progressTurn); if (t) return t; }
    for (const r of list) if (r.kind === 'table' && refRole(r) === 'table-context') { const t = docTurn({ name: r.name, text: (r.sheets || []).flatMap((s: any) => rowsOf(s).map((x) => Array.from(x || []).filter(Boolean).join(' '))).join('\n') }, ctx, progressTurn); if (t && t.proposal) return t; }
  }
  const ph = photoTurn(ctx.project, [...list], ctx.msg, ctx.startDate);
  return ph ? { tool: ph.proposal ? 'propose' : 'read', reply: { role: 'agent', text: ph.text, chips: [], matches: ph.proposal ? ph.proposal.matches : [], mode: 'rules' }, ...(ph.proposal ? { proposal: ph.proposal } : {}) } : null;
}
