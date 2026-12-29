// F18 funding / material limits (RCS-015): the saved window record -> the engine's opts.limits (analysis/parity/spiderRsc.js).
// A record is { id, kind: 'funding' | 'material' | 'costcentre', mat?, cc?, cumulative, periods: [{ from: 'YYYY-MM-DD', to, cap }] }. The amount an activity draws comes from data
// the project already holds: funding = its cost in the F32 components flagged use-in-scheduling (never a funding component); material = its F59 consumption; costcentre (L-08) = its cost lines booked to the F58 centre `cc`
// (ASSUMED: Spider documents no cap per cost centre, only PROJSETSCHEDCOSTCENT, the centres taking part in levelling; the budget per period is ours, drawn at the start like funding).
// Derived limits (RCS-004, RCS-015, FIN-002, MAT-003; flags { materials, funding } of the F18 record): the F59 stock balance (opening + deliveries - consumption >= 0, per
// material, a set counts through its members) and the F64 funding (cumulative expense <= cumulative tranches, the periodic limit included) as one cumulative limit each; the
// last period never ends (LIMIT_OPEN), so a stock or fund that is not replenished warns in the leveller instead of delaying for ever.
// Pure: no React, no app state beyond what `api` returns (project, cpm, startUTC, ext).
import { calcModel, normalizeModel } from './costModel.js';
import { consumptionEvents, normalizeMaterials } from './materials.js';
import { fundingExpense } from './fundingActs.ts';
import { normalizeFunding, fundingSchedule } from './finance.js';
import { normalizeCentres, centreOfLine } from './costCentres.ts';
import { makeCtx, isoToMs, validIso, num, dayToIso } from './ctx.js';
import { parseSpiderDate } from '../../io/spider.js';
import { LIMIT_OPEN } from '../../analysis/parity/spiderRsc.ts';

export type LimitKind = 'funding' | 'material' | 'costcentre';

export interface LimitPeriod {
  from: string;
  to: string;
  cap: number | string;
}

export interface LimitRecord {
  id: string;
  kind: LimitKind | string;
  mat?: string;
  cc?: string;
  cumulative?: boolean;
  periods?: LimitPeriod[];
  [k: string]: any;
}

export interface EngineLimit {
  id: string;
  use: Record<string, number>;
  cumulative: boolean;
  strict?: boolean;
  periods: Array<{ from: number; to: number; cap: number }>;
}

export const LIMIT_KINDS: readonly LimitKind[] = ['funding', 'material', 'costcentre'];

// a period boundary is a date, or a date with the time of day ('YYYY-MM-DDTHH:MM', UTC wall clock like every date of the app): a funding milestone at 10:00 opens the money at 10:00
const validAt = (s: unknown): s is string => typeof s === 'string' && validIso(s.slice(0, 10)) && (s.length === 10 || /^T([01]\d|2[0-3]):[0-5]\d$/.test(s.slice(10)));
export const atMs = (s: string): number => isoToMs(s) + (s.length > 10 ? (+s.slice(11, 13) * 60 + +s.slice(14, 16)) * 60000 : 0);

/** The periods of a limit as the F18 table shows them: 'from – to: cap', joined with ' | '. Money caps (funding, cost centre) carry the project currency (a symbol sticks to the number, a code is spaced) and thousands separators; a material cap is a quantity. */
export const limitPeriodsText = (l: LimitRecord, cur = ''): string => (l.periods || []).map(p => p.from + ' – ' + p.to + ': ' + (l.kind === 'material' ? p.cap : (/^[A-Za-z]{2,}$/.test(cur) ? cur + ' ' : cur || '') + Number(p.cap).toLocaleString('en-US'))).join(' | ');

/** Boundary check of the saved record: unique non-empty ids, a known kind (material: a material id, costcentre: a centre id), periods with real dates (or date-times), from < to and cap >= 0. Invalid rows are dropped. */
export function normalizeLimits(raw: unknown): LimitRecord[] {
  const out: LimitRecord[] = [], seen = new Set<string>();
  for (const l of Array.isArray(raw) ? raw : []) {
    if (!l || typeof l !== 'object') continue;
    const id = typeof l.id === 'string' ? l.id.trim() : '';
    if (!id || seen.has(id) || !LIMIT_KINDS.includes(l.kind)) continue;
    const mat = l.kind === 'material' ? (typeof l.mat === 'string' ? l.mat : '') : '';
    if (l.kind === 'material' && !mat) continue;
    const cc = l.kind === 'costcentre' ? (typeof l.cc === 'string' ? l.cc : '') : '';
    if (l.kind === 'costcentre' && !cc) continue;
    const periods: LimitPeriod[] = (Array.isArray(l.periods) ? l.periods : []).map((p: any) => (p ? { from: p.from, to: p.to, cap: typeof p.cap === 'string' && p.cap.trim() === '' ? NaN : Number(p.cap) } : null))
      .filter((p: any): p is LimitPeriod => !!(p && validAt(p.from) && validAt(p.to) && atMs(p.from) < atMs(p.to) && Number.isFinite(p.cap) && p.cap >= 0));
    if (!periods.length) continue;
    seen.add(id);
    out.push({ id, kind: l.kind, ...(mat ? { mat } : {}), ...(cc ? { cc } : {}), cumulative: l.cumulative === true, periods });
  }
  return out;
}

/** What the cost model needs from the open schedule; null without one. */
function setup(api: any): { ctx: any; startIso: string; ext: (id: string) => any; cost: any; mats: any } | null {
  const project = api.project(), cpm = api.cpm();
  if (!project || !cpm || !cpm.S) return null;
  let startIso: string; try { startIso = new Date(api.app.startUTC()).toISOString().slice(0, 10); } catch { startIso = '2024-07-15'; }
  const ctx = makeCtx(project, cpm, startIso), ext = (id: string) => (api.ext ? api.ext(id) : null);
  return { ctx, startIso, ext, cost: normalizeModel(ext('F32'), project), mats: normalizeMaterials(ext('F59')) };
}

/**
 * Adds `at` ('YYYY-MM-DDTHH:MM') to the inflow of an activity whose start in the Spider source (AsapStart, else Start) falls on the inflow date: the day-grid cost calculation
 * knows the day only, the source knows the time of the funding milestone. Others (a tranche, no source, another day) keep the date alone.
 */
export function stampInflows(items: any[], src: any): any[] {
  const rows = new Map<string, any>(((src && src.activities) || []).map((a: any) => [String(a.Code), a]));
  return items.map(i => {
    const a = i.act != null && rows.get(String(i.act)), d = a && parseSpiderDate(a.AsapStart || a.Start), at = d && d.toISOString().slice(0, 16);
    return at && at.slice(0, 10) === i.date ? { ...i, at } : i;
  });
}

/** The funding the project receives, dated (F64 tranches and money-in cost lines of any component, see fundingActs.fundingExpense), for fundingSchedule.fundingLimit. [] without a schedule. */
export function fundingInflows(api: any): any[] {
  const s = setup(api); if (!s) return [];
  const p = api.project(), items = fundingExpense(calcModel(s.cost, s.ctx, { materials: s.mats }), s.cost, normalizeFunding(s.ext('F64')), dayToIso, s.startIso, true).funding;
  return stampInflows(items, p && p.spiderSource);
}

/** Supply steps [{ at: ms, add }] on top of an opening level -> cumulative-limit periods: the cap is the level in force, the first period starts and the last never ends. */
const stepPeriods = (opening: number, steps: Array<{ at: number; add: number }>): Array<{ from: number; to: number; cap: number }> => {
  const at = new Map<number, number>(); for (const s of steps) at.set(s.at, (at.get(s.at) || 0) + s.add);
  const out: Array<{ from: number; to: number; cap: number }> = []; let cap = opening, from = -LIMIT_OPEN;
  for (const t of [...at.keys()].sort((a, b) => a - b)) { out.push({ from, to: t, cap: Math.max(0, cap) }); cap += at.get(t)!; from = t; }
  out.push({ from, to: LIMIT_OPEN, cap: Math.max(0, cap) });
  return out;
};

/** The records as the engine reads them: { id, use: { activityCode: amount }, cumulative, periods: [{ from, to, cap }] } with UTC instants. [] when nothing is set or no schedule is on screen. */
export function limitsForEngine(limits: unknown, api: any, { materials = false, funding: fund = false }: { materials?: boolean; funding?: boolean } = {}): EngineLimit[] {
  const L = normalizeLimits(limits);
  if (!L.length && !materials && !fund) return [];
  const s = setup(api); if (!s) return [];
  const { ctx, cost, mats, ext, startIso } = s;
  let fundUse: Record<string, number> | null = null;
  const funding = (): Record<string, number> => {
    if (fundUse) return fundUse;
    fundUse = {};
    const ok = new Set(cost.components.filter((c: any) => c.sched && !c.funding).map((c: any) => c.id));
    for (const ln of calcModel(cost, ctx, { materials: mats }).lines) if (ln.act && ok.has(ln.comp) && ln.total > 0) fundUse[ln.act] = (fundUse[ln.act] || 0) + ln.total;
    return fundUse;
  };
  const centreUse = (id: string | undefined): Record<string, number> => { // the cost lines booked to a base centre (the line's resource / material centre first, then its component's, costCentres.js); a missing or derived centre draws nothing
    const cs = normalizeCentres(ext('F58')).centres, use: Record<string, number> = {};
    if (cs.some((c: any) => c.id === id && !c.derived)) for (const ln of calcModel(cost, ctx, { materials: mats }).lines) if (ln.act && ln.total > 0 && centreOfLine(cs, ln) === id) use[ln.act] = (use[ln.act] || 0) + ln.total;
    return use;
  };
  const events: any[] = consumptionEvents(mats, ctx);
  const derived: EngineLimit[] = [];
  if (materials) for (const mat of mats.materials) { // an activity's net quantity: > 0 is drawn at its start, < 0 (supply it makes) is credited at its finish (ASSUMED, spiderRsc.js)
    const use: Record<string, number> = {};
    for (const e of events) if (e.mat === mat.id && e.act) use[e.act] = (use[e.act] || 0) + num(e.qty);
    if (!Object.values(use).some(v => v > 0)) continue;
    const steps = mats.deliveries.filter((d: any) => d.mat === mat.id && validIso(d.date)).map((d: any) => ({ at: isoToMs(d.date), add: num(d.qty) }));
    derived.push({ id: 'stock:' + mat.code, use, cumulative: true, periods: stepPeriods(num(mat.opening), steps) });
  }
  if (fund) {
    // expense plus the money an activity brings in (a negative cost on a funding component, FIN-002: credited at its finish, ASSUMED); the F64 tranches and the periodic limit are dated supply.
    // With expense and no source at all the cap is 0 and every start warns, never a silent no-op.
    const use: Record<string, number> = { ...funding() }, t0 = isoToMs(startIso), steps = fundingSchedule(normalizeFunding(ext('F64')), startIso, 3650).map((f: any) => ({ at: t0 + f.day * 86400000, add: f.amount }));
    const src = new Set(cost.components.filter((c: any) => c.funding).map((c: any) => c.id));
    for (const ln of calcModel(cost, ctx, { materials: mats }).lines) if (ln.act && src.has(ln.comp) && ln.total < 0) use[ln.act] = (use[ln.act] || 0) + ln.total;
    if (Object.values(use).some(v => v > 0)) derived.push({ id: 'funds', use, cumulative: true, periods: stepPeriods(0, steps) });
  }
  return [...L.map(l => {
    let use: Record<string, number> = {};
    if (l.kind === 'funding') use = { ...funding() };
    else if (l.kind === 'costcentre') use = centreUse(l.cc);
    else for (const e of events) if (e.mat === l.mat && e.act && e.qty > 0) use[e.act] = (use[e.act] || 0) + num(e.qty);
    return { id: l.id, use, cumulative: !!l.cumulative, ...(l.kind === 'funding' ? { strict: true } : {}), periods: (l.periods || []).map(p => ({ from: atMs(p.from), to: atMs(p.to), cap: Number(p.cap) })) };
  }), ...derived];
}
