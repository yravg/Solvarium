// DCF maths of the investment analysis (F73: NPV, IRR, MIRR, simple and discounted payback). Pure and deterministic: numbers in, numbers and an
// explicit status out; nothing here reads the project (finance.analyse and financeCommands.projectComponents build the cash-flow series).
//
// What Spider documents (PRD 8.3, Appendix B): the options (discount by month / quarter / year, simple / complex, start / end of period, payback
// first / last), a discount rate and a capitalisation flag per cost component, PROJCALCIRR / MIRR / PAYBACK. It prints NO formula and NO worked
// number, so the formulas below are the textbook ones and every reading Spider does not state is marked ASSUMED:
//   ASSUMED  complex = (1 + r)^-t and simple = 1 / (1 + r t); no source prints either formula.
//   ASSUMED  period 0 is today and its end-of-period flow is not discounted (t = i); a reading where period 0 ends at t = 1 is equally defensible.
//   ASSUMED  start of period = t = i - 1 (one period earlier); used for discounting only, never for the payback time.
//   ASSUMED  the annual -> period rate conversion (periodRate).
//   ASSUMED  MIRR always compounds (it ignores simple / complex and start / end); its finance rate is the rate of the first non-capitalised component
//            with a negative flow, its reinvestment rate the rate (or capitalisation rate) of the component named by CODEMIRR, else of the first capitalised one.
//   ASSUMED  the payback is measured in elapsed periods from period 0 (the period index plus the fraction), whatever the start / end option.
//   ASSUMED  a first flow above zero has nothing to recover: payback 0.
//
//   flows[i]   net cash flow of period i (period 0 = today); rates are percentages
//   at         end | start      period i is discounted i periods at its END, i - 1 at its START
//   method     complex | simple factor (1 + r)^-t  |  1 / (1 + r t)
//
// A solver never returns a made-up number: every result carries a status and, when it has no value, `rate` / `at` is null.
import { exp, log } from '../../util/fdlibm.ts';
export type DiscountAt = 'end' | 'start';
export type DiscountMethod = 'complex' | 'simple';
export type DiscountPeriod = 'month' | 'quarter' | 'year';

export interface IrrResult {
  status: 'ok' | 'multiple' | 'noRoot' | 'noSignChange' | 'singleFlow' | 'allZero';
  rate: number | null;
  roots: number[];
  signChanges: number;
}

export interface MirrResult {
  status: 'ok' | 'tooShort' | 'noNegative' | 'noPositive';
  rate: number | null;
}

export interface PaybackResult {
  status: 'ok' | 'never' | 'notHeld' | 'allZero';
  at: any;
}

export const PER_YEAR: Record<DiscountPeriod, number> = { month: 12, quarter: 4, year: 1 };
// RS-FLD.4: a pow every platform and the Rust port (solvarium-fields js.rs) compute bit for bit: squaring, else fdlibm exp(y log x).
export function dpow(x: number, y: number): number {
  if (Number.isInteger(y)) { let r = 1, b = x, n = Math.abs(y); while (n > 0) { if (n % 2) r *= b; b *= b; n = Math.floor(n / 2); } return y < 0 ? 1 / r : r; }
  return x > 0 && Number.isFinite(x) && Number.isFinite(y) ? exp(y * log(x)) : Math.pow(x, y); // x <= 0, infinities: pow's exact special cases
}

export const timeOf = (i: number, at: DiscountAt | string): number => (at === 'start' ? i - 1 : i);
export const factorOf = (ratePct: number, t: number, method: DiscountMethod | string): number => { const r = (+ratePct || 0) / 100; return method === 'simple' ? 1 / (1 + r * t) : dpow(1 + r, -t); };

/** NPV of one flow list at one rate. */
export function npv(flows: number[], ratePct: number, { at = 'end', method = 'complex' }: { at?: DiscountAt | string; method?: DiscountMethod | string } = {}): number {
  return flows.reduce((s, f, i) => s + f * factorOf(ratePct, timeOf(i, at), method), 0);
}

/**
 * Annual rate -> rate of one period. ASSUMED: Spider does not say how an annual rate becomes a monthly / quarterly one; complex compounds
 * ((1 + a)^(1/k) - 1, so k periods give back the annual rate), simple divides (a / k). Opt-in (rateBasis 'annual'); the default reads every rate as per period.
 */
export function periodRate(annualPct: number, period: string, method: DiscountMethod | string = 'complex'): number {
  const k = PER_YEAR[period as DiscountPeriod]; if (!k) throw new Error('unknown period ' + period + ' (month, quarter or year)');
  const a = +annualPct || 0;
  return method === 'simple' ? a / k : (dpow(1 + a / 100, 1 / k) - 1) * 100;
}
/** The inverse of periodRate: a rate per period as an annual rate. */
export function annualRate(periodPct: number, period: string, method: DiscountMethod | string = 'complex'): number {
  const k = PER_YEAR[period as DiscountPeriod]; if (!k) throw new Error('unknown period ' + period + ' (month, quarter or year)');
  const p = +periodPct || 0;
  return method === 'simple' ? p * k : (dpow(1 + p / 100, k) - 1) * 100;
}

// scan points (decimal rates): every 1 % from lo to 100 %, then x1.1 up to hi
const scanGrid = (lo: number, hi: number): number[] => {
  const g = [lo];
  for (let k = Math.floor(lo * 100) + 1; k < 100 && k / 100 < hi; k++) if (k / 100 > lo) g.push(k / 100);
  for (let r = 1; r < hi; r *= 1.1) g.push(r);
  g.push(hi); return g;
};

/**
 * IRR: every rate above -100 % (up to 10,000 %) where NPV = 0, found by scanning for sign changes and bisecting each. Where NPV turns around the scan is
 * refined, so two roots closer than a scan cell are found; two roots closer than 1/400 of a cell, or a double root (NPV touches zero), can still be missed.
 * -> { status, rate, roots, signChanges }  status: ok (one root; rate) | multiple (several roots; rate null, roots listed) | noRoot (sign changes but NPV never
 * reaches zero) | noSignChange | singleFlow | allZero. Roots are percentages in ascending order.
 */
export function irrSolve(flows: number[], { at = 'end', method = 'complex' }: { at?: DiscountAt | string; method?: DiscountMethod | string } = {}): IrrResult {
  const res = (status: IrrResult['status'], signChanges = 0, roots: number[] = []): IrrResult => ({ status, rate: status === 'ok' ? roots[0] : null, roots, signChanges });
  const idx = flows.map((x, i) => (x ? i : -1)).filter(i => i >= 0);
  if (!idx.length) return res('allZero');
  if (idx.length === 1) return res('singleFlow');
  let sc = 0; for (let k = 1; k < idx.length; k++) if ((flows[idx[k]] > 0) !== (flows[idx[k - 1]] > 0)) sc++;
  if (!sc) return res('noSignChange');
  const f = (r: number): number => idx.reduce((s, i) => s + flows[i] * factorOf(r * 100, timeOf(i, at), method), 0);
  let lo = -0.99, hi = 100;
  if (method === 'simple') { // 1 / (1 + r t) has a pole at r = -1 / t: stay between the poles
    const tmin = timeOf(idx[0], at), tmax = timeOf(idx[idx.length - 1], at);
    if (tmax > 0) lo = Math.max(lo, -1 / tmax + 1e-9);
    if (tmin < 0) hi = Math.min(hi, -1 / tmin - 1e-9);
  }
  // roots of f on a list of points: exact zeros and sign changes (bisected)
  const scan = (pts: number[]): number[] => {
    const out: number[] = []; let pr: number | null = null, pv: number | null = null;
    for (const r of pts) {
      const v = f(r);
      if (!Number.isFinite(v)) { pr = pv = null; continue; }
      if (v === 0) out.push(r);
      else if (pv != null && pv !== 0 && pv * v < 0 && pr != null) {
        let a = pr, b = r, fa = pv;
        for (let k = 0; k < 200; k++) { const m = (a + b) / 2, fm = f(m); if (fm === 0) { a = b = m; break; } if (fa * fm < 0) b = m; else { a = m; fa = fm; } }
        out.push((a + b) / 2);
      }
      pr = r; pv = v;
    }
    return out;
  };
  const grid = scanGrid(lo, hi), vals = grid.map(f), found = scan(grid);
  // NPV turns around inside a cell: two roots may sit in it (or one on a grid point), so scan that stretch 400 times finer
  for (let k = 1; k + 1 < grid.length; k++) {
    const d1 = vals[k] - vals[k - 1], d2 = vals[k + 1] - vals[k];
    if (Number.isFinite(d1) && Number.isFinite(d2) && d1 * d2 < 0) found.push(...scan(Array.from({ length: 401 }, (_, j) => grid[k - 1] + (grid[k + 1] - grid[k - 1]) * j / 400)));
  }
  const roots = found.sort((a, b) => a - b).filter((r, k, l) => !k || r - l[k - 1] > 1e-9 * Math.max(1, Math.abs(r)));
  return res(roots.length === 0 ? 'noRoot' : roots.length === 1 ? 'ok' : 'multiple', sc, roots.map(r => r * 100));
}

/**
 * MIRR as a percentage (the usual definition): positive flows compound at the reinvestment rate to the last period, negative ones are discounted at the
 * finance rate to the first. -> { status, rate }  status: ok | tooShort | noNegative | noPositive.
 */
export function mirrSolve(flows: number[], financePct: number, reinvestPct: number): MirrResult {
  const n = flows.length - 1; if (n < 1) return { status: 'tooShort', rate: null };
  let pvNeg = 0, fvPos = 0;
  flows.forEach((x, i) => { if (x < 0) pvNeg += x / dpow(1 + financePct / 100, i); else if (x > 0) fvPos += x * dpow(1 + reinvestPct / 100, n - i); });
  if (!(pvNeg < 0)) return { status: 'noNegative', rate: null };
  if (!(fvPos > 0)) return { status: 'noPositive', rate: null };
  return { status: 'ok', rate: (dpow(fvPos / -pvNeg, 1 / n) - 1) * 100 };
}

/**
 * Payback in elapsed periods from period 0 (the index, never the start / end shift of timeOf: a payback below zero would mean nothing), linear inside the
 * period where the cumulative flow reaches zero. Pass the discounted flows for the discounted payback. first = the first time, last = the last time (only
 * when the cumulative flow ends at or above zero). A first flow above zero has nothing to recover: paid back at once (at its period). -> { status, at }
 * status: ok | never | notHeld | allZero.
 */
export function paybackSolve(flows: number[], { which = 'first' }: { which?: 'first' | 'last' | string } = {}): PaybackResult {
  if (!flows.some(x => x)) return { status: 'allZero', at: null };
  let cum = 0, started = false; const ups: number[] = [];
  flows.forEach((x, i) => {
    const prev = cum; cum += x;
    if (!started && x) { started = true; if (x > 0) ups.push(i); return; }
    if (prev < 0 && cum >= 0) ups.push(i - 1 + (-prev) / x);
  });
  if (!ups.length) return { status: 'never', at: null };
  if (which === 'first') return { status: 'ok', at: ups[0] };
  return cum >= 0 ? { status: 'ok', at: ups[ups.length - 1] } : { status: 'notHeld', at: null };
}

const pc = (v: number): string => v.toFixed(2) + ' %';
const TEXT: Record<string, Record<string, string | ((i: any) => string)>> = {
  irr: {
    allZero: 'not defined: every cash flow is zero', singleFlow: 'not defined: only one cash flow is not zero',
    noSignChange: 'not defined: the cash flow never changes sign, so no rate makes NPV zero',
    noRoot: (i: any) => 'not defined: the cash flow changes sign ' + i.signChanges + ' times but NPV is zero at no rate',
    multiple: (i: any) => 'not unique: roots ' + i.roots.map(pc).join(', '),
  },
  mirr: { tooShort: 'not defined: needs at least two periods', noNegative: 'not defined: no negative flow to finance', noPositive: 'not defined: no positive flow to reinvest' },
  payback: { allZero: 'not reached: every cash flow is zero', never: 'not reached: the cumulative flow never returns to zero', notHeld: 'not reached: the cumulative flow ends below zero, so the last crossing is not held' },
};
/** The sentence for a status of the solvers above: describe('irr', 'noSignChange') -> 'not defined: ...'; info is the solver result (roots, signChanges). */
export function describe(kind: string, status: string, info: Record<string, any> = {}): string {
  const t = TEXT[kind] && TEXT[kind][status];
  return typeof t === 'function' ? t(info) : t || status;
}
