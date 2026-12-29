import { safeUnzip, zipNames } from './safeZip.ts';
import { MAX_UPLOAD_MB, sizeProblem } from './uploadGuard.ts';
import { wasmXerArchiveRead } from '../engine/ioWasmBridge.ts';

export interface XerArchiveEntry {
  name: string;
  bytes: Uint8Array;
}

const limit = 20;

export function readXerArchive(bytes: Uint8Array): XerArchiveEntry[] | null {
  const w = wasmXerArchiveRead(bytes);
  if (w) {
    if (!w.ok) throw new Error(w.error || 'Choose a valid ZIP containing XER schedules or a Solvarium scenario pack.');
    if (w.pack) return null;
    if (Array.isArray(w.entries)) return w.entries;
  }
  const names = new Set<string>();
  let pack = false, manifest = false, report = false, register = false, pathError = false, duplicate = false;
  try {
    for (const name of zipNames(bytes)) {
      pack ||= name === 'case.json';
      manifest ||= name === 'manifest.json';
      report ||= name === 'review.html';
      register ||= name === 'dates.xlsx';
      const parts = name.split(/[\\/]/);
      const leaf = parts.at(-1) || '';
      if (!/\.xer$/i.test(name) || parts.includes('__MACOSX') || leaf.startsWith('._')) continue;
      pathError ||= /^[\\/]|^[a-z]:|[\x00-\x1f\x7f]/i.test(name) || parts.includes('..');
      duplicate ||= names.has(name);
      if (names.size <= limit) names.add(name);
    }
  } catch {
    throw new Error('Choose a valid ZIP containing XER schedules or a Solvarium scenario pack.');
  }
  if (pack || (manifest && report && register)) return null;
  const big = sizeProblem(bytes.length);
  if (big) throw new Error(big);
  if (pathError) throw new Error('An XER path in the ZIP is invalid. Re-create the ZIP with relative file paths.');
  if (duplicate) throw new Error('The ZIP contains duplicate XER paths. Give each schedule a unique path.');
  if (!names.size) throw new Error('No XER schedules found in this ZIP. Add .xer files or choose a complete Solvarium scenario pack.');
  if (names.size > limit) throw new Error(`Import up to ${limit} XER schedules per ZIP. Split this ZIP into smaller groups.`);
  const files = safeUnzip(bytes, { filter: (f: { name: string }) => names.has(f.name), maxEntryMB: MAX_UPLOAD_MB, maxMB: MAX_UPLOAD_MB }) as Record<string, Uint8Array>;
  return [...names].map(name => ({ name, bytes: files[name] }));
}
