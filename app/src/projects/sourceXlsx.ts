// The vessel Gantt workbook an XLSX version was imported from, kept with the version (the sourceXer.js pattern). Without it a stored
// version reopens with no workbook layout (bars as planned, rows, Name Manager targets: the import's meta), so Excel sync (F114), the
// workbook view (F115), the vessel report and the write-back into the original package had nothing to read after a reload. Carried into
// later versions: they still write back into that workbook. Size-guarded like the XER: a book above the cap is not kept (the version
// opens as a plain project, as before).
//   record kind 'source-xlsx', id 'xlsx': { id, v: 1, data (base64), bytes, name, sheet, linked, at }
import { b64, unb64, MAX_PACKED_CHARS } from './sourceXer.ts';

export interface SaveSourceXlsxOptions {
  name?: string | null;
  sheet?: string | null;
  linked?: boolean;
  maxChars?: number;
}

export interface LoadedSourceXlsx {
  buf: ArrayBuffer;
  name: string | null;
  sheet: string | null;
  linked: boolean;
}

export const SOURCE_XLSX_KIND = 'source-xlsx';
const ID = 'xlsx';

/** keep `buf` (the .xlsx / .xlsm bytes) with version `cid`. opts: name, sheet (the Gantt sheet read), linked (vessel handoffs linked) -> true when kept. Never throws. */
export function saveSourceXlsx(store: any, cid: string | number, buf: ArrayBufferLike, { name, sheet, linked, maxChars = MAX_PACKED_CHARS }: SaveSourceXlsxOptions = {}): boolean {
  try {
    const data = b64(new Uint8Array(buf));
    if (data.length > maxChars) return false;
    store.saveRecord(cid, SOURCE_XLSX_KIND, { id: ID, v: 1, data, bytes: buf.byteLength, name: name || null, sheet: sheet || null, linked: !!linked, at: new Date().toISOString() }, { carry: true });
    return true;
  } catch { return false; } // storage full: the version stays a plain project
}

/** -> { buf: ArrayBuffer, name, sheet, linked } or null when version `cid` keeps no workbook */
export function loadSourceXlsx(store: any, cid: string | number): LoadedSourceXlsx | null {
  try {
    const row = store.loadRecords(cid, SOURCE_XLSX_KIND).find((r: any) => r.id === ID);
    if (!row) return null;
    const u8 = unb64(row.data);
    return { buf: u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer, name: row.name, sheet: row.sheet, linked: !!row.linked };
  } catch { return null; }
}
