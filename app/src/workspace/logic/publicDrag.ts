// DRG-004: the public drag tool (route /drag): a schedule file is read in the browser, never sent anywhere, and the removal drag of every activity is
// shown and exported. Pure: the engine is passed in. The maths is engine.js computeDragTable (untouched).
import { calcEngineOptions } from './calcEngine.js';

export interface DragRow {
  id: string;
  name: string;
  dur: number;
  drag: number;
  critical: boolean;
}

export interface DragRowsResult {
  mode: string;
  makespan: number;
  rows: DragRow[];
}

export interface DragEngineLike {
  computeDragTable: (project: unknown, opts: Record<string, unknown>) => {
    base: { makespan: number };
    rows: Array<{ id: string; name: string; dur: number; drag: number; critical?: unknown }>;
  };
}

export const NO_UPLOAD: readonly string[] = ['The file is read in this browser tab.', 'Nothing is uploaded, stored or sent: close the tab and it is gone.', 'No account is needed.'];

/** drag of every activity: { rows: [{ id, name, dur, drag, critical }] largest first, makespan, mode } */
export function dragRows(E: DragEngineLike, project: unknown, mode = 'cpm'): DragRowsResult {
  const t = E.computeDragTable(project, { mode, cpm: calcEngineOptions(project).opts }); // the file's progress logic (audit v2 D1)
  return { mode, makespan: t.base.makespan, rows: t.rows.map(r => ({ id: r.id, name: r.name, dur: r.dur, drag: r.drag, critical: !!r.critical })) };
}
const cell = (v: unknown): string => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export const dragCsv = (rows: Array<Pick<DragRow, 'id' | 'name' | 'dur' | 'drag'> & { critical?: boolean }>): string => ['id,name,duration,drag,critical', ...rows.map(r => [r.id, r.name, r.dur, r.drag, r.critical ? 'yes' : 'no'].map(cell).join(','))].join('\n');
