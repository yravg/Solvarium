import { requireIoWasm, wasmXerArchiveRead } from '../engine/ioWasmBridge.ts';

export interface XerArchiveEntry {
  name: string;
  bytes: Uint8Array;
}

export function readXerArchive(bytes: Uint8Array): XerArchiveEntry[] | null {
  const w = requireIoWasm('readXerArchive', wasmXerArchiveRead(bytes));
  if (!w.ok) {
    const msg = String(w.error || 'Choose a valid ZIP containing XER schedules or a Solvarium scenario pack.');
    const e = new Error(msg) as Error & { code?: string };
    if (/zip.?bomb|too large|exceeds|limit/i.test(msg)) e.code = 'zip_bomb';
    throw e;
  }
  if (w.pack) return null;
  return Array.isArray(w.entries) ? w.entries : [];
}
