// Home tab drop and import (docs/requirements/home-tab.prd.md HOM-020 to 027, boards HM02, HM03). Pure: no React, no DOM.
// Contract
// - ACCEPT: the extensions the upload guard has a reader for (uploadGuard UPLOAD_EXTS, its order), each with a leading dot.
//   MAX_BYTES: the guard limit (50 MB). Source: io/uploadGuard.js, HOM-021 and HOM-027.
// - takes(i): the i-th upload (0-based) of one drop or pick imports only when i === 0 (HOM-025, first of many).
// - dropNote(n): n files dropped or picked -> null for 0 or 1 or a bad count, else { key, vals: { n: n - 1 } }, the note that says how many
//   were left out (singular key for one).
// - dzText(key, vals): a text key of the vendored Dropzone -> { key, vals } for tr(), or null to keep the vendored English. A refused row
//   shows the guard's own message: too_large -> import.guard_too_big { mb: size in MB, 1 decimal, max: 50 }, unsupported ->
//   parity.import_unsupported { ext: '.<ext>' }; release and uploaded pick a singular or plural key by vals.n; the rest map to ws.home.dz_<key>.
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB, UPLOAD_EXTS } from '../../io/uploadGuard.js';

export const ACCEPT = UPLOAD_EXTS.map(e => '.' + e);
export const MAX_BYTES = MAX_UPLOAD_BYTES;

export const takes = (i) => i === 0;

// planBatch(names) -> { schedule, refs, left }: one drop or pick of several files (indexes into names). schedule: the file imported (the
// first pure schedule format, else the first file; a workbook with no task table then becomes a reference); refs: the other table files
// (.xlsx .xlsm .csv .txt), read as chat references (workspace/logic/chatRefs.js); left: other schedule files, not imported (one at a time).
const TABLES = new Set(['xlsx', 'xlsm', 'csv', 'txt']);
const extOf = (n) => ((String(n || '').match(/\.([^.]+)$/) || [])[1] || '').toLowerCase();
export function planBatch(names) {
  const n = Array.isArray(names) ? names : [];
  if (!n.length) return { schedule: null, refs: [], left: [] };
  const pure = n.findIndex(x => !TABLES.has(extOf(x))), schedule = pure >= 0 ? pure : 0;
  const rest = n.map((_, i) => i).filter(i => i !== schedule);
  return { schedule, refs: rest.filter(i => TABLES.has(extOf(n[i]))), left: rest.filter(i => !TABLES.has(extOf(n[i]))) };
}

export function dropNote(n) {
  if (!Number.isInteger(n) || n < 2) return null;
  return { key: n === 2 ? 'ws.home.dz_left_1' : 'ws.home.dz_left_n', vals: { n: n - 1 } };
}

// Keys the vendored Dropzone asks for that map straight to ws.home.dz_<key>.
export const DZ_KEYS = ['drop', 'browse', 'tap', 'choose', 'unsupported_any', 'failed', 'list', 'done', 'retry', 'remove', 'bar', 'reading', 'uploaded_of',
  'no_files', 'clear', 'starting', 'almost', 'left', 'part', 'announce_done', 'announce_error'];
const COUNTED = new Set(['release', 'uploaded']);

export function dzText(key, vals = {}) {
  if (key === 'too_large') return { key: 'import.guard_too_big', vals: { mb: ((Number(vals.size) || 0) / 1048576).toFixed(1), max: MAX_UPLOAD_MB } };
  if (key === 'unsupported') return { key: 'parity.import_unsupported', vals: { ext: '.' + vals.ext } };
  if (COUNTED.has(key)) return { key: 'ws.home.dz_' + key + (vals.n === 1 ? '_1' : '_n'), vals };
  return DZ_KEYS.includes(key) ? { key: 'ws.home.dz_' + key, vals } : null;
}
