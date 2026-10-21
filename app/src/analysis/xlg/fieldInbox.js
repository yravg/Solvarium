// XLG-100..104 Field report inbox (board 46). Pure: works on file NAMES (relative paths under a watched folder, as a folder picker
// gives them) and on optional probe results (layer, signatures) from io/fieldPdf.js; it never opens, copies, renames or moves a file.
// classify(path) -> { type, cls, no, day, rev, ext, native, signedName, excluded }
//   type from the name pattern and the folder (DPR, MOM, POB, Site memo, RFI, MWS CoA, Handover, Passage plan, Punch list, Video,
//   Subcon DPR, E-mail, Unknown); day from the name, else from the folder ('23 NOV 25', '10-Dec-25', '10_DEC-2025', '2025-12-10',
//   '250612 ...' and '...-250612' as yymmdd); rev 'R<n>' (R0 when a numbered report carries none). Personal-data files (passport, crew
//   certificate, medical, visa, ID card) are excluded and never opened.
// inbox(folders, { probes }) -> { files, excluded, classes, vessels, unknown }; folders: [{ vessel, pkg, files: [path] }]
// records(files) -> [{ key, vessel, type, no, day, files, native, twins }] one record per (vessel, type, day, number by value), native first
// lifecycle(record, probes) -> { states: { path: state }, events } (superseded, native source, signed from the signature, e-mailed, final)
// scans(files, recs) -> per vessel { scans, twin, ocr }; missingDays(recs, vessel, type, from, to) -> ISO days with no record
import { textDate, dayNo, isoOf } from './fieldUtil.js';

const NATIVE = new Set(['xlsx', 'xlsm', 'xls', 'docx', 'doc']);
const VIDEO = new Set(['mp4', 'mov', 'avi', 'mkv']);
const PERSONAL = /passport|crew cert|medical cert|\bvisa\b|id card|identity/i;
const CLASS = { 'Subcon DPR': 'Subcon / inputs', 'E-mail': 'Subcon / inputs', Forecast: 'Subcon / inputs' };
export const CLASSES = ['DPR', 'MOM', 'POB', 'Site memo', 'RFI', 'MWS CoA', 'Handover', 'Passage plan', 'Punch list', 'Video', 'Subcon / inputs', 'Unknown'];

function typeOf(name, folder, ext) {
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
export function dayIn(s) {
  const t = String(s);
  let m = new RegExp(`(\\d{1,2})[\\s_-]+((?:${MON3})[a-z]*)[\\s_-]+(\\d{4}|\\d{2})(?!\\d)`, 'i').exec(t);
  if (m) return textDate(`${m[1]} ${m[2]} ${m[3]}`);
  if ((m = /(\d{4})-(\d{2})-(\d{2})/.exec(t))) return textDate(m[0]);
  if ((m = /^(\d{2})(\d{2})(\d{2})\s/.exec(t)) || (m = /-(\d{2})(\d{2})(\d{2})(?=\.\w+$)/.exec(t))) return textDate(`20${m[1]}-${m[2]}-${m[3]}`);
  return null;
}

export function classify(path) {
  const parts = String(path).split(/[\\/]/), name = parts.pop(), folder = parts.join('/');
  const ext = (/\.([a-z0-9]+)$/i.exec(name) || [, ''])[1].toLowerCase();
  if (PERSONAL.test(name) || PERSONAL.test(folder)) return { path, name, excluded: true };
  const type = typeOf(name, folder, ext);
  const day = type === 'Unknown' ? null : dayIn(name) || dayIn(folder);
  const num = (new RegExp(`\\b(?:DPR|MOM|SM)[-_ ]?(\\d{2,4})`, 'i').exec(name) || /^(?:.*?[-_ ])?(\d{3,4})(?=[-_ .])/.exec(name.replace(/^\d{6}\s/, '')) || [])[1] || null;
  const r = /(?:^|[\s_-])R(\d{1,2})(?=[\s_.-]|$)/.exec(name);
  return { path, name, folder, ext, type, cls: type === 'Unknown' ? 'Unknown' : CLASS[type] || type, day, no: num,
    rev: r ? 'R' + r[1] : (num && /DPR|MOM/.test(type) ? 'R0' : null), native: NATIVE.has(ext), pdf: ext === 'pdf', signedName: /[\s_-]signed\b/i.test(name), excluded: false };
}

export function inbox(folders = [], { probes = {} } = {}) {
  const files = [], excluded = [];
  for (const f of folders) for (const p of f.files || []) {
    const c = classify(p);
    if (c.excluded) { excluded.push({ vessel: f.vessel, path: p }); continue; }
    const pr = probes[p] || {};
    files.push({ ...c, vessel: f.vessel, pkg: f.pkg || '', layer: pr.layer || (c.native ? 'cells' : null), signatures: pr.signatures || [] });
  }
  const classes = Object.fromEntries(CLASSES.map(k => [k, files.filter(f => f.cls === k).length]));
  const vessels = folders.map(f => { const mine = files.filter(x => x.vessel === f.vessel); return { vessel: f.vessel, pkg: f.pkg || '', files: mine.length, days: new Set(mine.filter(x => x.type === 'DPR' && x.day).map(x => x.day)).size, scans: mine.filter(x => x.layer === 'image').length }; });
  return { files, excluded, classes, vessels, typed: files.filter(f => f.type !== 'Unknown' && f.day).length, unknown: files.filter(f => f.type === 'Unknown' || !f.day) };
}

const numKey = (n) => (n == null ? '' : String(+n === +n ? +n : n));
export function records(files) {
  const map = new Map();
  for (const f of files) {
    if (f.type === 'Unknown' || !f.day) continue;
    const t = f.type === 'E-mail' ? 'DPR' : f.type, key = [f.vessel, t, f.day, numKey(f.no)].join('|');
    if (!map.has(key)) map.set(key, { key, vessel: f.vessel, type: t, no: f.no, day: f.day, files: [] });
    map.get(key).files.push(f);
  }
  return [...map.values()].map(r => {
    r.files.sort((a, b) => (b.native - a.native) || (revNo(b) - revNo(a)) || (a.path < b.path ? -1 : 1));
    const natives = r.files.filter(f => f.native), top = natives.length ? Math.max(...natives.map(revNo)) : -1;
    return { ...r, native: natives[0] || null, twins: natives.filter(f => revNo(f) === top).length };
  });
}
const revNo = (f) => (f.rev ? +f.rev.slice(1) : 0);

export function lifecycle(rec) {
  const states = {}, events = [];
  const natives = rec.files.filter(f => f.native), top = natives.length ? Math.max(...natives.map(revNo)) : -1;
  for (const f of rec.files) {
    if (f.type === 'E-mail') { states[f.path] = 'E-mailed'; continue; }
    if (f.native) states[f.path] = revNo(f) < top ? 'Superseded' : 'Native source';
    else if (f.signatures.length || f.signedName) states[f.path] = 'Signed';
    else states[f.path] = revNo(f) < top ? 'Superseded' : 'Final';
  }
  const nat = rec.native;
  if (nat) events.push({ state: nat.rev || 'R0', what: 'Draft from ' + nat.ext, at: nat.modified || null });
  const signed = rec.files.find(f => f.signatures.length);
  if (signed) signed.signatures.forEach((s, i, all) => events.push({ state: `Signed ${i + 1}/${all.length}`, what: s.name || '', at: s.when || null }));
  if (signed || rec.files.some(f => f.signedName)) events.push({ state: 'Final', what: nat ? `${nat.ext} gives data, pdf proves signatures` : 'signed pdf only' });
  return { states, events };
}

export function scans(files, recs) {
  const twinOf = new Map(); for (const r of recs) for (const f of r.files) twinOf.set(f.path, !!r.native);
  const out = {};
  for (const f of files.filter(x => x.layer === 'image')) {
    const v = out[f.vessel] || (out[f.vessel] = { scans: 0, twin: 0, ocr: 0 });
    v.scans++; if (twinOf.get(f.path)) v.twin++; else v.ocr++;
  }
  return out;
}

export function missingDays(recs, vessel, type, from, to) {
  const have = new Set(recs.filter(r => r.vessel === vessel && r.type === type).map(r => r.day)), out = [];
  for (let d = dayNo(from); d <= dayNo(to); d++) if (!have.has(isoOf(d))) out.push(isoOf(d));
  return out;
}
