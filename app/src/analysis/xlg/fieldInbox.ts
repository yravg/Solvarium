// XLG-100..104 Field report inbox (board 46). Pure: works on file NAMES (relative paths under a watched folder, as a folder picker
// gives them) and on optional probe results (layer, signatures) from io/fieldPdf.js; it never opens, copies, renames or moves a file.
// classify(path) -> { type, cls, no, day, rev, ext, native, signedName, excluded }
// inbox(folders, { probes }) -> { files, excluded, classes, vessels, unknown }; folders: [{ vessel, pkg, files: [path] }]
// records(files) -> [{ key, vessel, type, no, day, files, native, twins }] one record per (vessel, type, day, number by value), native first
// lifecycle(record, probes) -> { states: { path: state }, events } (superseded, native source, signed from the signature, e-mailed, final)
// scans(files, recs) -> per vessel { scans, twin, ocr }; missingDays(recs, vessel, type, from, to) -> ISO days with no record
import { textDate, dayNo, isoOf } from './fieldUtil.ts';

export interface ExcludedFile {
  path: string;
  name: string;
  excluded: true;
}

export interface ClassifiedFile {
  path: string;
  name: string;
  folder: string;
  ext: string;
  type: string;
  cls: string;
  day: string | null;
  no: string | null;
  rev: string | null;
  native: boolean;
  pdf: boolean;
  signedName: boolean;
  excluded: false;
}

export interface PdfSignature {
  name?: string;
  when?: string | null;
}

export interface InboxFile extends ClassifiedFile {
  vessel: string;
  pkg: string;
  layer: string | null;
  signatures: PdfSignature[];
  modified?: string | null;
}

export interface InboxFolder {
  vessel: string;
  pkg?: string;
  files?: string[];
}

export interface InboxRecord {
  key: string;
  vessel: string;
  type: string;
  no: string | null;
  day: string;
  files: InboxFile[];
  native: InboxFile | null;
  twins: number;
}

const NATIVE = new Set(['xlsx', 'xlsm', 'xls', 'docx', 'doc']);
const VIDEO = new Set(['mp4', 'mov', 'avi', 'mkv']);
const PERSONAL = /passport|crew cert|medical cert|\bvisa\b|id card|identity/i;
const CLASS: Record<string, string> = { 'Subcon DPR': 'Subcon / inputs', 'E-mail': 'Subcon / inputs', Forecast: 'Subcon / inputs' };
export const CLASSES = ['DPR', 'MOM', 'POB', 'Site memo', 'RFI', 'MWS CoA', 'Handover', 'Passage plan', 'Punch list', 'Video', 'Subcon / inputs', 'Unknown'];

function typeOf(name: string, folder: string, ext: string): string {
  if (VIDEO.has(ext)) return 'Video';
  if (ext === 'msg' || ext === 'eml') return 'E-mail';
  if (/(^|[\\/])v?subcon\b|daily log|forecast/i.test(folder + '/' + name)) return /forecast/i.test(name) ? 'Forecast' : 'Subcon DPR';
  if (/\bDPR\b/i.test(name)) return 'DPR';
  if (/\bMOM\b/i.test(name)) return 'MOM';
  if (/\bPOB\b/i.test(name)) return 'POB';
  if (/\bSM-\d+|site memo/i.test(name)) return 'Site memo';
  if (/\bRFI\b|ready for installation/i.test(name)) return 'RFI';
  if (/\bcoa\b|certificate of approval/i.test(name)) return 'MWS CoA';
  if (/handover/i.test(name)) return 'Handover';
  if (/passage plan|^route\b/i.test(name)) return 'Passage plan';
  if (/punch/i.test(name)) return 'Punch list';
  return 'Unknown';
}
const MON3 = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec';
/** the report day written in a name or a folder, else null */
export function dayIn(s: unknown): string | null {
  const t = String(s);
  let m = new RegExp(`(\\d{1,2})[\\s_-]+((?:${MON3})[a-z]*)[\\s_-]+(\\d{4}|\\d{2})(?!\\d)`, 'i').exec(t);
  if (m) return textDate(`${m[1]} ${m[2]} ${m[3]}`) as string | null;
  if ((m = /(\d{4})-(\d{2})-(\d{2})/.exec(t))) return textDate(m[0]) as string | null;
  if ((m = /^(\d{2})(\d{2})(\d{2})\s/.exec(t)) || (m = /-(\d{2})(\d{2})(\d{2})(?=\.\w+$)/.exec(t))) return textDate(`20${m[1]}-${m[2]}-${m[3]}`) as string | null;
  return null;
}

export function classify(path: string): ExcludedFile | ClassifiedFile {
  const parts = String(path).split(/[\\/]/), name = parts.pop() || '', folder = parts.join('/');
  const ext = (/\.([a-z0-9]+)$/i.exec(name) || ['', ''])[1].toLowerCase();
  if (PERSONAL.test(name) || PERSONAL.test(folder)) return { path, name, excluded: true };
  const type = typeOf(name, folder, ext);
  const day = type === 'Unknown' ? null : dayIn(name) || dayIn(folder);
  const num = (new RegExp(`\\b(?:DPR|MOM|SM)[-_ ]?(\\d{2,4})`, 'i').exec(name) || /^(?:.*?[-_ ])?(\d{3,4})(?=[-_ .])/.exec(name.replace(/^\d{6}\s/, '')) || [])[1] || null;
  const r = /(?:^|[\s_-])R(\d{1,2})(?=[\s_.-]|$)/.exec(name);
  return { path, name, folder, ext, type, cls: type === 'Unknown' ? 'Unknown' : CLASS[type] || type, day, no: num,
    rev: r ? 'R' + r[1] : (num && /DPR|MOM/.test(type) ? 'R0' : null), native: NATIVE.has(ext), pdf: ext === 'pdf', signedName: /[\s_-]signed\b/i.test(name), excluded: false };
}

export function inbox(folders: InboxFolder[] = [], { probes = {} }: { probes?: Record<string, { layer?: string; signatures?: PdfSignature[] }> } = {}) {
  const files: InboxFile[] = [], excluded: Array<{ vessel: string; path: string }> = [];
  for (const f of folders) for (const p of f.files || []) {
    const c = classify(p);
    if (c.excluded) { excluded.push({ vessel: f.vessel, path: p }); continue; }
    const pr = probes[p] || {};
    files.push({ ...c, vessel: f.vessel, pkg: f.pkg || '', layer: pr.layer || (c.native ? 'cells' : null), signatures: pr.signatures || [] });
  }
  const classes = Object.fromEntries(CLASSES.map((k) => [k, files.filter((f) => f.cls === k).length]));
  const vessels = folders.map((f) => { const mine = files.filter((x) => x.vessel === f.vessel); return { vessel: f.vessel, pkg: f.pkg || '', files: mine.length, days: new Set(mine.filter((x) => x.type === 'DPR' && x.day).map((x) => x.day)).size, scans: mine.filter((x) => x.layer === 'image').length }; });
  return { files, excluded, classes, vessels, typed: files.filter((f) => f.type !== 'Unknown' && f.day).length, unknown: files.filter((f) => f.type === 'Unknown' || !f.day) };
}

const numKey = (n: string | null): string => (n == null ? '' : String(+n === +n ? +n : n));
const revNo = (f: { rev: string | null }): number => (f.rev ? +f.rev.slice(1) : 0);

export function records(files: Array<InboxFile | unknown>): InboxRecord[] {
  const map = new Map<string, Omit<InboxRecord, 'native' | 'twins'>>();
  for (const raw of files) {
    const f = raw as InboxFile;
    if (f.type === 'Unknown' || !f.day) continue;
    const t = f.type === 'E-mail' ? 'DPR' : f.type, key = [f.vessel, t, f.day, numKey(f.no)].join('|');
    if (!map.has(key)) map.set(key, { key, vessel: f.vessel, type: t, no: f.no, day: f.day, files: [] });
    map.get(key)!.files.push(f);
  }
  return [...map.values()].map((r) => {
    r.files.sort((a, b) => ((b.native ? 1 : 0) - (a.native ? 1 : 0)) || (revNo(b) - revNo(a)) || (a.path < b.path ? -1 : 1));
    const natives = r.files.filter((f) => f.native), top = natives.length ? Math.max(...natives.map(revNo)) : -1;
    return { ...r, native: natives[0] || null, twins: natives.filter((f) => revNo(f) === top).length };
  });
}

export function lifecycle(rec: InboxRecord) {
  const states: Record<string, string> = {}, events: Array<{ state: string; what: string; at?: string | null }> = [];
  const natives = rec.files.filter((f) => f.native), top = natives.length ? Math.max(...natives.map(revNo)) : -1;
  for (const f of rec.files) {
    if (f.type === 'E-mail') { states[f.path] = 'E-mailed'; continue; }
    if (f.native) states[f.path] = revNo(f) < top ? 'Superseded' : 'Native source';
    else if (f.signatures.length || f.signedName) states[f.path] = 'Signed';
    else states[f.path] = revNo(f) < top ? 'Superseded' : 'Final';
  }
  const nat = rec.native;
  if (nat) events.push({ state: nat.rev || 'R0', what: 'Draft from ' + nat.ext, at: nat.modified || null });
  const signed = rec.files.find((f) => f.signatures.length);
  if (signed) signed.signatures.forEach((s, i, all) => events.push({ state: `Signed ${i + 1}/${all.length}`, what: s.name || '', at: s.when || null }));
  if (signed || rec.files.some((f) => f.signedName)) events.push({ state: 'Final', what: nat ? `${nat.ext} gives data, pdf proves signatures` : 'signed pdf only' });
  return { states, events };
}

export function scans(files: InboxFile[], recs: InboxRecord[]): Record<string, { scans: number; twin: number; ocr: number }> {
  const twinOf = new Map<string, boolean>(); for (const r of recs) for (const f of r.files) twinOf.set(f.path, !!r.native);
  const out: Record<string, { scans: number; twin: number; ocr: number }> = {};
  for (const f of files.filter((x) => x.layer === 'image')) {
    const v = out[f.vessel] || (out[f.vessel] = { scans: 0, twin: 0, ocr: 0 });
    v.scans++; if (twinOf.get(f.path)) v.twin++; else v.ocr++;
  }
  return out;
}

export function missingDays(recs: InboxRecord[], vessel: string, type: string, from: string, to: string): string[] {
  const have = new Set(recs.filter((r) => r.vessel === vessel && r.type === type).map((r) => r.day)), out: string[] = [];
  for (let d = dayNo(from) as number; d <= (dayNo(to) as number); d++) if (!have.has(isoOf(d) as string)) out.push(isoOf(d) as string);
  return out;
}
