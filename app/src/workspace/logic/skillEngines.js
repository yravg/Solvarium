// Prebuilt skill engines (SKL-003, SKL-004, SKL-005): airl_optimize and sequence_annealer wrap the trusted engine (engine.js, arcl.js) and
// are imported and configured by skills. No project facts live here: structure and money come from the skill CONFIG (running cost per
// day, soft resource caps with a penalty per unit-day, hire per group of activities, deadline and delay cost). Both are anytime: they call
// hooks.report(best) on every improvement and stop at hooks.deadline (ms epoch) or maxEvals, so a cut run returns the best so far, never a failure.
// Pure logic, no DOM: they run inside the sandbox worker (skillWorkerCore.js) and in node tests.
import * as E from '../../engine/engine.js';
import { hasResourceDemand } from '../../engine/resourceDemand.js';
import { createSolver } from '../../engine/arcl.js';

// ---------------------------------------------------------------- pricing a candidate schedule from config
// cfg: { runningCostPerDay, softCaps: { RES: { cap, perUnitDay } }, hire: [{ label, ids, ratePerDay }], deadlineWd, delayPerDay }
export function priceSchedule(project, res, cfg = {}) {
  const items = [], add = (key, label, amount) => { if (amount) items.push({ key, label, amount: Math.round(amount * 100) / 100 }); };
  add('running', 'Project running costs', (cfg.runningCostPerDay || 0) * res.makespanWd);
  for (const h of cfg.hire || []) {
    const ids = (h.ids || []).filter(id => id in res.S);
    if (!ids.length) continue;
    const s = Math.min(...ids.map(id => res.S[id])), f = Math.max(...ids.map(id => res.F[id]));
    add('hire:' + h.label, h.label, (h.ratePerDay || 0) * Math.max(0, f - s));
  }
  const cal = project.calendars[project.defaultCal];
  for (const [rid, c] of Object.entries(cfg.softCaps || {})) {
    const u = res.usage[rid]; if (!u) continue;
    let ex = 0; for (let t = 0; t <= res.makespan; t++) if (!cal || cal.isWork[t]) ex += Math.max(0, u[t] - c.cap);
    add('excess:' + rid, (c.label || rid) + ' excess penalty', ex * (c.perUnitDay || 0));
  }
  if (cfg.deadlineWd != null) add('delay', 'Delay costs', Math.max(0, res.makespanWd - cfg.deadlineWd) * (cfg.delayPerDay || 0));
  return { items, total: Math.round(items.reduce((s, i) => s + i.amount, 0) * 100) / 100 };
}

// ---------------------------------------------------------------- result = change set + cost breakdown + caveats (SKL-005)
export function buildChangeSet(project, base, best, label) {
  const edits = [];
  for (const a of project.activities) if (best.res.S[a.id] !== base.S[a.id]) edits.push({ id: a.id, field: 'start', before: base.S[a.id], after: best.res.S[a.id] });
  return { kind: 'priority-order', label, order: best.order.slice(), edits, makespanWd: best.res.makespanWd, baseMakespanWd: base.makespanWd };
}

// "Reading the run - caveats": what the run can and cannot be trusted for.
export function caveatsFor(stats, project, why) {
  const out = [];
  const n = project.activities.length;
  if (why === 'optimal') {
    out.push('Zero resource demand: every precedence-feasible order produces the earliest-start CPM schedule (proven optimal in 1 evaluation).');
    out.push('Costs are only those in the skill config; anything not in the config is not priced.');
    return out;
  }
  if (stats.evals < 20 * n) out.push(`Underconverged search: ${stats.evals} candidates for ${n} activities. Treat this as a first pass and run longer before relying on it.`);
  out.push(why === 'budget' ? 'The run stopped on its wall-clock budget; the result is the best found so far, not a proven optimum.' : why === 'evals' ? 'The run stopped at its candidate limit; the result is the best found so far, not a proven optimum.' : 'The search ended without an improvement over the first order tried.');
  if (stats.seedOnly) out.push('No order beat the starting priority rule, so the plan equals that rule.');
  out.push('Costs are only those in the skill config; anything not in the config is not priced.');
  return out;
}

const result = (project, cfg, best, stats, why, label) => {
  const base = E.solveCPM(project);
  return { engine: label, ok: true, changeSet: buildChangeSet(project, base, best, label), breakdown: priceSchedule(project, best.res, cfg), caveats: caveatsFor(stats, project, why), stats, order: best.order.slice() };
};

const stopper = (hooks, cfg, stats) => () => (hooks.deadline != null && Date.now() >= hooks.deadline ? 'budget' : cfg.maxEvals && stats.evals >= cfg.maxEvals ? 'evals' : (hooks.cancelled && hooks.cancelled()) ? 'budget' : null);

// ---------------------------------------------------------------- airl_optimize: the project's own solver (memetic / ARCL) until the budget ends
export function airlOptimize(project, cfg = {}, hooks = {}) {
  if (!project.domain && !hasResourceDemand(project)) {
    const order = E.makeOrder(project, 'LST', cfg.seed ?? 12), res = E.airl(project, order);
    const stats = { evals: 1, improvements: 0, seedOnly: true, zeroDemand: true };
    const out = result(project, cfg, { order, res }, stats, 'optimal', 'airl_optimize');
    if (hooks.report) hooks.report(out);
    return out;
  }
  const solver = createSolver(project, { seed: cfg.seed ?? 12, objective: cfg.objective || 'time' });
  const stats = { evals: 0, improvements: 0, seedOnly: false };
  const stop = stopper(hooks, cfg, stats);
  let bestScore = solver.best.score, why = null;
  const snap = () => ({ order: solver.best.order, res: solver.best.res });
  if (hooks.report) hooks.report(result(project, cfg, snap(), stats, 'budget', 'airl_optimize'));
  while (!(why = stop())) {
    solver.step(); stats.evals = solver.iter;
    if (solver.best.score < bestScore - 1e-9) { bestScore = solver.best.score; stats.improvements++; if (hooks.report) hooks.report(result(project, cfg, snap(), stats, 'budget', 'airl_optimize')); }
  }
  stats.seedOnly = stats.improvements === 0;
  return result(project, cfg, snap(), stats, why, 'airl_optimize');
}

// ---------------------------------------------------------------- sequence_annealer: simulated annealing over topological orders, priced from config
export function sequenceAnnealer(project, cfg = {}, hooks = {}) {
  const rnd = E.mulberry32(cfg.seed ?? 12);
  const ids = project.activities.map(a => a.id), preds = new Map(), succs = new Map(ids.map(id => [id, []]));
  for (const a of project.activities) { preds.set(a.id, a.preds.map(p => p.id).filter(id => succs.has(id))); for (const p of preds.get(a.id)) succs.get(p).push(a.id); }
  const price = (order) => { const res = E.airl(project, order); return res.ok ? { order, res, score: priceSchedule(project, res, cfg).total + res.makespanWd * 1e-6 } : { order, res, score: Infinity }; };
  let cur = price(cfg.startOrder && cfg.startOrder.length === ids.length ? cfg.startOrder.slice() : E.makeOrder(project, 'LST', cfg.seed ?? 12));
  let best = cur;
  if (!hasResourceDemand(project)) {
    const stats = { evals: 1, improvements: 0, seedOnly: true, zeroDemand: true };
    const out = result(project, cfg, best, stats, 'optimal', 'sequence_annealer');
    if (hooks.report) hooks.report(out);
    return out;
  }
  const stats = { evals: 1, improvements: 0, seedOnly: false };
  const stop = stopper(hooks, cfg, stats);
  const T0 = Math.max(1, Math.abs(cur.score) * 0.02), t0 = Date.now(), span = hooks.deadline != null ? Math.max(1, hooks.deadline - t0) : 1;
  if (hooks.report) hooks.report(result(project, cfg, best, stats, 'budget', 'sequence_annealer'));
  let why;
  while (!(why = stop())) {
    const ord = cur.order.slice(), i = Math.floor(rnd() * ord.length), id = ord[i];
    ord.splice(i, 1);
    const pos = new Map(ord.map((x, k) => [x, k]));
    const lo = Math.max(-1, ...preds.get(id).map(p => pos.get(p))) + 1, hi = Math.min(ord.length, ...succs.get(id).map(s => pos.get(s)));
    if (hi < lo) { stats.evals++; continue; }
    ord.splice(lo + Math.floor(rnd() * (hi - lo + 1)), 0, id);
    const cand = price(ord); stats.evals++;
    const frac = cfg.maxEvals ? stats.evals / cfg.maxEvals : (Date.now() - t0) / span, T = T0 * Math.max(0.001, 1 - frac);
    if (cand.score <= cur.score || rnd() < Math.exp((cur.score - cand.score) / T)) cur = cand;
    if (cand.score < best.score - 1e-9) { best = cand; stats.improvements++; if (hooks.report) hooks.report(result(project, cfg, best, stats, 'budget', 'sequence_annealer')); }
  }
  stats.seedOnly = stats.improvements === 0;
  return result(project, cfg, best, stats, why, 'sequence_annealer');
}

// What a skill sees as ctx.engines and what the library page lists.
export const ENGINES = {
  airl_optimize: { id: 'airl_optimize', label: 'AIRL optimiser', what: 'General resource levelling: the best priority order for the project, scored on makespan (or cost).', config: ['seed', 'objective', 'maxEvals'], run: airlOptimize },
  sequence_annealer: { id: 'sequence_annealer', label: 'Sequence annealer', what: 'Simulated annealing over topological orders, scored by the skill config costs (running, hire, soft caps, delay).', config: ['seed', 'maxEvals', 'runningCostPerDay', 'softCaps', 'hire', 'deadlineWd', 'delayPerDay', 'startOrder'], run: sequenceAnnealer },
};
