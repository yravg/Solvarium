// WF-T14 cost and change control in the chat: the pure part. Which cost-control question a message asks, the figures each answer is made of,
// and the reply texts. The app glue (the open schedule, its CPM through the schedule API, the saved baseline, the proposal) is
// agent/costControlChat.js. Pure: no React, no DOM, no storage, no engine, no clock. Every figure is computed from the inputs by the app's own
// maths (analysis/gantt/progress.js activityBac, workspace/logic/eva.js indicators, costActuals.ts costProgress) and every text says how.
//
// Contract
//   controlIntent(msg) -> 'variation' | 'costload' | 'reconcile' | 'commitments' | 'cashin' | 'eacmethods' | 'cashflow' | null   first match wins
//   moneyIn(text) -> number | null         "50k", "£50,000", "USD 1.2m", "50 000" (a sum written with a sign, a currency code or k / m; or the last bare number)
//   parseVariation(msg) -> { days, clause, amount, target } | null   "add 10 days to Site clearing and 50k" -> { days: 10, clause: 'add 10 days to Site clearing', amount: 50000 }
//   eacMethods(ind, bottomUp) -> null | { rows: [{ key, label, formula, eac, etc, vac, tcpi }], tcpiBac }   ind: eva.js indicators of the project;
//     bottomUp: eva.js forecastCost(project, acwp) or null (its day cost is named, not added: the BAC has none). null without actual cost
//   monthlySpend(project, cpm, { startDate, dd }) -> { rows: [{ month, early, late, cumEarly, cumLate }], remaining, acts }
//     the remaining budget of every unfinished activity (BAC x (1 - % complete)) spread by its curve over working days from the data date to its
//     early finish (early) and to its late finish (late); a milestone or work with no working day left takes it on its finish day
//   paymentsOf(project, cpm, startDate, list) -> [{ label, amount, id, contract, forecast, shift }]   forecast = the finish day of the linked
//     activity on the open CPM, else the contract date; shift = forecast - contract in calendar days
//   cashInTable(payments, spend) -> [{ month, cashIn, cashOut, net, cumNet }]
//   reconcileBudget(project, m, rows) -> { lines, unmatched, subtotals, uncovered, budgetTotal, scheduleTotal, diff }   m: mapCostReport on the budget column
//   commitmentTable(project, m, rows, phases) -> { byWbs: [{ wbs, budget, committed, actual, uncommitted }], unmatched, total }
//   *Text(...) -> markdown   the replies; money(v) -> text is passed in (the project currency)
// Refusals never throw: a figure that cannot be computed is null and the text says why.
import { activityBac } from '../analysis/gantt/progress.ts';
import { curveWeights } from '../workspace/logic/curves.js';
import { indicators, phaseOf } from '../workspace/logic/eva.js';
import { amountOf, costProgress } from './costActuals.ts';
import type { CostRowTarget, MappedCostRow } from './costActuals.ts';
import { finishDayOf } from '../util/finishDay.js';
import { dmy } from '../analysis/forensics/rev.ts';

export type CostControlIntent = 'variation' | 'costload' | 'reconcile' | 'commitments' | 'cashin' | 'eacmethods' | 'cashflow';

export interface ParsedVariation {
  days: number;
  clause: string;
  amount: number;
  target: string;
}

export interface EacMethodRow {
  key: string;
  label: string;
  formula: string;
  pf?: number;
  eac: number;
  etc: number;
  vac: number;
  tcpi: number | null;
  time?: number;
}

export interface MonthlySpendRow {
  month: string;
  early: number;
  late: number;
  cumEarly: number;
  cumLate: number;
}

export interface PaymentForecastItem {
  label: string;
  amount: number;
  id: string | null;
  by: string | null;
  contract: string | null;
  forecast: string | null;
  shift: number | null;
}

export interface CashInRow {
  month: string;
  cashIn: number;
  cashOut: number;
  net: number;
  cumNet: number;
}

const NUM = String.raw`\d[\d,]*(?:\.\d+)?`;
const VARIATION = /\b(?:variations?|change\s+orders?|change\s+requests?|co[- ]?\d+|vo[- ]?\d+|cr[- ]?\d+)\b/i;
const ADD_DAYS = new RegExp(String.raw`\b(?:add(?:ing)?|extend(?:ing)?|plus)\s+(${NUM})\s*(?:working\s+|work\s+)?(?:days?|wd|d)\b(?:\s+(?:to|on)\s+(.+?))?(?=\s+(?:and|with|plus|costing|at|for)\b|[,;?!]|\.\s|\.$|$)`, 'i');
const COSTLOAD = /\bcost[- ]?load\w*\b|\bspread\b[^.?!]{0,30}\b(?:budget|cost|price|boq)\b|\b(?:load|put|apply|spread)\b[^.?!]{0,20}\b(?:budget|boq|prices?)\b[^.?!]{0,20}\b(?:on|onto|into|over)\b[^.?!]{0,15}\b(?:activities|schedule|baseline)\b/i;
const RECONCILE = /\breconcil\w*\b|\b(?:control|approved)\s+budget\b[^.?!]{0,40}\b(?:vs\.?|versus|against|compar\w*|match\w*)\b/i;
const COMMIT = /\bcommit(?:ted|ments?)\b|\bpurchase\s+orders?\b|\bPOs\b|\bpo\s+register\b|\bsub-?contracts?\b/i;
const CASHIN = /\bcash[- ]?in\b|\binvoic\w*\b|\bbilling\b|\bpayment\s+(?:milestones?|schedule|plan|forecast)\b|\bforecast\b[^.?!]{0,15}\b(?:payments|receipts)\b/i;
const EACM = /\beac\b[^.?!]{0,40}\bmethods?\b|\bmethods?\b[^.?!]{0,30}\beac\b|\beac\s+(?:range|options)\b|\bcpi\s*(?:[x×*]|times)\s*spi\b|\btcpi\b|\bto[- ]complete\s+performance\b|\beac\b[^.?!]{0,30}\bif\s+we\s+keep\b|\betc\s+forecast\b/i;
const CASHFLOW = /\bcash[- ]?flows?\b|\b(?:monthly|month[- ]by[- ]month)\s+(?:cost|spend|expenditure|cash)\b|\bspend\w*\s+(?:forecast|profile|curve|by\s+month|per\s+month)\b|\bhow\s+much\s+(?:do|will|are)\s+we\s+(?:going\s+to\s+)?spend\b/i;
const BOARD = /\b(?:dashboard|tile|widget|board)\b/i;

export function controlIntent(msg: string): CostControlIntent | null {
  const m = String(msg || '');
  if (VARIATION.test(m) && (/\b(?:price|cost|impact|worth|what\s+does)\b/i.test(m) || ADD_DAYS.test(m))) return 'variation';
  if (COSTLOAD.test(m)) return 'costload';
  if (RECONCILE.test(m)) return 'reconcile';
  if (COMMIT.test(m)) return 'commitments';
  if (CASHIN.test(m)) return 'cashin';
  if (EACM.test(m)) return 'eacmethods';
  if (CASHFLOW.test(m) && !BOARD.test(m)) return 'cashflow';
  return null;
}

const SCALE: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, million: 1e6 };
export function moneyIn(text: string): number | null {
  const s = String(text || '');
  const marked = new RegExp(String.raw`(?:[£$€¥]|\b(?:usd|eur|gbp|idr|sgd|aud|myr|rp)\s?)\s?(${NUM})\s*(k|m|mn|thousand|million)?\b|(?<![\w.,-])(${NUM})\s*(k|m|mn|thousand|million)\b`, 'i').exec(s);
  if (marked) { const v = amountOf(marked[1] || marked[3]), k = (marked[2] || marked[4] || '').toLowerCase(); return v == null ? null : v * (SCALE[k] || 1); }
  const bare = [...s.matchAll(new RegExp(String.raw`(?<![\w.,-])(${NUM})(?![\w-])`, 'g'))].pop();
  return bare ? amountOf(bare[1]) : null;
}

export function parseVariation(msg: string): ParsedVariation | null {
  const s = String(msg || ''), d = ADD_DAYS.exec(s);
  const days = d ? Math.round(+d[1].replace(/,/g, '')) : 0;
  const rest = d ? s.slice(0, d.index) + ' ' + s.slice(d.index + d[0].length) : s;
  const amount = moneyIn(rest.replace(/\b(?:co|vo|cr)[- ]?\d+\b/gi, ' '));
  const target = d && d[2] ? d[2].trim() : ((/\b(?:on|to|against|for)\s+(?:activity\s+)?(#?[A-Za-z][\w.-]*\d[\w.-]*)/.exec(rest) || [])[1] || '');
  if (!days && !(amount && amount > 0)) return null;
  return { days, clause: d ? d[0].trim() : '', amount: amount && amount > 0 ? amount : 0, target };
}

// ------------------------------------------------------------------ CONTROL-14 EAC by method and TCPI
export function eacMethods(x: Record<string, any> | null | undefined, bottomUp: { remaining?: number; time?: number } | null = null): { rows: EacMethodRow[]; tcpiBac: number | null } | null {
  if (!x || x.noActual || x.cpi == null || x.acwp == null) return null;
  const base = { bac: x.bac, bcws: x.bcws, bcwp: x.bcwp, acwp: x.acwp };
  const row = (key: string, label: string, formula: string, pf: number): EacMethodRow => { const i = indicators({ ...base, pf: pf as any }); return { key, label, formula, pf, eac: i.eac ?? 0, etc: (i.eac ?? 0) - x.acwp, vac: i.vac ?? 0, tcpi: i.tcpi }; };
  const rows: EacMethodRow[] = [row('cpi', 'CPI method', 'EAC = AC + (BAC − EV) / CPI', 1 / x.cpi)];
  if (x.spi > 0) rows.push(row('cpispi', 'CPI × SPI method', 'EAC = AC + (BAC − EV) / (CPI × SPI)', 1 / (x.cpi * x.spi)));
  rows.push(row('budget', 'Remaining at budget rate', 'EAC = AC + (BAC − EV)', 1));
  if (bottomUp && Number.isFinite(bottomUp.remaining)) { // the BAC holds no day cost, so the bottom-up line leaves it out too and the text names it
    const e = x.acwp + bottomUp.remaining!;
    rows.push({ key: 'bottomup', label: 'Bottom-up (remaining work at plan rates)', formula: 'EAC = AC + remaining duration × resource rates (or the remaining share of a fixed cost) of the unfinished work', eac: e, etc: e - x.acwp, vac: x.bac - e, tcpi: e - x.acwp ? (x.bac - x.bcwp) / (e - x.acwp) : null, time: bottomUp.time || 0 });
  }
  return { rows, tcpiBac: x.bac - x.acwp > 0 ? (x.bac - x.bcwp) / (x.bac - x.acwp) : null };
}

// ------------------------------------------------------------------ CONTROL-08 / PLAN-14 the monthly spend of the cost-loaded schedule
const isWorkAct = (a: Record<string, any>): boolean => a.kind !== 'LOE' && a.kind !== 'WBS';
const ratesOf = (p: Record<string, any>): Record<string, number> => Object.fromEntries((p.resources || []).map((r: any) => [r.id, Number(r.rate) || 0]));
const isoAt = (startDate: string, t: number): string => new Date(Date.parse(startDate + 'T00:00:00Z') + t * 86400000).toISOString().slice(0, 10);
const workDays = (cal: Record<string, any> | null, from: number, to: number): number[] => { const out: number[] = []; for (let t = from; t < to; t++) if (!cal || t > cal.horizon || cal.isWork[t]) out.push(t); return out; };
export function monthlySpend(
  project: Record<string, any>,
  cpm: Record<string, any>,
  { startDate, dd = project.dataDate | 0 }: { startDate: string; dd?: number },
): { rows: MonthlySpendRow[]; remaining: number; acts: number } {
  const rates = ratesOf(project), early = new Map<string, number>(), late = new Map<string, number>();
  let remaining = 0, acts = 0;
  const put = (m: Map<string, number>, t: number, v: number) => { const k = isoAt(startDate, t).slice(0, 7); m.set(k, (m.get(k) || 0) + v); };
  const spread = (m: Map<string, number>, cal: Record<string, any> | null, from: number, to: number, v: number, curve: unknown) => {
    const days = workDays(cal, from, to);
    if (!days.length) return put(m, Math.max(dd, to > from ? to - 1 : from), v);
    const weights = curveWeights(curve, days.length);
    days.forEach((t, i) => put(m, t, v * weights[i] / days.length));
  };
  for (const a of project.activities) {
    if (!isWorkAct(a) || a.status === 'Complete' || cpm.ES[a.id] == null) continue;
    const earned = costProgress(a);
    const bac = activityBac(a, rates), rem = bac * (1 - earned / 100);
    if (!(rem > 0)) continue;
    const cal = (project.calendars && (project.calendars[a.cal] || project.calendars[project.defaultCal])) || null;
    remaining += rem; acts++;
    spread(early, cal, Math.max(cpm.ES[a.id], dd), cpm.EF[a.id], rem, a.curve);
    spread(late, cal, Math.max(cpm.LS ? cpm.LS[a.id] : cpm.ES[a.id], dd), cpm.LF ? cpm.LF[a.id] : cpm.EF[a.id], rem, a.curve);
  }
  const months = [...new Set([...early.keys(), ...late.keys()])].sort();
  let ce = 0, cl = 0;
  const rows: MonthlySpendRow[] = months.map((month) => { const e = early.get(month) || 0, l = late.get(month) || 0; ce += e; cl += l; return { month, early: e, late: l, cumEarly: ce, cumLate: cl }; });
  return { rows, remaining, acts };
}

// ------------------------------------------------------------------ CONTROL-17 payments and cash-in
// the day a finish prints on (the status bar's rule, util/finishDay.js): work ends on EF - 1; a finish milestone (P6 TT_FinMile, else one with
// predecessors) reads the day of the work it closes; a start milestone sits on its own day
const finishOf = (a: Record<string, any>, cpm: Record<string, any>): number => { const F = cpm.EF[a.id]; return a.dur > 0 ? F - 1 : (a.msKind || ((a.preds || []).length ? 'finish' : 'start')) === 'finish' ? finishDayOf(F) : F; };
export function paymentsOf(project: Record<string, any>, cpm: Record<string, any>, startDate: string, list: ReadonlyArray<Record<string, any>> | null | undefined): PaymentForecastItem[] {
  const byId = new Map<string, Record<string, any>>(project.activities.map((a: any) => [a.id, a]));
  return (list || []).map((x) => {
    const linked = x.id && cpm.ES[x.id] != null && byId.has(x.id);
    const forecast: string | null = linked ? isoAt(startDate, finishOf(byId.get(x.id)!, cpm)) : (x.contract || null);
    const shift = linked && x.contract && forecast ? Math.round((Date.parse(forecast + 'T00:00:00Z') - Date.parse(x.contract + 'T00:00:00Z')) / 86400000) : null;
    return { label: x.label, amount: Number(x.amount) || 0, id: linked ? x.id : null, by: x.by || null, contract: x.contract || null, forecast, shift };
  });
}
export function cashInTable(payments: ReadonlyArray<PaymentForecastItem>, spend: { rows: ReadonlyArray<MonthlySpendRow> } | null | undefined): CashInRow[] {
  const inn = new Map<string, number>(), out = new Map<string, number>((spend ? spend.rows : []).map((r) => [r.month, r.early]));
  for (const p of payments) if (p.forecast) inn.set(p.forecast.slice(0, 7), (inn.get(p.forecast.slice(0, 7)) || 0) + p.amount);
  let cum = 0;
  return [...new Set([...inn.keys(), ...out.keys()])].sort().map((month) => { const i = inn.get(month) || 0, o = out.get(month) || 0; cum += i - o; return { month, cashIn: i, cashOut: o, net: i - o, cumNet: cum }; });
}

// ------------------------------------------------------------------ CONTROL-07 control budget vs schedule BAC
const cell = (rows: ReadonlyArray<ReadonlyArray<unknown>>, line: number, j: number | null | undefined): number | null => (j == null ? null : amountOf(((rows[line - 1] || [])[j])));
export function reconcileBudget(project: Record<string, any>, m: { rows: MappedCostRow[]; sheet: Record<string, any> }, rows: ReadonlyArray<ReadonlyArray<unknown>>) {
  const rates = ratesOf(project), acts: Array<Record<string, any>> = project.activities.filter(isWorkAct), byId = new Map(acts.map((a) => [a.id, a]));
  const bacOf = (ids: readonly string[]) => ids.reduce((t, id) => t + (byId.get(id) ? activityBac(byId.get(id) as any, rates) : 0), 0);
  const covered = new Set<string>(), lines: Array<{ code: string; label: string; target: CostRowTarget; base: number; changes: number | null; budget: number; schedule: number; diff: number }> = [];
  for (const x of m.rows) {
    if ((x.status !== 'mapped' && x.status !== 'kept') || !x.target) continue;
    const ids = x.target.kind === 'activity' ? [x.target.id] : x.target.ids;
    ids.forEach((id) => covered.add(id));
    const changes = cell(rows, x.line, m.sheet.changes), budget = x.amount + (changes || 0), schedule = bacOf(ids);
    lines.push({ code: x.code, label: x.label, target: x.target, base: x.amount, changes, budget, schedule, diff: budget - schedule });
  }
  const un = m.rows.filter((x) => x.status === 'unmatched').map((x) => ({ code: x.code, label: x.label, budget: x.amount + (cell(rows, x.line, m.sheet.changes) || 0), why: x.why }));
  const left = new Map<string, { wbs: string; bac: number; ids: string[] }>();
  for (const a of acts) { if (covered.has(a.id)) continue; const v = activityBac(a as any, rates); if (!(v > 0)) continue; const w = phaseOf(a) || '(no WBS)', o = left.get(w) || left.set(w, { wbs: w, bac: 0, ids: [] }).get(w)!; o.bac += v; o.ids.push(a.id); }
  const budgetTotal = lines.reduce((t, l) => t + l.budget, 0) + un.reduce((t, l) => t + l.budget, 0), scheduleTotal = acts.reduce((t, a) => t + activityBac(a as any, rates), 0);
  return { lines, unmatched: un, subtotals: m.rows.filter((x) => x.status === 'subtotal'), uncovered: [...left.values()], budgetTotal, scheduleTotal, diff: budgetTotal - scheduleTotal };
}

// ------------------------------------------------------------------ CONTROL-11 commitments vs budget
export function commitmentTable(project: Record<string, any>, m: { rows: MappedCostRow[]; sheet: Record<string, any> }, rows: ReadonlyArray<ReadonlyArray<unknown>>, actualByWbs: Map<string, number> | null = null) {
  const rates = ratesOf(project), acts: Array<Record<string, any>> = project.activities.filter(isWorkAct), byId = new Map(acts.map((a) => [a.id, a]));
  const by = new Map<string, { wbs: string; budget: number; committed: number; actual: number | null; pos: number }>();
  const row = (w: string) => by.get(w) || by.set(w, { wbs: w, budget: 0, committed: 0, actual: actualByWbs ? (actualByWbs.get(w) || 0) : null, pos: 0 }).get(w)!;
  for (const a of acts) row(phaseOf(a) || '(no WBS)').budget += activityBac(a as any, rates);
  for (const x of m.rows) {
    if ((x.status !== 'mapped' && x.status !== 'kept') || !x.target) continue;
    const w = x.target.kind === 'activity' ? phaseOf(byId.get(x.target.id)) || '(no WBS)' : x.target.path.split(' / ')[0];
    const r = row(w); r.committed += x.amount; r.pos++;
  }
  const byWbs = [...by.values()].filter((r) => r.budget || r.committed).map((r) => ({ ...r, uncommitted: r.budget - r.committed }));
  const unmatched = m.rows.filter((x) => x.status === 'unmatched');
  return { byWbs, unmatched, total: { budget: byWbs.reduce((t, r) => t + r.budget, 0), committed: byWbs.reduce((t, r) => t + r.committed, 0), unmatched: unmatched.reduce((t, x) => t + x.amount, 0) }, po: (x: MappedCostRow) => cellText(rows, x.line, m.sheet.po) };
}
const cellText = (rows: ReadonlyArray<ReadonlyArray<unknown>>, line: number, j: number | null | undefined): string => (j == null ? '' : String(((rows[line - 1] || [])[j]) ?? '').trim());

// ------------------------------------------------------------------ texts
const n3 = (v: number | null | undefined): string => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(3));
const sg = (n: number): string => (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthLabel = (k: string): string => MON[+k.slice(5, 7) - 1] + ' ' + k.slice(0, 4);

export function eacText(t: { rows: EacMethodRow[]; tcpiBac: number | null }, x: Record<string, any>, money: (v: number) => string, cite: string): string {
  const lines = [`**EAC by method** (BAC ${money(x.bac)} · EV ${money(x.bcwp)} · AC ${money(x.acwp)} · CPI ${n3(x.cpi)} · SPI ${n3(x.spi)})`];
  for (const r of t.rows) lines.push(`- **${r.label}:** EAC **${money(r.eac)}** · ETC ${money(r.etc)} · VAC ${money(r.vac)} · TCPI ${n3(r.tcpi)}. ${r.formula}.${r.time ? ` The project's day cost over the remaining working days adds ${money(r.time)} on top; the BAC holds no day cost, so it is left out here.` : ''}`);
  lines.push(`- **TCPI to finish on budget:** ${t.tcpiBac == null ? '— (the actual cost has reached the BAC: the budget cannot be met)' : `**${n3(t.tcpiBac)}**`} = (BAC − EV) / (BAC − AC)${t.tcpiBac != null ? ` = ${money(x.bac - x.bcwp)} / ${money(x.bac - x.acwp)}` : ''}. ${t.tcpiBac != null && t.tcpiBac > 1 ? `The remaining work must be done ${n3(t.tcpiBac)} times as efficiently as planned (the CPI so far is ${n3(x.cpi)}).` : t.tcpiBac != null ? 'The remaining work can run below plan efficiency and still meet the budget.' : ''}`);
  lines.push('', cite);
  return lines.join('\n');
}

export function cashFlowText(s: { rows: MonthlySpendRow[]; remaining: number; acts: number }, money: (v: number) => string, { toDate, dataDate, max = 18 }: { toDate?: number | null; dataDate: string; max?: number }, cite: string): string {
  if (!s.rows.length) return `Nothing is left to spend on this schedule after the data date ${dataDate}: no unfinished activity carries a budget. Cost-load it first (attach a budget workbook and say "cost-load from this budget").\n\n${cite}`;
  const lines = [`**Cash-flow forecast (cost out) from the data date ${dataDate}:** ${money(s.remaining)} still to spend on ${s.acts} activit${s.acts === 1 ? 'y' : 'ies'}${toDate != null ? `, after ${money(toDate)} spent to date (ACWP)` : ''}. Per month, early dates / late dates (cumulative in brackets):`];
  for (const r of s.rows.slice(0, max)) lines.push(`- ${monthLabel(r.month)}: early **${money(r.early)}** (${money(r.cumEarly)}) · late ${money(r.late)} (${money(r.cumLate)})`);
  if (s.rows.length > max) lines.push(`- … ${s.rows.length - max} more months to ${monthLabel(s.rows[s.rows.length - 1].month)}`);
  const peak = s.rows.reduce((b, r) => (r.early > b.early ? r : b), s.rows[0]);
  lines.push(`Peak month on early dates: ${monthLabel(peak.month)} (${money(peak.early)}).`);
  lines.push('', 'Basis: the remaining budget of each unfinished activity (BAC × (1 − % complete), BAC = its cost, else units × rate × duration) spread by its curve over working days from the data date to its early finish (early) and to its late finish (late), on the CPM of the open schedule. Payment terms and retention are not applied (Investment analysis F73 models them).', cite);
  return lines.join('\n');
}

export function cashInText(pays: ReadonlyArray<PaymentForecastItem>, table: ReadonlyArray<CashInRow>, money: (v: number) => string, { source, dataDate, max = 18 }: { source: string; dataDate: string; max?: number }, cite: string): string | null {
  if (!pays.length) return null;
  const tot = pays.reduce((t, p) => t + p.amount, 0);
  const lines = [`**Cash-in forecast:** ${pays.length} payment${pays.length === 1 ? '' : 's'}, ${money(tot)} (${source}).`];
  for (const p of pays.slice(0, 15)) lines.push(`- ${p.label} · ${money(p.amount)} · ${p.id ? `${p.id} finishes ${dmy(p.forecast)}${p.by ? ' (' + p.by + ')' : ''}` : 'not linked to an activity'}${p.contract ? ` · contract date ${dmy(p.contract)}${p.shift != null ? ` (${sg(p.shift)} calendar days)` : ''}` : ''}${!p.forecast ? ' · no date: left out of the months' : ''}`);
  if (pays.length > 15) lines.push(`- … ${pays.length - 15} more`);
  lines.push('', '**By month** (cash in · cash out on early dates · net · cumulative net):');
  for (const r of table.slice(0, max)) lines.push(`- ${monthLabel(r.month)}: in ${money(r.cashIn)} · out ${money(r.cashOut)} · net **${money(r.net)}** · cumulative ${money(r.cumNet)}`);
  if (table.length > max) lines.push(`- … ${table.length - max} more months`);
  lines.push('', `Basis: each payment falls on the finish of its activity on the CPM of the open schedule (data date ${dataDate}); an unlinked one on its contract date. Cash out is the remaining budget spread over the early dates, as in "cash flow for finance". Payment terms and retention are not applied.`, cite);
  return lines.join('\n');
}

const tgt = (t: CostRowTarget): string => (t.kind === 'activity' ? `${t.id} (${t.by})` : `WBS ${t.path}${t.label && t.label !== t.path ? ' ' + t.label : ''} (${t.by}, ${t.ids.length} activit${t.ids.length === 1 ? 'y' : 'ies'})`);
export function reconcileText(r: ReturnType<typeof reconcileBudget>, money: (v: number) => string, { file, sheet, hasChanges }: { file: string; sheet: string; hasChanges?: boolean }, cite: string): string {
  const lines = [`**Control budget vs schedule BAC:** ${file} (sheet ${sheet}) ${money(r.budgetTotal)} · schedule BAC ${money(r.scheduleTotal)} · difference **${money(r.diff)}** (budget − BAC).`];
  lines.push('', `**By line** (${hasChanges ? 'budget + approved changes' : 'budget'} vs the BAC of the activities it maps to):`);
  for (const l of r.lines.slice(0, 20)) lines.push(`- ${`${l.code} ${l.label}`.trim()} → ${tgt(l.target)}: budget ${money(l.budget)}${l.changes ? ` (${money(l.base)} + changes ${money(l.changes)})` : ''} · BAC ${money(l.schedule)} · ${Math.abs(l.diff) < 0.005 ? 'matches' : `**${money(l.diff)}** ${l.diff > 0 ? '(budget above the schedule: scope or money not yet loaded on these activities)' : '(the schedule carries more than the budget)'}`}`);
  if (r.lines.length > 20) lines.push(`- … ${r.lines.length - 20} more lines`);
  if (r.unmatched.length) lines.push('', `**In the budget, not in the schedule** (${money(r.unmatched.reduce((t, x) => t + x.budget, 0))}):`, ...r.unmatched.slice(0, 10).map((x) => `- ${`${x.code} ${x.label}`.trim()} · ${money(x.budget)}: ${x.why}`));
  if (r.uncovered.length) lines.push('', `**In the schedule BAC, not in the budget** (${money(r.uncovered.reduce((t, x) => t + x.bac, 0))}):`, ...r.uncovered.slice(0, 10).map((x) => `- WBS ${x.wbs} · ${money(x.bac)} on ${x.ids.length} activit${x.ids.length === 1 ? 'y' : 'ies'} (${x.ids.slice(0, 6).join(', ')}${x.ids.length > 6 ? ', …' : ''})`));
  if (r.subtotals.length) lines.push('', `Read as subtotals, not counted again: ${r.subtotals.map((x) => `${x.code || x.label}`).join(', ')}.`);
  lines.push('', 'The difference = the sum of the line differences + the budget lines not in the schedule − the schedule BAC not in the budget. BAC = each activity\'s cost, else units × rate × duration (progress.js activityBac) on the open schedule. Nothing is changed: say "cost-load from this budget" to put these budgets on the activities.', cite);
  return lines.join('\n');
}

export function commitmentText(c: ReturnType<typeof commitmentTable>, money: (v: number) => string, { file, sheet }: { file: string; sheet: string }, cite: string): string {
  const t = c.total, lines = [`**Commitments vs budget:** ${file} (sheet ${sheet}) commits ${money(t.committed + t.unmatched)}; ${money(t.committed)} maps to the schedule (budget ${money(t.budget)}, uncommitted **${money(t.budget - t.committed)}**).`, '', '**By WBS** (budget · committed · actual · uncommitted):'];
  for (const r of c.byWbs) lines.push(`- ${r.wbs}: budget ${money(r.budget)} · committed **${money(r.committed)}**${r.pos ? ` (${r.pos} order${r.pos === 1 ? '' : 's'})` : ''} · actual ${r.actual == null ? '—' : money(r.actual)} · uncommitted ${money(r.uncommitted)}${r.committed > r.budget + 0.005 ? ' · **over-committed**' : ''}`);
  if (c.unmatched.length) lines.push('', `**Not matched** (${money(t.unmatched)}):`, ...c.unmatched.slice(0, 10).map((x) => `- ${[c.po(x), x.code, x.label].filter(Boolean).join(' ')} · ${money(x.amount)}: ${x.why}`));
  lines.push('', 'Budget = the BAC of the open schedule per top WBS (progress.js activityBac); actual = ACWP per WBS from Earned value (eva.js); uncommitted = budget − committed. Orders map to an activity or WBS by code, then by name. Nothing is changed.', cite);
  return lines.join('\n');
}
