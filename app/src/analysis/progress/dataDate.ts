// Data date of an imported schedule (audit v2, decision 5): the file's status date (Spider CurTime, P6 last_recalc_date). When the file has
// none, or it is earlier than the latest actual date the file holds, the import warns and offers the latest actual instead (never silently moved).
//
//   checkDataDate(statusMs, actualMs[]) -> { dataDate, latestActual, issue }   issue null | 'missing' | 'early'; dataDate = the status date (null when missing)
//   isComplete(a)                         a day-grid activity is complete (status 'Complete'): no total / free float, out of the health checks (decision 6)

import { wasmProgressCheckDataDate } from '../../engine/analysisWasmBridge.ts';

export type DataDateIssue = 'missing' | 'early' | null;

export interface DataDateCheckResult {
  dataDate: number | null;
  latestActual: number | null;
  issue: DataDateIssue;
}

export const isComplete = (a: { status?: string } | null | undefined): boolean => !!a && a.status === 'Complete';

export function checkDataDate(statusMs: number | null | undefined, actualMs: Array<number | null | undefined> | null | undefined): DataDateCheckResult {
  const arr = actualMs || [];
  if (arr.length >= 16) {
    const aMs = Float64Array.from(arr, (v) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN));
    const sMs = typeof statusMs === 'number' && Number.isFinite(statusMs) ? statusMs : NaN;
    const w = wasmProgressCheckDataDate(sMs, aMs);
    if (w) {
      const dataDate = Number.isNaN(w[0]) ? null : w[0];
      const latestActual = Number.isNaN(w[1]) ? null : w[1];
      const issue: DataDateIssue = w[2] === 1 ? 'missing' : w[2] === 2 ? 'early' : null;
      return { dataDate, latestActual, issue };
    }
  }
  const xs = arr.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const latestActual = xs.length ? Math.max(...xs) : null;
  const dataDate = typeof statusMs === 'number' && Number.isFinite(statusMs) ? statusMs : null;
  const issue: DataDateIssue = latestActual == null ? null : dataDate == null ? 'missing' : dataDate < latestActual ? 'early' : null;
  return { dataDate, latestActual, issue };
}

/** the import warning for a check with an issue, else null */
export function dataDateWarning(
  chk: DataDateCheckResult | null | undefined,
  iso: (ms: number) => string = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' '),
): string | null {
  if (!chk || !chk.issue || chk.latestActual == null) return null;
  return chk.issue === 'missing'
    ? `data date: the file has no status date but holds actuals up to ${iso(chk.latestActual)}; the data date stays at the project start (use the latest actual to move it)`
    : `data date: the file's status date ${iso(chk.dataDate!)} is earlier than its latest actual ${iso(chk.latestActual)} (use the latest actual to move it)`;
}
