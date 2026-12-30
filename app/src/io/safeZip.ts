import { tr } from '../i18n/index.ts';
import { requireIoWasm, wasmSafeUnzip, wasmSafeZipEntries, wasmSafeZipNames } from '../engine/ioWasmBridge.ts';

export const MAX_UNZIP_MB = 256;
export const MAX_ENTRY_MB = 128;
export const MAX_RATIO = 100;

export function zipNames(bytes: Uint8Array): string[] {
  const w = requireIoWasm('zipNames', wasmSafeZipNames(bytes));
  if (w.ok && Array.isArray(w.names)) return w.names;
  throw new Error(w.error || 'Invalid ZIP archive');
}

export interface UnzipFilter { name: string; originalSize: number; size: number }
export interface SafeUnzipOpts {
  maxMB?: number;
  maxEntryMB?: number;
  filter?: (f: UnzipFilter) => boolean;
}

export function safeUnzip(bytes: Uint8Array | ArrayBuffer, opts: SafeUnzipOpts = {}): Record<string, Uint8Array> {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const maxMb = opts.maxMB || MAX_UNZIP_MB;
  const maxEntryMb = opts.maxEntryMB || MAX_ENTRY_MB;
  const wasmOpts: Record<string, unknown> = { maxMb, maxEntryMb };
  if (opts.filter) {
    const meta = requireIoWasm('safeUnzip:entries', wasmSafeZipEntries(u8));
    if (!meta.ok || !Array.isArray(meta.entries)) {
      throw new Error(meta.error || 'Invalid ZIP archive');
    }
    const includeNames: string[] = [];
    for (const raw of meta.entries) {
      const f: UnzipFilter = {
        name: String(raw.name || ''),
        originalSize: Number(raw.originalSize || 0),
        size: Number(raw.size || 0),
      };
      if (opts.filter(f)) includeNames.push(f.name);
    }
    wasmOpts.includeNames = includeNames;
  }
  const w = requireIoWasm('safeUnzip', wasmSafeUnzip(u8, wasmOpts));
  if (w.ok && w.files) return w.files;
  const isBomb = /zip.?bomb|too large|exceeds|limit/i.test(w.error || '');
  const msg = isBomb ? String(tr('import.guard_zip_bomb', { mb: String(maxMb), max: String(Math.round(maxMb)) })) : (w.error || 'Invalid ZIP archive');
  const e = new Error(msg) as Error & { code?: string };
  if (isBomb) e.code = 'zip_bomb';
  throw e;
}
