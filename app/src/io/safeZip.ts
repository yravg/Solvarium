// Zip-bomb guard (QA-02): every XLSX/ZIP reader unzips through here instead of fflate's bare unzipSync.
// fflate allocates each entry from the size the archive declares (originalSize) and never writes past it,
// so checking the declared sizes in the filter, before anything is inflated, bounds the memory a file can take.
// Measured 5 Oct 2026 on the owner's client books: largest 18 MB unpacked, largest entry 10.6 MB, ratio <= 5.5.
import { unzipSync } from 'fflate';
import { tr } from '../i18n/index.ts';
import { wasmSafeUnzip, wasmSafeZipNames } from '../engine/ioWasmBridge.ts';

export const MAX_UNZIP_MB = 256;            // whole package, unpacked
export const MAX_ENTRY_MB = 128;            // one part, unpacked
export const MAX_RATIO = 100;               // unpacked / packed, checked once the package passes 32 MB
const MB = 1024 * 1024;

export function zipNames(bytes: Uint8Array) {
  const w = wasmSafeZipNames(bytes);
  if (w?.ok && Array.isArray(w.names)) return w.names;
  const names: string[] = [];
  unzipSync(bytes, { filter: f => { names.push(f.name); return false; }});
  return names;
}

/** unzipSync with a decompressed-size cap. Throws a user-facing Error (err.code = 'zip_bomb') before inflating. */
export interface UnzipFilter { name: string; originalSize: number; size: number }
export interface SafeUnzipOpts {
  maxMB?: number;
  maxEntryMB?: number;
  filter?: (f: UnzipFilter) => boolean;
}

export function safeUnzip(bytes: Uint8Array | ArrayBuffer, opts: SafeUnzipOpts = {}) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!opts.filter) {
    const w = wasmSafeUnzip(u8, { maxMb: opts.maxMB || MAX_UNZIP_MB, maxEntryMb: opts.maxEntryMB || MAX_ENTRY_MB });
    if (w?.ok && w.files) return w.files;
  }
  const maxTotal = (opts.maxMB || MAX_UNZIP_MB) * MB, maxEntry = (opts.maxEntryMB || MAX_ENTRY_MB) * MB;
  let total = 0, packed = 0, bad: string | null = null;
  const keep = opts.filter;
  // First pass: sizes only, nothing is inflated.
  unzipSync(u8, { filter: (f) => {
    if (keep && !keep(f)) return false;
    total += f.originalSize; packed += f.size;
    if (!bad && f.originalSize > maxEntry) bad = f.name;
    return false;
  } });
  if (bad || total > maxTotal || (total > 32 * MB && total > packed * MAX_RATIO)) {
    const e = new Error(String(tr('import.guard_zip_bomb', { mb: (total / MB).toFixed(0), max: Math.round(maxTotal / MB) }))) as Error & { code: string };
    e.code = 'zip_bomb';
    throw e;
  }
  return keep ? unzipSync(u8, { filter: keep as (file: { name: string }) => boolean }) : unzipSync(u8);
}
