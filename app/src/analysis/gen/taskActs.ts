// Intelligent Scheduling S7 (docs/roadmap/intelligent-scheduling.md; PRD rev B SOLIS-052 task activities, 053 daily output Sum / Max; board IS10). Pure.
// A generated task can hold activities (formwork, rebar, pour, a pump paid per working day). Each quantity row takes qty / daily output / crew days;
// the task duration follows the largest (Max, the default) or the total (Sum), rounded up to whole working days (at least 1); Off keeps the duration
// typed by hand. A time-based row (no quantity) costs its rate per working day of the task and follows every duration change.
//   actDays(row) -> days (unrounded) | null            row = { name, qty, unit, dailyOutput, crew, unitCost, timeBased? }
//   taskDuration(rows, mode) -> { raw, days } | null   mode 'max' | 'sum' | 'off' (null: nothing to compute from)
//   taskCost(rows, days) -> { qtyCost, timeCost, total }
//   applyActivities(project, ids, mode) -> { project, changed: [{ id, from, to }] }   rows kept on the activity as a.genActs
//   rowsBehind(project, boq, id) -> { rows, qty, cost }  the BoQ rows a generated task was made from (gen.rows), with unit rates

import { wasmGenTaskActsBatch } from '../../engine/analysisWasmBridge.ts';

export type TaskActMode = 'max' | 'sum' | 'off';

export interface TaskActRow {
  name?: string;
  qty?: number | string;
  unit?: string;
  dailyOutput?: number | string;
  crew?: number | string;
  unitCost?: number | string;
  timeBased?: boolean;
}

export interface TaskDurationResult {
  raw: number;
  days: number;
}

export interface TaskCostResult {
  qtyCost: number;
  timeCost: number;
  total: number;
}

export interface TaskActActivity {
  id: string;
  dur: number;
  gen?: { rows?: string[]; [k: string]: unknown };
  genActs?: { rows: TaskActRow[]; mode?: TaskActMode };
  [k: string]: unknown;
}

export interface TaskActProject {
  activities: TaskActActivity[];
  [k: string]: unknown;
}

export interface RowsBehindBoq {
  scope?: Array<{ id: string; code: string; qty?: number | string; [k: string]: unknown }>;
  costItems?: Record<string, { unitCost?: number | string } | undefined>;
}

export const actDays = (r: TaskActRow): number | null =>
  (r.timeBased || !(+(r.dailyOutput ?? 0) > 0) || !(+(r.qty ?? 0) > 0) ? null : +(r.qty ?? 0) / +(r.dailyOutput ?? 0) / Math.max(1, +(r.crew ?? 0) || 1));
const up = (x: number): number => Math.max(1, Math.ceil(x - 1e-9));

export function taskDuration(rows: TaskActRow[] | null | undefined, mode: TaskActMode = 'max'): TaskDurationResult | null {
  const list = rows || [];
  if (mode === 'off' || !list.length) return null;
  const w = wasmGenTaskActsBatch(
    new Uint32Array([0, list.length]),
    new Uint8Array(list.map((r) => (r.timeBased ? 1 : 0))),
    new Float64Array(list.map((r) => +(r.qty ?? 0) || 0)),
    new Float64Array(list.map((r) => +(r.dailyOutput ?? 0) || 0)),
    new Float64Array(list.map((r) => +(r.crew ?? 0) || 0)),
    new Float64Array(list.map((r) => +(r.unitCost ?? 0) || 0)),
    new Uint8Array([mode === 'sum' ? 1 : 0]),
    new Float64Array([0]),
    0,
  );
  if (w) return Number.isFinite(w[0]) ? { raw: w[0], days: w[1] } : null;
  const d = list.map(actDays).filter((v): v is number => v != null);
  if (!d.length) return null;
  const raw = mode === 'sum' ? d.reduce((t, v) => t + v, 0) : Math.max(...d);
  return { raw, days: up(raw) };
}

export function taskCost(rows: TaskActRow[] | null | undefined, days: number): TaskCostResult {
  const list = rows || [];
  if (list.length) {
    const w = wasmGenTaskActsBatch(
      new Uint32Array([0, list.length]),
      new Uint8Array(list.map((r) => (r.timeBased ? 1 : 0))),
      new Float64Array(list.map((r) => +(r.qty ?? 0) || 0)),
      new Float64Array(list.map((r) => +(r.dailyOutput ?? 0) || 0)),
      new Float64Array(list.map((r) => +(r.crew ?? 0) || 0)),
      new Float64Array(list.map((r) => +(r.unitCost ?? 0) || 0)),
      new Uint8Array([2]),
      new Float64Array([days]),
      0,
    );
    if (w) return { qtyCost: w[2], timeCost: w[3], total: w[4] };
  }
  let qtyCost = 0, timeCost = 0;
  for (const r of list) { if (r.timeBased) timeCost += (+(r.unitCost ?? 0) || 0) * days; else qtyCost += (+(r.qty ?? 0) || 0) * (+(r.unitCost ?? 0) || 0); }
  return { qtyCost, timeCost, total: qtyCost + timeCost };
}

export function applyActivities(
  project: TaskActProject,
  ids: string[],
  mode: TaskActMode = 'max',
): { project: TaskActProject; changed: Array<{ id: string; from: number; to: number }> } {
  const want = new Set(ids), changed: Array<{ id: string; from: number; to: number }> = [];
  const activities = project.activities.map((a) => {
    if (!want.has(a.id) || !a.genActs) return a;
    const t = taskDuration(a.genActs.rows, mode);
    if (!t || t.days === a.dur) return a.genActs.mode === mode ? a : { ...a, genActs: { ...a.genActs, mode } };
    changed.push({ id: a.id, from: a.dur, to: t.days });
    return { ...a, dur: t.days, genActs: { ...a.genActs, mode } };
  });
  return { project: { ...project, activities }, changed };
}

export function rowsBehind(
  project: TaskActProject,
  boq: RowsBehindBoq | null | undefined,
  id: string,
): { rows: Array<{ id: string; code: string; qty?: number | string; unitCost: number | string | null; [k: string]: unknown }>; qty: number; cost: number } {
  const a = (project.activities || []).find((x) => x.id === id), ids = new Set((a && a.gen && a.gen.rows) || []);
  const rows = ((boq && boq.scope) || []).filter((s) => ids.has(s.id)).map((s) => ({ ...s, unitCost: ((boq && boq.costItems) || {})[s.code]?.unitCost ?? null }));
  return { rows, qty: rows.reduce((t, s) => t + (+(s.qty ?? 0) || 0), 0), cost: rows.reduce((t, s) => t + (+(s.qty ?? 0) || 0) * (+(s.unitCost ?? 0) || 0), 0) };
}
