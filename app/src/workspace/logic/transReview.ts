// A-03 F50 "Review translations": the human review of the machine-drafted ws.* strings of the ten draft locales. Pure: no React, no DOM, no storage.
// A decision per key is { s: 'accepted' | 'edited' | 'flagged', text? (edited), was? (the machine text an edit replaced), note? (flagged) }; no decision = Draft.
// Decisions never change the running UI: they are kept per user (F50 pref) and exported as JSON for a developer to merge into the locale file, because the
// locale tables and the REVIEWED list (i18n/index.js) are shipped source, not stored data.
// ASSUMED: the review scope is the ws.* keys of the locale table (the keys the draft tables add for the feature windows); decisions persist as a per-locale JSON in
//   the F50 per-user pref; the viewer role reads, planner and admin review; a text over 130 % of the English length (from 12 characters) warns but may be accepted.
import { LOCALES, REVIEWED } from '../../i18n/index.ts';

export type ReviewState = 'draft' | 'accepted' | 'edited' | 'flagged';
export type ReviewOp = 'accept' | 'edit' | 'flag' | 'undo';
export type ReviewView = 'open' | 'all' | 'edited';

export interface ReviewDecision {
  s: 'accepted' | 'edited' | 'flagged';
  text?: string;
  was?: string;
  note?: string;
}

export interface TextCheck {
  ok: boolean;
  missing: string[];
  extra: string[];
  empty: boolean;
  long: boolean;
}

export interface ReviewRow {
  key: string;
  group: string;
  src: string;
  machine: string;
  text: string;
  state: ReviewState;
  dec: ReviewDecision | null;
  check: TextCheck;
}

export interface ReviewTally {
  draft: number;
  accepted: number;
  edited: number;
  flagged: number;
  total: number;
  done: number;
  left: number;
}

export interface SignOffResult {
  ok: boolean;
  left: number;
  draft: number;
  flagged: number;
}

export interface CsvSkipEntry {
  line: number;
  key: string;
  reason: string;
}

export const SCOPE = 'ws.';
export const LONG_RATIO = 1.3, LONG_FROM = 12;
export const STATES: readonly ReviewState[] = ['draft', 'accepted', 'edited', 'flagged'];
export const reviewLocales = () => LOCALES.filter(l => !REVIEWED.includes(l.code));
export const groupOf = (key: string): string => key.split('.').slice(0, 2).join('.');

/** The {name} slots of a string, sorted and unique. */
export const slots = (s: unknown): string[] => [...new Set(String(s == null ? '' : s).match(/\{\w+\}/g) || [])].sort();

/** A text against its English source: missing / extra slots (an error: Accept stays off) and a length warning (display only). */
export function checkText(src: unknown, text: unknown): TextCheck {
  const a = slots(src), b = slots(text), missing = a.filter(x => !b.includes(x)), extra = b.filter(x => !a.includes(x));
  const s = String(src || ''), x = String(text || '');
  return { ok: !missing.length && !extra.length && x.trim() !== '', missing, extra, empty: x.trim() === '', long: s.length >= LONG_FROM && x.length > s.length * LONG_RATIO };
}

/** The rows of one locale: key, group, English, the text now (the edit when there is one), the state, the decision and the check of the text now. */
export function reviewRows(
  code: string,
  tables: Record<string, Record<string, string> | undefined>,
  decisions: Record<string, any> = {},
): ReviewRow[] | null {
  const en = tables.en || {}, tb = tables[code];
  if (!tb) return null;
  return Object.keys(tb).filter(k => k.startsWith(SCOPE)).sort().map(key => {
    const d = decisions[key] || null, machine = tb[key], text = d && d.s === 'edited' ? String(d.text ?? '') : machine;
    return { key, group: groupOf(key), src: en[key] == null ? '' : String(en[key]), machine, text, state: d ? d.s : 'draft', dec: d, check: checkText(en[key], text) };
  });
}

export function tally(rows: any[]): ReviewTally {
  const n: ReviewTally = { draft: 0, accepted: 0, edited: 0, flagged: 0, total: rows.length, done: 0, left: 0 };
  rows.forEach(r => { n[r.state as ReviewState]++; });
  n.done = n.accepted + n.edited;
  n.left = n.draft + n.flagged;
  return n;
}

/** Whether the locale may be marked reviewed: only when no Draft or Flagged string is left. */
export function signOff(rows: any[]): SignOffResult {
  const n = tally(rows);
  return { ok: n.total > 0 && n.left === 0, left: n.left, draft: n.draft, flagged: n.flagged };
}

/** Rows to show: view = 'open' (Draft and flagged) | 'all' | 'edited'; group = a groupOf value or ''; q = a search over key, English and the text. */
export function filterRows(
  rows: any[],
  { view = 'open', group = '', q = '' }: { view?: ReviewView | string; group?: string; q?: string } = {},
): ReviewRow[] {
  const s = String(q || '').trim().toLowerCase();
  return rows.filter(r => (view === 'all' || (view === 'edited' ? r.state === 'edited' : r.state === 'draft' || r.state === 'flagged'))
    && (!group || r.group === group) && (!s || (r.key + '\n' + r.src + '\n' + r.text).toLowerCase().includes(s)));
}

export const groupsOf = (rows: any[]): string[] => [...new Set(rows.map(r => r.group))].sort();

/** The new decisions of one locale after one action: op 'accept' | 'edit' (arg = text) | 'flag' (arg = note) | 'undo'. Refuses an accept or edit that breaks a slot. */
export function decide(
  decisions: Record<string, any>,
  row: any,
  op: ReviewOp | string,
  arg?: unknown,
): Record<string, ReviewDecision> {
  const n: Record<string, ReviewDecision> = { ...decisions };
  if (op === 'undo') { delete n[row.key]; return n; }
  if (op === 'flag') { n[row.key] = { s: 'flagged', note: String(arg || '').trim() }; return n; }
  if (op === 'accept') { if (!row.check.ok) return decisions; n[row.key] = { s: 'accepted' }; return n; }
  if (op === 'edit') {
    const text = String(arg == null ? '' : arg);
    if (!checkText(row.src, text).ok) return decisions;
    if (text === row.machine) { n[row.key] = { s: 'accepted' }; return n; }   // an edit back to the machine text is an acceptance
    n[row.key] = { s: 'edited', text, was: row.machine };
    return n;
  }
  return decisions;
}

/** Accept every key of the list that may be accepted; returns { decisions, accepted, skipped }. */
export function acceptMany(
  decisions: Record<string, any>,
  rows: any[],
): { decisions: Record<string, ReviewDecision>; accepted: number; skipped: number } {
  const n: Record<string, ReviewDecision> = { ...decisions }; let accepted = 0, skipped = 0;
  rows.forEach(r => { if (r.state !== 'accepted' && r.state !== 'edited' && r.check.ok) { n[r.key] = { s: 'accepted' }; accepted++; } else if (r.state !== 'accepted' && r.state !== 'edited') skipped++; });
  return { decisions: n, accepted, skipped };
}

/** Locales whose sign-off holds now: marked reviewed and still no Draft or Flagged string (an undo reopens the review). */
export function signedCodes(
  tables: Record<string, Record<string, string> | undefined>,
  review: Record<string, any> | null | undefined,
  signed: string[] | null | undefined,
): string[] {
  return (signed || []).filter(c => { const r = reviewRows(c, tables, (review || {})[c]); return !!(r && signOff(r).ok); });
}

/** The JSON a developer merges into the locale file: only decided keys, edited ones with their text. */
export function exportDecisions(code: string, rows: any[], signed: boolean) {
  const decisions: Record<string, { status: string; text?: string; was?: string; note?: string }> = {};
  rows.forEach(r => { if (r.dec) decisions[r.key] = r.dec.s === 'edited' ? { status: 'edited', text: r.dec.text, was: r.dec.was } : r.dec.s === 'flagged' ? { status: 'flagged', note: r.dec.note || '' } : { status: 'accepted' }; });
  const n = tally(rows);
  return { format: 'schedmate-translation-review', version: 1, locale: code, scope: SCOPE + '*', reviewed: !!signed, counts: { accepted: n.accepted, edited: n.edited, draft: n.draft, flagged: n.flagged, total: n.total }, decisions };
}

// ---- CSV for offline work (A-03): a spreadsheet round trip of the decisions and of the per-locale status. Excel reads the BOM as UTF-8.
// ASSUMED: one file per locale for the strings (locale, key, english, text, status, note); one file for the status of all draft locales (locale, name, status, counts).
//   A cell that starts with = + - @ gets a leading ' on export (spreadsheet formula guard) and loses it on import.
const CSV_COLS = ['locale', 'key', 'english', 'text', 'status', 'note'];
const STATUS_COLS = ['locale', 'name', 'status', 'accepted', 'edited', 'draft', 'flagged', 'total'];
const cell = (v: unknown): string => { let s = String(v == null ? '' : v); if (/^'?[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export const toCsv = (grid: unknown[][]): string => '\uFEFF' + grid.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';

/** RFC 4180 text -> rows of cells (quoted commas, quotes and line breaks; a BOM is dropped; blank lines are dropped). */
export function parseCsv(text: unknown): string[][] {
  const s = String(text == null ? '' : text).replace(/^\uFEFF/, ''), rows: string[][] = []; let row: string[] = [], c = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"' && c === '') q = true;
    else if (ch === ',') { row.push(c); c = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; row.push(c); c = ''; if (row.some(x => x !== '')) rows.push(row); row = []; }
    else c += ch;
  }
  row.push(c); if (row.some(x => x !== '')) rows.push(row);
  return rows.map(r => r.map(x => (/^''?[=+\-@\t\r]/.test(x) ? x.slice(1) : x)));
}

/** The header row -> { column name: index }; null when a required column is missing. */
const headerOf = (grid: string[][], need: string[]): Record<string, number> | null => {
  const h = (grid[0] || []).map(x => String(x).trim().toLowerCase()), ix: Record<string, number> = Object.fromEntries(h.map((x, i) => [x, i]));
  return need.every(k => k in ix) ? ix : null;
};

/** CSV of one locale: every key with the text now, its state and the flag note. */
export const reviewCsv = (code: string, rows: any[]): string => toCsv([CSV_COLS, ...rows.map(r => [code, r.key, r.src, r.text, r.state, r.dec && r.dec.note ? r.dec.note : ''])]);

/**
 * The CSV a reviewer edited -> new decisions of the locale. draft clears a decision; accepted keeps the machine text (or the text given, as an edit);
 * edited takes the text; flagged keeps the note. A row that names another locale or an unknown key, has a bad status or breaks a {slot} is skipped with its reason.
 * Returns { error } for a file that is not this CSV, else { decisions, applied, skipped: [{ line, key, reason }] }.
 */
export function applyReviewCsv(
  code: string,
  rows: any[] | null | undefined,
  decisions: Record<string, any> | null | undefined,
  csv: string,
): { error?: 'columns'; decisions?: any; applied?: number; skipped?: CsvSkipEntry[] } {
  const grid = parseCsv(csv), ix = headerOf(grid, ['key', 'status']);
  if (!ix) return { error: 'columns' };
  const byKey = new Map((rows || []).map(r => [r.key, r])), skipped: CsvSkipEntry[] = []; let cur: Record<string, ReviewDecision> = decisions || {}, applied = 0;
  grid.slice(1).forEach((r, n) => {
    const line = n + 2, get = (k: string): string => (k in ix && r[ix[k]] != null ? r[ix[k]] : ''), key = get('key').trim(), status = get('status').trim().toLowerCase(), row = byKey.get(key);
    const skip = (reason: string) => { skipped.push({ line, key, reason }); };
    if ('locale' in ix && get('locale').trim() && get('locale').trim() !== code) return skip('locale');
    if (!row) return skip('key');
    if (!STATES.includes(status as ReviewState)) return skip('status');
    const text = get('text'), base: Record<string, ReviewDecision> = { ...cur }; delete base[key];   // a row decides afresh, not from an earlier decision of the same key
    let next: Record<string, ReviewDecision>;
    if (status === 'draft') next = decide(cur, row, 'undo');
    else if (status === 'flagged') next = decide(base, row, 'flag', get('note'));
    else if (status === 'accepted' && (text === '' || text === row.machine)) next = decide(base, { ...row, check: checkText(row.src, row.machine) }, 'accept');
    else next = decide(base, row, 'edit', text);
    if (next === base) return skip('slots');
    cur = next; applied++;
  });
  return { decisions: cur, applied, skipped };
}

/** One row per draft locale: its status (reviewed only when sign-off holds) and the counts. */
export function statusCsv(
  tables: Record<string, Record<string, string> | undefined>,
  review: Record<string, any> | null | undefined,
  signed: string[] | null | undefined,
): string {
  const ok = signedCodes(tables, review, signed);
  return toCsv([STATUS_COLS, ...reviewLocales().map(l => {
    const rows = reviewRows(l.code, tables, (review || {})[l.code]), n = rows ? tally(rows) : { accepted: '', edited: '', draft: '', flagged: '', total: '' };
    return [l.code, l.name, ok.includes(l.code) ? 'reviewed' : 'draft', n.accepted, n.edited, n.draft, n.flagged, n.total];
  })]);
}

/** A status CSV -> the new signed list. reviewed needs a finished review (no Draft or Flagged string); draft reopens. Skips an unknown locale, a bad status, an open review. */
export function applyStatusCsv(
  tables: Record<string, Record<string, string> | undefined>,
  review: Record<string, any> | null | undefined,
  signed: string[] | null | undefined,
  csv: string,
): { error?: 'columns'; signed?: string[]; applied?: number; skipped?: CsvSkipEntry[] } {
  const grid = parseCsv(csv), ix = headerOf(grid, ['locale', 'status']);
  if (!ix) return { error: 'columns' };
  const known = new Set(reviewLocales().map(l => l.code)), skipped: CsvSkipEntry[] = []; let cur = [...(signed || [])], applied = 0;
  grid.slice(1).forEach((r, n) => {
    const line = n + 2, key = (r[ix.locale] || '').trim(), status = (r[ix.status] || '').trim().toLowerCase(), skip = (reason: string) => { skipped.push({ line, key, reason }); };
    if (!known.has(key)) return skip('locale');
    if (status !== 'reviewed' && status !== 'draft') return skip('status');
    if (status === 'draft') cur = cur.filter(c => c !== key);
    else { const rows = reviewRows(key, tables, (review || {})[key]); if (!rows || !signOff(rows).ok) return skip('open'); if (!cur.includes(key)) cur.push(key); }
    applied++;
  });
  return { signed: cur, applied, skipped };
}
