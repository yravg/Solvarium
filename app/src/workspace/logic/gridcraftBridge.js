// F182 GridCraft window: the `?host=parent` postMessage bridge and the reviewed save. Pure, no DOM (test:gridcraft).
// Upstream messages (apps/gridcraft-web/src/host.rs at the pin): gridcraft:ready { version }, gridcraft:save { name, bytes } for a workbook
// or a PDF export, gridcraft:dirty { dirty }, gridcraft:failed { error }; we send gridcraft:open { name, bytes }.
// Trust boundary: a message is heard only from our own frame on our own origin, and a save only when its bytes are a workbook within the
// upload limit. A save never changes the accepted book: it becomes a pending change with a cell diff, and a person accepts or rejects it.
import { readBook, cellText } from './xlgView.js';
import { MAX_UPLOAD_BYTES } from '../../io/uploadGuard.js';

export const MAX_DIFF = 500, MAX_LOG = 100;

/** the event came from our frame (the same window object) on our origin */
export const trusted = (event, frame, origin) => !!(event && frame && event.source && event.source === frame && event.origin === origin);

// ArrayBuffer.isView and the tag work across realms; `instanceof` does not (the bytes come from the frame's realm)
const toBytes = (b) => (ArrayBuffer.isView(b) ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength) : Object.prototype.toString.call(b) === '[object ArrayBuffer]' ? new Uint8Array(b) : null);
const baseName = (s) => String(s).split(/[\\/]/).pop().slice(0, 120);

/** a message of the frame -> { type, ... } or null (unknown, malformed, not a workbook, too big) */
export function parse(data) {
  if (!data || typeof data !== 'object' || typeof data.type !== 'string') return null;
  switch (data.type) {
    case 'gridcraft:ready': return { type: 'ready', version: String(data.version == null ? '' : data.version).slice(0, 40) };
    case 'gridcraft:dirty': return { type: 'dirty', dirty: data.dirty === true };
    case 'gridcraft:failed': return { type: 'failed', error: String(data.error == null ? '' : data.error).slice(0, 200) };
    case 'gridcraft:save': {
      const name = typeof data.name === 'string' ? baseName(data.name) : '', bytes = toBytes(data.bytes);
      if (!/\.xlsx$/i.test(name) || !bytes || bytes.length > MAX_UPLOAD_BYTES || bytes[0] !== 0x50 || bytes[1] !== 0x4B) return null;
      return { type: 'save', name, bytes };
    }
    default: return null;
  }
}

export const openMessage = (name, bytes) => ({ type: 'gridcraft:open', name, bytes });

const cellKey = (c) => JSON.stringify([c.f, c.v]);
const shown = (c) => (c ? (c.f ? '=' + c.f : cellText(c)) : '');
/** the cells that differ: { changes: [{ sheet, ref, was, now }] (first MAX_DIFF), total }; a missing cell reads as empty */
export function diffBooks(before, after) {
  const was = new Map(readBook(before).flatMap(sh => sh.cells.map(c => [sh.name + '\n' + c.ref, { sheet: sh.name, c }])));
  const out = [], seen = new Set(); let total = 0;
  const add = (sheet, ref, w, nw) => { total++; if (out.length < MAX_DIFF) out.push({ sheet, ref, was: shown(w), now: shown(nw) }); };
  for (const sh of readBook(after)) for (const c of sh.cells) {
    const k = sh.name + '\n' + c.ref, old = was.get(k); seen.add(k);
    if (!old || cellKey(old.c) !== cellKey(c)) add(sh.name, c.ref, old && old.c, c);
  }
  for (const [k, { sheet, c }] of was) if (!seen.has(k)) add(sheet, c.ref, c, null);
  return { changes: out, total };
}

/** { base: the accepted book, pending: [change], history: [earlier books], log, reload: counter the window watches, seq } */
export const start = (name, bytes) => ({ base: { name, bytes }, pending: [], history: [], log: [], reload: 0, seq: 0 });
export const canUndo = (s) => s.history.length > 0;
const note = (s, at, by, text) => [...s.log, { at, by: by || '', text }].slice(-MAX_LOG);

export function reduce(s, a) {
  switch (a.type) {
    case 'save': {
      const diff = diffBooks(s.base.bytes, a.bytes);
      if (!diff.total) return s.pending.length ? { ...s, pending: [] } : s;
      const seq = s.seq + 1;
      return { ...s, seq, pending: [{ id: 'C-' + String(seq).padStart(3, '0'), name: a.name, bytes: a.bytes, diff, at: a.at }] };
    }
    case 'accept': {
      const p = s.pending.find(x => x.id === a.id);
      if (!p) return s;
      return { ...s, base: { name: p.name, bytes: p.bytes }, pending: [], history: [...s.history, s.base], log: note(s, a.at, a.by, 'Accepted ' + p.id + ': ' + p.diff.total + ' cells in ' + p.name) };
    }
    case 'reject': {
      const p = s.pending.find(x => x.id === a.id);
      if (!p) return s;
      return { ...s, pending: [], reload: s.reload + 1, log: note(s, a.at, a.by, 'Rejected ' + p.id + (a.reason ? ': ' + String(a.reason).trim() : '')) };
    }
    case 'undo': {
      if (!canUndo(s)) return s;
      return { ...s, base: s.history[s.history.length - 1], history: s.history.slice(0, -1), pending: [], reload: s.reload + 1, log: note(s, a.at, a.by, 'Undid the last accepted change') };
    }
    default: return s;
  }
}
