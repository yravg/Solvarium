// HLV book, Lift Register and Pile Log (canvas row 8, board 37, cards XLG-65..68). Pure; weights in tonnes, moments in minutes (fieldTime.js).
//   liftRow       XLG-65 hook load = (dry + rigging) x DAF x (1 + contingency), utilisation = hook / capacity at the radius, flag above 90 %
//   liftRegister  XLG-65 / 67 every lift computed, done time = the actual finish of its Gantt bar, a lift without an MWS CoA keeps its bar out of Ready
//   closePile / pileSteps XLG-66 a refusal needs a sign-off reference before the pile closes; pile steps from a template
//   liftKpis      XLG-68 lifts and dry tonnes in a DPR period, piles driven and hours per pile, plan against actual per operation
import { round } from './fieldTime.js';

export const UTIL_FLAG = 0.9;
const num = (v, k, min = 0) => { if (typeof v !== 'number' || !Number.isFinite(v) || v < min) throw new Error(`hlvLifts: ${k} must be a number >= ${min}`); return v; };

export function liftRow(l) {
  const dry = num(l.dry, 'dry'), rig = num(l.rig, 'rig'), daf = num(l.daf, 'daf', 1), cont = num(l.cont, 'cont'), cap = num(l.cap, 'cap');
  if (cap <= 0) throw new Error('hlvLifts: cap must be above 0');
  const hook = (dry + rig) * daf * (1 + cont), util = hook / cap, flag = util > UTIL_FLAG;
  return { hook: round(hook, 1), util: round(util * 100, 1), flag, signOffNeeded: flag && !l.signOff };
}

/** lifts [{ id, item, dry, rig, daf, cont, hook, radius, cap, coa, status, bar, signOff }], bars { id: { actualFinish } } */
export function liftRegister({ lifts, bars = {} }) {
  const rows = lifts.map(l => {
    const c = liftRow(l), b = bars[l.bar], done = b && b.actualFinish != null ? b.actualFinish : null;
    const hasCoa = !!(l.coa && l.coa !== 'none');
    return { ...l, ...c, done, status: done != null ? (l.status === 'Closed' ? 'Closed' : 'Set') : !hasCoa && l.status === 'Ready' ? 'Planned' : l.status, barReady: hasCoa, gate: hasCoa ? null : { bar: l.bar, reason: 'no MWS CoA' } };
  });
  return { rows, flagged: rows.filter(r => r.flag).map(r => r.id), unsigned: rows.filter(r => r.signOffNeeded).map(r => r.id), noCoa: rows.filter(r => !r.barReady).map(r => r.id) };
}

/** A pile closes only when its refusal (if any) carries a sign-off reference; returns the closed pile or { error } */
export function closePile(p) {
  if (p.refusal && !String(p.signOff || '').trim()) return { error: `pile ${p.pile} refused at ${p.pen} m: a sign-off reference is needed before it closes` };
  return { ...p, closed: true };
}
export const PILE_TEMPLATE = ['Stab', 'Drive', 'Re-strike if refused', 'Grout'];
/** One step row per pile and template step; the re-strike step exists only for a refused pile */
export function pileSteps(piles, template = PILE_TEMPLATE) {
  const out = [];
  for (const p of piles) for (const s of template) { if (s.startsWith('Re-strike') && !p.refusal) continue; out.push({ pile: p.pile, leg: p.leg, step: s }); }
  return out;
}

/** KPIs of a DPR period [from, to): lifts with a done time inside it and their dry tonnes, piles driven to date and hours per pile,
 *  plan against actual hours per operation */
export function liftKpis({ lifts, bars = {}, piles = [], from, to, ops = [] }) {
  const reg = liftRegister({ lifts, bars }).rows, day = reg.filter(r => r.done != null && r.done >= from && r.done < to);
  const driven = piles.filter(p => p.pen > 0), hours = driven.reduce((s, p) => s + (p.hours || 0), 0);
  return {
    lifts: day.length, dryT: round(day.reduce((s, r) => s + r.dry, 0), 1), lifted: reg.filter(r => r.done != null).length, total: reg.length,
    piles: driven.length, pilesTotal: piles.length, hPerPile: driven.length ? round(hours / driven.length, 1) : null,
    ops: ops.map(o => ({ op: o.op, plan: o.plan, actual: o.actual, var: round(o.actual - o.plan, 1) })),
  };
}
