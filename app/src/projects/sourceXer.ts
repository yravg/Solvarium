// The source file of an imported version, kept with the version (T-18-04 pattern, see p6schedule.js): without it a
// stored version reopens with no XER, so Assurance · Parity reads 'unknown' after a reload. The text is stored
// compressed (zlib, base64) as one record of the version, and is NOT carried into later versions: a version saved
// from edits is no longer that file. The browser's storage is small, so the size is guarded: a file whose packed
// text exceeds the cap keeps only its P6 dates record (early/late dates and float per activity, from the
// import's meta.p6Dates) and parity says it needs the file again.
//
//   record kind 'source-xer', id 'xer':
//     { id: 'xer', v: 1, enc: 'z64', data, chars, packed, name, at }                 the whole file
//     { id: 'xer', v: 1, enc: 'dates', truncated: true, chars, packed, dates, name }  the dates only
import { zlibSync, unzlibSync, strToU8, strFromU8 } from 'fflate';

export type P6DateTuple = [string, string | null, string | null, string | null, string | null, number | null, 0 | 1];

export interface SaveSourceXerOptions {
  name?: string | null;
  meta?: { p6Dates?: Record<string, { ES?: string; EF?: string; LS?: string; LF?: string; TF_days?: number; driving?: boolean }> } | null;
  maxChars?: number;
}

export interface SaveSourceXerResult {
  saved: 'xer' | 'dates' | 'none';
  chars: number;
  packed: number;
  reason?: string;
}

export interface LoadedSourceXer {
  xer: string | null;
  truncated: boolean;
  dates?: P6DateTuple[];
  name: string | null;
  chars: number;
  reason?: string;
}

export const SOURCE_XER_KIND = 'source-xer';
export const MAX_PACKED_CHARS = 1200000; // ~2.4 MB of UTF-16 in a 5 MB localStorage that also holds the versions
const ID = 'xer';

export const b64 = (u8: Uint8Array): string => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
export const unb64 = (t: string): Uint8Array => { const s = atob(t), u8 = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i); return u8; };
export const packText = (text: string): string => b64(zlibSync(strToU8(text), { level: 6 }));
export const unpackText = (data: string): string => strFromU8(unzlibSync(unb64(data)));

// meta.p6Dates { id: { ES, EF, LS, LF, TF_days, driving, ... } } → [[id, ES, EF, LS, LF, TF_days, driving]]
const datesOf = (p6Dates: Record<string, { ES?: string; EF?: string; LS?: string; LF?: string; TF_days?: number; driving?: boolean }> | null | undefined): P6DateTuple[] =>
  Object.entries(p6Dates || {}).map(([id, d]) => [id, d.ES || null, d.EF || null, d.LS || null, d.LF || null, d.TF_days ?? null, d.driving ? 1 : 0]);

/**
 * Keep the source file of version `cid`. → { saved: 'xer' | 'dates' | 'none', chars, packed, reason? }. Never throws.
 * opts: name, meta (the import's meta, for the dates fallback), maxChars (the cap, for tests).
 */
export function saveSourceXer(store: any, cid: string | number, text: string, { name, meta, maxChars = MAX_PACKED_CHARS }: SaveSourceXerOptions = {}): SaveSourceXerResult {
  if (!text || typeof text !== 'string') return { saved: 'none', chars: 0, packed: 0, reason: 'no source text' };
  let data = '';
  try { data = packText(text); } catch (e) { return { saved: 'none', chars: text.length, packed: 0, reason: 'could not pack: ' + (e as Error).message }; }
  const base = { id: ID, v: 1, chars: text.length, packed: data.length, name: name || null, at: new Date().toISOString() };
  const put = (row: Record<string, unknown>): unknown => store.saveRecord(cid, SOURCE_XER_KIND, row, { carry: false });
  let why: string | null = null;
  if (data.length <= maxChars) {
    try { put({ ...base, enc: 'z64', data }); return { saved: 'xer', chars: text.length, packed: data.length }; }
    catch (e) { why = (e as Error).message; } // storage full: fall through to the dates record
  } else why = 'the file is ' + Math.round(text.length / 104857.6) / 10 + ' MB (' + Math.round(data.length / 1024) + ' KB packed), above the ' + Math.round(maxChars / 1024) + ' KB cap';
  const dates = datesOf(meta && meta.p6Dates);
  try { put({ ...base, enc: 'dates', truncated: true, dates, reason: why }); return { saved: 'dates', chars: text.length, packed: data.length, reason: why || undefined }; }
  catch (e) { return { saved: 'none', chars: text.length, packed: data.length, reason: (e as Error).message }; }
}

/** → { xer: text | null, truncated: boolean, dates?, name, chars, reason? } or null when the version holds no source record. */
export function loadSourceXer(store: any, cid: string | number): LoadedSourceXer | null {
  let row: any = null;
  try { row = store.loadRecords(cid, SOURCE_XER_KIND).find((r: any) => r.id === ID) || null; } catch { return null; }
  if (!row) return null;
  if (row.enc === 'z64') {
    try { return { xer: unpackText(row.data), truncated: false, name: row.name, chars: row.chars }; }
    catch (e) { return { xer: null, truncated: true, name: row.name, chars: row.chars, reason: 'the stored source could not be read: ' + (e as Error).message }; }
  }
  return { xer: null, truncated: true, dates: row.dates || [], name: row.name, chars: row.chars, reason: row.reason || 'too large to keep' };
}
