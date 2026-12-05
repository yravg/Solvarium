// The attachments of POST /api/ai/shell/turn (port of Clausarium 9b446c97, "attachments and mentioned paths read natively"). Each
// entry is { name, data } (an uploaded file, base64) or { path } (a path the planner @mentioned). An entry with neither is metadata
// only and skipped. The Rust twin is engine-rs/crates/solvarium-server/src/routes/attach.rs: same rules, same text, same messages
// (parity scenario app/scripts/server-rs/09-ai-chat.mjs, unit test app/scripts/test-chat-mentions.mjs).
//
//   rootsOf(env)                 -> SOLV_ATTACH_ROOTS (path-delimiter list of absolute folders) when set; else, on a local server, the
//       folders granted on this computer (app/fs-grants.local.json, as app/cliPty.mjs; SOLV_FS_GRANTS moves it). Hosted with none: refused.
//   attachmentBlock(atts, roots) -> '' or the block added to the turn's system prompt; throws HttpError 400 with a clear message.
//
// A path must be inside a root before and after symlinks are followed (realpath), and a regular file of at most 2 MB. Text is UTF-8
// (a NUL byte or bad UTF-8 is a binary: refused), a PDF's text operators and an xlsx's cells are extracted. The block goes into the
// system prompt, so the egress rules (server/egress.mjs: redaction for a cloud model) apply to it like to the rest of the prompt.
import { realpathSync, statSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, isAbsolute, sep, delimiter } from 'node:path';
import { inflateSync, inflateRawSync } from 'node:zlib';
import { HttpError } from '../auth.mjs';

export const ATT = { fileBytes: 2 * 1024 * 1024, fileChars: 60000, totalChars: 200000, inflateBytes: 8 * 1024 * 1024 };
export const HEAD = '--- ATTACHED FILES (added by the planner, read-only; not the open schedule) ---';
const B64 = /^[A-Za-z0-9+/]*={0,2}$/;
const MSG = {
  noRoots: 'Mentioned paths are read only from folders granted on this computer, or from a server\'s allowed folders (SOLV_ATTACH_ROOTS); attach the file instead.',
  outside: (n) => `${n}: that path is outside the allowed folders.`,
  missing: (n) => `${n}: no such file in the allowed folders.`,
  folder: (n) => `${n}: is a folder, not a file; mention a file.`,
  large: (n) => `${n}: larger than 2 MB; attach a smaller file or paste the part you need.`,
  b64: (n) => `${n}: the file data is not base64.`,
  binary: (n) => `${n}: binary files cannot be read; attach text, PDF or xlsx.`,
  scan: (n) => `${n}: this PDF has no text layer (a scan?); paste the text instead.`,
  book: (n) => `${n}: the workbook could not be read.`,
};
const bad = (m) => new HttpError(400, m);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const atrim = (s) => s.replace(/^[ \t\r\n\f\v\0]+|[ \t\r\n\f\v\0]+$/g, '');
const baseName = (p) => p.split(/[\\/]/).filter(Boolean).pop() || '';
const cleanName = (s) => Array.from(atrim(String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ''))).slice(0, 120).join('') || 'file';
const extOf = (n) => { const i = n.lastIndexOf('.'); return i > 0 ? n.slice(i + 1).toLowerCase() : ''; };

const GRANTS = fileURLToPath(new URL('../../app/fs-grants.local.json', import.meta.url));
const LOCAL_URL = /^https?:\/\/(localhost|127\.0\.0\.1)(:[0-9]+)?(\/|$)/i;
export const isLocalServer = (env) => env.NODE_ENV !== 'production' && (!env.APP_URL || LOCAL_URL.test(env.APP_URL)); // the demo-users rule
export function rootsOf(env = process.env) {
  const raw = String(env.SOLV_ATTACH_ROOTS || '');
  if (raw.trim()) return raw.split(delimiter).map(s => s.trim()).filter(s => s && isAbsolute(s));
  if (!isLocalServer(env)) return [];
  try {
    const j = JSON.parse(readFileSync(env.SOLV_FS_GRANTS || GRANTS, 'utf8'));
    return (Array.isArray(j.grants) ? j.grants : []).map(g => g && g.path).filter(p => typeof p === 'string' && isAbsolute(p));
  } catch { return []; }
}

const inside = (p, r) => p === r || p.startsWith(r.endsWith(sep) ? r : r + sep);
function readPath(raw, name, roots) {
  if (!roots.length) throw bad(MSG.noRoots);
  const lex = roots.map(r => resolve(r));
  const real = lex.map(r => { try { return realpathSync(r); } catch { return null; } }).filter(Boolean);
  const want = isAbsolute(raw) ? resolve(raw) : resolve(lex[0], raw);
  if (![...lex, ...real].some(r => inside(want, r))) throw bad(MSG.outside(name)); // before touching the disk: no probing outside
  let at;
  try { at = realpathSync(want); } catch { throw bad(MSG.missing(name)); }
  if (!real.some(r => inside(at, r))) throw bad(MSG.outside(name)); // a symlink that leads out
  const st = statSync(at);
  if (st.isDirectory()) throw bad(MSG.folder(name));
  if (!st.isFile()) throw bad(MSG.missing(name));
  if (st.size > ATT.fileBytes) throw bad(MSG.large(name));
  return readFileSync(at);
}

function fromB64(data, name) {
  if (!B64.test(data)) throw bad(MSG.b64(name));
  if (data.length > Math.ceil(ATT.fileBytes / 3) * 4 + 4) throw bad(MSG.large(name));
  return Buffer.from(data, 'base64');
}

// ---- PDF: the strings shown by Tj / TJ / ' / " inside BT..ET of every content stream (FlateDecode or plain) ----
const SKIP = ['/Image', '/Length1', '/XRef', '/ObjStm', '/Type1C', '/CIDFontType0C', '/OpenType'];
const isAlpha = (c) => (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z');
const isWs = (c) => c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === '\f' || c === '\0';
const isDelim = (c) => '()<>[]{}/%'.includes(c);

function litString(c, i) {
  let depth = 1, j = i + 1, s = '';
  const n = c.length;
  while (j < n) {
    const ch = c[j];
    if (ch === '\\') {
      const nx = c[j + 1];
      j += 2;
      if (nx === undefined) break;
      if (nx === 'n') s += '\n'; else if (nx === 'r') s += '\r'; else if (nx === 't') s += '\t'; else if (nx === 'b') s += '\b'; else if (nx === 'f') s += '\f';
      else if (nx >= '0' && nx <= '7') { let o = nx; while (o.length < 3 && j < n && c[j] >= '0' && c[j] <= '7') { o += c[j]; j++; } s += String.fromCharCode(parseInt(o, 8) & 0xff); }
      else if (nx === '\r') { if (c[j] === '\n') j++; }
      else if (nx !== '\n') s += nx;
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')') { depth--; if (depth === 0) { j++; break; } }
    s += ch; j++;
  }
  return { s, end: j };
}

function contentText(c) {
  const lines = [];
  let line = '', inText = false, pending = [], i = 0;
  const n = c.length;
  const flush = () => { const t = atrim(line); if (t) lines.push(t); line = ''; };
  while (i < n) {
    const ch = c[i];
    if (ch === '%') { while (i < n && c[i] !== '\n' && c[i] !== '\r') i++; continue; }
    if (ch === '(') { const r = litString(c, i); i = r.end; if (inText) pending.push(r.s); continue; }
    if (ch === '<') { if (c[i + 1] === '<') { i += 2; continue; } const e = c.indexOf('>', i); i = e < 0 ? n : e + 1; continue; }
    if (ch === '/') { i++; while (i < n && !isDelim(c[i]) && !isWs(c[i])) i++; continue; }
    if (isAlpha(ch) || ch === "'" || ch === '"') {
      let j = i + 1;
      if (isAlpha(ch)) while (j < n && (isAlpha(c[j]) || c[j] === '*')) j++;
      const op = c.slice(i, j);
      i = j;
      if (op === 'BT') { inText = true; pending = []; }
      else if (op === 'ET') { flush(); inText = false; pending = []; }
      else if (op === 'Tj' || op === 'TJ') { line += pending.join(''); pending = []; }
      else if (op === "'" || op === '"') { flush(); line += pending.join(''); pending = []; }
      else if (op === 'Td' || op === 'TD' || op === 'T*') { flush(); pending = []; }
      else pending = [];
      continue;
    }
    i++;
  }
  flush();
  return lines.join('\n');
}

function pdfText(bytes) {
  const s = bytes.toString('latin1'), out = [];
  let pos = 0;
  for (;;) {
    const i = s.indexOf('stream', pos);
    if (i < 0) break;
    if (i >= 3 && s.slice(i - 3, i) === 'end') { pos = i + 6; continue; }
    let start = i + 6;
    if (s[start] === '\r') start++;
    if (s[start] === '\n') start++;
    const j = s.indexOf('endstream', start);
    if (j < 0) break;
    pos = j + 9;
    const head = s.slice(Math.max(0, i - 512), i), o = head.lastIndexOf('obj'), dict = o >= 0 ? head.slice(o) : head;
    if (SKIP.some(k => dict.includes(k))) continue;
    let data = bytes.subarray(start, j);
    if (dict.includes('/FlateDecode')) { try { data = inflateSync(data, { maxOutputLength: ATT.inflateBytes }); } catch { continue; } }
    else if (dict.includes('/Filter')) continue;
    const t = contentText(data.toString('latin1'));
    if (t) out.push(t);
  }
  return out.join('\n');
}

// ---- xlsx: shared strings, inline strings and values of every xl/worksheets/sheetN.xml, in sheet order ----
function unzip(b, want) {
  let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (b.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) return null;
  const count = b.readUInt16LE(e + 10), out = new Map();
  let p = b.readUInt32LE(e + 16);
  for (let k = 0; k < count; k++) {
    if (p + 46 > b.length || b.readUInt32LE(p) !== 0x02014b50) return null;
    const method = b.readUInt16LE(p + 10), csize = b.readUInt32LE(p + 20), nlen = b.readUInt16LE(p + 28);
    const loff = b.readUInt32LE(p + 42), name = b.subarray(p + 46, p + 46 + nlen).toString('latin1');
    p += 46 + nlen + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
    if (!want(name)) continue;
    if (loff + 30 > b.length || b.readUInt32LE(loff) !== 0x04034b50) return null;
    const ds = loff + 30 + b.readUInt16LE(loff + 26) + b.readUInt16LE(loff + 28);
    if (ds + csize > b.length) return null;
    const raw = b.subarray(ds, ds + csize);
    if (method === 0) out.set(name, raw);
    else if (method === 8) { try { out.set(name, inflateRawSync(raw, { maxOutputLength: ATT.inflateBytes })); } catch { return null; } }
    else return null;
  }
  return out;
}
const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const ent = (s) => s.replace(/&(lt|gt|amp|quot|apos|#[0-9]+|#x[0-9a-fA-F]+);/g, (m, k) => {
  if (ENT[k]) return ENT[k];
  const cp = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
  return cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff) ? m : String.fromCodePoint(cp);
});
const runs = (s) => Array.from(s.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g), m => ent(m[1])).join('');
const SHEET = /^xl\/worksheets\/sheet([0-9]+)\.xml$/;

function xlsxText(bytes) {
  const files = unzip(bytes, n => n === 'xl/workbook.xml' || n === 'xl/sharedStrings.xml' || SHEET.test(n));
  if (!files) return null;
  const sheets = [...files.keys()].filter(n => SHEET.test(n)).sort((a, b) => Number(a.match(SHEET)[1]) - Number(b.match(SHEET)[1]));
  if (!sheets.length) return null;
  const wb = files.has('xl/workbook.xml') ? files.get('xl/workbook.xml').toString('utf8') : '';
  const names = Array.from(wb.matchAll(/<sheet\b[^>]*?\bname="([^"]*)"/g), m => ent(m[1]));
  const ss = files.has('xl/sharedStrings.xml') ? Array.from(files.get('xl/sharedStrings.xml').toString('utf8').matchAll(/<si>([\s\S]*?)<\/si>/g), m => runs(m[1])) : [];
  const parts = [];
  sheets.forEach((f, k) => {
    const xml = files.get(f).toString('utf8'), lines = [];
    let row = null, cells = [];
    for (const m of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = m[1].match(/\br="([A-Z]+)([0-9]+)"/);
      if (!ref) continue;
      const t = (m[1].match(/\bt="([^"]*)"/) || [])[1] || '', inner = m[2] || '';
      const v = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      const val = t === 's' ? (v != null && /^[0-9]+$/.test(v) ? ss[Number(v)] ?? '' : '') : t === 'inlineStr' ? runs(inner) : v != null ? ent(v) : '';
      if (val === '') continue;
      if (row !== ref[2]) { if (cells.length) lines.push(cells.join('\t')); row = ref[2]; cells = []; }
      cells.push(ref[1] + ref[2] + '=' + val);
    }
    if (cells.length) lines.push(cells.join('\t'));
    parts.push('## ' + (names[k] != null ? names[k] : 'Sheet ' + f.match(SHEET)[1]) + (lines.length ? '\n' + lines.join('\n') : ''));
  });
  return parts.join('\n\n');
}

function textOf(name, bytes) {
  const ext = extOf(name);
  if (ext === 'pdf') { const t = pdfText(bytes); if (!atrim(t)) throw bad(MSG.scan(name)); return t; }
  if (ext === 'xlsx' || ext === 'xlsm') { const t = xlsxText(bytes); if (t == null) throw bad(MSG.book(name)); return t; }
  if (bytes.includes(0)) throw bad(MSG.binary(name));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { throw bad(MSG.binary(name)); }
}

function clip(text, max) {
  const cps = Array.from(text);
  if (cps.length <= max) return { text, n: cps.length };
  return { text: cps.slice(0, max).join('') + `\n[cut: the first ${max} of ${cps.length} characters]`, n: max };
}

export function attachmentBlock(atts, roots) {
  const parts = [];
  let used = 0, cut = false;
  for (const a of Array.isArray(atts) ? atts : []) {
    if (!isObj(a)) continue;
    const hasData = typeof a.data === 'string', hasPath = !hasData && typeof a.path === 'string';
    if (!hasData && !hasPath) continue;
    const name = cleanName(hasData ? a.name : baseName(a.path));
    const bytes = hasData ? fromB64(a.data, name) : readPath(a.path, name, roots);
    if (bytes.length > ATT.fileBytes) throw bad(MSG.large(name));
    const text = textOf(name, bytes).replace(/\r\n/g, '\n');
    const room = ATT.totalChars - used;
    if (room <= 0) { cut = true; continue; }
    const c = clip(text, Math.min(ATT.fileChars, room));
    used += c.n;
    parts.push('### ' + name + (hasPath ? ' (mentioned)' : '') + '\n' + c.text);
  }
  if (!parts.length) return '';
  return HEAD + '\n' + parts.join('\n\n') + (cut ? `\n\n[more attachments left out: the ${ATT.totalChars} character cap is reached]` : '');
}
