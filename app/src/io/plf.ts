// Lossless Classic Layout payload (.plf / VIEWPROP.view_data).
// Port of the read-only spec parser plf_parse.py: paren nodes and TSLD XML,
// byte-identical write, cp1252 or UTF-8, one trailing CRLF, optional trailing NUL.
// Each token keeps its source spelling (so \A9 stays \A9 until that value is set).
// Pure: no DOM, no workspace imports. Untrusted input returns { error, offset }.

import { wasmPlfParse, wasmPlfParseBytes, wasmPlfWrite, wasmPlfWriteBytes } from '../engine/ioWasmBridge.ts';

export interface PlfNode {
  num: string;
  label: string;
  labelRaw?: string;
  pairs: [string, string | null][];
  rawKeys?: (string | undefined)[];
  rawVals?: (string | undefined)[];
  children: PlfNode[];
}

export type PlfDoc =
  | { kind: 'paren'; root: PlfNode; nul: boolean; crlf: boolean; encoding: string; error?: undefined }
  | { kind: 'xml'; root: { text: string }; text: string; nul: boolean; crlf: boolean; encoding: string; error?: undefined }
  | { kind: 'empty'; root: null; nul: boolean; crlf: boolean; encoding: string; error?: undefined }
  | { error: string; offset: number; kind?: undefined; root?: undefined };

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_DEPTH = 40; // shortcut: corpus nests at most 9, raise if a real layout is deeper

const UNSAFE = new Set(['\\', '|', '(', ')']);

// windows-1252 bytes 0x80-0x9F, matching Node's TextDecoder (undefined bytes stay themselves).
const CP1252_HIGH = [
  0x20AC, 0x0081, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021,
  0x02C6, 0x2030, 0x0160, 0x2039, 0x0152, 0x008D, 0x017D, 0x008F,
  0x0090, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014,
  0x02DC, 0x2122, 0x0161, 0x203A, 0x0153, 0x009D, 0x017E, 0x0178,
];
const TO_CP1252 = new Map<number, number>();
for (let i = 0; i < 256; i++) TO_CP1252.set(i < 0x80 || i >= 0xA0 ? i : CP1252_HIGH[i - 0x80], i);

interface OffsetError extends Error {
  offset?: number;
}

function fail(message: string, offset: number): OffsetError {
  const e: OffsetError = new Error(message);
  e.offset = offset;
  return e;
}

function decode(s: string): string {
  return s.replace(/\\([0-9A-Fa-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
}

function encode(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const c = s.charCodeAt(i);
    // P6 25 writer escapes only \ | ( ) and control chars; non-ASCII stays raw.
    if (UNSAFE.has(ch) || c < 32) out += '\\' + c.toString(16).toUpperCase().padStart(2, '0');
    else out += ch;
  }
  return out;
}

function encodeCp1252(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    const b = TO_CP1252.get(str.charCodeAt(i));
    // shortcut: a character cp1252 cannot hold becomes '?', upgrade if a layout stores one
    out[i] = b == null ? 0x3F : b;
  }
  return out;
}

function asBytes(input: unknown): Uint8Array | null {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  return null;
}

function decodeBytes(buf: Uint8Array): { text: string; encoding: string } {
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(buf), encoding: 'utf-8' };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(buf), encoding: 'cp1252' };
  }
}

function parseParen(text: string, base: number, depth: number): PlfNode {
  if (depth > MAX_DEPTH) throw fail('nesting too deep', base);
  let pos = 0;
  const n = text.length;

  function expect(s: string): void {
    if (!text.startsWith(s, pos)) throw fail('expected ' + JSON.stringify(s) + ' at ' + (base + pos), base + pos);
    pos += s.length;
  }

  function group(): { inner: string; innerAt: number } {
    const start = pos;
    let depthG = 0;
    while (pos < n) {
      const c = text[pos];
      if (c === '\\') { pos += 3; continue; }
      if (c === '(') depthG += 1;
      else if (c === ')') {
        depthG -= 1;
        if (depthG === 0) {
          pos += 1;
          return { inner: text.slice(start + 1, pos - 1), innerAt: start + 1 };
        }
      }
      pos += 1;
    }
    throw fail('unbalanced group starting at ' + (base + start), base + start);
  }

  function node(): PlfNode {
    expect('(');
    let end = pos;
    while (end < n && text.charCodeAt(end) >= 48 && text.charCodeAt(end) <= 57) end += 1;
    if (end === pos) throw fail('expected number at ' + (base + pos), base + pos);
    const num = text.slice(pos, end);
    pos = end;
    expect('||');
    const labelAt = pos;
    while (pos < n) {
      const c = text[pos];
      if (c === '\\') { pos += 3; continue; }
      if (c === '(') break;
      if (c === ')') throw fail('unexpected ) in label at ' + (base + pos), base + pos);
      pos += 1;
    }
    const labelRaw = text.slice(labelAt, pos);
    const kv = group();
    const ch = group();
    const pairs: [string, string | null][] = [];
    const rawKeys: (string | undefined)[] = [];
    const rawVals: (string | undefined)[] = [];
    if (kv.inner) {
      const fields = kv.inner.split('|');
      for (let i = 0; i < fields.length; i += 2) {
        const keyRaw = fields[i];
        const hasVal = i + 1 < fields.length;
        pairs.push([decode(keyRaw), hasVal ? decode(fields[i + 1]) : null]);
        rawKeys.push(keyRaw);
        rawVals.push(hasVal ? fields[i + 1] : undefined);
      }
    }
    const children: PlfNode[] = [];
    const chraw = ch.inner;
    let p = 0;
    while (p < chraw.length) {
      if (chraw[p] !== '(') throw fail('junk in children group at ' + (base + ch.innerAt + p), base + ch.innerAt + p);
      let depthC = 0;
      let q = p;
      while (q < chraw.length) {
        const c = chraw[q];
        if (c === '\\') { q += 3; continue; }
        if (c === '(') depthC += 1;
        else if (c === ')') {
          depthC -= 1;
          if (depthC === 0) break;
        }
        q += 1;
      }
      if (q >= chraw.length || chraw[q] !== ')') throw fail('unbalanced child at ' + (base + ch.innerAt + p), base + ch.innerAt + p);
      children.push(parseParen(chraw.slice(p, q + 1), base + ch.innerAt + p, depth + 1));
      p = q + 1;
    }
    expect(')');
    return { num, label: decode(labelRaw), labelRaw, pairs, rawKeys, rawVals, children };
  }

  const root = node();
  if (pos !== n) throw fail('trailing text at ' + (base + pos), base + pos);
  return root;
}

function encodeTree(node: PlfNode): string {
  const parts = ['(', node.num, '||', node.labelRaw != null ? node.labelRaw : encode(node.label || ''), '('];
  const kv: string[] = [];
  const pairs = node.pairs || [];
  for (let i = 0; i < pairs.length; i++) {
    const keyRaw = node.rawKeys && node.rawKeys[i];
    const ek = keyRaw != null ? keyRaw : encode(pairs[i][0] == null ? '' : String(pairs[i][0]));
    if (pairs[i][1] === null) kv.push(ek);
    else {
      const vr = node.rawVals && node.rawVals[i];
      const val = pairs[i][1] == null ? '' : String(pairs[i][1]);
      kv.push(ek + '|' + (vr !== undefined ? vr : encode(val)));
    }
  }
  parts.push(kv.join('|'), ')(');
  for (const c of node.children || []) parts.push(encodeTree(c));
  parts.push('))');
  return parts.join('');
}

function openPayload(input: unknown): { text: string; encoding: string; nul: boolean; crlf: boolean } {
  if (typeof input === 'string') {
    if (input.length > MAX_BYTES) throw fail('file exceeds 5 MB', 0);
    const crlf = input.endsWith('\r\n');
    let body = crlf ? input.slice(0, -2) : input;
    const nul = body.endsWith('\0');
    if (nul) body = body.slice(0, -1);
    return { text: body, encoding: 'utf-8', nul, crlf };
  }
  const buf = asBytes(input);
  if (!buf) throw fail('expected text or bytes', 0);
  if (buf.length > MAX_BYTES) throw fail('file exceeds 5 MB', 0);
  const crlf = buf.length >= 2 && buf[buf.length - 2] === 13 && buf[buf.length - 1] === 10;
  let body = crlf ? buf.subarray(0, buf.length - 2) : buf;
  const nul = body.length > 0 && body[body.length - 1] === 0;
  if (nul) body = body.subarray(0, body.length - 1);
  return { ...decodeBytes(body), nul, crlf };
}

export function parsePlf(input: unknown): PlfDoc {
  try {
    if (input == null) throw fail('expected text or bytes', 0);
    if (typeof input === 'string') {
      const w = wasmPlfParse(input);
      if (w) return (w.ok && w.doc ? w.doc : { error: w.error || 'parse error', offset: w.offset ?? 0 }) as PlfDoc;
    } else if (input instanceof Uint8Array || input instanceof ArrayBuffer) {
      const w = wasmPlfParseBytes(input);
      if (w) return (w.ok && w.doc ? w.doc : { error: w.error || 'parse error', offset: w.offset ?? 0 }) as PlfDoc;
    }
    const opened = openPayload(input);
    const { text, encoding, nul, crlf } = opened;
    if (text.length === 0) return { kind: 'empty', root: null, nul, crlf, encoding };
    if (text.trimStart().startsWith('<')) return { kind: 'xml', root: { text }, text, nul, crlf, encoding };
    return { kind: 'paren', root: parseParen(text, 0, 1), nul, crlf, encoding };
  } catch (e: any) {
    return { error: (e && e.message) || String(e), offset: e && Number.isFinite(e.offset) ? e.offset : 0 };
  }
}

/** Re-emit the payload. Unchanged tokens keep their source spelling; a set value is escaped. */
export function writePlf(doc: PlfDoc | null | undefined): string {
  if (!doc || 'error' in doc) return '';
  const w = wasmPlfWrite(doc);
  if (w !== null) return w;
  let s = '';
  if (doc.kind === 'xml') s = doc.text || '';
  else if (doc.kind === 'paren' && doc.root) s = encodeTree(doc.root);
  if (doc.nul) s += '\0';
  if (doc.crlf) s += '\r\n';
  return s;
}

/** Bytes of writePlf in the encoding parsePlf recorded. */
export function writePlfBytes(doc: PlfDoc | null | undefined): Uint8Array {
  if (doc && !('error' in doc)) {
    const w = wasmPlfWriteBytes(doc);
    if (w !== null) return w;
  }
  const s = writePlf(doc);
  if (doc && !('error' in doc) && doc.encoding === 'cp1252') return encodeCp1252(s);
  return new TextEncoder().encode(s);
}

/** First node along `path` (array of labels, or a `/` string). An empty root label is not a segment. */
export function findNode(node: PlfNode | null | undefined, path: string | string[]): PlfNode | null {
  if (!node) return null;
  const segs = Array.isArray(path) ? path : String(path).split('/').filter(s => s !== '');
  let cur: PlfNode = node;
  let i = segs.length && segs[0] === cur.label ? 1 : 0;
  for (; i < segs.length; i++) {
    const next = (cur.children || []).find(c => c.label === segs[i]);
    if (!next) return null;
    cur = next;
  }
  return cur;
}

/** Decoded value of the first pair named `key`, or undefined. A missing value (odd pair) is null. */
export function getPair(node: PlfNode | null | undefined, key: string): string | null | undefined {
  if (!node || !node.pairs) return undefined;
  const p = node.pairs.find(x => x[0] === key);
  return p ? p[1] : undefined;
}

/** Set the first pair named `key` (append if absent). Other pairs, nodes and spellings stay. */
export function setPair(node: PlfNode | null | undefined, key: string, value: string | null): PlfNode | null | undefined {
  if (!node || !Array.isArray(node.pairs)) return node;
  const i = node.pairs.findIndex(p => p[0] === key);
  if (i < 0) {
    node.pairs.push([key, value]);
    if (!node.rawKeys) node.rawKeys = [];
    if (!node.rawVals) node.rawVals = [];
    node.rawKeys.push(undefined);
    node.rawVals.push(undefined);
    return node;
  }
  node.pairs[i][1] = value;
  if (!node.rawVals) node.rawVals = [];
  node.rawVals[i] = undefined;
  return node;
}
