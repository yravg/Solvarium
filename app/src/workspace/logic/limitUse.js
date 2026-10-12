// F18 funding / material limits (RCS-015): the saved window record -> the engine's opts.limits (analysis/parity/spiderRsc.js).
// A record is { id, kind: 'funding' | 'material', mat?, cumulative, periods: [{ from: 'YYYY-MM-DD', to, cap }] }. The amount an activity draws comes from data
// the project already holds: funding = its cost in the F32 components flagged use-in-scheduling (never a funding component); material = its F59 consumption.
// Pure: no React, no app state beyond what `api` returns (project, cpm, startUTC, ext).
import { calcModel, normalizeModel } from './costModel.js';
import { consumptionEvents, normalizeMaterials } from './materials.js';
import { fundingExpense } from './fundingActs.js';
import { normalizeFunding } from './finance.js';
import { makeCtx, isoToMs, validIso, num, dayToIso } from './ctx.js';
import { parseSpiderDate } from '../../io/spider.js';

export const LIMIT_KINDS = ['funding', 'material'];

// a period boundary is a date, or a date with the time of day ('YYYY-MM-DDTHH:MM', UTC wall clock like every date of the app): a funding milestone at 10:00 opens the money at 10:00
const validAt = (s) => typeof s === 'string' && validIso(s.slice(0, 10)) && (s.length === 10 || /^T([01]\d|2[0-3]):[0-5]\d$/.test(s.slice(10)));
export const atMs = (s) => isoToMs(s) + (s.length > 10 ? (+s.slice(11, 13) * 60 + +s.slice(14, 16)) * 60000 : 0);

/** Boundary check of the saved record: unique non-empty ids, a known kind (material: a material id), periods with real dates (or date-times), from < to and cap >= 0. Invalid rows are dropped. */
export function normalizeLimits(raw) {
  const out = [], seen = new Set();
  for (const l of Array.isArray(raw) ? raw : []) {
    if (!l || typeof l !== 'object') continue;
    const id = typeof l.id === 'string' ? l.id.trim() : '';
    if (!id || seen.has(id) || !LIMIT_KINDS.includes(l.kind)) continue;
    const mat = l.kind === 'material' ? (typeof l.mat === 'string' ? l.mat : '') : '';
    if (l.kind === 'material' && !mat) continue;
    const periods = (Array.isArray(l.periods) ? l.periods : []).map(p => (p ? { from: p.from, to: p.to, cap: typeof p.cap === 'string' && p.cap.trim() === '' ? NaN : Number(p.cap) } : null))
      .filter(p => p && validAt(p.from) && validAt(p.to) && atMs(p.from) < atMs(p.to) && Number.isFinite(p.cap) && p.cap >= 0);
    if (!periods.length) continue;
    seen.add(id);
    out.push({ id, kind: l.kind, ...(mat ? { mat } : {}), cumulative: l.cumulative === true, periods });
  }
  return out;
}

/** What the cost model needs from the open schedule; null without one. */
function setup(api) {
  const project = api.project(), cpm = api.cpm();
  if (!project || !cpm || !cpm.S) return null;
  let startIso; try { startIso = new Date(api.app.startUTC()).toISOString().slice(0, 10); } catch { startIso = '2024-07-15'; }
  const ctx = makeCtx(project, cpm, startIso), ext = (id) => (api.ext ? api.ext(id) : null);
  return { ctx, startIso, ext, cost: normalizeModel(ext('F32'), project), mats: normalizeMaterials(ext('F59')) };
}

/**
 * Adds `at` ('YYYY-MM-DDTHH:MM') to the inflow of an activity whose start in the Spider source (AsapStart, else Start) falls on the inflow date: the day-grid cost calculation
 * knows the day only, the source knows the time of the funding milestone. Others (a tranche, no source, another day) keep the date alone.
 */
export function stampInflows(items, src) {
  const rows = new Map(((src && src.activities) || []).map(a => [String(a.Code), a]));
  return items.map(i => {
    const a = i.act != null && rows.get(String(i.act)), d = a && parseSpiderDate(a.AsapStart || a.Start), at = d && d.toISOString().slice(0, 16);
    return at && at.slice(0, 10) === i.date ? { ...i, at } : i;
  });
}

/** The funding the project receives, dated (F64 tranches and money-in cost lines of any component, see fundingActs.fundingExpense), for fundingSchedule.fundingLimit. [] without a schedule. */
export function fundingInflows(api) {
  const s = setup(api); if (!s) return [];
  const p = api.project(), items = fundingExpense(calcModel(s.cost, s.ctx, { materials: s.mats }), s.cost, normalizeFunding(s.ext('F64')), dayToIso, s.startIso, true).funding;
  return stampInflows(items, p && p.spiderSource);
}

/** The records as the engine reads them: { id, use: { activityCode: amount }, cumulative, periods: [{ from, to, cap }] } with UTC instants. [] when nothing is set or no schedule is on screen. */
export function limitsForEngine(limits, api) {
  const L = normalizeLimits(limits);
  if (!L.length) return [];
  const s = setup(api); if (!s) return [];
  const { ctx, cost, mats } = s;
  let fundUse = null;
  const funding = () => {
    if (fundUse) return fundUse;
    fundUse = {};
    const ok = new Set(cost.components.filter(c => c.sched && !c.funding).map(c => c.id));
    for (const ln of calcModel(cost, ctx, { materials: mats }).lines) if (ln.act && ok.has(ln.comp) && ln.total > 0) fundUse[ln.act] = (fundUse[ln.act] || 0) + ln.total;
    return fundUse;
  };
  const events = consumptionEvents(mats, ctx);
  return L.map(l => {
    let use = {};
    if (l.kind === 'funding') use = { ...funding() };
    else for (const e of events) if (e.mat === l.mat && e.act && e.qty > 0) use[e.act] = (use[e.act] || 0) + num(e.qty);
    return { id: l.id, use, cumulative: l.cumulative, ...(l.kind === 'funding' ? { strict: true } : {}), periods: l.periods.map(p => ({ from: atMs(p.from), to: atMs(p.to), cap: p.cap })) };
  });
}
