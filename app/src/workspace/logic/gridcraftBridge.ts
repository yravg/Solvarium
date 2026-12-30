// F182 GridCraft window: the `?host=parent` postMessage bridge and the reviewed save. Pure, no DOM (test:gridcraft).
// Upstream messages (apps/gridcraft-web/src/host.rs at the pin): gridcraft:ready { version }, gridcraft:save { name, bytes } for a workbook
// or a PDF export, gridcraft:dirty { dirty }, gridcraft:failed { error }; we send gridcraft:open { name, bytes }.
// Trust boundary: a message is heard only from our own frame on our own origin, and a save only when its bytes are a workbook within the
// upload limit. A save never changes the accepted book: it becomes a pending change with a cell diff, and a person accepts or rejects it.
import { readBook, cellText } from './xlgView.ts';
import type { XlgCell } from './xlgView.ts';
import { MAX_UPLOAD_BYTES } from '../../io/uploadGuard.ts';

export const MAX_DIFF = 500, MAX_LOG = 100;

export type GridCraftMessage =
  | { type: 'ready'; version: string }
  | { type: 'dirty'; dirty: boolean }
  | { type: 'failed'; error: string }
  | { type: 'save'; name: string; bytes: Uint8Array };

export interface BookDiffChange {
  sheet: string;
  ref: string;
  was?: string;
  now?: string;
}

export interface BookDiffResult {
  changes: BookDiffChange[];
  total: number;
}

export interface GridCraftBook {
  name: string;
  bytes: Uint8Array;
}

export interface GridCraftPendingChange {
  id: string;
  name: string;
  bytes?: Uint8Array;
  diff: BookDiffResult;
  at?: number | string;
}

export interface GridCraftLogEntry {
  at: number | string;
  by: string;
  text: string;
}

export interface GridCraftState {
  base: GridCraftBook | null;
  pending: GridCraftPendingChange[];
  history?: GridCraftBook[];
  log: GridCraftLogEntry[];
  reload: number;
  seq?: number;
}

export interface GridCraftAction {
  type?: string;
  name?: string;
  bytes?: Uint8Array;
  id?: string;
  at?: number | string;
  by?: string;
  reason?: string;
}

/** the event came from our frame (the same window object) on our origin */
export const trusted = (event: { source?: unknown; origin?: string } | null | undefined, frame: unknown, origin: string): boolean =>
  !!(event && frame && event.source && event.source === frame && event.origin === origin);

// ArrayBuffer.isView and the tag work across realms; `instanceof` does not (the bytes come from the frame's realm)
const toBytes = (b: unknown): Uint8Array | null =>
  (ArrayBuffer.isView(b) ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength) : Object.prototype.toString.call(b) === '[object ArrayBuffer]' ? new Uint8Array(b as ArrayBuffer) : null);
const baseName = (s: string): string => (String(s).split(/[\\/]/).pop() || '').slice(0, 120);

/** a message of the frame -> { type, ... } or null (unknown, malformed, not a workbook, too big) */
export function parse(data: unknown): GridCraftMessage | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (typeof d.type !== 'string') return null;
  switch (d.type) {
    case 'gridcraft:ready': return { type: 'ready', version: String(d.version == null ? '' : d.version).slice(0, 40) };
    case 'gridcraft:dirty': return { type: 'dirty', dirty: d.dirty === true };
    case 'gridcraft:failed': return { type: 'failed', error: String(d.error == null ? '' : d.error).slice(0, 200) };
    case 'gridcraft:save': {
      const name = typeof d.name === 'string' ? baseName(d.name) : '', bytes = toBytes(d.bytes);
      if (!/\.xlsx$/i.test(name) || !bytes || bytes.length > MAX_UPLOAD_BYTES || bytes[0] !== 0x50 || bytes[1] !== 0x4B) return null;
      return { type: 'save', name, bytes };
    }
    default: return null;
  }
}

export const openMessage = (name: string, bytes: Uint8Array): { type: 'gridcraft:open'; name: string; bytes: Uint8Array } => ({ type: 'gridcraft:open', name, bytes });

const cellKey = (c: XlgCell): string => JSON.stringify([c.f, c.v]);
const shown = (c: XlgCell | null | undefined): string => (c ? (c.f ? '=' + c.f : cellText(c)) : '');
/** the cells that differ: { changes: [{ sheet, ref, was, now }] (first MAX_DIFF), total }; a missing cell reads as empty */
export function diffBooks(before: Uint8Array, after: Uint8Array): BookDiffResult {
  const was = new Map(readBook(before).flatMap(sh => sh.cells.map(c => [sh.name + '\n' + c.ref, { sheet: sh.name, c }] as const)));
  const out: BookDiffChange[] = [], seen = new Set<string>(); let total = 0;
  const add = (sheet: string, ref: string, w: XlgCell | null | undefined, nw: XlgCell | null | undefined): void => { total++; if (out.length < MAX_DIFF) out.push({ sheet, ref, was: shown(w), now: shown(nw) }); };
  for (const sh of readBook(after)) for (const c of sh.cells) {
    const k = sh.name + '\n' + c.ref, old = was.get(k); seen.add(k);
    if (!old || cellKey(old.c) !== cellKey(c)) add(sh.name, c.ref, old && old.c, c);
  }
  for (const [k, { sheet, c }] of was) if (!seen.has(k)) add(sheet, c.ref, c, null);
  return { changes: out, total };
}

/** { base: the accepted book, pending: [change], history: [earlier books], log, reload: counter the window watches, seq } */
export const start = (name: string, bytes: Uint8Array): GridCraftState => ({ base: { name, bytes }, pending: [], history: [], log: [], reload: 0, seq: 0 });
export const canUndo = (s: GridCraftState): boolean => (s.history || []).length > 0;
const note = (s: GridCraftState, at: number | string, by: string | undefined, text: string): GridCraftLogEntry[] => [...s.log, { at, by: by || '', text }].slice(-MAX_LOG);

export function reduce(s: GridCraftState, a: GridCraftAction): GridCraftState {
  const history = s.history || [];
  switch (a.type) {
    case 'save': {
      const diff = diffBooks(s.base!.bytes, a.bytes!);
      if (!diff.total) return s.pending.length ? { ...s, pending: [] } : s;
      const seq = (s.seq || 0) + 1;
      return { ...s, seq, pending: [{ id: 'C-' + String(seq).padStart(3, '0'), name: a.name || '', bytes: a.bytes, diff, at: a.at ?? '' }] };
    }
    case 'accept': {
      const p = s.pending.find(x => x.id === a.id);
      if (!p) return s;
      return { ...s, base: { name: p.name, bytes: p.bytes! }, pending: [], history: s.base ? [...history, s.base] : history, log: note(s, a.at ?? '', a.by, 'Accepted ' + p.id + ': ' + p.diff.total + ' cells in ' + p.name) };
    }
    case 'reject': {
      const p = s.pending.find(x => x.id === a.id);
      if (!p) return s;
      return { ...s, pending: [], reload: s.reload + 1, log: note(s, a.at ?? '', a.by, 'Rejected ' + p.id + (a.reason ? ': ' + String(a.reason).trim() : '')) };
    }
    case 'undo': {
      if (!canUndo(s)) return s;
      return { ...s, base: history[history.length - 1], history: history.slice(0, -1), pending: [], reload: s.reload + 1, log: note(s, a.at ?? '', a.by, 'Undid the last accepted change') };
    }
    default: return s;
  }
}
