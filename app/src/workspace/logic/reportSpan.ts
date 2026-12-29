// Report period modes (Spider help: Report Template properties, "For a given period"). Pure.
//   MODES                      whole | dates | toDataDate | shift | fromDataDate
//   resolveSpan(span, ctx)     span { mode, start, end, unit, shiftStart, shiftEnd }, ctx { projStart, projEnd, dataDate } (ISO) -> { start, end } (ISO)
// whole = the whole project; dates = the typed start and finish (blank = project); toDataDate = project start to the data date; fromDataDate = data date to the project end;
// shift = the data date moved by shiftStart / shiftEnd periods of `unit` (day, week, month, quarter, year). Without a data date every mode gives the whole project.
import { epochDay, isoOfDay } from './reportGrid.js';
export type ReportSpanMode = 'whole' | 'dates' | 'toDataDate' | 'shift' | 'fromDataDate';

export interface ReportSpanSpec {
  mode?: ReportSpanMode | string;
  start?: string;
  end?: string;
  unit?: 'day' | 'week' | 'month' | 'quarter' | 'year' | string;
  shiftStart?: number | string;
  shiftEnd?: number | string;
}

export interface ReportSpanContext {
  projStart: string;
  projEnd: string;
  dataDate?: string | null;
}

export interface ResolvedSpan {
  start: string;
  end: string;
}

export const MODES: readonly ReportSpanMode[] = ['whole', 'dates', 'toDataDate', 'shift', 'fromDataDate'];
const MONTHS: Record<string, number> = { month: 1, quarter: 3, year: 12 };
function addUnits(iso: string, n: number, unit: string): string {
  const d = epochDay(iso);
  if (unit === 'day') return isoOfDay(d + n);
  if (unit === 'week') return isoOfDay(d + 7 * n);
  const x = new Date(d * 86400000), m = x.getUTCMonth() + n * (MONTHS[unit] || 1), y = x.getUTCFullYear() + Math.floor(m / 12), mm = ((m % 12) + 12) % 12;
  const last = new Date(Date.UTC(y, mm + 1, 0)).getUTCDate();
  return isoOfDay(Math.round(Date.UTC(y, mm, Math.min(x.getUTCDate(), last)) / 86400000)); // 31 Jan + 1 month = 28/29 Feb
}
export function resolveSpan(span: ReportSpanSpec | null | undefined, ctx: ReportSpanContext): ResolvedSpan {
  const s = span || {}, whole: ResolvedSpan = { start: ctx.projStart, end: ctx.projEnd }, dd = Number.isFinite(epochDay(ctx.dataDate)) ? ctx.dataDate! : null;
  if (s.mode === 'dates') return { start: Number.isFinite(epochDay(s.start)) ? s.start! : whole.start, end: Number.isFinite(epochDay(s.end)) ? s.end! : whole.end };
  if (!dd) return whole;
  if (s.mode === 'toDataDate') return { start: whole.start, end: dd };
  if (s.mode === 'fromDataDate') return { start: dd, end: whole.end };
  if (s.mode === 'shift') { const u = s.unit || 'week'; return { start: addUnits(dd, Number(s.shiftStart) || 0, u), end: addUnits(dd, Number(s.shiftEnd) || 0, u) }; }
  return whole;
}
