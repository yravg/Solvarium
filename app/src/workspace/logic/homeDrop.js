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
