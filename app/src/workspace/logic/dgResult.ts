// L-05: the day-grid calculation result as one model (F10 section "Calculation result"): the KPI row, one row per activity, the negative-float rows and the summary counts.
//
//   dgResultModel({ project, cpm, dg, drag, floats })  ->  null (no CPM) | {
//     mode: { backward, alap },              the F19 direction / ASAP-ALAP of the saved record (both false = plain forward ASAP)
//     target: day | null, finish: day (grid day the calculated finish falls on, end-of-day), margin: days | null, critical: n, total: n,
//     bold: 'early' | 'late',                which dates are the scheduled ones: the late dates under ALAP, the early dates otherwise
//     floatsOff: bool,                       Without calculating floats: the float and drag columns print an em dash
//     rows: [{ id, name, dur, es, ef, ls, lf, tf, drag, critical }]   days; ef / lf are the last day worked (exclusive ends minus one for a task), tf null when floats are off
//     negative: [{ id, lf, tf }]             rows with a total float below zero (the target is before the finish), worst first
//   }
//
// ASSUMED (the mock is hand-worked sample data, Spider documents no result layout): float is the engine's total float, which is against the target finish when
// one is set (the solve is given the target); the unit label is wd as in the mock; drag is the removal drag of the CPM drag table in days, blank for a milestone.
import { lastWorkedDay } from './reportDates.ts';

export interface DgResultRow {
  id: string;
  name: string;
  dur: number;
  es: number;
  ef: number;
  ls: number;
  lf: number;
  tf: number | null;
  drag: number | null;
  critical: boolean;
}

export interface DgResultModel {
  mode: { backward: boolean; alap: boolean };
  target: number | null;
  finish: number;
  margin: number | null;
  critical: number;
  total: number;
  bold: 'early' | 'late';
  floatsOff: boolean;
  rows: DgResultRow[];
  negative: DgResultRow[];
}

export interface DgCpmResultLike {
  ok?: boolean;
  makespan: number;
  ES: Record<string, number>;
  EF: Record<string, number>;
  LS: Record<string, number>;
  LF: Record<string, number>;
  TF: Record<string, number>;
  critical?: Set<string> | Record<string, unknown> | null;
}

export interface DgResultInput {
  project?: unknown;
  cpm?: unknown;
  dg?: { res?: DgCpmResultLike; opts: { asap?: string; direction?: string; targetFinish?: number | null } } | null;
  drag?: unknown;
  floats?: boolean;
}

export function dgResultModel({ project, cpm, dg, drag, floats = true }: DgResultInput): DgResultModel | null {
  const cpmRes = cpm as DgCpmResultLike | null | undefined;
  const proj = project as { activities?: Array<{ id: string; name?: string; dur: number; [key: string]: unknown }> } | null | undefined;
  const dragRes = drag as { rows?: Array<{ id: string; drag: number }> } | null | undefined;
  if (!proj || !cpmRes || !cpmRes.ok) return null;
  const src = dg && dg.res ? dg.res : cpmRes, byDrag = new Map<string, number>(((dragRes && dragRes.rows) || []).map(r => [r.id, r.drag]));
  const alap = !!(dg && dg.opts.asap === 'alap'), backward = !!(dg && dg.opts.direction === 'backward');
  const rows: DgResultRow[] = (proj.activities || []).filter(a => src.ES[a.id] !== undefined).map(a => {
    const dVal = byDrag.get(a.id);
    return {
      id: a.id, name: a.name || a.id, dur: a.dur, es: src.ES[a.id], ef: lastWorkedDay(a, src.ES[a.id], src.EF[a.id]), ls: src.LS[a.id], lf: lastWorkedDay(a, src.LS[a.id], src.LF[a.id]),
      tf: floats ? src.TF[a.id] : null, drag: floats && dVal != null && dVal > 0 ? dVal : null, critical: src.critical instanceof Set ? src.critical.has(a.id) : !!(src.critical && src.critical[a.id]),
    };
  });
  const target = dg && dg.opts.targetFinish != null ? dg.opts.targetFinish : null;
  return {
    mode: { backward, alap }, target, finish: Math.max(0, src.makespan - 1), margin: target == null ? null : target - src.makespan,
    critical: rows.filter(r => r.critical).length, total: rows.length, bold: alap || backward ? 'late' : 'early', floatsOff: !floats, rows,
    negative: rows.filter(r => r.tf != null && r.tf < 0).sort((x, y) => (x.tf ?? 0) - (y.tf ?? 0)),
  };
}
