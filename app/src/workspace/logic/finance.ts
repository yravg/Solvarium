// Finance maths (F64: SP-08-08/12/13, SP-18-19/21, SP-20-20/21/44/45; F73: SP-08-10). Pure functions over numbers and dates, no schedule engine.
//
//  Investment analysis (NPV / IRR / MIRR / payback) over period cash flows, with every option stated in the result:
//    period   month | quarter | year       the length of one cash-flow period; rates are % PER PERIOD (rateBasis 'annual': annual rates, converted by npvIrr.periodRate)
//    method   complex | simple             factor (1 + r)^-t  |  1 / (1 + r t)
//    at       end | start                  period i is discounted i periods when taken at its END and i - 1 when taken at its START
//                                          (period 0 is today); so NPV(start) = NPV(end) x (1 + r) on the complex method
//    payback  first | last                 the first / the last time the cumulative undiscounted flow reaches zero (linear inside the period, counted in elapsed periods from period 0); the discounted payback is the same on the present values
//  MIRR compounds the positive flows at the reinvestment rate to the last period and discounts the negative ones at the finance rate to
//  the first (the usual definition), each rate taken from the component that carries it (capitalisation flag + capitalisation rate; mirrComp names it).
//  Standard textbook formulas; the PRD prints no worked Spider numbers, so the tests use hand-computed cash flows.
import { r2, isoToMs, msToIso, dayToIso, isoToDay, validIso, fmtDate } from './ctx.js';
import { timeOf, factorOf, npv, irrSolve, mirrSolve, paybackSolve, periodRate, annualRate } from './npvIrr.ts';

export const PERIODS = ['month', 'quarter', 'year'];
export const AT = ['end', 'start'];

// the DCF maths lives in npvIrr.js (statuses, discounted payback, annual -> period rates); these keep the number-only API
export { timeOf, factorOf, npv };
/** IRR as a percentage, or null when there is none or it is not unique (irrSolve says why). */
export const irr = (flows: number[], o?: any) => irrSolve(flows, o).rate;
/** MIRR as a percentage (financePct discounts the negative flows to the first period, reinvestPct compounds the positive ones to the last), or null. */
export const mirr = (flows: number[], financePct: number, reinvestPct: number) => mirrSolve(flows, financePct, reinvestPct).rate;
/** Payback in periods or null; see paybackSolve. */
export const payback = (flows: number[], o?: any) => paybackSolve(flows, o).at;

/**
 * Investment analysis. input = { components: [{ name, rate, capitalise, capRate, flows: number[] }], period, method, at, payback, rateBasis: 'period' | 'annual', paybackComp, mirrComp }.
 * paybackComp = code of the component whose own flows the payback runs on (default: the net of all); mirrComp = code of the component whose capitalisation rate
 * (else its rate) is the MIRR reinvestment rate (default: the first capitalised one). Both are ASSUMED readings of PROJSETPAYBACK / CODEMIRR.
 * Returns { rows: [{ i, net, factor, pv, cum, cumPv }], net: number[], npv, irr, mirr, payback, discountedPayback, irrAnnual, financeRate, reinvestRate,
 *   irrInfo, mirrInfo, paybackInfo, discountedPaybackInfo (each { status, ... } from npvIrr.js: why a value is missing), options, optionText }.
 * Rates in the result (financeRate, reinvestRate, irr) are per period; irrAnnual is the IRR as an annual rate when the input rates are annual.
 */
export function analyse(input: any) {
  const o = { period: 'year', method: 'complex', at: 'end', payback: 'first', rateBasis: 'period', ...input };
  const perPeriod = (r: number) => (o.rateBasis === 'annual' ? periodRate(r, o.period, o.method) : r);
  const comps: any[] = (o.components || []).map((c: any) => { const x = { rate: 0, capitalise: false, capRate: null, flows: [], ...c }; return { ...x, rate: perPeriod(+x.rate || 0), capRate: x.capRate != null && x.capRate !== '' ? perPeriod(+x.capRate) : x.capRate }; });
  const len = Math.max(0, ...comps.map(c => c.flows.length));
  const net = Array.from({ length: len }, (_, i) => comps.reduce((s, c) => s + (+c.flows[i] || 0), 0));
  let cum = 0, cumPv = 0;
  const rows = net.map((v, i) => {
    const t = timeOf(i, o.at);
    const pv = comps.reduce((s, c) => s + (+c.flows[i] || 0) * factorOf(c.rate, t, o.method), 0);
    const single = comps.every(c => c.rate === comps[0].rate);
    cum += v; cumPv += pv;
    return { i, t, net: v, factor: single && comps.length ? factorOf(comps[0].rate, t, o.method) : (v ? pv / v : null), pv, cum, cumPv };
  });
  const total = rows.reduce((s, r) => s + r.pv, 0);
  const firstNeg = comps.find(c => !c.capitalise && c.flows.some((x: number) => x < 0)) || comps[0] || { rate: 0 };
  const byCode = (code: any) => (code ? comps.find(c => c.code === code || c.name === code) : null), pb = byCode(o.paybackComp);
  const cap = byCode(o.mirrComp) || comps.find(c => c.capitalise);
  const financeRate = firstNeg.rate || 0, reinvestRate = cap ? (cap.capRate != null && cap.capRate !== '' ? +cap.capRate : cap.rate) : financeRate;
  const optionText = [o.period, o.method, o.at === 'end' ? 'end of period' : 'start of period'];
  const irrInfo = irrSolve(net, { at: o.at, method: o.method }), mirrInfo = mirrSolve(net, financeRate, reinvestRate);
  const own = pb ? rows.map((r) => (+pb.flows[r.i] || 0)) : net, ownPv = pb ? rows.map((r) => own[r.i] * factorOf(pb.rate, r.t, o.method)) : rows.map(r => r.pv);
  const paybackInfo = paybackSolve(own, { which: o.payback }), discountedPaybackInfo = paybackSolve(ownPv, { which: o.payback });
  return {
    rows, net, npv: total, irr: irrInfo.rate, mirr: mirrInfo.rate, payback: paybackInfo.at, discountedPayback: discountedPaybackInfo.at,
    irrAnnual: o.rateBasis === 'annual' && irrInfo.rate != null ? annualRate(irrInfo.rate, o.period, o.method) : null,
    irrInfo, mirrInfo, paybackInfo, discountedPaybackInfo, financeRate, reinvestRate, options: o,
    optionText: optionText.join(' · '),
    paybackText: o.payback === 'first' ? 'first date the cumulative flow reaches zero' : 'last date the cumulative flow reaches zero',
  };
}

/** Period cash flows from dated amounts: [{ date 'YYYY-MM-DD', amount }] -> array by period from the first period containing the earliest date. */
export function periodFlows(items: any[], period = 'month', fromIso: string | null = null): number[] {
  if (!items.length && !fromIso) return [];
  const dates = items.map(x => x.date).filter(Boolean).sort();
  const first = fromIso || dates[0], last = dates[dates.length - 1] || first;
  const idx = (iso: string) => { const y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1; return period === 'year' ? y : period === 'quarter' ? y * 4 + Math.floor(m / 3) : y * 12 + m; };
  const i0 = idx(first), n = idx(last) - i0 + 1, out = Array.from({ length: Math.max(1, n) }, () => 0);
  for (const x of items) { const k = idx(x.date) - i0; if (k >= 0 && k < out.length) out[k] += +x.amount || 0; }
  return out;
}

// ---------------------------------------------------------------- cost of money (SP-08-12 / SP-18-19)
/** cumulative: cumulative cost per month. instalment(n) = rate x (cumulative cost(n) + cumulative financial cost(n-1)). */
export function costOfMoney(cumulative: number[], ratePct: number) {
  const rate = (+ratePct || 0) / 100; let cumFin = 0;
  return cumulative.map((cum, i) => { const inst = rate * (cum + cumFin); cumFin += inst; return { n: i + 1, cum, instalment: inst, cumFin }; });
}
/** The book prints 14,768.92 for 14,786.92: two neighbouring digits swapped. Returns { transposed: true, from, to } when a and b differ only that way. */
export function digitTransposition(book: number, computed: number) {
  const a = (Math.round(+book * 100)).toString(), b = (Math.round(+computed * 100)).toString();
  if (a === b || a.length !== b.length) return { transposed: false };
  const d: number[] = []; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d.push(i);
  return { transposed: d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]], book: +book, computed: +computed };
}
/** Monthly cumulative cost from a daily series (Map day -> amount): end-of-month cumulative, in month order from the first month with cost. */
export function monthlyCumulative(daily: Iterable<[number, number]>, startIso: string) {
  const months = new Map<string, number>();
  for (const [t, v] of daily) { const k = dayToIso(startIso, t).slice(0, 7); months.set(k, (months.get(k) || 0) + v); }
  const keys = [...months.keys()].sort(); let cum = 0;
  return keys.map(k => { cum += months.get(k)!; return { key: k, month: months.get(k)!, cum }; });
}

// ---------------------------------------------------------------- currencies (SP-08-13)
// currency { code, symbol, name, usedFor, rates: [{ date, rate }] }: rate = units of the BASE currency per 1 unit of this one (the base has rate 1).
export function rateAt(cur: any, dateIso: string, baseCode: string) {
  if (!cur || cur.code === baseCode) return { rate: 1, date: null };
  const rs = (cur.rates || []).slice().sort((a: any, b: any) => (a.date < b.date ? -1 : 1));
  if (!rs.length) return { rate: null, date: null };
  let pick = rs[0]; for (const r of rs) { if (r.date <= dateIso) pick = r; else break; }
  return { rate: +pick.rate, date: pick.date };
}
/** Convert an amount between currencies at a date; returns { amount, rate, rateDate } or { error }. */
export function convert(amount: number, fromCode: string, toCode: string, dateIso: string, currencies: any[], baseCode: string): { amount: number; rate: number; rateDate: string | null; error?: undefined } | { error: string; amount: null; rate?: undefined; rateDate?: undefined } {
  if (fromCode === toCode) return { amount, rate: 1, rateDate: null };
  const find = (c: string) => (c === baseCode ? { code: baseCode } : currencies.find(x => x.code === c));
  const a = find(fromCode), b = find(toCode); if (!a || !b) return { error: 'unknown currency ' + (!a ? fromCode : toCode), amount: null };
  const ra = rateAt(a, dateIso, baseCode), rb = rateAt(b, dateIso, baseCode);
  if (ra.rate == null || rb.rate == null) return { error: 'no rate for ' + (ra.rate == null ? fromCode : toCode), amount: null };
  return { amount: amount * ra.rate / rb.rate, rate: ra.rate / rb.rate, rateDate: ra.date || rb.date };
}
/**
 * Make `newBase` the base currency: every other rate is re-expressed in it, so each conversion at every date is unchanged. The old base becomes a currency row
 * (rate = 1 / the new base's rate); a series is cut at the union of the dates of the two currencies. -> { ok, model } | { ok: false, error }
 * `oldBase` is the base the model is in now (the model stores none until one is picked). Components with no currency mean the base: the caller tags them with oldBase.
 */
export function setBase(m: any, newBase: any, oldBase?: any) {
  const nb = String(newBase || '').toUpperCase(), ob = (m.base || oldBase || '').toUpperCase();
  if (!nb || nb === ob) return { ok: true, model: { ...m, base: ob } };
  const target = m.currencies.find((c: any) => c.code === nb);
  if (!target) return { ok: false, error: 'unknown currency ' + nb };
  if (!target.rates.length) return { ok: false, error: 'no rate for ' + nb };
  const expr = (c: any, dates: string[]) => ({ ...c, rates: dates.map(date => ({ date, rate: (c ? rateAt(c, date, ob).rate! : 1) / rateAt(target, date, ob).rate! })) });
  const dates = (c: any): string[] => [...new Set<string>([...(c ? c.rates : []).map((r: any) => r.date), ...target.rates.map((r: any) => r.date)])].sort();
  const others = m.currencies.filter((c: any) => c !== target).map((c: any) => (c.rates.length ? expr(c, dates(c)) : c));
  const { id, seq } = nid(m, 'U');
  return { ok: true, model: { ...m, base: nb, seq, currencies: [...others, { id, code: ob, symbol: '', name: '', usedFor: '', rates: expr(null, dates(null)).rates }] } };
}
export function validateCurrency(cur: any) {
  if (!/^[A-Za-z]{2,5}$/.test(cur.code || '')) return 'a currency code is 2 to 5 letters';
  for (const r of cur.rates || []) { if (!validIso(r.date)) return 'a rate needs a valid date'; if (!(+r.rate > 0)) return 'a rate must be above zero'; }
  return null;
}
/** Components whose unit cost is a currency multiplier: the Spider export writes it and the reader must be warned (SP-08-13, SP-20-45). */
export function exportMultiplierWarnings(costModel: any, baseCode: string) {
  return costModel.components.filter((c: any) => !c.system && c.currency && c.currency !== baseCode && Math.abs(+c.unitCost) !== 1)
    .map((c: any) => ({ comp: c.id, currency: c.currency, multiplier: +c.unitCost, text: c.name + ' is exported with multiplier ' + (+c.unitCost) + '. Check that it reads back as intended: the meaning of the Spider CostCur columns is undocumented.' }));
}

/**
 * The cost components as the Spider export writes them: a foreign-currency component exports its unit cost times the rate to the base as the multiplier.
 * -> [{ comp, code, currency, unitCost, rate, multiplier, kept?, error? }], system components left out.
 * ASSUMED (undocumented, G-17): a unit cost of +-1 is the sign (funding is negative) and is multiplied by the rate; any other unit cost is already a
 * Spider multiplier (the importer keeps it, EUR at -3.234) and is exported as it is, flagged `kept`. A currency with no rate is an error row, never a guess.
 */
export function exportMultipliers(costModel: any, baseCode: string, currencies: any[], dateIso: string) {
  return costModel.components.filter((c: any) => !c.system).map((c: any) => {
    const currency = c.currency || baseCode, u = +c.unitCost || 0, row = { comp: c.id, code: c.code, name: c.name, currency, unitCost: u, rate: 1, multiplier: u };
    if (currency === baseCode) return row;
    const cur = currencies.find(x => x.code === currency), r = rateAt(cur, dateIso, baseCode);
    if (!cur || r.rate == null) return { ...row, rate: null, multiplier: null, error: 'no rate for ' + currency };
    return Math.abs(u) === 1 ? { ...row, rate: r.rate, multiplier: u * r.rate } : { ...row, rate: r.rate, kept: true };
  });
}

/**
 * F-01 toggles kept on the F64 model (fund.exportOpts), default = today's output. apply: the Spider cost table's Cost column holds the exportMultipliers multiplier
 * (recommended on for a multi-currency project); onError: 'block' stops the write while a currency has no rate, 'list' writes anyway and lists the errors (recommended).
 */
export const exportOptsOf = (fund: any) => { const o = (fund && fund.exportOpts) || {}; return { apply: o.apply === true, onError: o.onError === 'list' ? 'list' : 'block' }; };

// ---------------------------------------------------------------- funding versus expense (SP-08-08)
const DAYMS = 86400000;
const monday = (iso: string) => { const ms = isoToMs(iso), dow = (new Date(ms).getUTCDay() + 6) % 7; return msToIso(ms - dow * DAYMS); };
const bucketKey = (iso: string, kind: string) => (kind === 'month' ? iso.slice(0, 7) : kind === 'day' ? iso : monday(iso));
const bucketEnd = (key: string, kind: string) => (kind === 'month' ? msToIso(Date.UTC(+key.slice(0, 4), +key.slice(5, 7), 0)) : kind === 'day' ? key : msToIso(isoToMs(key) + 6 * DAYMS));
/**
 * funding: [{ date, amount }] (positive amounts, NET dates); expense: [{ date, amount }]. kind: 'week' | 'month' | 'day'.
 * rows[i] = { key, end, label, funding, expense, fundCum, expCum, flowCum, flowPeriod, short }; short = cumulative expense above cumulative funding.
 */
export function fundingVsExpense(funding: any, expense: any, kind = 'week') {
  const map = new Map<string, { key: string; funding: number; expense: number }>();
  const add = (iso: string, k: 'funding' | 'expense', v: number) => { const key = bucketKey(iso, kind); const r = map.get(key) || { key, funding: 0, expense: 0 }; r[k] += v; map.set(key, r); };
  for (const f of funding) add(f.date, 'funding', +f.amount);
  for (const e of expense) add(e.date, 'expense', +e.amount);
  const keys = [...map.keys()].sort(); if (!keys.length) return [];
  // fill the quiet periods between the first and last
  const all: string[] = []; let k = keys[0];
  const step = (key: string) => (kind === 'month' ? msToIso(Date.UTC(+key.slice(0, 4), +key.slice(5, 7), 1)).slice(0, 7) : kind === 'day' ? msToIso(isoToMs(key) + DAYMS) : msToIso(isoToMs(key) + 7 * DAYMS));
  for (let guard = 0; guard < 5000; guard++) { all.push(k); if (k >= keys[keys.length - 1]) break; k = step(k); }
  let fc = 0, ec = 0;
  return all.map(key => {
    const r = map.get(key) || { funding: 0, expense: 0 }; fc += r.funding; ec += r.expense;
    return { key, end: bucketEnd(key, kind), label: fmtDate(bucketEnd(key, kind)), funding: r.funding, expense: r.expense, fundCum: fc, expCum: ec, flowCum: fc - ec, flowPeriod: r.funding - r.expense, short: ec > fc + 1e-9 };
  });
}
/** Where the cumulative expense is above the cumulative funding: [{ from, to }] runs of periods, for the red fill. */
export function shortfallRuns(rows: any[]) {
  const out: Array<{ from: number; to: number }> = []; let cur: { from: number; to: number } | null = null;
  rows.forEach((r, i) => { if (r.short) { if (!cur) { cur = { from: i, to: i }; out.push(cur); } else cur.to = i; } else cur = null; });
  return out;
}

/**
 * Delay expense to stay within funding on a period series (the example sheet, where the expense is a list of amounts, not activities):
 * each period spends what the cumulative funding allows and carries the rest forward. rows = fundingVsExpense() rows.
 * Returns { rows: [{ key, label, spent, carried, backlog }], closed, gap, deferred } where gap is what is still unspent after the last period.
 */
export function deferExpense(rows: any[]) {
  let backlog = 0, spentCum = 0, deferred = 0;
  const out = rows.map(r => {
    const demand = r.expense + backlog, room = Math.max(0, r.fundCum - spentCum), spent = Math.min(demand, room);
    spentCum += spent; backlog = demand - spent; if (backlog > 1e-9) deferred += Math.max(0, backlog - (r.expense + 0 > 0 ? 0 : 0));
    return { key: r.key, label: r.label, end: r.end, demand, spent, backlog, cumSpent: spentCum, fundCum: r.fundCum };
  });
  return { rows: out, closed: backlog < 0.005, gap: backlog, periodsDeferred: out.filter(o => o.backlog > 0.005).length };
}

/** Equal funding tranches from `startIso` every week / month until `total` is covered: [{ date, amount }]. */
export function generateTranches({ startIso, count, every = 'week', total }: { startIso: string; count: number; every?: string; total: number }) {
  if (!validIso(startIso) || !(count > 0) || !(total > 0)) return [];
  const each = Math.round((total / count) * 100) / 100, out: Array<{ date: string; amount: number }> = [];
  for (let i = 0; i < count; i++) {
    const d = every === 'month' ? msToIso(Date.UTC(+startIso.slice(0, 4), +startIso.slice(5, 7) - 1 + i, +startIso.slice(8, 10))) : msToIso(isoToMs(startIso) + i * 7 * DAYMS);
    out.push({ date: d, amount: i === count - 1 ? Math.round((total - each * (count - 1)) * 100) / 100 : each });
  }
  return out;
}

// ---------------------------------------------------------------- the House A funding example (R$), weekly: AT-055
export function houseAFunding() {
  const nets = ['2009-05-11', '2009-05-18', '2009-05-25', '2009-06-01', '2009-06-08', '2009-06-15', '2009-06-22'];
  const amounts = [6776, 6820, 6900, 6850, 6925, 6880, 6900];
  const expense = [7370, 7130, 7800, 7800, 7100, 7170, 3430]; // per week; cumulative 7,370 / 14,500 / 22,300 / 30,100 / 37,200 / 44,370 / 47,800
  return { funding: nets.map((d, i) => ({ id: 'F' + (i + 1), name: 'Funding tranche ' + (i + 1), date: d, amount: amounts[i] })), expense: nets.map((d, i) => ({ date: d, amount: expense[i] })) };
}
/**
 * Funding by day for the cost-constrained scheduler: the dated tranches (NET dates) plus an optional periodic limit (an amount made available
 * at the start of every week / month from the project start). ext = { tranches: [{ date, amount }], limit: { amount, period } }.
 * Returns [{ day, amount }] sorted, days relative to startIso, up to horizon days.
 */
export function fundingSchedule(ext: any, startIso: string, horizon = 400) {
  const out: Array<{ day: number; amount: number }> = [];
  for (const f of (ext && ext.tranches) || []) if (validIso(f.date) && +f.amount > 0) out.push({ day: isoToDay(startIso, f.date), amount: +f.amount });
  const lim = ext && ext.limit;
  if (lim && +lim.amount > 0) {
    const y = +startIso.slice(0, 4), m = +startIso.slice(5, 7) - 1, d = +startIso.slice(8, 10);
    for (let k = 0; k < 600; k++) {
      let day: number;
      if (lim.period === 'week') day = k * 7;
      else { const tgt = Date.UTC(y, m + k, 1), last = new Date(Date.UTC(y, m + k + 1, 0)).getUTCDate(); day = Math.round((tgt + (Math.min(d, last) - 1) * DAYMS - isoToMs(startIso)) / DAYMS); }
      if (day > horizon) break;
      out.push({ day, amount: +lim.amount });
    }
  }
  return out.sort((a, b) => a.day - b.day);
}
/** The textbook cash flow of the F73 mock: -10,000 then 2,500 / 3,000 / 3,500 / 4,000 / 2,000 at 8 % per year (NPV 1,967, IRR 15.10 %, MIRR 12.83 %, payback 3.25 years). */
export const textbookComponents = () => [
  { name: 'Investment', code: 'INV', rate: 8, capitalise: false, capRate: null, flows: [-10000, 0, 0, 0, 0, 0] },
  { name: 'Receipts', code: 'REC', rate: 8, capitalise: true, capRate: 10, flows: [0, 2500, 3000, 3500, 4000, 2000] },
];
/** The hand calculation of an analysis with one discount rate, as text: NPV = -10,000 + 2,500 / 1.08 + 3,000 / 1.08^2 ... */
export function handCalculation(analysis: any) {
  const o = analysis.options, rates = new Set<number>((o.components || []).map((c: any) => c.rate));
  if (rates.size !== 1 || o.method !== 'complex' || o.rateBasis === 'annual') return null;
  const r = [...rates][0], f = (1 + r / 100), fmt = (v: number) => (Math.round(v * 100) / 100).toLocaleString('en-GB', { maximumFractionDigits: 2 });
  let first = true;
  const parts = analysis.net.map((v: number, i: number) => { const tt = timeOf(i, o.at); if (v === 0) return null; const den = tt === 0 ? '' : tt === 1 ? ' / ' + f : ' / ' + f + '^' + tt; const sign = first ? (v < 0 ? '-' : '') : (v < 0 ? '- ' : '+ '); first = false; return sign + fmt(Math.abs(v)) + den; }).filter(Boolean);
  const hand = analysis.net.reduce((s: number, v: number, i: number) => s + v / Math.pow(f, timeOf(i, o.at)), 0);
  return { text: 'NPV = ' + parts.join(' '), value: hand, matches: Math.abs(hand - analysis.npv) < 0.005 };
}

// ---------------------------------------------------------------- the F64 data kept on the project (project.ext.F64)
export const emptyFunding = () => ({ v: 1, tranches: [] as any[], limit: { amount: 0, period: 'month' }, constrained: false, applied: [] as any[], rate: 10, currencies: [] as any[], base: '', reporting: '', reportDate: '', seq: 0 });
export function normalizeFunding(raw: any) {
  if (!raw || typeof raw !== 'object') return emptyFunding();
  const m = { ...emptyFunding(), ...raw };
  m.tranches = (raw.tranches || []).map((x: any) => ({ name: '', act: null, ...x })); m.currencies = (raw.currencies || []).map((c: any) => ({ symbol: '', name: '', usedFor: '', rates: [], ...c }));
  m.limit = { amount: 0, period: 'month', ...(raw.limit || {}) }; m.applied = raw.applied || [];
  return m;
}
const nid = (m: any, p: string) => { let n = (m.seq || 0) + 1; const used = new Set([...m.tranches, ...m.currencies].map((x: any) => x.id)); while (used.has(p + n)) n++; return { id: p + n, seq: n }; };
export function addTranche(m: any, t: any) {
  if (!validIso(t.date)) return { ok: false, error: 'a funding activity needs a valid NET date (YYYY-MM-DD)' };
  if (!isFinite(+t.amount) || !(+t.amount > 0)) return { ok: false, error: 'the funding amount must be above zero (it is entered as money in; the cost is its negative)' };
  const { id, seq } = nid(m, 'F');
  return { ok: true, id, model: { ...m, seq, tranches: [...m.tranches, { name: 'Funding tranche ' + (m.tranches.length + 1), act: null, ...t, id, amount: +t.amount }] } };
}
export function updateTranche(m: any, id: string, patch: any) {
  if ('date' in patch && !validIso(patch.date)) return { ok: false, error: 'a funding activity needs a valid NET date (YYYY-MM-DD)' };
  if ('amount' in patch && !(+patch.amount > 0)) return { ok: false, error: 'the funding amount must be above zero' };
  return { ok: true, model: { ...m, tranches: m.tranches.map((x: any) => (x.id === id ? { ...x, ...patch, ...('amount' in patch ? { amount: +patch.amount } : {}) } : x)) } };
}
export const removeTranche = (m: any, id: string) => ({ ...m, tranches: m.tranches.filter((x: any) => x.id !== id) });
/** baseCode: the project's base currency when the model does not store one (derived from the project currency). */
export function addCurrency(m: any, c: any, baseCode?: string) {
  const err = validateCurrency({ rates: [], ...c }); if (err) return { ok: false, error: err };
  const code = c.code.toUpperCase();
  if (m.currencies.some((x: any) => x.code === code) || code === (m.base || baseCode || '').toUpperCase()) return { ok: false, error: 'currency ' + code + ' already exists' };
  const { id, seq } = nid(m, 'U');
  return { ok: true, id, model: { ...m, seq, currencies: [...m.currencies, { symbol: '', name: '', usedFor: '', rates: [], ...c, id, code }] } };
}
export function updateCurrency(m: any, id: string, patch: any) {
  const cur = m.currencies.find((x: any) => x.id === id); if (!cur) return { ok: false, error: 'no currency ' + id };
  const next = { ...cur, ...patch }; if ('code' in patch) next.code = String(patch.code).toUpperCase();
  const err = validateCurrency(next); if (err) return { ok: false, error: err };
  if (m.currencies.some((x: any) => x.id !== id && x.code === next.code)) return { ok: false, error: 'currency ' + next.code + ' already exists' };
  return { ok: true, model: { ...m, currencies: m.currencies.map((x: any) => (x.id === id ? next : x)) } };
}
export const removeCurrency = (m: any, id: string) => ({ ...m, currencies: m.currencies.filter((x: any) => x.id !== id) });
const CODE_OF: Record<string, string> = { '£': 'GBP', '$': 'USD', '€': 'EUR', 'R$': 'BRL', '¥': 'JPY', 'Rp': 'IDR', 'k': 'BASE' };
/** ISO-like code of the project currency (the symbol the project carries); BASE when unknown. */
export const baseCodeOf = (m: any, projectCurrency?: string | null) => (m && m.base) || (projectCurrency ? CODE_OF[projectCurrency] : undefined) || (/^[A-Z]{3}$/.test(projectCurrency || '') ? projectCurrency! : 'BASE');
export function houseACurrencies() {
  return { base: 'BRL', reporting: 'BRL', reportDate: '2009-06-22', currencies: [
    { id: 'U1', code: 'EUR', symbol: '€', name: 'Euro', usedFor: 'EUR funding · multiplier -3.234', rates: [{ date: '2009-05-11', rate: 2.812 }, { date: '2009-06-22', rate: 2.7364 }] },
    { id: 'U2', code: 'GBP', symbol: '£', name: 'Pound sterling', usedFor: 'Riverside Depot · LD rates', rates: [{ date: '2024-07-15', rate: 4.0 }] }] };
}
export const round2 = r2;
export { isoToDay };
