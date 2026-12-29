import { unzipSync } from 'fflate';
import { tr } from '../i18n/index.ts';
import { requireIoWasm, wasmSafeUnzip, wasmSafeZipNames } from '../engine/ioWasmBridge.ts';

export const MAX_UNZIP_MB = 256;
export const MAX_ENTRY_MB = 128;
export const MAX_RATIO = 100;
const MB = 1024 * 1024;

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
  if (!opts.filter) {
    const w = requireIoWasm('safeUnzip', wasmSafeUnzip(u8, { maxMb, maxEntryMb }));
    if (w.ok && w.files) return w.files;
    const isBomb = /zip.?bomb|too large|exceeds|limit/i.test(w.error || '');
    const msg = isBomb ? String(tr('import.guard_zip_bomb', { mb: String(maxMb), max: String(Math.round(maxMb)) })) : (w.error || 'Invalid ZIP archive');
    const e = new Error(msg) as Error & { code?: string };
    if (isBomb) e.code = 'zip_bomb';
    throw e;
  }
  const maxTotal = maxMb * MB, maxEntry = maxEntryMb * MB;
  let total = 0, packed = 0, bad: string | null = null;
  const keep = opts.filter;
  unzipSync(u8, { filter: (f) => {
    if (!keep(f)) return false;
    total += f.originalSize; packed += f.size;
    if (!bad && f.originalSize > maxEntry) bad = f.name;
    return false;
  } });
  if (bad || total > maxTotal || (total > 32 * MB && total > packed * MAX_RATIO)) {
    const e = new Error(String(tr('import.guard_zip_bomb', { mb: (total / MB).toFixed(0), max: Math.round(maxTotal / MB) }))) as Error & { code: string };
    e.code = 'zip_bomb';
    throw e;
  }
  return unzipSync(u8, { filter: keep as (file: { name: string }) => boolean });
}
