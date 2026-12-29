// XLG-114..117 WordCraft MOM extract (board 49). Trust boundary: an imported .docx. The size is checked first (uploadGuard limit), the
// file must be a zip, and only word/document.xml and word/comments.xml are inflated, through safeUnzip.
// readDocx(bytes) -> { blocks: [{ kind: 'p', text, before, changes, comments } | { kind: 'table', rows: [[text]] }], comments: { id: text } }
//   text = the current text (insertions in, deletions out); before = the text before the tracked changes; changes = [{ from, to, label }] (a deletion followed by an insertion; the w:author
//   person name is never read); comments = ids of the comments anchored in the paragraph.
// momFromDocx(doc) -> { no, rev, date, from, to, venue, attendees, parties, items, actions, changes }: pure, on the blocks.
//   Attendees keep company and role only; a name column is never read (fieldPob isIdentity). Headings map to the 9 standard items by
//   their variant wording; an item no heading maps to is 'missing'. Tables are read by their header row.
// diffItems(a, b) -> [{ item, before, after }] the R0 to Rn compare when a revision carries no tracked changes.
import { isIdentity } from '../analysis/xlg/fieldPob.ts';
import { textDate, clock } from '../analysis/xlg/fieldUtil.ts';
import { requireIoWasm, wasmFieldDocxRead } from '../engine/ioWasmBridge.ts';

export interface DocxChange {
  from: string;
  to: string;
  label: string;
}

export interface DocxParagraphBlock {
  kind: 'p';
  text: string;
  before: string;
  changes: DocxChange[];
  comments: string[];
}

export interface DocxTableBlock {
  kind: 'table';
  rows: string[][];
}

export type DocxBlock = DocxParagraphBlock | DocxTableBlock;

export interface DocxDocument {
  blocks: DocxBlock[];
  comments: Record<string, string>;
}

export interface MomAttendee {
  company: string;
  role: string;
  function: string;
}

export interface MomItemSection {
  heading: string | null;
  text: string;
  tables: Record<string, string>[][];
  changes: DocxChange[];
  comments: string[];
}

export interface MomAction {
  no: string;
  text: string;
  owner: string;
  due: string;
  status: string;
}

export interface MomChange extends DocxChange {
  item: string;
  reason: string;
}

export interface MomDocument {
  no: string | null;
  docNo: string;
  rev: string | null;
  date: unknown;
  from: string | null;
  to: string | null;
  venue: string | null;
  attendees: MomAttendee[];
  parties: Record<string, number>;
  items: Record<string, MomItemSection | 'missing'>;
  actions: MomAction[];
  changes: MomChange[];
}

export interface MomItemDiff {
  item: string;
  before: string | null;
  after: string | null;
}

export function readDocx(bytes: Uint8Array | ArrayBuffer | ArrayLike<number>): DocxDocument {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes as ArrayBuffer);
  const w = requireIoWasm('readDocx', wasmFieldDocxRead<DocxDocument>(u8));
  if (w.ok && w.doc) return w.doc;
  throw new Error(w.error || 'not a Word document (.docx)');
}

export const STANDARD_ITEMS: ReadonlyArray<readonly [string, RegExp]> = [
  ['HSE', /safety|\bhse\b/i], ['Weather', /weather/i], ['Marine', /marine|\bdp\b|anchor|vessel movement/i], ['Progress', /progress|look-?ahead/i],
  ['QA/QC', /qa\s*\/?\s*qc|quality/i], ['PTW', /permit|\bptw\b/i], ['Personnel', /\bpob\b|personnel|manpower/i], ['Subcontractors', /subcon/i], ['AOB', /other business|\baob\b/i],
];
const isHeading = (t: string): boolean => /^\d{1,2}\.\s+\S/.test(t) || /^[A-Z][A-Z &/-]{2,}$/.test(t);
const cellAfter = (rows: string[][], label: string): string | null => { for (const r of rows) { const i = r.findIndex(c => c.toUpperCase() === label); if (i >= 0 && i + 1 < r.length) return r[i + 1]; } return null; };
const byHeader = (t: { rows: string[][] }): Record<string, string>[] => { const [h, ...rows] = t.rows; return rows.map(r => Object.fromEntries(h.map((k, i) => [k.toUpperCase(), r[i] ?? '']))); };

export function momFromDocx(doc: DocxDocument): MomDocument {
  const B = doc.blocks;
  const headFound = B.find((b): b is DocxTableBlock => b.kind === 'table' && cellAfter(b.rows, 'DOC NO.') != null);
  const head: DocxTableBlock = headFound || { kind: 'table', rows: [] };
  const docNo = cellAfter(head.rows, 'DOC NO.') || '', time = (cellAfter(head.rows, 'TIME') || '').split(/\s*[-–]\s*/);
  const tables = B.filter((b): b is DocxTableBlock => b.kind === 'table');
  const att = tables.find(t => t.rows[0] && t.rows[0].some(c => /^company$/i.test(c)) && t.rows[0].some(c => /^role$/i.test(c)));
  const attendees: MomAttendee[] = att ? byHeader({ rows: att.rows.map(r => r.filter((_, i) => !isIdentity(att.rows[0][i]))) }).map(r => ({ company: r.COMPANY, role: r.ROLE, function: r.FUNCTION || '' })) : [];
  const parties: Record<string, number> = {}; for (const a of attendees) parties[a.company] = (parties[a.company] || 0) + 1;
  // items: the text between a heading and the next heading, tables by their header row
  const items: Record<string, MomItemSection> = Object.fromEntries(STANDARD_ITEMS.map(([k]) => [k, { heading: null, text: '', tables: [], changes: [], comments: [] }]));
  let cur: MomItemSection | null = null;
  for (const b of B.slice((headFound ? B.indexOf(headFound) : -1) + 1)) { // the title above the header table is not an item
    if (b.kind === 'p' && isHeading(b.text.trim())) { const hit = STANDARD_ITEMS.find(([, re]) => re.test(b.text)); cur = hit && !items[hit[0]].heading ? items[hit[0]] : null; if (cur) cur.heading = b.text.trim().replace(/^\d{1,2}\.\s+/, ''); continue; }
    if (!cur) continue;
    if (b.kind === 'p') { cur.text += (cur.text ? ' ' : '') + b.text.trim(); cur.changes.push(...b.changes); cur.comments.push(...b.comments); }
    else cur.tables.push(byHeader(b));
  }
  const act = tables.find(t => t.rows[0] && t.rows[0].some(c => /^no\.?$/i.test(c)) && t.rows[0].some(c => /^action$/i.test(c)));
  const actions: MomAction[] = act ? byHeader(act).map(r => ({ no: r['NO.'] || r.NO, text: r.ACTION, owner: r.BY || r.OWNER || '', due: r.DUE || '', status: r.STATUS || 'Open' })) : [];
  const changes: MomChange[] = Object.entries(items).flatMap(([item, v]) => v.changes.map(c => ({ item, ...c, reason: v.comments.map(id => doc.comments[id]).filter(Boolean).join('; ') })));
  return {
    no: (/(\d{2,4})\s*$/.exec(docNo) || [])[1] || null, docNo, rev: cellAfter(head.rows, 'REV'), date: textDate(cellAfter(head.rows, 'DATE')),
    from: clock(time[0]) == null ? null : time[0], to: clock(time[1]) == null ? null : time[1], venue: cellAfter(head.rows, 'VENUE'),
    attendees, parties, items: Object.fromEntries(Object.entries(items).map(([k, v]) => [k, v.heading ? v : 'missing'])), actions, changes,
  };
}

export function diffItems(a: MomDocument, b: MomDocument): MomItemDiff[] {
  return STANDARD_ITEMS.map(([k]) => k).filter(k => {
    const ai = a.items[k], bi = b.items[k];
    return (ai === 'missing' || !ai ? '' : ai.text) !== (bi === 'missing' || !bi ? '' : bi.text);
  }).map(k => {
    const ai = a.items[k], bi = b.items[k];
    return { item: k, before: ai === 'missing' || !ai ? null : ai.text, after: bi === 'missing' || !bi ? null : bi.text };
  });
}
