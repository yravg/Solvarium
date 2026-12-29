// F-03 (F78 "Expenses by cost centre"): the cost centres of every programme member side by side. Pure; the window prints what this returns.
//   readMemberCost(E, spec, loader)    one member: its CPM, cost calculation (F32) and cost centres (F58), or a failed row { status:'failed', error }
//   expenses(reads, { basis, period }) the matrix: one row per centre code (components below), one column per member, Portfolio total, Share %, cash flow per period
//   expensesCsv(view)                  the matrix as rows for csvOf (c06kit)
//   readMembers(E, members, loader, o) the members read one by one, yielding between them, so the window can say "Reading 2 of 3 members" (same reads as readMemberCost)
//   expOptsOf(raw)                     F-03 toggles kept on ext.F78, default off = the view above byte for byte: levelled (cash flow follows the F75 plan incl. W-69 shared materials / financing),
//                                      convert (members in another currency converted with the dated F64 rates). levelShifts(prog, facts, reads) -> the per-activity day shifts for `levelled`.
// A failed member stays a column and is left out of every sum. Member dates are the ones each project has today (no programme levelling).
// ASSUMED: centres of different members are matched by centre code; Share % is a centre over the spend centres' total: a spend centre, a non-spend base centre (Financing) and a derived centre that
// only adds spend centres (Total cost = 100 %) have one, a derived centre built on another derived one (Cash flow) has none; a derived row sits right after the last centre it adds (Total cost, Financing, Cash flow);
// F-03 levelled: the baseline of a shift is the member's own solveCPM dates, so in activity mode a shift also carries the difference between that and the merged AIRL plan; money outside an activity (estimates) moves with the member;
// a member without a data date books nothing as Actual; a member with no saved cost data is read with the seeded cost model and the suggested centres plus a derived Total cost.
import { makeCtx, bucketOf, bucketLabel, r2, dayToIso } from './ctx.js';
import { convert, baseCodeOf } from './finance.js';
import { calcModel, normalizeModel } from './costModel.js';
import { normalizeCentres, suggestCentres, addCentre, centreValues, centreOfLine } from './costCentres.ts';
import { dayNum, planDates } from './portfolio.js';

export type ExpenseBasis = 'planned' | 'actual' | 'total';
export type ExpensePeriod = 'month' | 'quarter';

export interface MemberCostOk {
  status: 'ok';
  id: string;
  name: string;
  hasDd: boolean;
  dd: number;
  startIso: string;
  cur: string | null;
  S: Record<string, number>;
  calc: any;
  cm: any;
  error?: undefined;
}

export interface MemberCostFailed {
  status: 'failed';
  id: string;
  name: string;
  error: string;
}

export type MemberCostRead = MemberCostOk | MemberCostFailed;

export interface ExpenseCompRow {
  code: string;
  name: string;
  cells: Record<string, number | null>;
  total: number;
}

export interface ExpenseRow {
  code: string;
  name: string;
  derived: boolean;
  spend: boolean;
  cells: Record<string, number | null>;
  total: number;
  share: number | null;
  comps: ExpenseCompRow[];
  def: Array<{ code: string; name: string; sign: number }>;
  onSpend: boolean;
}

export interface ExpensesView {
  basis: ExpenseBasis;
  period: ExpensePeriod;
  members: Array<{ id: string; name: string; status: string; error: string | null; hasDd: boolean; conv?: string; from?: string | null }>;
  rows: ExpenseRow[];
  spendTotal: number;
  series: { code: string | null; name: string | null; cols: Array<{ key: string; from: string; label: string }>; values: number[] } | null;
  empty: boolean;
  actualOff: boolean;
}

export const BASES: readonly ExpenseBasis[] = ['planned', 'actual', 'total'];
export const PERIODS: readonly ExpensePeriod[] = ['month', 'quarter'];
const KIND: Record<ExpensePeriod, string> = { month: 'monthly', quarter: 'quarterly' };

/** Centres of a member: its saved F58 centres, else suggested ones with a derived Total cost over the base centres. */
function centresOf(project: Record<string, any>, cmodel: any) {
  const saved = normalizeCentres(project.ext && project.ext.F58);
  if (saved.centres.length) return saved;
  const s = suggestCentres(project, cmodel);
  return addCentre(s, { code: 'TOT', name: 'Total cost', short: 'Tot', derived: s.centres.map((c: any) => ({ centre: c.id, sign: 1 })) }).model;
}

export function readMemberCost(E: Record<string, any>, spec: Record<string, any>, loader: (spec: any) => any): MemberCostRead {
  try {
    const project = loader(spec), cpm = E.solveCPM(project);
    if (!cpm || cpm.ok === false) throw new Error((cpm && cpm.error) || 'the schedule has a logic loop');
    const startIso = spec.start || project.startDate || '2024-07-15', dd = spec.dataDate ? Math.max(0, dayNum(spec.dataDate) - dayNum(startIso)) : 0;
    const p = { ...project, dataDate: dd }, cmodel = normalizeModel(project.ext && project.ext.F32, p), ctx = makeCtx(p, cpm, startIso);
    return { status: 'ok', id: spec.id, name: spec.name || project.name, hasDd: dd > 0, dd, startIso, cur: project.currency || null, S: cpm.S, calc: calcModel(cmodel, ctx), cm: centresOf(project, cmodel) };
  } catch (e: any) { return { status: 'failed', id: spec.id, name: spec.name, error: String((e && e.message) || e) }; }
}

/** Reads the members one at a time with a tick between them (setTimeout 0 by default); onStep(i, member, doneSoFar) fires before each read. Resolves to the reads, or null once cancelled() is true. */
export async function readMembers(
  E: any,
  members: any[],
  loader: any,
  { onStep, tick = () => new Promise(r => setTimeout(r, 0)), cancelled = () => false }: { onStep?: (i: number, member: any, done: MemberCostRead[]) => void; tick?: () => Promise<unknown>; cancelled?: () => boolean } = {},
): Promise<MemberCostRead[] | null> {
  const out: MemberCostRead[] = [];
  for (let i = 0; i < members.length; i++) {
    if (cancelled()) return null;
    if (onStep) onStep(i, members[i], out);
    await tick();
    if (cancelled()) return null;
    out.push(readMemberCost(E, members[i], loader));
  }
  return out;
}

const lineValue = (basis: ExpenseBasis) => (l: any): number => (basis === 'actual' ? l.actual : basis === 'planned' ? l.planned : l.total);
const sum = (a: number[]): number => a.reduce((s, v) => s + v, 0);

/** Per base centre, then derived in dependency order: { [centreId]: Map(bucketKey -> money) } and the bucket start dates. */
function centreSeries(r: MemberCostOk, basis: ExpenseBasis, kind: string, from: Map<string, string>, shiftOf?: (actId: string) => number): Record<string, Map<string, number>> {
  const by = new Map<string, any>(r.cm.centres.map((c: any) => [c.id, c])), out: Record<string, Map<string, number>> = {};
  for (const c of r.cm.centres) if (!c.derived) out[c.id] = new Map();
  for (const l of r.calc.lines) {
    const id = centreOfLine(r.cm.centres, l); if (!id) continue;
    for (const [t, v] of l.daily) {
      if (basis === 'actual' ? t >= r.dd : basis === 'planned' ? t < r.dd : false) continue;
      const b = bucketOf(r.startIso, t + (shiftOf ? shiftOf(l.act) : 0), kind); from.set(b.key, b.from);
      out[id].set(b.key, (out[id].get(b.key) || 0) + v);
    }
  }
  const resolve = (c: any): Map<string, number> => {
    if (out[c.id]) return out[c.id];
    const m = out[c.id] = new Map<string, number>();
    for (const p of c.derived || []) {
      const src = by.get(p.centre); if (!src) continue;
      for (const [k, v] of resolve(src)) m.set(k, (m.get(k) || 0) + (p.sign || 1) * v);
    }
    return m;
  };
  for (const c of r.cm.centres) resolve(c);
  return out;
}

export const expOptsOf = (raw: any): { levelled: boolean; convert: boolean } => ({ levelled: !!raw && raw.levelled === true, convert: !!raw && raw.convert === true });

/** F-03 levelled: the days a member's activity moves on the plan F75 shows (whole-member offset, or per activity from the activity-level merged schedule incl. shared materials / financing). */
export function levelShifts(prog: any, facts: any, reads: any[]) {
  const plan: any = planDates(prog, facts); if (!plan.ok) return { ok: false as const, error: plan.error };
  const sh = plan.shared || {}, act = sh.activity && sh.S ? sh : null, out: Record<string, (id: string) => number> = {};
  for (const m of prog.members) {
    const d = plan.dates[m.id], f = facts[m.id], r0 = reads.find(r => r.id === m.id), own = r0 && r0.status === 'ok' ? r0.S : null; if (!d || !f || f.status !== 'ok' || !own) continue;
    const off = act ? dayNum(f.start) - act.base : 0;
    out[m.id] = (id: string) => (act && id != null && act.S[m.id + '/' + id] != null && own[id] != null ? act.S[m.id + '/' + id] - off - own[id] : d.offset);
  }
  return { ok: true as const, shifts: out, activityError: sh.activityError || null, fit: sh.fit || null };
}

/** F-03 convert: one read with every line's money at the dated rate of its day (a hand-entered actual is already spread over its days). 'norate' / 'same' leave the read as it is. */
function convertRead(r: MemberCostOk, cv: Record<string, any>): { r: MemberCostOk; conv: string; from?: string } {
  const from = r.cur ? baseCodeOf(null, r.cur) : null;
  if (!from || from === 'BASE' || from === cv.target) return { r, conv: 'same' };
  const memo = new Map<number, number | null>(), f = (t: number): number | null => { if (!memo.has(t)) { const c = convert(1, from, cv.target, dayToIso(r.startIso, t), cv.currencies, cv.base); memo.set(t, c.error ? null : c.amount); } return memo.get(t)!; };
  if (f(0) == null) return { r, conv: 'norate', from };
  const lines = r.calc.lines.map((l: any) => {
    const daily: Array<[number, number]> = (l.daily && l.daily.length ? l.daily : [[0, l.total]]).map(([t, v]: [number, number]) => [t, v * (f(t) ?? f(0)!)]);
    const actual = sum(daily.filter(([t]) => t < r.dd).map(([, v]) => v)), planned = sum(daily.filter(([t]) => t >= r.dd).map(([, v]) => v));
    return { ...l, daily, actual, planned, total: actual + planned, qty: l.qty };
  });
  return { r: { ...r, calc: { ...r.calc, lines } }, conv: 'converted', from };
}

/** In place: a derived row goes right after the last centre it adds (Total cost after Reserve, Cash flow after Financing); the base centres keep their order. */
function placeDerived(rows: ExpenseRow[]): void {
  const base = rows.filter(w => !w.derived), out = [...base];
  for (const w of rows.filter(x => x.derived)) {
    let at = Math.max(-1, ...w.def.map(d => out.findIndex(o => o.code === d.code))) + 1;
    while (at < out.length && out[at].derived) at++;
    out.splice(at, 0, w);
  }
  rows.splice(0, rows.length, ...out);
}

export function expenses(reads0: any[], o: Record<string, any> = {}): ExpensesView {
  let reads = reads0; const convs: Record<string, { conv: string; from: string | null }> = {};
  if (o.convert) reads = reads0.map(r => { if (r.status !== 'ok') return r; const c = convertRead(r, o.convert); convs[r.id] = { conv: c.conv, from: c.from || null }; return c.r; });
  const basis: ExpenseBasis = BASES.includes(o.basis) ? o.basis : 'total', period: ExpensePeriod = PERIODS.includes(o.period) ? o.period : 'month', kind = KIND[period], lv = lineValue(basis);
  const okr = reads.filter((r): r is MemberCostOk => r.status === 'ok');
  const members = reads.map(r => ({ id: r.id, name: r.name, status: r.status, error: r.status === 'failed' ? r.error : null, hasDd: r.status === 'ok' ? r.hasDd : false, ...(convs[r.id] || {}) }));
  const blank: ExpensesView = { basis, period, members, rows: [], spendTotal: 0, series: null, empty: true, actualOff: okr.length > 0 && !okr.some(r => r.hasDd) };
  if (!okr.length) return blank;

  const rows: ExpenseRow[] = [], byCode = new Map<string, ExpenseRow>();
  const rowOf = (c: any, r: MemberCostOk): ExpenseRow => {
    let w = byCode.get(c.code);
    if (!w) {
      const by = new Map<string, any>(r.cm.centres.map((x: any) => [x.id, x])), terms = (c.derived || []).map((p: any) => ({ c: by.get(p.centre), sign: p.sign || 1 })).filter((p: any) => p.c);
      w = { code: c.code, name: c.name, derived: !!c.derived, spend: !c.derived && c.incSpend !== false, cells: {}, total: 0, share: null, comps: [],
        def: terms.map((p: any) => ({ code: p.c.code, name: p.c.name, sign: p.sign })), onSpend: terms.length > 0 && terms.every((p: any) => !p.c.derived && p.c.incSpend !== false && p.sign > 0) };
      byCode.set(c.code, w); rows.push(w);
    }
    return w;
  };
  const compOf = (w: ExpenseRow, code: string, name: string): ExpenseCompRow => { let c = w.comps.find(x => x.code === code); if (!c) { c = { code, name, cells: {}, total: 0 }; w.comps.push(c); } return c; };
  for (const r of okr) {
    const vals: Record<string, any> = centreValues({ ...r.calc, lines: r.calc.lines.map((l: any) => ({ ...l, total: lv(l) })) }, r.cm);
    const compName = new Map<string, any>(r.calc.model.components.map((c: any) => [c.id, c]));
    for (const c of r.cm.centres) {
      const w = rowOf(c, r); w.cells[r.id] = vals[c.id].value;
      if (c.derived) continue;
      const mine = new Map<string, number>();
      for (const l of r.calc.lines) if (centreOfLine(r.cm.centres, l) === c.id) mine.set(l.comp, (mine.get(l.comp) || 0) + lv(l));
      for (const [id, v] of mine) { const k = compName.get(id) || { code: id, name: id }; compOf(w, k.code, k.name).cells[r.id] = v; }
    }
  }
  placeDerived(rows);
  const ids = reads.map(r => r.id), fill = (cells: Record<string, number | null>): number => { for (const r of reads) cells[r.id] = r.status === 'ok' ? cells[r.id] || 0 : null; return sum(ids.map(i => cells[i] || 0)); };
  for (const w of rows) { w.total = fill(w.cells); for (const c of w.comps) c.total = fill(c.cells); }
  const spendTotal = sum(rows.filter(w => w.spend).map(w => w.total));
  for (const w of rows) if (spendTotal && (w.derived ? w.onSpend : true)) w.share = (w.total / spendTotal) * 100;

  // cash flow per period: the last derived row (Cash flow), else the spend centres
  const target = [...rows].reverse().find(w => w.derived) || null, from = new Map<string, string>(), per: Map<string, number>[] = [];
  for (const r of okr) {
    const s = centreSeries(r, basis, kind, from, o.shifts && o.shifts[r.id]), pick = target ? r.cm.centres.filter((c: any) => c.code === target.code) : r.cm.centres.filter((c: any) => !c.derived && c.incSpend !== false);
    const m = new Map<string, number>();
    for (const c of pick) for (const [k, v] of s[c.id] || []) m.set(k, (m.get(k) || 0) + v);
    per.push(m);
  }
  const keys = [...new Set(per.flatMap(m => [...m.keys()]))].sort();
  const cols = keys.map(k => ({ key: k, from: from.get(k) || '', label: bucketLabel({ key: k, from: from.get(k) }, kind) }));
  const series = { code: target ? target.code : null, name: target ? target.name : null, cols, values: keys.map(k => sum(per.map(m => m.get(k) || 0))) };
  return { basis, period, members, rows, spendTotal, series, empty: !rows.length, actualOff: blank.actualOff };
}

/** [header, ...one row per centre] for csvOf; a failed member is blank, not zero. */
export function expensesCsv(view: any): Array<Array<string | number>> {
  return [['Centre', 'Name', ...view.members.map((m: any) => m.name), 'Portfolio', 'Share %'],
    ...view.rows.map((w: any) => [w.code, w.name, ...view.members.map((m: any) => (w.cells[m.id] == null ? '' : r2(w.cells[m.id]))), r2(w.total), w.share == null ? '' : Math.round(w.share * 10) / 10])];
}
