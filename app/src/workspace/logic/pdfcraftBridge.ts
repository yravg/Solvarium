// F199 PdfCraft window: the `?host=parent` postMessage bridge and the kept versions. Pure, no DOM (test:pdfcraft).
// Upstream messages (the craft-web-host contract, the same as GridCraft's; HOSTING.md in the build): pdfcraft:ready { version },
// pdfcraft:save { name, bytes }, pdfcraft:dirty { dirty }, pdfcraft:failed { error }; we send pdfcraft:open { name, bytes }.
// Trust boundary: a message is heard only from our own frame on our own origin (trusted, shared with GridCraft), and a save only when
// its bytes are a PDF within the upload limit. A save never replaces what was opened: every save is a version, and any version can be
// shown again or downloaded.
import { trusted } from './gridcraftBridge.ts';
import { MAX_UPLOAD_BYTES } from '../../io/uploadGuard.ts';

export { trusted };
export const MAX_VERSIONS = 20;

export type PdfCraftMessage =
  | { type: 'ready'; version: string }
  | { type: 'dirty'; dirty: boolean }
  | { type: 'failed'; error: string }
  | { type: 'save'; name: string; bytes: Uint8Array };

export interface PdfCraftVersion {
  id: string;
  name: string;
  bytes: Uint8Array;
  at?: number | string;
}

export interface PdfCraftState {
  versions: PdfCraftVersion[];
  current: number;
  reload: number;
  seq?: number;
}

export type PdfCraftAction =
  | { type: 'save'; name: string; bytes: Uint8Array; at: number | string }
  | { type: 'restore'; id: string };

// ArrayBuffer.isView and the tag work across realms; `instanceof` does not (the bytes come from the frame's realm)
const toBytes = (b: unknown): Uint8Array | null =>
  (ArrayBuffer.isView(b) ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength) : Object.prototype.toString.call(b) === '[object ArrayBuffer]' ? new Uint8Array(b as ArrayBuffer) : null);
const baseName = (s: string): string => (String(s).split(/[\\/]/).pop() || '').slice(0, 120);
export const isPdf = (b: Uint8Array | null | undefined): boolean => !!b && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46; // %PDF

/** a message of the frame -> { type, ... } or null (unknown, malformed, not a PDF, too big) */
export function parse(data: unknown): PdfCraftMessage | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (typeof d.type !== 'string') return null;
  switch (d.type) {
    case 'pdfcraft:ready': return { type: 'ready', version: String(d.version == null ? '' : d.version).slice(0, 40) };
    case 'pdfcraft:dirty': return { type: 'dirty', dirty: d.dirty === true };
    case 'pdfcraft:failed': return { type: 'failed', error: String(d.error == null ? '' : d.error).slice(0, 200) };
    case 'pdfcraft:save': {
      const name = typeof d.name === 'string' ? baseName(d.name) : '', bytes = toBytes(d.bytes);
      if (!/\.pdf$/i.test(name) || !bytes || bytes.length > MAX_UPLOAD_BYTES || !isPdf(bytes)) return null;
      return { type: 'save', name, bytes };
    }
    default: return null;
  }
}

export const openMessage = (name: string, bytes: Uint8Array): { type: 'pdfcraft:open'; name: string; bytes: Uint8Array } => ({ type: 'pdfcraft:open', name, bytes });

const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
/** { versions: [{ id, name, bytes, at }], current: index shown in the frame, reload: counter the window watches, seq } */
export const start = (name: string, bytes: Uint8Array, at: number | string): PdfCraftState => ({ versions: [{ id: 'V-000', name, bytes, at }], current: 0, reload: 0, seq: 0 });
export const current = (s: PdfCraftState): PdfCraftVersion => s.versions[s.current];

export function reduce(s: PdfCraftState, a: PdfCraftAction): PdfCraftState {
  switch (a.type) {
    case 'save': {
      if (same(current(s).bytes, a.bytes)) return s;
      const seq = (s.seq || 0) + 1, all = [...s.versions, { id: 'V-' + String(seq).padStart(3, '0'), name: a.name, bytes: a.bytes, at: a.at }];
      // the opened file (V-000) is never dropped; beyond the limit the oldest saves go
      const versions = all.length > MAX_VERSIONS ? [all[0], ...all.slice(all.length - (MAX_VERSIONS - 1))] : all;
      return { ...s, seq, versions, current: versions.length - 1 };
    }
    case 'restore': {
      const i = s.versions.findIndex(v => v.id === a.id);
      return i < 0 || i === s.current ? s : { ...s, current: i, reload: s.reload + 1 };
    }
    default: return s;
  }
}
