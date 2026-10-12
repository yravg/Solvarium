// Material-constrained and cost-constrained scheduling (F68: SP-07-15, SP-06-32; F64: SP-08-09). Both are the same loop around the trusted CPM:
//   solve the CPM, find the first moment a constraint is broken (a stock goes negative, cumulative expense passes cumulative funding), delay
//   the activity that causes it with a Start-No-Earlier-Than constraint, solve again, repeat until nothing is broken or nothing can move.
// The result is a PREVIEW (a copy of the project with the SNET constraints and its CPM); the window applies it through api.commit, so the
// constraints are ordinary activity constraints: AIRL, the ordering search and plain airl() replay see nothing special, and with the switch
// off the project is untouched ("results equal today"). What cannot be fixed is REPORTED, never hidden: a stock with no further supply, a
// funding gap that no delay can close. It does not use the Spider RSC engine (a consumable is not a capacity), so the preview runs on the
// day-grid CPM; on the Spider profile the committed plan is then solved by the Spider minute CPM as for any other SNET edit.
// FALLBACK: on the Spider profile the same constraints run INSIDE the leveller (F18 Level materials / Level funding: logic/limitUse.js -> spiderRsc.js opts.limits),
// where the priority list trades activities against each other; this loop stays for the day-grid profile and as the F68 / F64 preview.
import { makeCtx } from './ctx.js';
import { normalizeMaterials, consumptionEvents, balanceSteps } from './materials.js';
import { calcModel } from './costModel.js';

const BAD = ['MSO', 'MFO', 'SO', 'FO'];
export const isMovable = (a) => !!a && a.kind !== 'LOE' && (a.status || 'NotStart') === 'NotStart' && ![a.cstr, a.cstr2].some(c => c && BAD.includes(c.type));

function withSnet(a, day) {
  const slots = ['cstr', 'cstr2'];
  for (const k of slots) if (a[k] && a[k].type === 'SNET') return a[k].day >= day ? a : { ...a, [k]: { ...a[k], day } };
  for (const k of slots) if (!a[k] || !a[k].type) return { ...a, [k]: { type: 'SNET', day } };
  return null; // both constraint slots are taken by other constraints
}

/** violation(ctx, skip) -> null | { key, culprit, minShift, unresolved?, text, ... }. Returns { ok, project, cpm, delays, unresolved, iterations, incomplete }. */
export function delayToFit({ E, project, startIso, violation, maxIter = 600 }) {
  let draft = project; const delays = new Map(), unresolved = [], skip = new Set(); let cpm = null, it = 0, incomplete = false;
  for (; it < maxIter; it++) {
    cpm = E.solveCPM(draft);
    if (!cpm.ok) return { ok: false, error: cpm.error || 'schedule cannot be solved' };
    const ctx = makeCtx(draft, cpm, startIso), v = violation(ctx, skip);
    if (!v) break;
    const a = ctx.byId.get(v.culprit);
    if (v.unresolved || !a || !isMovable(a)) { skip.add(v.key); unresolved.push({ ...v, reason: v.unresolved ? v.reason : 'no activity that can still move' }); continue; }
    const cur = Math.floor(cpm.S[a.id]), target = cur + Math.max(1, Math.ceil(v.minShift || 1));
    const na = withSnet(a, target);
    if (!na) { skip.add(v.key); unresolved.push({ ...v, reason: a.id + ' already carries two other constraints' }); continue; }
    if (!delays.has(a.id)) delays.set(a.id, { act: a.id, from: cur, prev: { cstr: a.cstr || null, cstr2: a.cstr2 || null } });
    delays.get(a.id).to = target;
    draft = { ...draft, activities: draft.activities.map(x => (x.id === a.id ? na : x)) };
  }
  if (it >= maxIter) incomplete = true;
  cpm = E.solveCPM(draft);
  return { ok: true, project: draft, cpm, delays: [...delays.values()], unresolved, iterations: it, incomplete };
}

/** Violation finder for materials: the first negative balance, the activity consuming then, and how long to wait for the next supply. */
export function materialViolation(rawModel) {
  const model = normalizeMaterials(rawModel);
  return (ctx, skip) => {
    const ev = consumptionEvents(model, ctx);
    for (const mat of model.materials) {
      if (skip.has(mat.id)) continue;
      const mine = ev.filter(e => e.mat === mat.id), steps = balanceSteps(mine, mat.opening), neg = steps.find(s => s.bal < -1e-9);
      if (!neg) continue;
      const cons = mine.filter(e => e.qty > 0 && e.t <= neg.t);
      const order = [...new Set(cons.sort((a, b) => (ctx.cpm.S[b.act] || 0) - (ctx.cpm.S[a.act] || 0) || (a.act < b.act ? -1 : 1)).map(e => e.act))];
      const culprit = order.find(id => isMovable(ctx.byId.get(id))) || order[0] || null;
      const next = mine.filter(e => e.qty < 0 && e.t > neg.t).map(e => e.t).sort((a, b) => a - b)[0];
      const base = { key: mat.id, mat: mat.id, day: neg.t, culprit, text: mat.name + ' goes negative' };
      if (next == null) return { ...base, unresolved: true, reason: 'no further supply of ' + mat.name + ' after day ' + neg.t, minShift: 0 };
      return { ...base, minShift: next - neg.t };
    }
    return null;
  };
}

/**
 * Violation finder for funding: only the components flagged use-in-scheduling count (and never a funding component), expense by day
 * against cumulative funding by day (funding = [{ day, amount }]).
 */
export function fundingViolation({ costModel, materials, funding }) {
  const fund = funding.slice().sort((a, b) => a.day - b.day);
  const fundIds = new Set(costModel.components.filter(c => c.funding).map(c => c.id));
  return (ctx, skip) => {
    if (skip.has('fund')) return null;
    const calc = calcModel(costModel, ctx, { materials });
    const by = new Map(); // day -> [{ act, amt }]
    const use = new Set(costModel.components.filter(c => c.sched && !fundIds.has(c.id)).map(c => c.id));
    for (const ln of calc.lines) {
      if (!use.has(ln.comp)) continue;
      for (const [t, v] of ln.daily) { if (!(v > 0)) continue; const a = by.get(t) || []; a.push({ act: ln.act, amt: v }); by.set(t, a); }
    }
    const days = [...by.keys()].sort((a, b) => a - b); let cum = 0;
    for (const t of days) {
      cum += by.get(t).reduce((s, x) => s + x.amt, 0);
      const funded = fund.filter(f => f.day <= t).reduce((s, f) => s + f.amount, 0);
      if (cum > funded + 0.005) {
        const order = [...new Set(by.get(t).filter(x => x.act).sort((a, b) => (ctx.cpm.S[b.act] || 0) - (ctx.cpm.S[a.act] || 0)).map(x => x.act))];
        const culprit = order.find(id => isMovable(ctx.byId.get(id))) || order[0] || null;
        const next = fund.find(f => f.day > t);
        const totalExp = days.reduce((s, d) => s + by.get(d).reduce((q, x) => q + x.amt, 0), 0), totalFund = fund.reduce((s, f) => s + f.amount, 0);
        const base = { key: 'fund', day: t, culprit, shortfall: cum - funded, text: 'cumulative expense passes cumulative funding' };
        if (!next) return { ...base, unresolved: true, reason: 'no funding after day ' + t, gap: Math.max(0, totalExp - totalFund), minShift: 0 };
        if (!culprit) return { ...base, unresolved: true, reason: 'nothing that can move carries cost on day ' + t, gap: cum - funded, minShift: 0 };
        return { ...base, minShift: next.day - t };
      }
    }
    return null;
  };
}

/** Put the constraints back as they were before the delays were applied (only where nobody changed them since). */
export function undoDelays(project, applied) {
  const by = new Map((applied || []).map(d => [d.act, d]));
  return { ...project, activities: project.activities.map(a => {
    const d = by.get(a.id); if (!d) return a;
    let x = { ...a };
    for (const k of ['cstr', 'cstr2']) if (x[k] && x[k].type === 'SNET' && x[k].day === d.to) { if (d.prev && d.prev[k]) x[k] = d.prev[k]; else delete x[k]; }
    return x;
  }) };
}
/** Record of what was applied (kept in ext): enough to switch it off again. */
export const appliedOf = (result) => result.delays.map(d => ({ act: d.act, from: d.from, to: d.to, prev: d.prev }));
