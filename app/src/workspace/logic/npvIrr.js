// DCF maths of the investment analysis (F73: NPV, IRR, MIRR, simple and discounted payback). Pure and deterministic: numbers in, numbers and an
// explicit status out; nothing here reads the project (finance.analyse and financeCommands.projectComponents build the cash-flow series).
//
// What Spider documents (PRD 8.3, Appendix B): the options (discount by month / quarter / year, simple / complex, start / end of period, payback
// first / last), a discount rate and a capitalisation flag per cost component, PROJCALCIRR / MIRR / PAYBACK. It prints NO formula and NO worked
// number, so the formulas below are the textbook ones and every reading Spider does not state is marked ASSUMED.
//
//   flows[i]   net cash flow of period i (period 0 = today); rates are percentages
//   at         end | start      period i is discounted i periods at its END, i - 1 at its START
//   method     complex | simple factor (1 + r)^-t  |  1 / (1 + r t)
//
// A solver never returns a made-up number: every result carries a status and, when it has no value, `rate` / `at` is null.
export const PER_YEAR = { month: 12, quarter: 4, year: 1 };

export const timeOf = (i, at) => (at === 'start' ? i - 1 : i);
export const factorOf = (ratePct, t, method) => { const r = (+ratePct || 0) / 100; return method === 'simple' ? 1 / (1 + r * t) : Math.pow(1 + r, -t); };

/** NPV of one flow list at one rate. */
export function npv(flows, ratePct, { at = 'end', method = 'complex' } = {}) {
  return flows.reduce((s, f, i) => s + f * factorOf(ratePct, timeOf(i, at), method), 0);
}

/**
 * Annual rate -> rate of one period. ASSUMED: Spider does not say how an annual rate becomes a monthly / quarterly one; complex compounds
 * ((1 + a)^(1/k) - 1, so k periods give back the annual rate), simple divides (a / k). Opt-in (rateBasis 'annual'); the default reads every rate as per period.
 */
export function periodRate(annualPct, period, method = 'complex') {
  const k = PER_YEAR[period]; if (!k) throw new Error('unknown period ' + period + ' (month, quarter or year)');
  const a = +annualPct || 0;
  return method === 'simple' ? a / k : (Math.pow(1 + a / 100, 1 / k) - 1) * 100;
}
/** The inverse of periodRate: a rate per period as an annual rate. */
export function annualRate(periodPct, period, method = 'complex') {
  const k = PER_YEAR[period]; if (!k) throw new Error('unknown period ' + period + ' (month, quarter or year)');
  const p = +periodPct || 0;
  return method === 'simple' ? p * k : (Math.pow(1 + p / 100, k) - 1) * 100;
}

// scan points (decimal rates): every 1 % from lo to 100 %, then x1.1 up to hi
const scanGrid = (lo, hi) => {
  const g = [lo];
  for (let k = Math.floor(lo * 100) + 1; k < 100 && k / 100 < hi; k++) if (k / 100 > lo) g.push(k / 100);
  for (let r = 1; r < hi; r *= 1.1) g.push(r);
  g.push(hi); return g;
};

/**
 * IRR: every rate above -100 % (up to 10,000 %) where NPV = 0, found by scanning for sign changes and bisecting each.
 * -> { status, rate, roots, signChanges }  status: ok (one root; rate) | multiple (several roots; rate null, roots listed) | noRoot (sign changes but NPV never
 * reaches zero) | noSignChange | singleFlow | allZero. Roots are percentages in ascending order.
 */
export function irrSolve(flows, { at = 'end', method = 'complex' } = {}) {
  const res = (status, signChanges = 0, roots = []) => ({ status, rate: status === 'ok' ? roots[0] : null, roots, signChanges });
  const idx = flows.map((x, i) => (x ? i : -1)).filter(i => i >= 0);
  if (!idx.length) return res('allZero');
  if (idx.length === 1) return res('singleFlow');
  let sc = 0; for (let k = 1; k < idx.length; k++) if ((flows[idx[k]] > 0) !== (flows[idx[k - 1]] > 0)) sc++;
  if (!sc) return res('noSignChange');
  const f = (r) => idx.reduce((s, i) => s + flows[i] * factorOf(r * 100, timeOf(i, at), method), 0);
  let lo = -0.99, hi = 100;
  if (method === 'simple') { // 1 / (1 + r t) has a pole at r = -1 / t: stay between the poles
    const tmin = timeOf(idx[0], at), tmax = timeOf(idx[idx.length - 1], at);
    if (tmax > 0) lo = Math.max(lo, -1 / tmax + 1e-9);
    if (tmin < 0) hi = Math.min(hi, -1 / tmin - 1e-9);
  }
  const roots = []; let pr = null, pv = null;
  for (const r of scanGrid(lo, hi)) {
    const v = f(r);
    if (!Number.isFinite(v)) { pr = pv = null; continue; }
    if (v === 0) roots.push(r);
    else if (pv != null && pv !== 0 && pv * v < 0) {
      let a = pr, b = r, fa = pv;
      for (let k = 0; k < 200; k++) { const m = (a + b) / 2, fm = f(m); if (fm === 0) { a = b = m; break; } if (fa * fm < 0) b = m; else { a = m; fa = fm; } }
      roots.push((a + b) / 2);
    }
    pr = r; pv = v;
  }
  return res(roots.length === 0 ? 'noRoot' : roots.length === 1 ? 'ok' : 'multiple', sc, roots.map(r => r * 100));
}

/**
 * MIRR as a percentage (the usual definition): positive flows compound at the reinvestment rate to the last period, negative ones are discounted at the
 * finance rate to the first. -> { status, rate }  status: ok | tooShort | noNegative | noPositive.
 */
export function mirrSolve(flows, financePct, reinvestPct) {
  const n = flows.length - 1; if (n < 1) return { status: 'tooShort', rate: null };
  let pvNeg = 0, fvPos = 0;
  flows.forEach((x, i) => { if (x < 0) pvNeg += x / Math.pow(1 + financePct / 100, i); else if (x > 0) fvPos += x * Math.pow(1 + reinvestPct / 100, n - i); });
  if (!(pvNeg < 0)) return { status: 'noNegative', rate: null };
  if (!(fvPos > 0)) return { status: 'noPositive', rate: null };
  return { status: 'ok', rate: (Math.pow(fvPos / -pvNeg, 1 / n) - 1) * 100 };
}

/**
 * Payback in periods (the time scale of timeOf), linear inside the period where the cumulative flow reaches zero. Pass the discounted flows for the
 * discounted payback. first = the first time, last = the last time (only when the cumulative flow ends at or above zero).
 * A first flow above zero has nothing to recover: paid back at once. -> { status, at }  status: ok | never | notHeld | allZero.
 */
export function paybackSolve(flows, { which = 'first', at = 'end' } = {}) {
  if (!flows.some(x => x)) return { status: 'allZero', at: null };
  let cum = 0, started = false; const ups = [];
  flows.forEach((x, i) => {
    const prev = cum; cum += x;
    if (!started && x) { started = true; if (x > 0) ups.push(timeOf(i, at)); return; }
    if (prev < 0 && cum >= 0) { const t0 = timeOf(i - 1, at), t1 = timeOf(i, at); ups.push(t0 + ((-prev) / x) * (t1 - t0)); }
  });
  if (!ups.length) return { status: 'never', at: null };
  if (which === 'first') return { status: 'ok', at: ups[0] };
  return cum >= 0 ? { status: 'ok', at: ups[ups.length - 1] } : { status: 'notHeld', at: null };
}

const pc = (v) => v.toFixed(2) + ' %';
const TEXT = {
  irr: {
    allZero: 'not defined: every cash flow is zero', singleFlow: 'not defined: only one cash flow is not zero',
    noSignChange: 'not defined: the cash flow never changes sign, so no rate makes NPV zero',
    noRoot: (i) => 'not defined: the cash flow changes sign ' + i.signChanges + ' times but NPV is zero at no rate',
    multiple: (i) => 'not unique: roots ' + i.roots.map(pc).join(', '),
  },
  mirr: { tooShort: 'not defined: needs at least two periods', noNegative: 'not defined: no negative flow to finance', noPositive: 'not defined: no positive flow to reinvest' },
  payback: { allZero: 'not reached: every cash flow is zero', never: 'not reached: the cumulative flow never returns to zero', notHeld: 'not reached: the cumulative flow ends below zero, so the last crossing is not held' },
};
/** The sentence for a status of the solvers above: describe('irr', 'noSignChange') -> 'not defined: ...'; info is the solver result (roots, signChanges). */
export function describe(kind, status, info = {}) {
  const t = TEXT[kind] && TEXT[kind][status];
  return typeof t === 'function' ? t(info) : t || status;
}
