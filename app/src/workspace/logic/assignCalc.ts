// The productivity / workload relation of an assignment (F11, SP-07-10, SP-18-17, SP-20-17). Pure, no state.
//
//   volume = prod x number x (load / 100) x hours
//
// prod   productivity of ONE unit of the resource per working hour (volume unit / h)
// number units of the resource on the activity (fractional allowed)
// load   % of its working time the units spend on the activity (0 < load <= 100)
// hours  working hours of the activity (its calendar), the activity's duration
// vol    the activity's volume (m3, m2, m ...)
//
// Everything here is the one relation solved for one unknown; the others are given. Nothing is rounded except where the caller asks
// (`round6` for a value that is written back): a 62.5 % load stays 62.5, not 63.

export type AssignUnknown = 'vol' | 'hours' | 'number' | 'load' | 'prod';
export type AssignCalcKind = 'workload' | 'productivity' | 'duration' | 'units';

export interface AssignQuantities {
  vol?: number | null;
  hours?: number | null;
  number?: number | null;
  load?: number | null;
  prod?: number | null;
}

export interface AssignCalcRow {
  prod: number | null | undefined;
  load: number | null | undefined;
  hours: number | null | undefined;
  number: number | null | undefined;
  resHours: number | null;
  cost: number | null;
}

export type AssignCalcResult =
  | { ok: true; calc: AssignCalcKind; target: AssignUnknown; value: number; now: AssignCalcRow; after: AssignCalcRow; warnings: string[] }
  | { ok: false; calc: string; target?: AssignUnknown; now?: AssignCalcRow; reason: string };

export const UNKNOWNS: readonly AssignUnknown[] = ['vol', 'hours', 'number', 'load', 'prod'];
const ok = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
export const round6 = (x: number): number => (ok(x) ? Math.round(x * 1e6) / 1e6 : x);

/** Solve the relation for `target` (one of UNKNOWNS); q holds the other four. -> number, or null when a divisor is zero / a value is missing. */
export function solve(q: AssignQuantities, target: AssignUnknown | string): number | null {
  const v = q.vol, h = q.hours, n = q.number, l = q.load == null ? null : q.load / 100, p = q.prod;
  const need = (...xs: unknown[]): boolean => xs.every(x => ok(x) && x > 0);
  switch (target) {
    case 'vol': return need(p, n, l, h) ? p! * n! * l! * h! : null;
    case 'hours': return need(v, p, n, l) ? v! / (p! * n! * l!) : null;
    case 'number': return need(v, p, l, h) ? v! / (p! * l! * h!) : null;
    case 'load': return need(v, p, n, h) ? (v! / (p! * n! * h!)) * 100 : null;
    case 'prod': return need(v, n, l, h) ? v! / (n! * l! * h!) : null;
    default: return null;
  }
}

/** Resource-hours of an assignment: duration x number x load. */
export const resourceHours = (hours: number, number: number, load: number): number => hours * number * (load / 100);

/**
 * Calculate workload / productivity / duration / units with a preview (nothing is written here).
 *   q      { vol, hours, number, load, prod }   the assignment as it is now (prod each, load in %)
 *   calc   'workload' (solves load), 'productivity' (solves prod), 'duration' (solves hours), 'units' (solves number)
 *   opts   { prodOverride }  e.g. the historical / norm productivity for a workload calculation; { rate } cost per resource-hour
 * -> { ok, calc, target, value, now: row, after: row, warnings: [], reason? }  with row = { prod, load, hours, number, resHours, cost }
 */
export function calculate(q: AssignQuantities, calc: AssignCalcKind | string, opts: { prodOverride?: number | null; rate?: number } = {}): AssignCalcResult {
  const rate = opts.rate || 0;
  const row = (x: AssignQuantities): AssignCalcRow => ({ prod: x.prod, load: x.load, hours: x.hours, number: x.number, resHours: ok(x.hours) && ok(x.number) && ok(x.load) ? resourceHours(x.hours, x.number, x.load) : null, cost: ok(x.hours) && ok(x.number) && ok(x.load) ? resourceHours(x.hours, x.number, x.load) * rate : null });
  const now = row(q);
  const target = ({ workload: 'load', productivity: 'prod', duration: 'hours', units: 'number' } as Record<string, AssignUnknown>)[calc];
  if (!target) return { ok: false, calc, reason: 'unknown calculation ' + calc };
  const base: AssignQuantities = { ...q };
  if (opts.prodOverride != null && calc !== 'productivity') base.prod = opts.prodOverride;
  const value = solve(base, target);
  if (value == null) return { ok: false, calc, target, now, reason: 'missing' };
  const after: AssignQuantities = { ...base, [target]: value };
  const warnings: string[] = [];
  if (target === 'load' && value > 100 + 1e-9) warnings.push('over100');
  if (target === 'load' && value <= 0) warnings.push('zero');
  return { ok: true, calc: calc as AssignCalcKind, target, value, now, after: row(after), warnings };
}

/** The allocation of a volume over a duration (SP-20-17): set productivity, productivity of each unit, the workload at another set productivity. */
export function allocation({ vol, hours, number }: { vol?: number | null; hours: number; number: number }, altSetProd: number | null = null): { set: number | null; each: number | null; loadAt: number | null; hoursAt: number | null } {
  const set = ok(vol) && hours > 0 ? vol / hours : null;
  const each = set != null && number > 0 ? set / number : null;
  const loadAt = (sp: number): number | null => (set != null && sp > 0 ? (set / sp) * 100 : null); // workload % when the whole set produces `sp` per hour (duration unchanged)
  return { set, each, loadAt: altSetProd != null ? loadAt(altSetProd) : null, hoursAt: altSetProd != null && altSetProd > 0 && ok(vol) ? vol / altSetProd : null };
}

/** Split a volume between parts by share (fractions that need not add to 1) or by rate (productivity). parts: [{ id, share? , rate? }] -> [{ id, vol, pct }] adding up to vol exactly. */
export function splitVolume(vol: number, parts: Array<{ id: string; share?: number | null; rate?: number | null }>): Array<{ id: string; vol: number; pct: number }> {
  const w = parts.map(p => (p.share != null ? p.share : p.rate) || 0), tot = w.reduce((a, b) => a + b, 0);
  if (!(tot > 0)) return parts.map(p => ({ id: p.id, vol: 0, pct: 0 }));
  let used = 0;
  return parts.map((p, i) => {
    const v = i === parts.length - 1 ? vol - used : round6((vol * w[i]) / tot);
    used += v;
    return { id: p.id, vol: round6(v), pct: round6((w[i] / tot) * 100) };
  });
}

// ---------------------------------------------------------------- F11 table settings: the grid's tracks and which optional ones are hidden
/** The assignments grid, left to right: key and track width. `x` is the remove button. */
export const GRID_COLUMNS: Array<{ key: string; w: string }> = [['act', '46px'], ['res', 'minmax(150px,1.4fr)'], ['type', '84px'], ['num', '62px'], ['nummin', '58px'], ['prod', '62px'], ['load', '58px'], ['ldmin', '58px'], ['var', '32px'], ['team', '56px'], ['flag', '24px'], ['start', '56px'], ['finish', '56px'], ['float', '50px'], ['hours', '72px'], ['cost', '82px'], ['x', '24px']].map(([key, w]) => ({ key, w }));
export const OPTIONAL_COLUMNS: readonly string[] = ['type', 'nummin', 'prod', 'load', 'ldmin', 'var', 'team', 'flag', 'start', 'finish', 'float'];
/** The activity's early start, early finish (day numbers) and total float (working days) on the CPM the app shows; hidden until the user turns them on. */
export const DEFAULT_HIDDEN: readonly string[] = ['start', 'finish', 'float'];
export const actTimes = (cpm: any, id: string): { start: number; finish: number; float: number | null } | null => (cpm && cpm.S && cpm.S[id] !== undefined ? { start: cpm.S[id], finish: cpm.F[id], float: cpm.TF ? cpm.TF[id] : null } : null);
export const cleanHidden = (list: unknown): string[] => OPTIONAL_COLUMNS.filter(k => Array.isArray(list) && list.includes(k));
/** grid-template-columns with a 0 px track for each hidden column (the cells clip, so the rows keep their track count). */
export const gridTemplate = (hidden: unknown): string => { const h = new Set(cleanHidden(hidden)); return GRID_COLUMNS.map(c => (h.has(c.key) ? '0px' : c.w)).join(' '); };
