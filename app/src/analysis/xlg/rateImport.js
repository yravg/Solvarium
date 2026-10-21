// XLG-211..214 rates from field reports (row 15, board 72). Pure; consumes what the row 10-12 readers give (file lists, sheet labels, PDF
// text-layer counts, Word table cells) and never reads a file itself. Rust twin: solvarium-xlg rates.rs (golden/xlg-rates.json).
//
// detectTemplate(labels, templates) -> template id | null: the first template whose marker (lower case) is contained in a label.
// onePerDay(files) -> { days, kept: [{ dpr, path }], skipped: [{ path, reason: 'old/' | 'duplicate', kept }] }
//   files: [{ path, time: 'YYYY-MM-DDThh:mm' }]; the report day is the DPR number in the file name (DPR-nnn); a file in an old/ folder is
//   ignored; among the rest the highest revision wins (Rev01, Rev.0, R1, - Rev02; none = 0), then the later time, then the shorter name
//   (a '(2)' copy loses). A file name without a DPR number throws.
// pdfPlan(pdfs, nativeDprs) -> { read, queued, native }: a PDF whose DPR has a native workbook is not read ('native wins'), one with text
//   pages is read as text, an image-only one goes to the OCR queue.
// ocrField(value, source) -> { value, source, cls: 'B', confirmed: false }; usableRates(fields) keeps only confirmed fields: no rate from an
//   OCR page enters a curve unconfirmed.
// closeOutRows(doc) -> { rates: [{ line, km, layDays, joints, prodH, trace }], repairs: [{ line, joints, repairs, pct, trace }], lessons: [...] }
//   table 4.2 (per line), 4.5 (repairs per line), 9.1 (lessons: every non-empty cell is one lesson). Numbers are checked (throws).
// checkSummary(checks, accepted) -> { high, medium, low, held: [curve ids], open: [check ids] }: a high check holds its curves until accepted.
// kmFromJoints(joints, jointM, dprKm) -> { km (3 decimals), dprKm, deltaM (dprKm - km, whole m) }
// minutesOf(from, to) = fieldUtil.span (clock 'hh:mm', past midnight allowed); fmtMinutes(min) -> '11 min' | '5 h 25 min' (never rounded).
// addRemark(remarks, { cell, dpr, text, author, at }) -> remarks + 1 (author is a role, e.g. 'Planner P3'; text and author required).

import { span } from './fieldUtil.js';

export function detectTemplate(labels, templates) {
  const low = (labels || []).map(l => String(l).toLowerCase());
  const t = templates.find(x => low.some(l => l.includes(x.marker)));
  return t ? t.id : null;
}

function revOf(name) {
  const m = /(?:rev\.?\s*|\bR)(\d+)/i.exec(name.replace(/DPR[-_ ]?\d+/i, ''));
  return m ? +m[1] : 0;
}
export function onePerDay(files) {
  const by = new Map(), skipped = [];
  for (const f of files) {
    const name = f.path.split('/').pop(), m = /DPR[-_ ]?(\d+)/i.exec(name);
    if (!m) throw new Error('no DPR number in the file name: ' + f.path);
    const dpr = 'DPR-' + m[1].padStart(3, '0');
    if (/(^|\/)old\//i.test(f.path)) { skipped.push({ path: f.path, reason: 'old/', dpr }); continue; }
    if (!by.has(dpr)) by.set(dpr, []);
    by.get(dpr).push({ ...f, name, rev: revOf(name) });
  }
  const kept = [];
  for (const [dpr, list] of [...by.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    list.sort((a, b) => b.rev - a.rev || (a.time < b.time ? 1 : a.time > b.time ? -1 : 0) || a.name.length - b.name.length);
    kept.push({ dpr, path: list[0].path });
    for (const x of list.slice(1)) skipped.push({ path: x.path, reason: 'duplicate', dpr });
  }
  for (const s of skipped) { const k = kept.find(x => x.dpr === s.dpr); s.kept = k ? k.path : null; }
  return { days: kept.length, kept, skipped };
}

export function pdfPlan(pdfs, nativeDprs = []) {
  const nat = new Set(nativeDprs), out = { read: [], queued: [], native: [] };
  for (const p of pdfs) {
    const m = /DPR[-_ ]?(\d+)/i.exec(p.name), dpr = m ? 'DPR-' + m[1].padStart(3, '0') : null;
    if (dpr && nat.has(dpr)) out.native.push(p.name);
    else if (p.textPages > 0) out.read.push(p.name);
    else out.queued.push(p.name);
  }
  return out;
}

export const ocrField = (value, source) => ({ value, source, cls: 'B', confirmed: false });
export const usableRates = (fields) => fields.filter(f => f.confirmed === true);

function num(s, what) {
  const v = Number(String(s).replace(/,/g, ''));
  if (String(s).trim() === '' || !Number.isFinite(v)) throw new Error(`${what}: not a number: ${s}`);
  return v;
}
export function closeOutRows(doc) {
  const t = (id) => doc.tables.find(x => x.id === id);
  const at = (id, i) => `${doc.file} table ${id} · row ${i + 1}`;
  const rates = (t('4.2') ? t('4.2').rows : []).map((r, i) => ({ line: r[0], km: num(r[1], at('4.2', i)), layDays: num(r[2], at('4.2', i)), joints: num(r[3], at('4.2', i)), prodH: num(r[4], at('4.2', i)), trace: at('4.2', i) }));
  const repairs = (t('4.5') ? t('4.5').rows : []).map((r, i) => {
    const joints = num(r[1], at('4.5', i)), rep = num(r[2], at('4.5', i));
    return { line: r[0], joints, repairs: rep, pct: Math.floor(rep / joints * 1000 + 0.5) / 10, trace: at('4.5', i) };
  });
  const lessons = [];
  (t('9.1') ? t('9.1').rows : []).forEach((r, i) => r.forEach((c, k) => { if (String(c).trim()) lessons.push({ text: c, column: t('9.1').header[k], trace: at('9.1', i) }); }));
  return { rates, repairs, lessons };
}

export function checkSummary(checks, accepted = []) {
  const ok = new Set(accepted), out = { high: 0, medium: 0, low: 0, held: [], open: [] };
  for (const c of checks) {
    if (!(c.sev in out)) throw new Error(`${c.id}: unknown severity ${c.sev}`);
    out[c.sev]++;
    if (c.sev === 'high' && !ok.has(c.id)) { out.open.push(c.id); for (const id of c.curves || []) if (!out.held.includes(id)) out.held.push(id); }
  }
  return out;
}

export function kmFromJoints(joints, jointM, dprKm = null) {
  if (!Number.isInteger(joints) || joints < 0) throw new Error('joints is not a whole number: ' + joints);
  if (!(jointM > 0)) throw new Error('the vessel has no joint length');
  const m = joints * jointM, km = Math.floor(m + 0.5) / 1000;
  return { km, dprKm, deltaM: dprKm == null ? null : Math.floor(dprKm * 1000 - m + 0.5) };
}

export const minutesOf = (from, to) => span(from, to);
export function fmtMinutes(min) {
  if (!Number.isInteger(min) || min < 0) throw new Error('minutes is not a whole number: ' + min);
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h} h${m ? ' ' + m + ' min' : ''}` : `${m} min`;
}

export function addRemark(remarks, r) {
  if (!r || !String(r.text || '').trim()) throw new Error('a remark needs its text');
  if (!String(r.author || '').trim() || !r.at) throw new Error('a remark needs its author role and date');
  if (!r.cell) throw new Error('a remark needs its cell');
  return [...(remarks || []), { cell: r.cell, dpr: r.dpr || null, text: String(r.text).trim(), author: String(r.author).trim(), at: r.at }];
}
