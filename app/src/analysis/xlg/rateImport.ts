// XLG-211..214 rates from field reports (row 15, board 72). Pure; consumes what the row 10-12 readers give (file lists, sheet labels, PDF
// text-layer counts, Word table cells) and never reads a file itself. Rust twin: solvarium-xlg rates.rs (golden/xlg-rates.json).
//
// detectTemplate, onePerDay, pdfPlan, ocrField, usableRates, closeOutRows, checkSummary, kmFromJoints, minutesOf, fmtMinutes, addRemark.

import { span } from './fieldUtil.ts';

export interface RateTemplateDef {
  id: string;
  marker: string;
  name?: string;
}

export interface DprFileItem {
  path: string;
  time: string;
}

export interface PdfProbeItem {
  name: string;
  textPages: number;
  pages?: number;
}

export interface OcrFieldEntry<T = unknown> {
  value: T;
  source: string;
  cls: 'B';
  confirmed: boolean;
}

export interface CloseOutDoc {
  file: string;
  tables: Array<{ id: string; title?: string; header: string[]; rows: string[][] }>;
}

export interface ImportCheckItem {
  id: string;
  sev: 'high' | 'medium' | 'low' | string;
  curves?: string[];
  [k: string]: unknown;
}

export interface RateRemark {
  cell: string;
  dpr: string | null;
  text: string;
  author: string;
  at: string;
}

export function detectTemplate(labels: unknown[] | null | undefined, templates: RateTemplateDef[]): string | null {
  const low = (labels || []).map((l) => String(l).toLowerCase());
  const t = templates.find((x) => low.some((l) => l.includes(x.marker)));
  return t ? t.id : null;
}

function revOf(name: string): number {
  const m = /(?:rev\.?\s*|\bR)(\d+)/i.exec(name.replace(/DPR[-_ ]?\d+/i, ''));
  return m ? +m[1] : 0;
}
export function onePerDay(files: DprFileItem[]) {
  const by = new Map<string, Array<DprFileItem & { name: string; rev: number }>>();
  const skipped: Array<{ path: string; reason: 'old/' | 'duplicate'; dpr: string; kept?: string | null }> = [];
  for (const f of files) {
    const name = f.path.split('/').pop() || '', m = /DPR[-_ ]?(\d+)/i.exec(name);
    if (!m) throw new Error('no DPR number in the file name: ' + f.path);
    const dpr = 'DPR-' + m[1].padStart(3, '0');
    if (/(^|\/)old\//i.test(f.path)) { skipped.push({ path: f.path, reason: 'old/', dpr }); continue; }
    if (!by.has(dpr)) by.set(dpr, []);
    by.get(dpr)!.push({ ...f, name, rev: revOf(name) });
  }
  const kept: Array<{ dpr: string; path: string }> = [];
  for (const [dpr, list] of [...by.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    list.sort((a, b) => b.rev - a.rev || (a.time < b.time ? 1 : a.time > b.time ? -1 : 0) || a.name.length - b.name.length);
    kept.push({ dpr, path: list[0].path });
    for (const x of list.slice(1)) skipped.push({ path: x.path, reason: 'duplicate', dpr });
  }
  for (const s of skipped) { const k = kept.find((x) => x.dpr === s.dpr); s.kept = k ? k.path : null; }
  return { days: kept.length, kept, skipped };
}

export function pdfPlan(pdfs: PdfProbeItem[], nativeDprs: string[] = []): { read: string[]; queued: string[]; native: string[] } {
  const nat = new Set(nativeDprs), out: { read: string[]; queued: string[]; native: string[] } = { read: [], queued: [], native: [] };
  for (const p of pdfs) {
    const m = /DPR[-_ ]?(\d+)/i.exec(p.name), dpr = m ? 'DPR-' + m[1].padStart(3, '0') : null;
    if (dpr && nat.has(dpr)) out.native.push(p.name);
    else if (p.textPages > 0) out.read.push(p.name);
    else out.queued.push(p.name);
  }
  return out;
}

export const ocrField = <T,>(value: T, source: string): OcrFieldEntry<T> => ({ value, source, cls: 'B', confirmed: false });
export const usableRates = <T extends { confirmed?: boolean }>(fields: T[]): T[] => fields.filter((f) => f.confirmed === true);

function num(s: unknown, what: string): number {
  const v = Number(String(s).replace(/,/g, ''));
  if (String(s).trim() === '' || !Number.isFinite(v)) throw new Error(`${what}: not a number: ${s}`);
  return v;
}
export function closeOutRows(doc: CloseOutDoc) {
  const t = (id: string) => doc.tables.find((x) => x.id === id);
  const at = (id: string, i: number): string => `${doc.file} table ${id} · row ${i + 1}`;
  const t42 = t('4.2');
  const rates = (t42 ? t42.rows : []).map((r, i) => ({ line: r[0], km: num(r[1], at('4.2', i)), layDays: num(r[2], at('4.2', i)), joints: num(r[3], at('4.2', i)), prodH: num(r[4], at('4.2', i)), trace: at('4.2', i) }));
  const t45 = t('4.5');
  const repairs = (t45 ? t45.rows : []).map((r, i) => {
    const joints = num(r[1], at('4.5', i)), rep = num(r[2], at('4.5', i));
    return { line: r[0], joints, repairs: rep, pct: Math.floor(rep / joints * 1000 + 0.5) / 10, trace: at('4.5', i) };
  });
  const lessons: Array<{ text: string; column: string; trace: string }> = [];
  const t91 = t('9.1');
  (t91 ? t91.rows : []).forEach((r, i) => r.forEach((c, k) => { if (String(c).trim()) lessons.push({ text: c, column: t91!.header[k], trace: at('9.1', i) }); }));
  return { rates, repairs, lessons };
}

export function checkSummary(checks: ImportCheckItem[], accepted: string[] = []) {
  const ok = new Set(accepted), out: { high: number; medium: number; low: number; held: string[]; open: string[] } = { high: 0, medium: 0, low: 0, held: [], open: [] };
  for (const c of checks) {
    if (c.sev !== 'high' && c.sev !== 'medium' && c.sev !== 'low') throw new Error(`${c.id}: unknown severity ${c.sev}`);
    out[c.sev]++;
    if (c.sev === 'high' && !ok.has(c.id)) { out.open.push(c.id); for (const id of c.curves || []) if (!out.held.includes(id)) out.held.push(id); }
  }
  return out;
}

export function kmFromJoints(joints: number, jointM: number, dprKm: number | null = null): { km: number; dprKm: number | null; deltaM: number | null } {
  if (!Number.isInteger(joints) || joints < 0) throw new Error('joints is not a whole number: ' + joints);
  if (!(jointM > 0)) throw new Error('the vessel has no joint length');
  const m = joints * jointM, km = Math.floor(m + 0.5) / 1000;
  return { km, dprKm, deltaM: dprKm == null ? null : Math.floor(dprKm * 1000 - m + 0.5) };
}

export const minutesOf = (from: string, to: string): number => span(from, to) as number;
export function fmtMinutes(min: number): string {
  if (!Number.isInteger(min) || min < 0) throw new Error('minutes is not a whole number: ' + min);
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h} h${m ? ' ' + m + ' min' : ''}` : `${m} min`;
}

export function addRemark(remarks: RateRemark[] | null | undefined, r: Partial<RateRemark> | null | undefined): RateRemark[] {
  if (!r || !String(r.text || '').trim()) throw new Error('a remark needs its text');
  if (!String(r.author || '').trim() || !r.at) throw new Error('a remark needs its author role and date');
  if (!r.cell) throw new Error('a remark needs its cell');
  return [...(remarks || []), { cell: r.cell, dpr: r.dpr || null, text: String(r.text).trim(), author: String(r.author).trim(), at: r.at }];
}
