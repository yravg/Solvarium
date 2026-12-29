// Issue rules shared by the HLV and PLV books (canvas rows 8-9, cards XLG-78, XLG-79, XLG-80). Pure; moments in minutes (fieldTime.js).
//   fileName / parseFileName / sheetName  <project>-<type>_<vessel>_<kind>_<YYMMDD>_R<n>.xlsx and '<code>-Sch. DD-MMM'; YYMMDD is the
//                 report day the cut-off closes (a 24:00 cut-off names its own day, a 06:00 cut-off the day it falls on)
//   checkIssue    the file name, the sheet name, the cut-off cell and the version data date must name the same day
//   contentHash / diffIssues / changeLog / reissue  one change-log entry per issue; a reissue with the content hash of the issue before is refused
import { DAY, fmtDay } from './fieldTime.js';

export interface ParsedIssueFileName {
  project: string;
  type: string;
  vessel: string;
  kind: string;
  day: number;
  rev: number;
}

export interface IssueContent {
  acts?: Array<{ id: string; finish?: number | null; actual?: unknown }>;
  items?: Array<{ no?: string | number } | unknown>;
  [k: string]: unknown;
}

export interface IssueDiffResult {
  same: boolean;
  toActual: number;
  added: string[];
  removed: string[];
  moved: Array<{ id: string; from: number | null | undefined; to: number | null | undefined }>;
  itemsAdded: number;
}

const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const d2 = (n: number): string => String(n).padStart(2, '0');
/** the day number a cut-off closes: one minute before it */
export const issueDay = (cutoff: number): number => Math.floor((cutoff - 1) / DAY);
const ymd = (day: number): [number, number, number] => { const d = new Date(day * DAY * 60000); return [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()]; };

export function fileName({ project, type, vessel, kind, cutoff, rev = 0 }: { project: string; type: string; vessel: string; kind: string; cutoff: number; rev?: number }): string {
  const [y, m, d] = ymd(issueDay(cutoff));
  return `${project}-${type}_${vessel}_${kind}_${d2(y % 100)}${d2(m + 1)}${d2(d)}_R${rev}.xlsx`;
}
export function parseFileName(name: string): ParsedIssueFileName | null {
  const m = /^([A-Za-z0-9]+)-([A-Za-z]+)_([A-Za-z0-9]+)_([A-Za-z0-9]+)_(\d{2})(\d{2})(\d{2})_R(\d+)\.xlsx$/.exec(String(name));
  if (!m) return null;
  const day = Date.UTC(2000 + +m[5], +m[6] - 1, +m[7]) / 86400000;
  if (ymd(day)[2] !== +m[7]) return null;
  return { project: m[1], type: m[2], vessel: m[3], kind: m[4], day, rev: +m[8] };
}
export function sheetName(code: string, cutoff: number): string { const [, m, d] = ymd(issueDay(cutoff)); return `${code}-Sch. ${d2(d)}-${MON[m]}`; }
/** 'Aurora-Sch. 01-FEB' -> { code, d, m } (no year: the sheet name carries none) */
export function parseSheetName(s: string): { code: string; d: number; m: number } | null {
  const m = /^(.+)-Sch\.\s*(\d{2})-([A-Z]{3})$/.exec(String(s).trim()), mi = m ? MON.indexOf(m[3].toUpperCase()) : -1;
  return m && mi >= 0 ? { code: m[1], d: +m[2], m: mi } : null;
}

/** { name, sheet, cutoffCell, dataDate } -> { pass, flags } */
export function checkIssue({ name, sheet, cutoffCell, dataDate }: { name: string; sheet?: string | null; cutoffCell?: number | null; dataDate?: number | null }) {
  const f = parseFileName(name), flags: Array<{ what: string; msg: string }> = [];
  if (!f) return { pass: false, flags: [{ what: 'name', msg: `${name} does not follow <project>-<type>_<vessel>_<kind>_<YYMMDD>_R<n>.xlsx` }] };
  const same = (day: number): boolean => day === f.day, label = fmtDay(f.day * DAY) as string;
  if (cutoffCell != null && !same(issueDay(cutoffCell))) flags.push({ what: 'cutoff', msg: `cut-off cell says ${fmtDay(issueDay(cutoffCell) * DAY)}, the name ${label}` });
  if (dataDate != null && !same(issueDay(dataDate))) flags.push({ what: 'dataDate', msg: `data date is ${fmtDay(issueDay(dataDate) * DAY)}, the name ${label}` });
  if (sheet != null) { const s = parseSheetName(sheet), [, m, d] = ymd(f.day); if (!s || s.d !== d || s.m !== m) flags.push({ what: 'sheet', msg: `sheet ${sheet} does not name ${label}` }); }
  return { pass: flags.length === 0, flags };
}

/** JSON with sorted keys; numbers as JS writes them (the Rust port prints f64 shortest-round-trip, the same for book-sized numbers) */
export function canon(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') { const obj = v as Record<string, unknown>; return '{' + Object.keys(obj).sort().map((k) => JSON.stringify(k) + ':' + canon(obj[k])).join(',') + '}'; }
  return JSON.stringify(v === undefined ? null : v);
}
/** FNV-1a 32-bit over the UTF-8 bytes of canon(content), 8 hex digits */
export function contentHash(content: unknown): string {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(canon(content))) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

/** content { acts: [{ id, finish, actual }], items: [...] } of two issues -> what changed */
export function diffIssues(prev: IssueContent, next: IssueContent): IssueDiffResult {
  const pa = new Map((prev.acts || []).map((a) => [a.id, a])), na = new Map((next.acts || []).map((a) => [a.id, a]));
  const added = [...na.keys()].filter((k) => !pa.has(k)), removed = [...pa.keys()].filter((k) => !na.has(k)), moved: IssueDiffResult['moved'] = [];
  let toActual = 0;
  for (const [id, a] of na) {
    const p = pa.get(id); if (!p) continue;
    if (a.actual && !p.actual) toActual++;
    if (a.finish !== p.finish) moved.push({ id, from: p.finish, to: a.finish });
  }
  const pi = new Set((prev.items || []).map((i) => (i as { no?: string | number }).no)), items = (next.items || []).filter((i) => !pi.has((i as { no?: string | number }).no)).length;
  const same = contentHash(prev) === contentHash(next);
  return { same, toActual, added, removed, moved, itemsAdded: items };
}

/** issues [{ name, content }] in order -> one entry per issue against the one before */
export function changeLog(issues: Array<{ name: string; content: IssueContent }>) {
  return issues.map((x, i) => {
    if (!i) return { name: x.name, first: true as const, hash: contentHash(x.content) };
    const d = diffIssues(issues[i - 1].content, x.content);
    return { name: x.name, hash: contentHash(x.content), ...d, flag: (d.same ? 'identical to the issue before' : null) as any };
  });
}

/** Reissue `next` after `prev` (file name of prev): refused with only 'keep' when nothing changed, or without a reason */
export function reissue({ prevName, prev, next, reason }: { prevName: string; prev: IssueContent; next: IssueContent; reason?: string }) {
  const p = parseFileName(prevName); if (!p) throw new Error(`fieldIssue: ${prevName} is not an issue file name`);
  const d = diffIssues(prev, next);
  if (d.same) return { refused: true as const, why: 'no change', options: ['keep'], keep: prevName };
  if (!String(reason || '').trim()) return { refused: true as const, why: 'reason needed', options: ['keep', 'reason'], keep: prevName };
  const name = prevName.replace(/_R\d+\.xlsx$/, `_R${p.rev + 1}.xlsx`);
  return { refused: false as const, name, entry: { name, reason: String(reason).trim(), ...d } };
}
