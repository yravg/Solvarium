// Spider Project native .sprj -> the Spider JSON export shape that spiderToProject reads. Pure, no DOM, no Node modules, runs in the browser (no upload).
// A port of sprj2json v1.4 (Python, E:/devReference/Spider Import/Claude chat file; evidence in Solvarium-SPRJ-Import-PRD v1.4.html): 152 of 152
// probe files and 11 earlier files decode, scheduling inputs equal Spider's own export tables. The format has no public specification; the reader
// is a research aid: it checks magic and structure, counts rows per table, and names what it could not read in `_decoder` (status OK / WARN / ERROR).
// Not stored in a .sprj, so never invented: start / finish dates, DurPlan of a Productivity activity (Spider calculates them).
import KNOWLEDGE from './sprjKnowledge.js';

export const SPRJ_MAGIC = 0x2E539A16;
export const SPRJ_DECODER_VERSION = '1.4';
/** true when the bytes start with the .sprj magic */
export const isSprj = (b) => b.length >= 64 && ((b[0] | b[1] << 8 | b[2] << 16 | b[3] << 24) >>> 0) === SPRJ_MAGIC;

class Bad extends Error {}
let dec = new TextDecoder('windows-1252'); // strings are bytes in a code page the file does not declare; cp1252 = what Spider's JSON export shows
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const u16 = (b, p) => view(b).getUint16(p, true);
const u32 = (b, p) => view(b).getUint32(p, true);
const text = (b, from, n) => dec.decode(b.subarray(from, from + n));
const mod = (a, n) => ((a % n) + n) % n;
const lat = (b) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return s; };

function readTag(b, p, limit) {
  if (p + 4 > limit) throw new Bad('eof');
  const v = view(b), tag = v.getUint16(p, true), typ = v.getUint16(p + 2, true), lo = typ & 0x0F;
  let val, q;
  try {
    if (lo === 5) { const n = v.getUint16(p + 4, true); val = text(b, p + 6, n); q = p + 6 + n; }
    else if (lo === 3) { val = v.getInt32(p + 4, true); q = p + 8; }
    else if (lo === 4) { val = v.getUint32(p + 4, true); q = p + 8; }
    else if (lo === 1) { val = v.getFloat64(p + 4, true); q = p + 12; }
    else if (lo === 0x0C) {
      const n = v.getUint32(p + 4, true);
      if (n > 5000) throw new Bad('array');
      val = []; for (let i = 0; i < n; i++) val.push(v.getUint32(p + 8 + 4 * i, true));
      q = p + 8 + 4 * n;
    } else throw new Bad('type ' + typ.toString(16));
  } catch (e) { throw e instanceof Bad ? e : new Bad('truncated'); }
  if (q > limit) throw new Bad('overrun');
  return [tag, typ, val, q];
}
function readTags(b, p, limit, count) {
  const out = [];
  for (let i = 0; i < count; i++) { const [tag, typ, v, q] = readTag(b, p, limit); out.push([tag, typ, v]); p = q; }
  return [out, p];
}

// ---------------------------------------------------------------- dictionary: runs of contiguous 0x67 entries
function parseDictionaries(b, s) {
  const entries = [], entryRe = /\x67\x00([\x24-\xb4])\x00\x00\x00[\x01\x02]\x00\x05\x00/gs, tailRe = /(..)(..)\x0a(....)\x04(..)/gs;
  for (const m of s.matchAll(entryRe)) {
    const p = m.index;
    if (b[p + 2] % 12) continue;
    let q = p + 6, code, cap, n;
    try {
      n = u16(b, q + 4); code = text(b, q + 6, n); q += 6 + n;
      n = u16(b, q + 4); cap = text(b, q + 6, n); q += 6 + n;
      if (b[p + 6] === 2) [code, cap] = [cap, code]; // some files write the caption (string tag 2) before the code (tag 1)
    } catch { continue; }
    tailRe.lastIndex = q;
    const t = tailRe.exec(s);
    if (!t) continue;
    const tag = u16(b, t.index), typ = u16(b, t.index + 2), enums = [];
    let r = t.index + t[0].length;
    while (r + 4 <= b.length && !(b[r] === 0xff && b[r + 1] === 0xff && b[r + 2] === 0xff && b[r + 3] === 0x7f)) {
      n = u16(b, r); enums.push(text(b, r + 2, n)); r += 2 + n;
    }
    r += 4;
    entries.push({ off: p, end: r, code, caption: cap, tag, typ, enums, hdr: b[p + 2] });
  }
  const dicts = []; let cur = [];
  for (const e of entries) {
    if (cur.length && e.off !== cur[cur.length - 1].end) { dicts.push(cur); cur = []; }
    cur.push(e);
  }
  if (cur.length) dicts.push(cur);
  return { dicts, entries };
}

// ------------------------------------------------------------------- tables: header `kind 00 0a|2a <4N> 04 xx xx`, then N records
const TRAILER = '\x01\x00\x00\x00\x00\x10\x10\x00\x0a'; // 17-byte preamble of the next dictionary; 3 more bytes belong to it

function findTables(b, s) {
  const out = [], re = /([\x60-\xb0])\x00[\x0a\x2a](....)\x04(..)/gs, at = /([\x60-\xb0])\x00[\x0a\x2a](....)\x04(..)/sy;
  for (const m of s.matchAll(re)) {
    const n4 = u32(b, m.index + 3);
    if (n4 === 0 || n4 % 4 || n4 > 80000) continue;
    const p = m.index + m[0].length;
    if (p + 6 > b.length) continue;
    const kind = u16(b, p), ln = u32(b, p + 2);
    if (!(kind >= 0x60 && kind <= 0xB0) || ln === 0 || ln % 12 || ln > 0x4000) continue;
    if (kind === 0x67 && b[p + 6] === 0 && b[p + 7] === 0 && b[p + 8] === 1 && b[p + 9] === 0) continue; // a field-dictionary entry, not a table
    at.lastIndex = p; if (at.test(s)) continue; // wrapper header, the real one follows
    out.push({ off: m.index, n: n4 / 4, start: p, kind });
  }
  return out;
}

function segmentRecords(b, s, tbl, limit) {
  const { kind, n } = tbl, recs = [];
  let p = tbl.start;
  while (recs.length < n && p + 6 <= limit && u16(b, p) === kind) {
    const ln = u32(b, p + 2);
    let tags, q;
    try { [tags, q] = readTags(b, p + 6, limit, ln / 12); } catch (e) { if (e instanceof Bad) break; throw e; }
    let r = q + 4, nxt = null;
    while (r + 6 < limit) {
      if (u16(b, r) === kind && u16(b, r + 4) === 0) {
        const L = u32(b, r + 2);
        if (L && L % 12 === 0 && L < 0x4000) {
          try { readTags(b, r + 6, limit, L / 12); nxt = r; break; } catch (e) { if (!(e instanceof Bad)) throw e; }
        }
      }
      r++;
    }
    recs.push({ off: p, tags, marker: b.subarray(q, q + 4), blobOff: q + 4, end: nxt });
    if (nxt === null) break;
    p = nxt;
  }
  for (const r of recs) {
    let e;
    if (r.end) e = r.end;
    else { // last record: ends where the next dictionary preamble starts
      const lim = Math.max(limit, r.blobOff), i = s.indexOf(TRAILER, r.blobOff), p2 = i >= 0 && i + TRAILER.length <= lim ? i : -1;
      e = p2 >= 0 ? Math.max(r.blobOff, p2 - 4) : r.blobOff;
      r.lastBlobFound = p2 >= 0;
    }
    r.blob = b.subarray(r.blobOff, e);
  }
  return recs;
}

// ---------------------------------------------------------------- formatting
const pad = (n) => String(n).padStart(2, '0');
export function fmtTime(t) {
  const d = new Date(t * 1000);
  return pad(d.getUTCMonth() + 1) + '/' + pad(d.getUTCDate()) + '/' + pad(d.getUTCFullYear() % 100) + '  ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds());
}
const parseTime = (str) => {
  const m = /(\d\d)\/(\d\d)\/(\d\d)\s+(\d\d):(\d\d):(\d\d)/.exec(str);
  if (!m) return NaN;
  return Date.UTC(2000 + +m[3], +m[1] - 1, +m[2], +m[4], +m[5], +m[6]) / 1000;
};
const fmtNum = (v) => (v !== v ? '' : String(Number(v.toPrecision(15))));
const fmtValue = (v, typ) => {
  const lo = typ & 0x0F;
  return lo === 1 ? fmtNum(v) : lo === 3 ? String(v) : lo === 4 ? fmtTime(v) : lo === 0x0C ? v.map(fmtTime) : v;
};

// ------------------------------------------------------------------ project
function decodeProject(b) {
  let p = 4, n = u32(b, p);
  const signature = text(b, p + 4, n); p += 4 + n;
  const formatVersion = u32(b, p); p += 4;
  n = u32(b, p); const projectName = text(b, p + 4, n); p += 4 + n;
  for (let off = p; off < Math.min(p + 4000, b.length - 8); off++) { // the project tag block follows a variable-length preamble (notes, flags)
    const L = u32(b, off);
    if (L && L % 12 === 0 && L < 2400) {
      try {
        const [tags] = readTags(b, off + 4, b.length, L / 12);
        if (tags.some(([t, ty]) => t === 0x47 && (ty & 0xF) === 5)) return { signature, formatVersion, projectName, tags };
      } catch (e) { if (!(e instanceof Bad)) throw e; }
    }
  }
  return { signature, formatVersion, projectName, tags: [] };
}

function decodeFile(b) {
  const s = lat(b), proj = decodeProject(b), { dicts, entries } = parseDictionaries(b, s), userfields = {};
  for (const e of entries) if (e.tag >= 0xFC00 || ((e.typ & 0xFF) === 5 && (e.typ >> 8) === 1)) userfields[e.tag] = e; // a user field is a dictionary entry whose tag is its value tag in every record
  const starts = dicts.map((d, i) => [d[0].off, i]).sort((a, c) => a[0] - c[0] || a[1] - c[1]), tables = [];
  for (const t of findTables(b, s)) {
    const nxt = starts.find(([o, i]) => o > t.off && !dicts[i][0].code.startsWith('f_prm'));
    if (!nxt) continue;
    t.records = segmentRecords(b, s, t, nxt[0]);
    t.dict = dicts[nxt[1]];
    tables.push(t);
  }
  return { project: proj, dicts, entries, userfields, tables };
}

// ----------------------------------------------------------------- assemble
const KIND_KEY = { 111: 'activities', 113: 'resources', 117: 'weeks', 116: 'calendars', 114: 'links', 115: 'assigns', 130: 'costs', 131: 'performance',
  171: 'monteCarlo', 172: 'actionsLog', 142: 'accessRights', 146: 'excepts', 153: 'reports', 156: 'printTemplates', 137: 'teams', 103: 'userFields',
  169: 'layouts', 112: 'materials', 136: 'resourcesSkills', 126: 'costCenters', 135: 'resourcesMults', 134: 'resCenters', 143: 'users', 167: 'areas', 141: 'trendsProbability' };
const REPEAT_KIND = { 137: ['teams', 'assignsResourcesMults', 'assignsResourcesSkills'] }; // a kind that occurs several times: named in order of appearance
const STRUCT_ORDER = ['wbsCont', 'obsCont', 'rbsCont', 'mbsCont', null, null];
const CORE_TAGS = { '1,5': 'Code', '2,5': 'Name', '25,5': 'Calen' };
// scheduling inputs that stay absent unless `assume` (nine have no non-default sample in the probe pack, so the file cannot show where they are stored)
const NO_DEFAULT = new Set(['DPH', 'Alap', 'Split', 'TypeSF', 'LagUnit', 'LagType', 'Severity', 'Variable', 'f_ContinuousWork', 'f_TakeInSched', 'f_InterruptNotLong',
  'f_InterruptNotLongUnit', 'f_InterruptNotLongDur', 'f_UsePercProdAssign', 'f_Adjusted', 'f_BrokenLink', 'f_BrokenLink2', 'f_Aggregated', 'CalcDif', 'MultSpend']);
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const hm = (sec) => Math.floor(sec / 3600) + ':' + pad(Math.floor(mod(sec, 3600) / 60));
const blobInts = (blob) => { const n = blob.length >> 2, v = view(blob), out = []; for (let i = 0; i < n; i++) out.push(v.getInt32(i * 4, true)); return out; };

function rowsOf(d, t) {
  const dic = new Map(), order = new Map();
  for (const e of t.dict) {
    if (!dic.has(e.tag + ',' + e.typ)) dic.set(e.tag + ',' + e.typ, e.code);
    if (!dic.has(e.tag + ',' + (e.typ & 0x0F))) dic.set(e.tag + ',' + (e.typ & 0x0F), e.code);
  }
  t.dict.forEach((e, i) => { if (!order.has(e.code)) order.set(e.code, i); });
  return t.records.map((r) => {
    const row = {}, uvals = {}, left = {};
    // a value tag is stored several times with different flag bits (0x1001 plan, 0x5001 / 0x6001 ...): the exact (tag, type) entry wins
    const exact = new Set(); for (const [tag, typ] of r.tags) if (dic.has(tag + ',' + typ)) exact.add(dic.get(tag + ',' + typ));
    for (const [tag, typ, v] of r.tags) {
      let code = dic.get(tag + ',' + typ);
      if (code === undefined && !((typ >> 8) === 1 && (typ & 0x0F) === 5)) {
        code = dic.get(tag + ',' + (typ & 0x0F));
        if (code !== undefined && (exact.has(code) || code in row)) continue;
      }
      if (code !== undefined) row[code] = fmtValue(v, typ);
      else if (d.userfields[tag] && (typ & 0x0F) === (d.userfields[tag].typ & 0x0F)) uvals[d.userfields[tag].code] = fmtValue(v, typ);
      else if (tag >= 0x3F00 && tag < 0x4000) ((left.costs ||= {})[tag - 0x3F00] ||= {})[typ] = v;
      else if (tag >= 0x7000 && tag < 0x7100) ((left.mats ||= {})[tag - 0x7000] ||= {})[typ] = v;
      else left['tag_' + tag.toString(16).toUpperCase() + '_' + typ.toString(16).toUpperCase()] = fmtValue(v, typ);
    }
    const sorted = Object.fromEntries(Object.entries(row).sort((a, c) => (order.get(a[0]) ?? 9999) - (order.get(c[0]) ?? 9999)));
    return [sorted, uvals, left, r];
  });
}

function decodeRows(d, t, keyname) {
  return rowsOf(d, t).map(([row, user, left, rec]) => {
    for (const [tag, typ, v] of rec.tags) {
      const c = CORE_TAGS[tag + ',' + typ];
      if (c && !(c in row) && !(c === 'Code' && keyname === 'links')) row[c] = v;
    }
    if (keyname === 'activities') {
      // marker byte 0: bit 1 ALAP, bits 2-3 duration type (0 Duration, 4 Productivity, 8 Hammock, 12 Milestone); Split is a string tag 0x58 present only when Yes
      row.DPH = { 0: 'Duration', 4: 'Productivity', 8: 'Hammock', 12: 'Milestone' }[rec.marker[0] & 0x0C];
      row.Alap = rec.marker[0] & 0x02 ? 'ALAP' : 'ASAP';
      row.Split = 'Split' in row ? 'Yes' : 'No';
    } else if (keyname === 'links') {
      // byte 0: bits 4-5 link type, bit 0 volume lag (else time), bit 1 unit (% of volume / Day), bit 2 Strict; f_Double is a string tag present only on double links
      const b0 = rec.marker[0], dbl = 'f_Double' in row;
      const mv = { TypeSF: ['Finish-Start', 'Start-Start', 'Finish-Finish', 'Start-Finish'][(b0 >> 4) & 3], LagType: b0 & 1 ? 'Volume' : 'Time',
        LagUnit: b0 & 1 ? (b0 & 2 ? '% of volume' : 'Unit of volume') : (b0 & 2 ? 'Day' : 'Hour'), Severity: b0 & 4 ? 'Strict' : 'Not earlier than' };
      // a dependency Spider generated in a levelling (f_ResourLink Yes, not used in scheduling): byte 0 bit 6 and byte 1 bit 0 (+ AssIndex 20000), set on all
      // 12 such links of Bridge_link.001 and on no other link of the 159 probe files. ASSUMED: one sample file, so which bit is which flag cannot be separated.
      if (b0 & 0x40) mv.f_ResourLink = 'Yes';
      if (rec.marker[1] & 0x01) mv.f_UseInSched = 'No';
      for (const [f, v] of Object.entries(mv)) if (!(f in row)) row[f] = v;
      row.f_Double = dbl ? 'Yes' : 'No';
      if (dbl && !('f_LagUnit2' in row)) row.f_LagUnit2 = mv.LagUnit; // ASSUMED: an absent second unit equals the first (CPM27: both Day, export f_LagUnit2 Day; the knowledge default Hour is wrong there)
    } else if (keyname === 'assigns') {
      row.Variable = rec.marker[0] & 0x02 ? 'Yes' : 'No';
      if (!('Load' in row)) row.Load = '0'; // no Load stored: Spider reports LoadPlan 0 and the assignment books nothing (probes RSC09 / RSC40 / RSC41)
    }
    if (row.DPH === undefined) delete row.DPH;
    for (const k of ['tag_1_5', 'tag_2_5', 'tag_19_5']) delete left[k];
    return { row, user, left, blob: blobInts(rec.blob), marker: rec.marker };
  });
}

/**
 * bytes: Uint8Array of a .sprj. opts: { name?, encoding? ('windows-1252' default, 'windows-1251' reads the Russian templates), assume? (default true:
 * fill the nine scheduling flags no file shows with Spider's default and list them in _decoder.defaulted) }.
 * -> the Spider JSON shape (activities, resources, links, assigns, calendars, weeks, days ...) plus `_sprj` (file facts) and `_decoder` (status, errors, warnings).
 * Throws Error('not a Spider Project file') on a wrong magic.
 */
export function sprjToSpiderJSON(bytes, opts = {}) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), assume = opts.assume !== false;
  if (!isSprj(b)) throw new Error('not a Spider Project file (bad magic)');
  dec = new TextDecoder(opts.encoding || 'windows-1252');
  const d = decodeFile(b), K = KNOWLEDGE, out = {};
  for (const k of K.keys) out[k] = [];
  out.actionsLog = [];
  const pr = d.project, pt = new Map(pr.tags.map(([t, ty, v]) => [t, v])), ptag = (t, dflt = '') => (pt.has(t) ? pt.get(t) : dflt);
  out._sprj = { file: opts.name || '', signature: pr.signature, format_version: pr.formatVersion, project_version: ptag(0x43, null),
    data_date: pt.has(0x53) ? fmtTime(ptag(0x53)) : null, saved: pt.has(0x2d9) ? fmtTime(ptag(0x2d9)) : null,
    scenario_projects: [0x6b, 0x177, 0x17a].filter((t) => pt.has(t)).map((t) => ptag(t)) };
  const proj = { Code: ptag(0x47) || String(opts.name || '').split('.')[0], Version: String(ptag(0x43, pr.formatVersion)), Name: ptag(0x2) || pr.projectName };
  if (pt.has(0x53)) proj.CurTime = ptag(0x53);
  if (pt.has(0x54)) proj.DirTime = ptag(0x54); // target finish, unix seconds like CurTime (probes CPM24 / MODE02)
  if (pt.has(0x269)) proj.dataChanged = ptag(0x269);
  out.project = proj;
  for (const st of ['wbs', 'rbs', 'obs', 'mbs']) out[st] = [{ Code: 'struct_main', Name: 'Structure Main' }];

  const named = {}, repI = {};
  let structI = 0;
  for (const t of d.tables) {
    let k = KIND_KEY[t.kind];
    if (REPEAT_KIND[t.kind]) { const i = repI[t.kind] || 0; repI[t.kind] = i + 1; k = REPEAT_KIND[t.kind][i] || null; }
    if (t.kind === 118) { k = (structI < STRUCT_ORDER.length ? STRUCT_ORDER[structI] : null) || 'structure_' + (structI + 1); structI++; }
    if (k) named[k] = decodeRows(d, t, k);
  }
  const codeOf = (key, i, field = 'Code') => ((named[key] || [])[i] || { row: {} }).row[field] ?? '';
  for (const r of named.links || []) {
    const bl = r.blob;
    if (bl.length >= 2) Object.assign(r.row, { PredCode: codeOf('activities', bl[0]), SuccCode: codeOf('activities', bl[1]), PredName: codeOf('activities', bl[0], 'Name'), SuccName: codeOf('activities', bl[1], 'Name') });
  }
  for (const r of named.assigns || []) {
    const bl = r.blob;
    if (bl.length >= 2) Object.assign(r.row, { OperCode: codeOf('activities', bl[0]), ResCode: codeOf('resources', bl[1]), OperName: codeOf('activities', bl[0], 'Name'), ResName: codeOf('resources', bl[1], 'Name') });
  }
  // teams: blob [0, 0xC0000000+k, 0] -> activity k (no resource); blob [4, n, ...] -> assignment n (its activity)
  const acts = named.activities || [], asg = named.assigns || [];
  let last = null;
  for (const r of named.teams || []) {
    const bl = r.blob, ref = bl.filter((x) => x >= -0x40000000 && x < -0x40000000 + acts.length);
    let op = null;
    if (ref.length) { const a = acts[ref[0] + 0x40000000].row; op = [a.Code ?? '', a.Name ?? '']; }
    else if (bl.length >= 2 && bl[0] === 4 && bl[1] >= 0 && bl[1] < asg.length) { const a = asg[bl[1]].row; op = [a.OperCode ?? '', a.OperName ?? '']; }
    else if (!bl.length) op = last || ['', ''];
    if (op) { last = op; [r.row.OperCode, r.row.OperName] = op; }
  }
  // an assignment belongs to the team of its activity (Spider's TeamCode)
  const teamOf = new Map(); for (const r of named.teams || []) if (r.row.OperCode && !teamOf.has(r.row.OperCode)) teamOf.set(r.row.OperCode, r.row.Code ?? '');
  for (const r of asg) if (teamOf.has(r.row.OperCode)) r.row.TeamCode = teamOf.get(r.row.OperCode);
  // pool assignments (kind 137 occurs once per kind present, so a file with only skill assignments holds ONE table whatever the order): a row goes to
  // the table of its pool code; blob [..., activity index, 0] names its activity (265 of 266 skill rows and 365 of 408 multi-resource rows of the readable probes agree
  // with the assignments of that activity; the rest are the mislabelled single tables fixed here)
  {
    const mults = new Set((named.resourcesMults || []).map((r) => r.row.Code)), skills = new Set((named.resourcesSkills || []).map((r) => r.row.Code));
    const rows = [...(named.assignsResourcesMults || []), ...(named.assignsResourcesSkills || [])];
    named.assignsResourcesMults = []; named.assignsResourcesSkills = [];
    for (const r of rows) {
      const a = acts[r.blob[r.blob.length - 2]];
      if (a) { r.row.OperCode = a.row.Code ?? ''; r.row.OperName = a.row.Name ?? ''; if (teamOf.has(r.row.OperCode)) r.row.TeamCode = teamOf.get(r.row.OperCode); }
      (skills.has(r.row.Code) && !mults.has(r.row.Code) ? named.assignsResourcesSkills : named.assignsResourcesMults).push(r);
    }
  }
  // performance rows: marker byte 1 = 0x40 an activity row (blob: 4, activity index, ...), 0xC0 an assignment row (blob: 4, assignment index, ...)
  const derived = new Map();
  for (const r of named.performance || []) {
    const bl = r.blob, w = r.row;
    if (bl.length >= 2 && bl[0] === 4) {
      if (r.marker[1] === 0x40) {
        w.OperCode = codeOf('activities', bl[1]); w.OperName = codeOf('activities', bl[1], 'Name');
        if (!derived.has(w.OperCode)) derived.set(w.OperCode, { starts: [], fins: [], dur: 0, vol: 0, undated: 0 });
        const a = derived.get(w.OperCode);
        const s0 = parseTime(w.Start), f0 = parseTime(w.Fin); // a row without dates adds nothing to the actuals
        if (s0 === s0 && f0 === f0) { a.starts.push(s0); a.fins.push(f0); a.dur += Number(w.Dur ?? 0); a.vol += Number(w.Vol ?? 0); } else a.undated++;
      } else if (bl[1] < asg.length) for (const k of ['OperCode', 'OperName', 'ResCode', 'ResName']) w[k] = asg[bl[1]].row[k] ?? '';
    }
  }
  // actuals as Spider's JSON export shows them: any performance row sets FactStart / DurFact / VolFact; FactFin only when no work is left (DurPlan and
  // VolPlan hold the work REMAINING, so an Active activity keeps them and has no FactFin, a Complete one has neither)
  const actuals = {};
  for (const r of named.activities || []) {
    const a = derived.get(r.row.Code);
    if (!a || !a.starts.length) continue;
    const o = { FactStart: fmtTime(Math.min(...a.starts)), DurFact: fmtNum(a.dur), VolFact: fmtNum(a.vol) };
    if (!(Number(r.row.DurPlan) > 0 || Number(r.row.VolPlan) > 0)) o.FactFin = fmtTime(Math.max(...a.fins));
    actuals[r.row.Code] = o;
    Object.assign(r.row, o);
  }

  // weeks -> days ; calendars -> weekCode / exceptions
  const days = [];
  for (const r of named.weeks || []) {
    const bl = r.blob, w = r.row, secs = bl.slice(3), tot = {}, split = new Set();
    if (!secs.length) { // no seconds blob: the working time is stored as text, e.g. MonTime = " 8:00 - 18:00; "
      WEEKDAYS.forEach((wd, dn) => {
        for (const m of String(w[wd + 'Time'] ?? '').matchAll(/(\d+):(\d\d)\s*-\s*(\d+):(\d\d)/g)) days.push({ WeekCode: w.Code ?? '', DayNumber: String(dn + 1), Start: hm(+m[1] * 3600 + +m[2] * 60), Fin: hm(+m[3] * 3600 + +m[4] * 60) });
      });
    }
    for (let i = 0; i + 1 < secs.length; i += 2) {
      const s0 = secs[i], s1 = secs[i + 1];
      let spans;
      if (mod(s0, 86400) === 0 && s1 - s0 >= 7 * 86400 && mod(s1, 86400) === 0) spans = [1, 2, 3, 4, 5, 0, 6].map((dn) => [dn, 0, 86400]); // continuous week
      else {
        const dn = Math.floor(s0 / 86400), a0 = mod(s0, 86400), a1 = s1 - dn * 86400;
        // a shift across midnight (Mon 20:00-28:00) is two day rows in Spider's own export (Mon 20:00-24:00, Tue 00:00-04:00) and the week hours follow the split
        if (a1 > 86400) { spans = [[dn, a0, 86400], [(dn + 1) % 7, 0, a1 - 86400]]; split.add(dn).add((dn + 1) % 7); } else spans = [[dn, a0, a1]];
      }
      for (const [dn, a0, a1] of spans) {
        days.push({ WeekCode: w.Code ?? '', DayNumber: String(dn + 1), Start: hm(a0), Fin: hm(a1) });
        tot[dn] = (tot[dn] || 0) + (a1 - a0) / 3600;
      }
    }
    for (const [dn, h] of Object.entries(tot).sort((a, c) => a[0] - c[0])) if (split.has(+dn) || !(WEEKDAYS[mod(+dn, 7)] in w)) w[WEEKDAYS[mod(+dn, 7)]] = fmtNum(h);
  }
  out.days = days;
  const calExc = [], excRows = named.excepts || [];
  for (const r of named.calendars || []) {
    const bl = r.blob, w = r.row;
    if (bl.length >= 3) {
      const wk = bl[1] >= 0 && bl[1] < (named.weeks || []).length ? codeOf('weeks', bl[1]) : '';
      if (wk) { w.WeekCode = wk; w.WeekName = codeOf('weeks', bl[1], 'Name'); }
      const ex = bl.slice(3).filter((x) => x >= 0 && x < excRows.length);
      if (ex.length) {
        w.ContentCodes = ex.map((x) => excRows[x].row.Code ?? '').join('|');
        w.ContentNames = ex.map((x) => excRows[x].row.Name ?? '').join('|');
        for (const x of ex) calExc.push({ Except: excRows[x].row.Code ?? '', Calen: w.Code ?? '' });
      }
    }
  }
  out.calendarsExcepts = calExc;

  // user fields: the definitions are dictionary entries (tag = value tag, type low nibble 1 numeric / 4 date / 5 text; an enum list makes it enumerable)
  const ufs = Object.values(d.userfields).sort((a, c) => a.tag - c.tag);
  if (ufs.length) named.userFields = ufs.map((e) => ({ row: { Code: e.code, Name: e.caption, Type: e.enums.length ? 'Enumerable' : { 1: 'Numerical', 4: 'Date' }[e.typ & 0x0F] || 'Text' } }));
  out.fieldsEnumerableValues = ufs.flatMap((e) => e.enums.map((v) => ({ Code: e.code, Value: v, ObjType: 'O' })));
  // cost sub tables: tag 0x3F00+n; n is NOT the row order of the cost table but the low half of the cost record's blob[1] minus 0x3F00 (a deleted
  // cost leaves a gap). Value tags (checked against the JSON exports of the same projects): 0x1001 Plan, 0x2001 Fact (what was spent; NOT a fixed
  // input), 0x0001 Fix input, 0x3401 Hour input (resources), 0x4401 PerVolume input (the 0x41 / 0x81 / 0xC1 twins are the Pes / Exp / Opt copies).
  const costCodes = new Map((named.costs || []).map((r, i) => [r.blob.length > 1 ? (r.blob[1] & 0xFFFF) - 0x3F00 : i, r.row.Code ?? '']));
  const costRows = (src, mk) => {
    const rows = [];
    for (const r of named[src] || []) {
      for (const [n, vals] of Object.entries(r.left.costs || {})) {
        const o = mk(r.row, costCodes.get(+n) ?? String(n)), plan = vals[0x1001];
        o.Plan = fmtNum(plan ?? 0);
        if (0x2001 in vals) o.Fact = fmtNum(vals[0x2001]);
        o.Total = fmtNum((plan ?? 0) + (vals[0x2001] ?? 0));
        if (1 in vals) o.Fix = fmtNum(vals[1]);
        if (0x3401 in vals) o.Hour = fmtNum(vals[0x3401]);
        if (0x4401 in vals) o.PerVolume = fmtNum(vals[0x4401]);
        rows.push(o);
      }
    }
    return rows;
  };
  out.activitiesCosts = costRows('activities', (w, c) => ({ OperCode: w.Code ?? '', CostCode: c }));
  out.assignsCosts = costRows('assigns', (w, c) => ({ OperCode: w.OperCode ?? '', CostCode: c, ResCode: w.ResCode ?? '' }));
  out.resourcesCosts = costRows('resources', (w, c) => ({ ResCode: w.Code ?? '', CostCode: c }));
  out.teamsCosts = costRows('teams', (w, c) => ({ OperCode: w.OperCode ?? '', CostCode: c, TeamCode: w.Code ?? '' }));
  out.userFieldsValues = [];
  for (const [key, ot] of [['activities', 'O'], ['resources', 'R']]) for (const r of named[key] || []) for (const [code, val] of Object.entries(r.user)) out.userFieldsValues.push({ Code: code, ObjCode: r.row.Code ?? '', Value: val, Total: val, ObjType: ot });

  // material sub tables: tag 0x7000+m, m = row of the materials table (same idea as the cost sub tables). 0x1001 Plan, 0x2001 Fact, 0x3401 Hour input
  // (resources), 0x4401 PerVolume input (activities); the 0x..41 / 0x..81 / 0x..C1 twins are the Pes / Exp / Opt copies.
  const matCode = (m) => codeOf('materials', m);
  const matRows = (src, mk) => {
    const rows = [];
    for (const r of named[src] || []) {
      for (const [m, vals] of Object.entries(r.left.mats || {})) {
        const o = mk(r.row, matCode(+m)), plan = vals[0x1001], fact = vals[0x2001];
        for (const [t, k] of [[0x3401, 'Hour'], [0x3441, 'HourPes'], [0x3481, 'HourExp'], [0x34C1, 'HourOpt'], [0x4401, 'PerVolume'], [0x4441, 'PerVolumePes'], [0x4481, 'PerVolumeExp'], [0x44C1, 'PerVolumeOpt']]) if (t in vals) o[k] = fmtNum(vals[t]);
        // 0x0001 Fix input (a supply is a negative Fix, probes MAT02..MAT05): a file that stores only the input has no Plan, the planned amount is then the Fix
        for (const [t, k] of [[1, 'Fix'], [65, 'FixPes'], [129, 'FixExp'], [193, 'FixOpt']]) if (t in vals) o[k] = fmtNum(vals[t]);
        if (plan !== undefined) o.Plan = fmtNum(plan); else if (1 in vals) o.Plan = o.Fix;
        if (fact !== undefined) o.Fact = fmtNum(fact);
        o.Total = fmtNum((plan ?? vals[1] ?? 0) + (fact ?? 0));
        if (plan !== undefined || fact !== undefined || 1 in vals || 0x3401 in vals || 0x4401 in vals) rows.push(o);
      }
    }
    return rows;
  };
  out.resourcesMaterials = matRows('resources', (w, c) => ({ ResCode: w.Code ?? '', MatCode: c }));
  out.activitiesMaterials = matRows('activities', (w, c) => ({ OperCode: w.Code ?? '', MatCode: c }));
  out.assignsMaterials = matRows('assigns', (w, c) => ({ OperCode: w.OperCode ?? '', MatCode: c, ResCode: w.ResCode ?? '' }));
  out.teamsMaterials = matRows('teams', (w, c) => ({ OperCode: w.OperCode ?? '', MatCode: c, TeamCode: w.Code ?? '' }));
  out.wbsMaterials = matRows('wbsCont', (w, c) => ({ PhaseCode: w.Code ?? '', MatCode: c, StructCode: 'struct_main' }));
  out.obsMaterials = matRows('obsCont', (w, c) => ({ PhaseCode: w.Code ?? '', MatCode: c, StructCode: 'struct_main' }));
  // the price of a material per cost: the material record's cost sub table, Fix (+ the Pes / Exp / Opt copies)
  out.materialsCosts = (named.materials || []).flatMap((r) => Object.entries(r.left.costs || {}).filter(([, v]) => 1 in v)
    .map(([n, v]) => ({ MatCode: r.row.Code ?? '', CostCode: costCodes.get(+n) ?? String(n), Fix: fmtNum(v[1]), FixPes: fmtNum(v[65] ?? v[1]), FixExp: fmtNum(v[129] ?? v[1]), FixOpt: fmtNum(v[193] ?? v[1]) })));

  // Cont tables live inside the blobs of their parent rows: a byte count, then that many 4-byte indexes into the member table
  const idxs = (bl, at) => bl.slice(at + 1, at + 1 + (at >= 0 && at < bl.length ? bl[at] >> 2 : 0));
  const f64 = (lo, hi) => { const v = new DataView(new ArrayBuffer(8)); v.setInt32(0, lo, true); v.setInt32(4, hi, true); return v.getFloat64(0, true); };
  const ccode = (key, i) => (named[key] || [])[i]?.row.Code;
  const nameOf = (key, code) => (named[key] || []).find((x) => x.row.Code === code)?.row.Name ?? '';
  // cost centres: [0, matBytes, mats.., resBytes, res.., 4 constants, flags, (componentBytes << 16) | 1, (cost index << 16).. ]
  out.costCentersCont = []; out.resCentersCont = [];
  for (const r of named.costCenters || []) {
    // the constants differ between versions (3 or 4 words), so the component header is the word whose count runs exactly to the end of the blob
    const bl = r.blob, mats = idxs(bl, 1), res = idxs(bl, 2 + mats.length), from = 3 + mats.length + res.length;
    let p = from; while (p < bl.length && !((bl[p] & 0xFFFF) === 1 && bl.length === p + 1 + ((bl[p] >>> 16) >> 2))) p++;
    const comps = bl.slice(p + 1).map((x) => x >> 16), cent = r.row.Code ?? '';
    for (const [list, key, ty] of [[mats, 'materials', 'M'], [res, 'resources', 'R'], [comps, 'costs', 'C']]) for (const i of list) if (ccode(key, i) !== undefined) out.costCentersCont.push({ CentCode: cent, ObjCode: ccode(key, i), ObjType: ty });
  }
  for (const r of named.resCenters || []) for (const i of idxs(r.blob, 0)) if (ccode('resources', i) !== undefined) out.resCentersCont.push({ CentCode: r.row.Code ?? '', ObjCode: ccode('resources', i) });
  // crews and skill pools: [bytes, members.., 2 words, numbers (crew; a pool has two 0x7FFFFFFF words), 2 words, (load lo, hi)..]; a crew number with bit 0x10000000 is a skill pool
  const members = (src, cont, withNumber) => {
    out[cont] = [];
    for (const r of named[src] || []) {
      const bl = r.blob, mem = idxs(bl, 0), n = mem.length, load = 2 * n + 5, items = [];
      mem.forEach((m, i) => {
        const pool = withNumber && (bl[n + 3 + i] & 0x10000000) !== 0, num = withNumber ? bl[n + 3 + i] & 0x0FFFFFFF : 0, ld = fmtNum(f64(bl[load + 2 * i], bl[load + 2 * i + 1]));
        const code = ccode(pool ? 'resourcesSkills' : 'resources', m);
        if (code === undefined) return;
        items.push({ code, num, pool, ld });
        out[cont].push(withNumber ? { ResMultCode: r.row.Code ?? '', ResCode: code, Number: String(num), ObjType: 'R', Load: ld } : { ResPoolCode: r.row.Code ?? '', ResCode: code, ObjType: 'R', Load: ld });
      });
      // the text the RSC reads: "1 grd R 100 |1 bull P 100" (crew) / "R bld  100 |R bl1  100" (pool)
      r.row.ContentCodes = items.map((x) => (withNumber ? x.num + ' ' + x.code + ' ' + (x.pool ? 'P' : 'R') + ' ' + x.ld + ' ' : 'R ' + x.code + '  ' + x.ld + ' ')).join('|');
      r.row.ContentNames = items.map((x) => nameOf(x.pool ? 'resourcesSkills' : 'resources', x.code)).join('|');
    }
  };
  members('resourcesMults', 'resourcesMultsCont', true);
  members('resourcesSkills', 'resourcesSkillsCont', false);
  // structures: [0, memberBytes, members.., childBytes, child nodes.., level marker ..]; members are activities (WBS), resources (OBS) or materials (MBS)
  for (const [st, member] of [['wbs', 'activities'], ['obs', 'resources'], ['mbs', 'materials']]) {
    const nodes = named[st + 'Cont'] || [], level = new Array(nodes.length).fill(0), objs = [];
    nodes.forEach((r, i) => { for (const c of idxs(r.blob, 2 + idxs(r.blob, 1).length)) if (c !== i && c >= 0 && c < nodes.length) level[c] = -1; });
    const walk = (i, lv) => { level[i] = lv; for (const c of idxs(nodes[i].blob, 2 + idxs(nodes[i].blob, 1).length)) if (c !== i && c >= 0 && c < nodes.length && level[c] <= 0) walk(c, lv + 1); };
    nodes.forEach((r, i) => { if (level[i] === 0) walk(i, 1); });
    nodes.forEach((r, i) => {
      r.row.Level = String(level[i] || 1);
      for (const m of idxs(r.blob, 1)) if (ccode(member, m) !== undefined) objs.push({ StructCode: 'struct_main', ObjCode: ccode(member, m), ParentCode: r.row.Code ?? '' });
    });
    out[st + 'Objects'] = objs;
  }

  // field order, enum labels, defaults
  const defaulted = {};
  for (const [k, rows] of Object.entries(named)) {
    const order = new Map((K.fields[k] || []).map((f, i) => [f, i]));
    out[k] = rows.map((r) => {
      const row = { ...r.row };
      for (const [f, mp] of Object.entries(K.enums[k] || {})) if (f in row && row[f] in mp) row[f] = mp[row[f]];
      for (const [f, v] of Object.entries(K.defaults[k] || {})) if (!(f in row) && (!NO_DEFAULT.has(f) || assume)) { row[f] = v; (defaulted[k] ||= new Set()).add(f); }
      return Object.fromEntries(Object.entries(row).sort((a, c) => (order.get(a[0]) ?? 9999) - (order.get(c[0]) ?? 9999)));
    });
  }
  // integrity: a reader that cannot read a table says so, it never reports OK
  const errors = [], warnings = [];
  const undated = [...derived].filter(([, a]) => a.undated).map(([code]) => code);
  if (undated.length) warnings.push(`actuals could not be fully derived: ${undated.length} activit${undated.length === 1 ? 'y has' : 'ies have'} performance rows without dates (${undated.slice(0, 5).join(', ')}${undated.length > 5 ? ', ...' : ''})`);
  for (const tb of d.tables) {
    if (tb.records.length !== tb.n && !(tb.kind === 0x67 && !tb.records.length)) errors.push(`table kind ${tb.kind}: header announces ${tb.n} records, ${tb.records.length} read`);
    else if (tb.records.length && [111, 113, 114, 115, 116, 117, 131].includes(tb.kind) && tb.records[tb.records.length - 1].lastBlobFound === false) warnings.push(`table kind ${tb.kind}: end of the last record not located, its cross-references are empty`);
  }
  const used = new Set(d.tables.map((tb) => tb.dict));
  for (const dd of d.dicts) {
    const codes = new Set(dd.map((e) => e.code));
    if (!used.has(dd) && ['DurPlan', 'VolPlan', 'DPH', 'Alap', 'FactStart'].every((c) => codes.has(c)) && !d.tables.some((tb) => tb.kind === 111 && tb.records.length)) errors.push('an activities dictionary was found but no activities table was read (unknown table header?)');
  }
  if (!(named.activities || []).length && !errors.length) errors.push('no activities table in this file');
  if ((named.links || []).some((r) => r.row.f_Double === 'Yes')) warnings.push('a double link was read: its second lag type is not decoded (one sample only, default Time), an absent second unit is taken from the first lag');
  out._decoder = { version: SPRJ_DECODER_VERSION, status: errors.length ? 'ERROR' : warnings.length ? 'WARN' : 'OK', errors, warnings,
    defaulted: Object.fromEntries(Object.entries(defaulted).map(([k, v]) => [k, [...v].sort()])), assumed_scheduling_defaults: assume, derivedActuals: actuals };
  return out;
}
