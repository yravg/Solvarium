import { requireIoWasm, wasmXerArchiveRead } from '../engine/ioWasmBridge.ts';

export interface XerArchiveEntry {
  name: string;
  bytes: Uint8Array;
}

export function readXerArchive(bytes: Uint8Array): XerArchiveEntry[] | null {
  const w = requireIoWasm('readXerArchive', wasmXerArchiveRead(bytes));
  if (!w.ok) throw new Error(w.error || 'Choose a valid ZIP containing XER schedules or a Solvarium scenario pack.');
  if (w.pack) return null;
  return Array.isArray(w.entries) ? w.entries : [];
}
