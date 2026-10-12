// F18 funding / material limits (RCS-015): the saved window record -> the engine's opts.limits (analysis/parity/spiderRsc.js).
// A record is { id, kind: 'funding' | 'material', mat?, cumulative, periods: [{ from: 'YYYY-MM-DD', to, cap }] }. The amount an activity draws comes from data
// the project already holds: funding = its cost in the F32 components flagged use-in-scheduling (never a funding component); material = its F59 consumption.
// Derived limits (RCS-004, RCS-015, FIN-002, MAT-003; flags { materials, funding } of the F18 record): the F59 stock balance (opening + deliveries - consumption >= 0, per
// material, a set counts through its members) and the F64 funding (cumulative expense <= cumulative tranches, the periodic limit included) as one cumulative limit each; the
// last period never ends (LIMIT_OPEN), so a stock or fund that is not replenished warns in the leveller instead of delaying for ever.
// Pure: no React, no app state beyond what `api` returns (project, cpm, startUTC, ext).
import { calcModel, normalizeModel } from './costModel.js';
import { consumptionEvents, normalizeMaterials } from './materials.js';
import { makeCtx, isoToMs, validIso, num } from './ctx.js';
import { normalizeFunding, fundingSchedule } from './finance.js';
import { LIMIT_OPEN } from '../../analysis/parity/spiderRsc.js';

export const LIMIT_KINDS = ['funding', 'material'];

/** Boundary check of the saved record: unique non-empty ids, a known kind (material: a material id), periods with real dates, from < to and cap >= 0. Invalid rows are dropped. */
export function normalizeLimits(raw) {
  const out = [], seen = new Set();
  for (const l of Array.isArray(raw) ? raw : []) {
    if (!l || typeof l !== 'object') continue;
    const id = typeof l.id === 'string' ? l.id.trim() : '';
    if (!id || seen.has(id) || !LIMIT_KINDS.includes(l.kind)) continue;
    const mat = l.kind === 'material' ? (typeof l.mat === 'string' ? l.mat : '') : '';
    if (l.kind === 'material' && !mat) continue;
    const periods = (Array.isArray(l.periods) ? l.periods : []).map(p => (p ? { from: p.from, to: p.to, cap: typeof p.cap === 'string' && p.cap.trim() === '' ? NaN : Number(p.cap) } : null))
      .filter(p => p && validIso(p.from) && validIso(p.to) && p.from < p.to && Number.isFinite(p.cap) && p.cap >= 0);
    if (!periods.length) continue;
    seen.add(id);
    out.push({ id, kind: l.kind, ...(mat ? { mat } : {}), cumulative: l.cumulative === true, periods });
  }
  return out;
}

/** Supply steps [{ at: ms, add }] on top of an opening level -> cumulative-limit periods: the cap is the level in force, the first period starts and the last never ends. */
const stepPeriods = (opening, steps) => {
  const at = new Map(); for (const s of steps) at.set(s.at, (at.get(s.at) || 0) + s.add);
  const out = []; let cap = opening, from = -LIMIT_OPEN;
  for (const t of [...at.keys()].sort((a, b) => a - b)) { out.push({ from, to: t, cap: Math.max(0, cap) }); cap += at.get(t); from = t; }
  out.push({ from, to: LIMIT_OPEN, cap: Math.max(0, cap) });
  return out;
};

/** The records as the engine reads them: { id, use: { activityCode: amount }, cumulative, periods: [{ from, to, cap }] } with UTC instants. [] when nothing is set or no schedule is on screen. */
export function limitsForEngine(limits, api, { materials = false, funding: fund = false } = {}) {
  const L = normalizeLimits(limits);
  if (!L.length && !materials && !fund) return [];
  const project = api.project(), cpm = api.cpm();
  if (!project || !cpm || !cpm.S) return [];
  let startIso; try { startIso = new Date(api.app.startUTC()).toISOString().slice(0, 10); } catch { startIso = '2024-07-15'; }
  const ctx = makeCtx(project, cpm, startIso), ext = (id) => (api.ext ? api.ext(id) : null);
  const cost = normalizeModel(ext('F32'), project), mats = normalizeMaterials(ext('F59'));
  let fundUse = null;
  const funding = () => {
    if (fundUse) return fundUse;
    fundUse = {};
    const ok = new Set(cost.components.filter(c => c.sched && !c.funding).map(c => c.id));
    for (const ln of calcModel(cost, ctx, { materials: mats }).lines) if (ln.act && ok.has(ln.comp) && ln.total > 0) fundUse[ln.act] = (fundUse[ln.act] || 0) + ln.total;
    return fundUse;
  };
  const events = consumptionEvents(mats, ctx);
  const derived = [];
  if (materials) for (const mat of mats.materials) { // an activity's net quantity: > 0 is drawn at its start, < 0 (supply it makes) is credited at its finish (ASSUMED, spiderRsc.js)
    const use = {};
    for (const e of events) if (e.mat === mat.id && e.act) use[e.act] = (use[e.act] || 0) + num(e.qty);
    if (!Object.values(use).some(v => v > 0)) continue;
    const steps = mats.deliveries.filter(d => d.mat === mat.id && validIso(d.date)).map(d => ({ at: isoToMs(d.date), add: num(d.qty) }));
    derived.push({ id: 'stock:' + mat.code, use, cumulative: true, periods: stepPeriods(num(mat.opening), steps) });
  }
  if (fund) {
    // expense plus the money an activity brings in (a negative cost on a funding component, FIN-002: credited at its finish, ASSUMED); the F64 tranches and the periodic limit are dated supply.
    // With expense and no source at all the cap is 0 and every start warns, never a silent no-op.
    const use = { ...funding() }, t0 = isoToMs(startIso), steps = fundingSchedule(normalizeFunding(ext('F64')), startIso, 3650).map(f => ({ at: t0 + f.day * 86400000, add: f.amount }));
    const src = new Set(cost.components.filter(c => c.funding).map(c => c.id));
    for (const ln of calcModel(cost, ctx, { materials: mats }).lines) if (ln.act && src.has(ln.comp) && ln.total < 0) use[ln.act] = (use[ln.act] || 0) + ln.total;
    if (Object.values(use).some(v => v > 0)) derived.push({ id: 'funds', use, cumulative: true, periods: stepPeriods(0, steps) });
  }
  return [...L.map(l => {
    let use = {};
    if (l.kind === 'funding') use = { ...funding() };
    else for (const e of events) if (e.mat === l.mat && e.act && e.qty > 0) use[e.act] = (use[e.act] || 0) + num(e.qty);
    return { id: l.id, use, cumulative: l.cumulative, periods: l.periods.map(p => ({ from: isoToMs(p.from), to: isoToMs(p.to), cap: p.cap })) };
  }), ...derived];
}
