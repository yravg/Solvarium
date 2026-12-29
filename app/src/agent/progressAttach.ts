// FEAT-12: a progress return attached in the chat (.xlsx / .xlsm / .csv) goes straight into the chat progress preview (analysisLive.js
// parseProgress -> statusUpdate, PRG-001 / PRG-006) instead of the schedule import. The workbook is read by the import-template reader
// (io/importTemplates.js grids), so the F58 progress-return template and a contractor's own sheet are read the same way.
// Pure: nothing is committed. The result is the chat request the planner would have pasted; sending it previews the update, and
// "commit progress ..." with the same rows applies it as one named step (progressLive).
//
// Hook point (coordinator): in state/agentChat.ts agentVals, onAgAttach, before importFile:
//   const f = e.target.files[0]; const r = await progressFromAttachment(new Uint8Array(await f.arrayBuffer()), f.name, this.project);
//   if (r.ok) { e.target.value = ''; return this.agentSend(r.request); }   // else: importFile(f, { preview: true }) as today
// A file that is a schedule (it has a duration or predecessor column) or has no id + progress column answers { ok: false } and keeps
// today's import path.
import { grids } from '../io/importTemplates.ts';
import { requireAgentWasm, wasmAgentProgressAttach } from '../engine/agentWasmBridge.ts';

export interface ProgressRow {
  id: string;
  pct?: number;
  start?: string;
  finish?: string;
  remain?: number;
  qty?: number;
  qtyTotal?: number;
  steps?: string;
}

export type ProgressGridResult =
  | { ok: true; rows: ProgressRow[]; statusDate: string; request: string; columns: Record<string, string>; sheet?: string }
  | { ok: false; reason: string; table?: boolean };

export function cellDate(v: unknown): string {
  return requireAgentWasm('cellDate', wasmAgentProgressAttach<string>({ fn: 'cell_date', value: v ?? null }), () => '');
}

export function progressFromGrid(grid: unknown[][] | null | undefined, name = 'return'): ProgressGridResult {
  return requireAgentWasm(
    'progressFromGrid',
    wasmAgentProgressAttach<ProgressGridResult>({ fn: 'progress_from_grid', grid: grid || [], name }),
  );
}

const isZip = (b: Uint8Array | null | undefined): boolean => !!(b && b[0] === 0x50 && b[1] === 0x4B);
/** bytes of an attached file -> progressFromGrid on the first sheet that holds a progress table. A file the reader cannot read answers { ok: false }. */
export function progressFromAttachment(bytes: Uint8Array, name = ''): ProgressGridResult {
  const ext = (String(name).match(/\.([^.]+)$/) || ['', ''])[1].toLowerCase();
  if (!['xlsx', 'xlsm', 'csv'].includes(ext)) return { ok: false, reason: 'not a spreadsheet' };
  let sheets: Array<{ name: string; grid: unknown[][] }>;
  try {
    if (ext === 'csv' || !isZip(bytes)) {
      const text = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, ''), lines = text.split(/\r?\n/).filter(l => l.trim());
      const sep = lines[0] && lines[0].split(';').length > lines[0].split(',').length ? ';' : ',';
      sheets = [{ name, grid: lines.map(l => (l.match(new RegExp(`("([^"]|"")*"|[^${sep}]*)(${sep}|$)`, 'g')) || []).map(c => c.replace(new RegExp(sep + '$'), '').replace(/^"|"$/g, '').replace(/""/g, '"'))) }];
    } else sheets = grids(bytes);
  } catch (e) { return { ok: false, reason: 'unreadable: ' + (e as Error).message }; }
  let last: { ok: false; reason: string; table?: boolean } = { ok: false, reason: 'no sheet' };
  for (const sh of sheets) { const r = progressFromGrid(sh.grid, name); if (r.ok) return { ...r, sheet: sh.name }; if (!last.table) last = { ...r, table: /reports no progress/.test(r.reason) }; }
  return last;
}
