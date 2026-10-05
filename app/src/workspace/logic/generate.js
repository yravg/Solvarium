// Generative strategy search (GEN-015, the ALICE part, bounded): enumerate strategy combinations from the levers of a schedule, evaluate each
// with AIRL levelling, keep the Pareto front (finish vs cost). Deterministic for a seed; respects the exclusion groups (space) through
// optSoft.resolveExclusion and time windows (project.domain.timeWindows) by dropping strategies that miss a due date. Pure, no DOM; loaded
// by the off-page worker through offPageJobs.js, so this module must not import offPage.js (generateAsync.js does the routing).
//
//   enumerateStrategySpace(project, o) -> { dims: [{ kind: 'scale' | 'mode' | 'order', id, label, values }], size, unknown }
//     scale: a resource of levers.scaleResources (or, without levers, every resource some activity uses) takes [cap .. 2 cap] (cfg.scale max caps it)
//     mode:  an activity of cfg.modes (allowed by levers.modeChange) takes [0 = as is, 1..n = mode k]
//     method (FEAT-15): an assignment of ext.OPT.methods with alternatives (assign.alts) takes [0 = as on the schedule, 1..n = alt k]; the alternative
//            replaces that assignment's method and the specificity rule (methods.resolveMethods) decides which activities it reaches, so a WBS
//            alternative never overrides an activity-level choice
//     order: an exclusion group (SIMOPS) takes a permutation index of its members' order (at most 6 members, 720 orders; bigger groups keep the ES order)
//     order of groups (GEN-016, `groups` set): WBS groups / activities run in a permuted order, chained per shared resource (generative.chainGroups);
//            values = [null = as planned, ...permutations]; from 7 groups a seeded sample (as planned, its reverse, random orders), never a factorial
//     o.vary = 'methods' -> only the method dims (FEAT-15: "generate 5 method strategies"); o.vary = 'order' | o.fix = ['durations','resources','methods'] | 'all'  -> order-only mode: no scale / mode dimension, durations and capacities
//            byte-identical to the parent; o.orderGroups = explicit WBS / id tokens (generative.resolveGroup); without them the WBS level-1 groups
//            (or the leaf WBS when there is one level) that share a resource, at most 6 by earliest start; the exclusion groups are enforced, not permuted
//   generateStrategies(project, { levers, objective: 'finish' | 'cost' | 'balanced', budgetMs, seed, maxStrategies, maxCombos, vary, fix, orderGroups })
//     -> { strategies: [{ id, label, levers: { scale, mode, order, sequence? }, finish, cost, peaks, peakSum, project, order, caveats }], baseline, evaluated, skipped, why, space, mode }
//     strategies = the non-dominated set (finish, cost), at most maxStrategies (the most spread along the front), sorted by the objective.
//     cost = engine.computeCosts total + added resource units x rate x finish + mode costs (ext.OPT.cfg); in order-only mode the engine costs alone.
//     In order-only mode most orders cost the same, so the Pareto rule keeps the earliest finish per cost and the rank breaks ties by peakSum (less peak first).
import * as E from '../../engine/engine.js';
import { normalizeLevers, normalizeExclusion, leverAllows, resolveExclusion, exclusionViolations, sequenceLinks, addLinks, writeSoftLogic } from './optSoft.js';
import { resourcePeaks, resolveGroup, chainGroups } from './generative.js';
import { methodsOf, resolveMethods, applyMethods, scopeLabel } from './methods.js';

const RUN = 'gen';
const perms = (n) => { const out = []; const rec = (a, rest) => { if (!rest.length) { out.push(a); return; } rest.forEach((x, i) => rec([...a, x], rest.filter((_, j) => j !== i))); }; rec([], Array.from({ length: n }, (_, i) => i)); return out; };
const MAX_PERM_GROUPS = 6, SAMPLE_ORDERS = 40;
const AUTO_LEVER_RESOURCES = 6; // without levers: the six tightest crews become scale dims (16 crews x 2 values would be 65,536 combinations before modes and order)

const orderOnly = (o) => o.vary === 'order' || o.fix === 'all' || (Array.isArray(o.fix) && o.fix.includes('resources') && o.fix.includes('methods'));
/** a resource that can be scaled as a crew / vessel: P6 material (RT_Mat) and progress-unit rows (a name ending in "progress unit", "unit of progress", "% complete") are not */
export const crewLike = (r) => !/^RT_Mat/i.test(r.type || '') && !/\b(?:progress\s+unit|unit\s+of\s+progress|progress\s+measure|%\s*complete)\b/i.test(r.name || '');

const SEP = ' / ', MIN_GROUPS = 2;
/** the display name of a WBS path: project.wbsNames (P6 imports keep id paths such as '6 / 2') else the last segment of the path */
export const wbsLabel = (project, path) => { const names = project.wbsNames || {}; if (names[path]) return names[path]; const parts = String(path || '').split(SEP); return parts[parts.length - 1] || String(path || ''); };
/** WBS groups by name (GEN-014 default): the first level with 3..6 groups that hold work (a group of milestones only is not reordered), descending per parent
 *  ('6 / 1'..'6 / n' = the platforms under 'G1 Field'); a level with exactly 2 groups is the fallback when no deeper level has 3; more than 6 groups keep the 6
 *  largest by activity count. Labels are WBS names, never ids. [] when no level groups the work. */
export function wbsOrderGroups(project) {
  const acts = project.activities.filter(a => a.wbs);
  if (!acts.length) return [];
  const depth = Math.max(...acts.map(a => a.wbs.split(SEP).length)), work = new Set(acts.filter(a => a.dur > 0).map(a => a.id));
  const pick = (prefixOf) => { // groups of the activities under a prefix function: prefix -> ids
    const by = new Map();
    for (const a of acts) { const k = prefixOf(a.wbs); if (!k) continue; if (!by.has(k)) by.set(k, []); by.get(k).push(a.id); }
    return [...by.entries()].map(([path, ids]) => ({ path, label: wbsLabel(project, path), ids }));
  };
  const cut = (groups) => (groups.length > MAX_PERM_GROUPS ? groups.slice().sort((a, b) => b.ids.length - a.ids.length || (a.path < b.path ? -1 : 1)).slice(0, MAX_PERM_GROUPS) : groups);
  const level = (n, parent) => pick(w => { const parts = w.split(SEP); return parts.length >= n && (parent == null || parts.slice(0, n - 1).join(SEP) === parent) ? parts.slice(0, n).join(SEP) : null; });
  let parents = [null], pair = null;
  for (let n = 1; n <= depth; n++) {
    const next = [];
    for (const parent of parents) {
      const all = level(n, parent), g = all.filter(x => x.ids.some(id => work.has(id)));
      if (g.length >= 3) return cut(g);
      if (g.length === MIN_GROUPS && !pair) pair = g;
      next.push(...all.map(x => x.path));
    }
    parents = next;
  }
  return pair || [];
}
/** flat schedules (PSPLIB, Spider without WBS): the independent branches (no path between them) of the network, up to 6 by earliest start; [] when the net is one chain or one blob */
export function branchGroups(project) {
  const acts = project.activities.filter(a => a.id !== 'START' && a.id !== 'END' && a.dur > 0), ids = new Set(acts.map(a => a.id));
  const und = new Map(acts.map(a => [a.id, new Set()]));
  for (const a of acts) for (const l of a.preds || []) if (ids.has(l.id)) { und.get(a.id).add(l.id); und.get(l.id).add(a.id); }
  const comp = new Map(); let k = 0;
  for (const a of acts) { if (comp.has(a.id)) continue; const st = [a.id]; comp.set(a.id, k); while (st.length) for (const n of und.get(st.pop())) if (!comp.has(n)) { comp.set(n, k); st.push(n); } k++; }
  if (k < MIN_GROUPS) return [];
  const c = E.solveCPM(project), groups = Array.from({ length: k }, (_, i) => ({ ids: acts.filter(a => comp.get(a.id) === i).map(a => a.id) }));
  const es = (g) => Math.min(...g.ids.map(id => (c.ES ? c.ES[id] || 0 : 0)));
  return groups.sort((a, b) => es(a) - es(b)).slice(0, MAX_PERM_GROUPS).map((g, i) => ({ label: 'Branch ' + (i + 1) + ' (' + g.ids[0] + (g.ids.length > 1 ? ' +' + (g.ids.length - 1) : '') + ')', ids: g.ids }));
}
/** the default order groups: WBS groups by name (level with 2..6 siblings), else the independent branches of a flat network; [] when nothing groups the work */
function defaultOrderGroups(project) {
  const w = wbsOrderGroups(project);
  if (w.length >= MIN_GROUPS) return w.map(g => ({ label: g.label, ids: g.ids }));
  return branchGroups(project);
}
/** [null, ...orders]: every permutation up to 6 groups, else a seeded sample holding the as-planned order and its reverse */
function orderValues(n, seed) {
  if (n <= MAX_PERM_GROUPS) return [null, ...perms(n)];
  const rnd = E.mulberry32(seed ?? 12), base = Array.from({ length: n }, (_, i) => i), seen = new Set(), out = [null];
  const push = (p) => { const k = p.join(); if (!seen.has(k)) { seen.add(k); out.push(p); } };
  push(base); push(base.slice().reverse());
  for (let t = 0; out.length < SAMPLE_ORDERS + 1 && t < SAMPLE_ORDERS * 20; t++) { const p = base.slice(); for (let i = p.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } push(p); }
  return out;
}

export function enumerateStrategySpace(project, o = {}) {
  const opt = (project.ext || {}).OPT || {}, cfg = o.cfg || opt.cfg || {}, levers = o.levers ? normalizeLevers(o.levers, project) : opt.levers ? normalizeLevers(opt.levers, project) : null;
  const used = new Set(project.activities.flatMap(a => Object.keys(a.req || {}).filter(k => a.req[k] > 0)));
  const dims = [], only = orderOnly(o), unknown = [];
  if (!only) {
    // Without any lever on a long resource list, vary the crews that bind most (demand-days over capacity), never none: a Spider road with
    // 16 crews used to answer "nothing to vary", which blamed the file for a cap of ours. Up to AUTO_LEVER_RESOURCES resources, the rest stay as planned.
    const crews = o.vary === 'methods' ? [] : (project.resources || []).filter(r => used.has(r.id) && leverAllows(levers, 'scaleResources', r.id) && crewLike(r)); // FEAT-15 methods-only: no crew dims
    const pressure = (r) => project.activities.reduce((s, a) => s + ((a.req || {})[r.id] || 0) * (a.dur || 0), 0) / Math.max(1, r.cap || 1);
    const auto = levers === null && crews.length > AUTO_LEVER_RESOURCES ? new Set(crews.slice().sort((a, b) => pressure(b) - pressure(a)).slice(0, AUTO_LEVER_RESOURCES).map(r => r.id)) : null;
    for (const r of crews) {
      if (auto && !(cfg.scale && cfg.scale[r.id]) && !auto.has(r.id)) continue;
      const max = cfg.scale && cfg.scale[r.id] && cfg.scale[r.id].max != null ? r.cap + (cfg.scale[r.id].max | 0) : 2 * r.cap;
      const values = []; for (let c = r.cap; c <= max; c++) values.push(c);
      if (values.length > 1) dims.push({ kind: 'scale', id: r.id, label: r.name, values, perUnitDay: cfg.scale && cfg.scale[r.id] ? cfg.scale[r.id].perUnitDay || r.rate || 0 : r.rate || 0 });
    }
    const lib = methodsOf(project); // FEAT-15: one dim per method scope that names alternatives
    for (const a of lib.assign) if (a.alts && a.alts.length) { const alts = a.alts.map(id => lib.library.find(m => m.id === id)).filter(Boolean); if (alts.length) dims.push({ kind: 'method', id: a.id, label: scopeLabel(project, a.scope), assign: a, alts, values: Array.from({ length: alts.length + 1 }, (_, i) => i) }); }
    if (o.vary !== 'methods') for (const [id, modes] of Object.entries(cfg.modes || {})) if (project.activities.some(a => a.id === id) && leverAllows(levers, 'modeChange', id) && modes.length) dims.push({ kind: 'mode', id, label: id, values: Array.from({ length: modes.length + 1 }, (_, i) => i) });
  }
  const groups = normalizeExclusion(o.exclusion || opt.exclusion, project);
  // GEN-016 group order: explicit orderGroups, or (order-only mode) the WBS default; the exclusion groups are then enforced, not permuted
  let og = null;
  if (o.orderGroups && o.orderGroups.length) { og = []; for (const tok of o.orderGroups) { const g = resolveGroup(project, tok); if (g) og.push({ label: g.label, ids: g.ids }); else unknown.push(String(tok)); } }
  else if (only) og = defaultOrderGroups(project);
  if (og && og.length >= 2) { const values = orderValues(og.length, o.seed); dims.push({ kind: 'order', id: 'groups', label: 'Order of ' + og.map(g => g.label).join(', '), groups: og, values, orders: values.length - 1, sampled: og.length > MAX_PERM_GROUPS }); }
  else if (only || !og) groups.forEach((g, i) => { if (g.ids.length >= 2 && g.ids.length <= 6) dims.push({ kind: 'order', id: 'x' + i, label: g.name || 'exclusion ' + (i + 1), ids: g.ids, values: Array.from({ length: perms(g.ids.length).length }, (_, k) => k) }); });
  return { dims, size: dims.reduce((s, d) => s * d.values.length, 1), groups, cfg, levers, mode: only ? 'order' : 'levers', unknown };
}

const applyStrategy = (project, dims, point, cfg) => {
  const scale = {}, mode = {}, order = {};
  const method = {};
  dims.forEach((d, i) => { if (d.kind === 'scale') scale[d.id] = d.values[point[i]]; else if (d.kind === 'mode') mode[d.id] = d.values[point[i]]; else if (d.kind === 'method') method[d.id] = d.values[point[i]]; else order[d.id] = d.values[point[i]]; });
  let p = { ...project, resources: project.resources.map(r => (scale[r.id] != null && scale[r.id] !== r.cap ? { ...r, cap: scale[r.id] } : r)),
    activities: project.activities.map(a => { const k = mode[a.id]; if (!k) return a; const m = cfg.modes[a.id][k - 1]; return { ...a, dur: m.dur != null ? m.dur : a.dur, req: m.req || a.req }; }) };
  let methodCost = 0; const methodPick = {};
  if (Object.values(method).some(Boolean)) { // FEAT-15: swap the method of each switched scope, then let the most specific scope win
    const lib = methodsOf(project), dm = new Map(dims.filter(d => d.kind === 'method').map(d => [d.id, d]));
    const assign = lib.assign.map(a => (method[a.id] ? { ...a, method: dm.get(a.id).alts[method[a.id] - 1].id } : a));
    const { byAct } = resolveMethods(p, assign, { library: lib.library });
    const pick = Object.fromEntries(Object.entries(byAct).filter(([, x]) => method[x.assign.id]));
    const r = applyMethods(p, pick); p = r.project; methodCost = r.cost;
    for (const [id, k] of Object.entries(method)) if (k) methodPick[id] = dm.get(id).alts[k - 1].name;
  }
  p = writeSoftLogic(p, [], RUN);
  const links = []; let sequence = null;
  for (const d of dims) {
    if (d.kind !== 'order' || order[d.id] == null) continue;
    if (d.groups) { // a permutation of groups -> chained per shared resource; the readable sequence replaces the index
      const seq = order[d.id].map(i => d.groups[i]); sequence = seq.map(g => g.label); order[d.id] = sequence;
      const c = chainGroups(p, seq, RUN); links.push(...c.links); p = c.project;
    } else { const seq = perms(d.ids.length)[order[d.id]].map(i => d.ids[i]); const add = sequenceLinks(p, seq, RUN); links.push(...add); p = addLinks(p, add); }
  }
  return { project: p, levers: { scale, mode, order, ...(Object.keys(methodPick).length ? { method: methodPick } : {}), ...(sequence ? { sequence } : {}) }, links, methodCost };
};

const costOf = (project, base, res, levers, dims, cfg, extra = 0) => {
  let c = extra; try { c = E.computeCosts(project, res).total; } catch { c = 0; }
  for (const d of dims) if (d.kind === 'scale') { const r0 = base.resources.find(r => r.id === d.id), add = (levers.scale[d.id] || r0.cap) - r0.cap; if (add > 0) c += add * d.perUnitDay * res.makespanWd; }
  for (const [id, k] of Object.entries(levers.mode)) if (k) c += (cfg.modes[id][k - 1].cost || 0);
  return Math.round(c * 100) / 100;
};

/** the non-dominated subset of [{ finish, cost }] (ties keep the first; peakSum breaks a full tie) */
export function paretoFront(list) {
  const sorted = list.slice().sort((a, b) => a.finish - b.finish || a.cost - b.cost || (a.peakSum || 0) - (b.peakSum || 0) || (a.id < b.id ? -1 : 1));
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
  const space = enumerateStrategySpace(project, { ...o, seed }), { dims, groups, cfg } = space, only = space.mode === 'order';
  const tw = (project.domain && project.domain.timeWindows) || null;
  const skipped = { windows: 0, infeasible: 0, exclusion: 0 };
  const evalPoint = (point, id, label) => {
    const st = applyStrategy(project, dims, point, cfg);
    let p = st.project;
    if (groups.length) { const ex = resolveExclusion(p, groups, (q) => E.airl(q, E.makeOrder(q, 'LST')), RUN, st.links); p = ex.project; if (ex.violations.length) { skipped.exclusion++; return null; } }
    const order = E.makeOrder(p, 'LST'), res = E.airl(p, order);
    if (!res.ok) { skipped.infeasible++; return null; }
    if (groups.length && exclusionViolations(groups, res).length) { skipped.exclusion++; return null; }
    if (tw) for (const [aid, w] of Object.entries(tw)) if (res.F[aid] != null && ((w.due != null && res.F[aid] > w.due) || (w.release != null && res.S[aid] < w.release))) { skipped.windows++; return null; }
    const caveats = [];
    for (const [rid, cap] of Object.entries(st.levers.scale)) { const r0 = project.resources.find(r => r.id === rid); if (cap > r0.cap) caveats.push(`${r0.name}: ${r0.cap} -> ${cap} units (cost ${dims.find(d => d.id === rid).perUnitDay} per unit-day).`); }
    for (const [aid, k] of Object.entries(st.levers.mode)) if (k) caveats.push(`${aid}: mode ${cfg.modes[aid][k - 1].name || k}.`);
    for (const [sid, name] of Object.entries(st.levers.method || {})) caveats.push(`${dims.find(d => d.id === sid).label}: method ${name}.`);
    for (const d of dims) if (d.kind === 'order' && st.levers.order[d.id] != null) caveats.push(d.groups ? `${st.levers.sequence.join(' > ')} (${st.links.length} soft FS link${st.links.length === 1 ? '' : 's'}, run ${RUN}).` : `${d.label}: ${perms(d.ids.length)[st.levers.order[d.id]].map(i => d.ids[i]).join(' > ')}.`);
    const peaks = resourcePeaks(p, res).filter(x => x.peak > 0);
    return { id, label: st.levers.sequence ? 'Order: ' + st.levers.sequence.join(' > ') : label, levers: st.levers, finish: res.makespanWd, cost: costOf(p, project, res, st.levers, dims, cfg, st.methodCost || 0), peaks, peakSum: peaks.reduce((s, x) => s + x.peak, 0), project: p, order, caveats };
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
  const front = only ? orderFront(results) : paretoFront(results);
  const obj = only ? (a, b) => a.finish - b.finish || a.peakSum - b.peakSum || a.cost - b.cost || (a.id === 'baseline' ? -1 : b.id === 'baseline' ? 1 : a.id < b.id ? -1 : 1)
    : o.objective === 'cost' ? (a, b) => a.cost - b.cost || a.finish - b.finish : o.objective === 'balanced' ? (a, b) => (a.finish / (base ? base.finish || 1 : 1) + a.cost / (base ? base.cost || 1 : 1)) - (b.finish / (base ? base.finish || 1 : 1) + b.cost / (base ? base.cost || 1 : 1)) : (a, b) => a.finish - b.finish || a.cost - b.cost;
  const picked = (only ? results.slice().sort(obj).slice(0, maxN) : thin(front, maxN).sort(obj)).map((s, i) => ({ ...s, rank: i + 1 }));
  return { strategies: picked, front: front.length, baseline: base ? { finish: base.finish, cost: base.cost } : null, evaluated: results.length, tried: seen.size, skipped, why, ms: Date.now() - t0, mode: space.mode, unknown: space.unknown,
    space: { size: space.size, dims: dims.map(d => ({ kind: d.kind, id: d.id, label: d.label, n: d.values.length, ...(d.groups ? { groups: d.groups.map(g => g.label), sampled: !!d.sampled } : {}) })) }, seed };
}
/** order-only front: the distinct (finish, peakSum, cost) points; every order is still listed (ties are different sequences the planner may want), the count says how many points differ */
function orderFront(results) {
  const seenKey = new Set();
  return results.filter(s => { const key = s.finish + '|' + s.peakSum + '|' + s.cost; if (seenKey.has(key)) return false; seenKey.add(key); return true; });
}

/** the chat table of a front: #, label, finish, change vs baseline, cost, levers */
export function strategyTable(g, unit = 'd') {
  const sign = (d) => (d > 0 ? '+' : '') + d, lev = (s) => [...Object.entries(s.levers.scale).filter(([id, c]) => c !== (g.base0 || {})[id]).map(([id, c]) => `${id} x${c}`), ...Object.entries(s.levers.mode).filter(([, k]) => k).map(([id, k]) => `${id} mode ${k}`), ...Object.entries(s.levers.method || {}).map(([id, name]) => `${(((g.space || {}).dims || []).find(d => d.id === id) || {}).label || id}: ${name}`), ...Object.entries(s.levers.order).map(([id, k]) => (Array.isArray(k) ? k.join(' > ') : `${id} order ${k}`))].join(', ') || 'as planned';
  return ['| # | Strategy | Finish | Change (days) | Cost | Levers |', '|---|---|---|---|---|---|', ...g.strategies.map(s => `| ${s.rank} | ${s.label} | ${s.finish} ${unit} | ${g.baseline ? sign(s.finish - g.baseline.finish) : ''} | ${Math.round(s.cost)} | ${lev(s)} |`)].join('\n');
}
/** GEN-016 the chat table of an order-only front: #, order, finish, change vs as planned, peak use per resource, cost (empty when none is loaded) */
export function orderTable(g, unit = 'd') {
  const sign = (d) => (d > 0 ? '+' : '') + d, peak = (s) => (s.peaks || []).map(x => `${x.res} ${x.peak}/${x.cap}`).join(', ');
  return ['| # | Order | Finish | Change vs as planned | Peak use | Cost |', '|---|---|---|---|---|---|', ...g.strategies.map(s => `| ${s.rank} | ${s.label} | ${s.finish} ${unit} | ${g.baseline ? sign(s.finish - g.baseline.finish) : ''} | ${peak(s)} | ${s.cost ? Math.round(s.cost) : ''} |`)].join('\n');
}
