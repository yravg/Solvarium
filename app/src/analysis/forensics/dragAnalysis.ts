import { computeDragTable } from '../../engine/engine.js';
import { requireAnalysisWasm, wasmComputeDrag } from '../../engine/analysisWasmBridge.ts';
import { calcEngineOptions } from '../../workspace/logic/calcEngine.ts';

export interface ForensicDragRow {
  id: string;
  name: string;
  dur: number;
  floatWd: number;
  critical: boolean;
  withFinish: number;
  withoutFinish: number;
  dragWd: number;
  dragCal: number;
  dragCost: number;
  boundedByParallel: boolean;
  note: string;
}

export interface ForensicDragSummary {
  mode: 'cpm' | 'airl';
  unit: 'wd' | 'd';
  dayCost: number;
  currency: string;
  baseMakespanWd: number;
  baseMakespanCal: number;
  criticalCount: number;
  totalDragWd: number;
  totalDragCost: number;
  rows: ForensicDragRow[];
}

export function hasNonWorkingCalendar(project: Record<string, any> | null | undefined): boolean {
  if (!project) return false;
  if (project.defaultCal === 'wd5' || project.defaultCal === 'wd6') return true;
  const cal = project.calendars?.[project.defaultCal];
  if (!cal) return false;
  if (Array.isArray(cal.week) && cal.week.some((d: unknown) => !d)) return true;
  if (Array.isArray(cal.exceptions) && cal.exceptions.length > 0) return true;
  if (Array.isArray(cal.isWork) && cal.isWork.slice(0, 14).some((d: unknown) => !d)) return true;
  return false;
}

export function computeForensicDrag(
  project: Record<string, any> | null | undefined,
  opts: { mode?: 'cpm' | 'airl'; order?: string[] } = {},
): ForensicDragSummary | null {
  if (!project || !Array.isArray(project.activities) || !project.activities.length) return null;
  const mode: 'cpm' | 'airl' = opts.mode === 'airl' ? 'airl' : 'cpm';
  const useWd = hasNonWorkingCalendar(project);
  const unit: 'wd' | 'd' = useWd ? 'wd' : 'd';
  const dayCost = Number.isFinite(Number(project.dayCost)) ? Number(project.dayCost) : 0;
  const currency = String(project.currency || '$');

  let cpmOpts: Record<string, any> = {};
  try {
    cpmOpts = calcEngineOptions(project).opts || {};
  } catch {
    cpmOpts = {};
  }

  const tbl = mode === 'cpm' && !opts.order
    ? (() => {
        const w = requireAnalysisWasm('computeForensicDrag', wasmComputeDrag(project, cpmOpts), { ok: true, mode: 'cpm', baseMakespan: 0, baseMakespanWd: 0, rows: [] });
        return { base: { makespan: w.baseMakespan, makespanWd: w.baseMakespanWd }, rows: w.rows, mode };
      })()
    : computeDragTable(project, { mode, order: opts.order, cpm: cpmOpts });
  const rows: ForensicDragRow[] = (tbl.rows || []).map((r: Record<string, any>) => {
    const dur = Math.max(0, Number(r.dur) || 0);
    const dragWd = Number.isFinite(Number(r.dragWd)) ? Number(r.dragWd) : 0;
    const dragCal = Number.isFinite(Number(r.drag)) ? Number(r.drag) : 0;
    const shownDrag = useWd ? dragWd : dragCal;
    const withFinish = useWd ? (Number(r.withWd) || 0) : (Number(r.withDur) || 0);
    const withoutFinish = useWd ? (Number(r.withoutWd) || 0) : (Number(r.withoutDur) || 0);
    const floatWd = Number.isFinite(Number(r.float)) ? Number(r.float) : 0;
    const critical = !!r.critical;
    const dragCost = Number.isFinite(Number(r.dragCost)) ? Number(r.dragCost) : dragWd * dayCost;
    const boundedByParallel = critical && shownDrag > 0 && shownDrag < dur;
    const note = !critical
      ? 'Off critical path'
      : shownDrag < 0
        ? 'Reverse critical (FF/SS)'
        : shownDrag === 0
          ? 'Parallel critical path (0d cap)'
          : boundedByParallel
            ? `Capped by parallel float (${shownDrag} of ${dur}${unit})`
            : shownDrag > dur
              ? 'Calendar straddle (> dur)'
              : 'Full duration on critical path';
    return {
      id: String(r.id),
      name: String(r.name || r.id),
      dur,
      floatWd,
      critical,
      withFinish,
      withoutFinish,
      dragWd: shownDrag,
      dragCal,
      dragCost,
      boundedByParallel,
      note,
    };
  });

  const criticalRows = rows.filter(r => r.critical);
  const totalDragWd = rows.reduce((s, r) => s + Math.max(0, r.dragWd), 0);
  const totalDragCost = rows.reduce((s, r) => s + Math.max(0, r.dragCost), 0);

  return {
    mode,
    unit,
    dayCost,
    currency,
    baseMakespanWd: Number(tbl.base?.makespanWd) || 0,
    baseMakespanCal: Number(tbl.base?.makespan) || 0,
    criticalCount: criticalRows.length,
    totalDragWd,
    totalDragCost,
    rows,
  };
}

export function forensicDragCsv(summary: ForensicDragSummary): string {
  const esc = (v: unknown): string => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const head = ['Activity ID', 'Name', 'Duration', 'Total Float', 'Critical', 'Finish w/ Dur', 'Finish w/ 0', `Drag (${summary.unit})`, `Drag Cost (${summary.currency})`, 'Parallel Bound'];
  const lines = [head.map(esc).join(',')];
  for (const r of summary.rows) {
    lines.push([r.id, r.name, r.dur, r.floatWd, r.critical ? 'Yes' : 'No', r.withFinish, r.withoutFinish, r.dragWd, Math.round(r.dragCost), r.note].map(esc).join(','));
  }
  return lines.join('\n') + '\n';
}
