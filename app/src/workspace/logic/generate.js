// Generative strategy search (GEN-015, the ALICE part, bounded): enumerate strategy combinations from the levers of a schedule, evaluate each
// with AIRL levelling, keep the Pareto front (finish vs cost). Deterministic for a seed; respects the exclusion groups (space) through
// optSoft.resolveExclusion and time windows (project.domain.timeWindows) by dropping strategies that miss a due date. Pure, no DOM; loaded
// by the off-page worker through offPageJobs.js, so this module must not import offPage.js (generateAsync.js does the routing).
//
//   enumerateStrategySpace(project, o) -> { dims: [{ kind: 'scale' | 'mode' | 'order', id, label, values }], size }
//     scale: a resource of levers.scaleResources (or, without levers, every resource some activity uses) takes [cap .. 2 cap] (cfg.scale max caps it)
//     mode:  an activity of cfg.modes (allowed by levers.modeChange) takes [0 = as is, 1..n = mode k]
//     order: an exclusion group (SIMOPS) takes a permutation index of its members' order (at most 6 members, 720 orders; bigger groups keep the ES order)
//   generateStrategies(project, { levers, objective: 'finish' | 'cost' | 'balanced', budgetMs, seed, maxStrategies, maxCombos })
//     -> { strategies: [{ id, label, levers: { scale, mode, order }, finish, cost, peaks, project, order, caveats }], baseline, evaluated, skipped, why, space }
//     strategies = the non-dominated set (finish, cost), at most maxStrategies (the most spread along the front), sorted by the objective.
//     cost = engine.computeCosts total + added resource units x rate x finish + mode costs (ext.OPT.cfg).
import * as E from '../../engine/engine.js';
import { normalizeLevers, normalizeExclusion, leverAllows, resolveExclusion, exclusionViolations, sequenceLinks, addLinks, writeSoftLogic } from './optSoft.js';
import { resourcePeaks } from '../../agent/generative.js';

const RUN = 'gen';
const perms = (n) => { const out = []; const rec = (a, rest) => { if (!rest.length) { out.push(a); return; } rest.forEach((x, i) => rec([...a, x], rest.filter((_, j) => j !== i))); }; rec([], Array.from({ length: n }, (_, i) => i)); return out; };

export function enumerateStrategySpace(project, o = {}) {
  const opt = (project.ext || {}).OPT || {}, cfg = o.cfg || opt.cfg || {}, levers = o.levers ? normalizeLevers(o.levers, project) : opt.levers ? normalizeLevers(opt.levers, project) : null;
  const used = new Set(project.activities.flatMap(a => Object.keys(a.req || {}).filter(k => a.req[k] > 0)));
  const dims = [];
  for (const r of project.resources || []) {
    if (!used.has(r.id) || !leverAllows(levers, 'scaleResources', r.id)) continue;
    if (levers === null && !(cfg.scale && cfg.scale[r.id]) && (project.resources || []).length > 8) continue; // without any lever: keep the space small on big resource lists
    const max = cfg.scale && cfg.scale[r.id] && cfg.scale[r.id].max != null ? r.cap + (cfg.scale[r.id].max | 0) : 2 * r.cap;
    const values = []; for (let c = r.cap; c <= max; c++) values.push(c);
    if (values.length > 1) dims.push({ kind: 'scale', id: r.id, label: r.name, values, perUnitDay: cfg.scale && cfg.scale[r.id] ? cfg.scale[r.id].perUnitDay || r.rate || 0 : r.rate || 0 });
  }
  for (const [id, modes] of Object.entries(cfg.modes || {})) if (project.activities.some(a => a.id === id) && leverAllows(levers, 'modeChange', id) && modes.length) dims.push({ kind: 'mode', id, label: id, values: Array.from({ length: modes.length + 1 }, (_, i) => i) });
  const groups = normalizeExclusion(o.exclusion || opt.exclusion, project);
  groups.forEach((g, i) => { if (g.ids.length >= 2 && g.ids.length <= 6) dims.push({ kind: 'order', id: 'x' + i, label: g.name || 'exclusion ' + (i + 1), ids: g.ids, values: Array.from({ length: perms(g.ids.length).length }, (_, k) => k) }); });
  return { dims, size: dims.reduce((s, d) => s * d.values.length, 1), groups, cfg, levers };
}

const applyStrategy = (project, dims, point, cfg) => {
  const scale = {}, mode = {}, order = {};
  dims.forEach((d, i) => { if (d.kind === 'scale') scale[d.id] = d.values[point[i]]; else if (d.kind === 'mode') mode[d.id] = d.values[point[i]]; else order[d.id] = d.values[point[i]]; });
  let p = { ...project, resources: project.resources.map(r => (scale[r.id] != null && scale[r.id] !== r.cap ? { ...r, cap: scale[r.id] } : r)),
    activities: project.activities.map(a => { const k = mode[a.id]; if (!k) return a; const m = cfg.modes[a.id][k - 1]; return { ...a, dur: m.dur != null ? m.dur : a.dur, req: m.req || a.req }; }) };
  p = writeSoftLogic(p, [], RUN);
  const links = [];
  for (const d of dims) if (d.kind === 'order' && order[d.id] != null) { const seq = perms(d.ids.length)[order[d.id]].map(i => d.ids[i]); const add = sequenceLinks(p, seq, RUN); links.push(...add); p = addLinks(p, add); }
  return { project: p, levers: { scale, mode, order }, links };
};

const costOf = (project, base, res, levers, dims, cfg) => {
  let c = 0; try { c = E.computeCosts(project, res).total; } catch { c = 0; }
  for (const d of dims) if (d.kind === 'scale') { const r0 = base.resources.find(r => r.id === d.id), add = (levers.scale[d.id] || r0.cap) - r0.cap; if (add > 0) c += add * d.perUnitDay * res.makespanWd; }
  for (const [id, k] of Object.entries(levers.mode)) if (k) c += (cfg.modes[id][k - 1].cost || 0);
  return Math.round(c * 100) / 100;
};

/** the non-dominated subset of [{ finish, cost }] (ties keep the first) */
export function paretoFront(list) {
  const sorted = list.slice().sort((a, b) => a.finish - b.finish || a.cost - b.cost || (a.id < b.id ? -1 : 1));
  const out = []; let bestCost = Infinity;
  for (const s of sorted) { if (s.cost < bestCost) { out.push(s); bestCost = s.cost; } }
  return out;
}
const thin = (front, k) => { // keep the ends and the most spread points along the front
  if (front.length <= k) return front;
  const keep = new Set([0, front.length - 1]);
  while (keep.size < k) { let best = -1, gap = -1; const ks = [...keep].sort((a, b) => a - b); for (let i = 0; i + 1 < ks.length; i++) { const mid = Math.floor((ks[i] + ks[i + 1]) / 2); if (mid !== ks[i] && ks[i + 1] - ks[i] > gap) { gap = ks[i + 1] - ks[i]; best = mid; } } if (best < 0) break; keep.add(best); }
  return [...keep].sort((a, b) => a - b).map(i => front[i]);
};

export function generateStrategies(project, o = {}) {
  const t0 = Date.now(), deadline = o.budgetMs != null ? t0 + o.budgetMs : Infinity, seed = o.seed ?? 12, rnd = E.mulberry32(seed), maxN = Math.max(1, o.maxStrategies || 5);
  const space = enumerateStrategySpace(project, o), { dims, groups, cfg } = space;
  const solve = (p) => E.airl(p, E.makeOrder(p, 'LST'));
  const tw = (project.domain && project.domain.timeWindows) || null;
  const skipped = { windows: 0, infeasible: 0, exclusion: 0 };
  const evalPoint = (point, id, label) => {
    const st = applyStrategy(project, dims, point, cfg);
    let p = st.project;
    if (groups.length) { const ex = resolveExclusion(p, groups, (q) => E.airl(q, E.makeOrder(q, 'LST')), RUN); p = ex.project; if (ex.violations.length) { skipped.exclusion++; return null; } }
    const order = E.makeOrder(p, 'LST'), res = E.airl(p, order);
    if (!res.ok) { skipped.infeasible++; return null; }
    if (groups.length && exclusionViolations(groups, res).length) { skipped.exclusion++; return null; }
    if (tw) for (const [aid, w] of Object.entries(tw)) if (res.F[aid] != null && ((w.due != null && res.F[aid] > w.due) || (w.release != null && res.S[aid] < w.release))) { skipped.windows++; return null; }
    const caveats = [];
    for (const [rid, cap] of Object.entries(st.levers.scale)) { const r0 = project.resources.find(r => r.id === rid); if (cap > r0.cap) caveats.push(`${r0.name}: ${r0.cap} -> ${cap} units (cost ${dims.find(d => d.id === rid).perUnitDay} per unit-day).`); }
    for (const [aid, k] of Object.entries(st.levers.mode)) if (k) caveats.push(`${aid}: mode ${cfg.modes[aid][k - 1].name || k}.`);
    for (const d of dims) if (d.kind === 'order' && st.levers.order[d.id] != null) caveats.push(`${d.label}: ${perms(d.ids.length)[st.levers.order[d.id]].map(i => d.ids[i]).join(' > ')}.`);
    return { id, label, levers: st.levers, finish: res.makespanWd, cost: costOf(p, project, res, st.levers, dims, cfg), peaks: resourcePeaks(p, res).filter(x => x.peak > 0), project: p, order, caveats };
  };
  const results = [], seen = new Set();
  const base = evalPoint(dims.map(() => 0), 'baseline', 'As planned');
  if (base) { results.push(base); seen.add(dims.map(() => 0).join()); }
  // enumeration: full when the space is small, else a seeded sample without repeats (deterministic for the seed)
  const cap = Math.min(space.size, o.maxCombos || 400);
  let why = 'done', k = 1;
  const nextPoint = () => {
    if (space.size <= cap) { let x = k++; const pt = dims.map(d => { const v = x % d.values.length; x = Math.floor(x / d.values.length); return v; }); return k - 1 < space.size ? pt : null; }
    for (let tries = 0; tries < 20; tries++) { const pt = dims.map(d => Math.floor(rnd() * d.values.length)); if (!seen.has(pt.join())) return pt; }
    return null;
  };
  while (seen.size < cap) {
    if (Date.now() >= deadline) { why = 'budget'; break; }
    const pt = nextPoint(); if (!pt) break;
    seen.add(pt.join());
    const r = evalPoint(pt, 's' + seen.size, 'Strategy ' + seen.size);
    if (r) results.push(r);
  }
  const front = paretoFront(results);
  const obj = o.objective === 'cost' ? (a, b) => a.cost - b.cost || a.finish - b.finish : o.objective === 'balanced' ? (a, b) => (a.finish / (base ? base.finish || 1 : 1) + a.cost / (base ? base.cost || 1 : 1)) - (b.finish / (base ? base.finish || 1 : 1) + b.cost / (base ? base.cost || 1 : 1)) : (a, b) => a.finish - b.finish || a.cost - b.cost;
  const picked = thin(front, maxN).sort(obj).map((s, i) => ({ ...s, rank: i + 1 }));
  return { strategies: picked, front: front.length, baseline: base ? { finish: base.finish, cost: base.cost } : null, evaluated: results.length, tried: seen.size, skipped, why, ms: Date.now() - t0, space: { size: space.size, dims: dims.map(d => ({ kind: d.kind, id: d.id, label: d.label, n: d.values.length })) }, seed };
}

/** the chat table of a front: #, label, finish, change vs baseline, cost, levers */
export function strategyTable(g, unit = 'd') {
  const sign = (d) => (d > 0 ? '+' : '') + d, lev = (s) => [...Object.entries(s.levers.scale).filter(([id, c]) => c !== (g.base0 || {})[id]).map(([id, c]) => `${id} x${c}`), ...Object.entries(s.levers.mode).filter(([, k]) => k).map(([id, k]) => `${id} mode ${k}`), ...Object.entries(s.levers.order).map(([id, k]) => `${id} order ${k}`)].join(', ') || 'as planned';
  return ['| # | Strategy | Finish | Change (days) | Cost | Levers |', '|---|---|---|---|---|---|', ...g.strategies.map(s => `| ${s.rank} | ${s.label} | ${s.finish} ${unit} | ${g.baseline ? sign(s.finish - g.baseline.finish) : ''} | ${Math.round(s.cost)} | ${lev(s)} |`)].join('\n');
}
