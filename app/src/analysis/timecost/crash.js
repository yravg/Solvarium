// Time–cost crashing engine (F20), ported from the reference prototype crash_curve.py onto the
// engine's day-grid CPM (engine.solveCPM, read-only). Rules (digest section 8):
// - Indirect saved = indirect_rate_week / 7 × calendar days the indirect_end_milestone moves.
//   Without the milestone or the rate: the curve still runs to the project finish, but no least-cost point.
// - Candidates = the driving (longest) path to that milestone, re-traced after every step: only
//   activities whose duration is on the path (driven in by logic at the start, out at the finish).
// - Each step is a Phillips–Dessouky minimum cut over the zero-float event network, so parallel
//   paths are cut together (a single activity, a pair, or a wider cut) and a crashed day may be
//   given back when that is cheaper.
// - Mandatory, "on" and "on or before" constraints on the driving path stop the curve; the caller
//   may re-run with soften:true as a what-if (logged).
// - STEP (all-or-nothing) options make the result "best found"; only remaining work is crashed.
// - A candidate needs a cost from some source (setup slope or crash option, see optionsFor); an activity with no crew is not
//   dropped for that, a spread day rate may price it.
// - A project with no or partial cost on the driving path is labelled "no cost" / "partial" and never priced as 0.
// - PRD US-CC01: the run REFUSES (state.block 'setup') when the indirect rate or the indirect end milestone is blank, and
//   STOPS at step 0 (state.block 'p6') when the longest path SchedMate traces differs from the file's P6 driving_path_flag set.
// - The first step whose finish meets the deadline (finish-no-later-than on the end milestone, else the contract date)
//   is tagged row.deadlineMet and reported by deadlineStep(log); it is separate from the least-cost point.
import { solveCPM, advanceWork, wdBetween } from '../../engine/engine.js';
import { wasmMinCut } from '../../engine/analysisWasmBridge.ts';

export const HARD = ['SO', 'FO', 'MSO', 'MFO', 'SNLT', 'FNLT'];
/** Cuts ({id: wd}) after the first n steps of a crash log (a manual row cuts r.cut days on its activity; an auto step may give a day back). */
export function cutsAtStep(log, n = log.length - 1) {
  const cuts = {};
  for (const r of log.slice(1, n + 1)) {
    for (const id of r.acts) cuts[id] = (cuts[id] || 0) + r.cut;
    for (const id of r.lengthen || []) cuts[id] = (cuts[id] || 0) - r.cut;
  }
  for (const id of Object.keys(cuts)) if (!(cuts[id] > 0)) delete cuts[id];
  return cuts;
}
const PINNED = ['SO', 'FO', 'MSO', 'MFO', 'ALAP']; // these activities are never crashable
const INF = Infinity;
const cstrs = (a) => [a.cstr, a.cstr2].filter(c => c && c.type);
const remOf = (a) => (a.status === 'Active' ? (a.remain ?? a.dur) : a.dur);
const done = (a) => a.status === 'Complete';

// Project with `cuts` ({id: working days}) taken off remaining durations; `soft` = ids whose hard constraints are dropped.
export function applyCuts(project, cuts, soft) {
  return {
    ...project,
    activities: project.activities.map(a => {
      const c = cuts[a.id] || 0, s = soft && soft.has(a.id);
      if (!c && !s) return a;
      const b = { ...a };
      if (c) { if (a.status === 'Active') b.remain = remOf(a) - c; else b.dur = a.dur - c; }
      if (s) { if (b.cstr && HARD.includes(b.cstr.type)) b.cstr = null; if (b.cstr2 && HARD.includes(b.cstr2.type)) b.cstr2 = null; }
      return b;
    }),
  };
}

// Driving event network to `endId`: events (id,'S'|'F') reachable backwards from (end,'F') through tight links.
export function drivingNet(project, res, endId) {
  const map = new Map(project.activities.map(a => [a.id, a]));
  const cal = (a) => project.calendars[a.cal || project.defaultCal];
  const live = (a) => a && !done(a) && a.kind !== 'LOE';
  const startT = (a) => (a.status === 'Active' ? res.RS[a.id] : res.ES[a.id]);
  const inLinks = new Map(); // key "id|S" → [{from:"pid|E", lag, type}]
  const finDriven = new Set();
  for (const s of project.activities) {
    if (!live(s)) continue;
    for (const l of s.preds || []) {
      const p = map.get(l.id); if (!live(p)) continue;
      const type = l.type || 'FS', pe = type[0], se = type[1];
      if (pe === 'S' && p.status === 'Active') continue; // started: its start is an actual, not movable
      const t = advanceWork(cal(p), pe === 'S' ? startT(p) : res.EF[p.id], l.lag || 0);
      const target = se === 'S' ? startT(s) : res.EF[s.id];
      if (t < target) continue;
      const k = s.id + '|' + se;
      (inLinks.get(k) || inLinks.set(k, []).get(k)).push({ from: p.id + '|' + pe, type });
      if (se === 'F') finDriven.add(s.id);
    }
  }
  const hasMFO = (a) => cstrs(a).some(c => c.type === 'MFO' || c.type === 'FO' || c.type === 'FNET');
  const durOn = (a) => remOf(a) > 0 && !finDriven.has(a.id) && !hasMFO(a);
  const seen = new Set(), q = [endId + '|F'];
  const end = map.get(endId);
  if (!live(end)) return { events: seen, acts: new Set(), durOn: new Set(), inLinks, end: null };
  while (q.length) {
    const k = q.pop(); if (seen.has(k)) continue; seen.add(k);
    const [id, e] = k.split('|');
    if (e === 'F') q.push(id + '|S');            // duration arc (or merged start/finish)
    else if (!durOn(map.get(id))) q.push(id + '|F');
    for (const l of inLinks.get(k) || []) q.push(l.from);
  }
  const acts = new Set([...seen].map(k => k.split('|')[0]));
  return { events: seen, acts, durOn: new Set([...acts].filter(id => durOn(map.get(id)))), inLinks, end: endId };
}

/**
 * Step-0 check (US-CC01): the longest path SchedMate traces to the project finish against the file's P6 driving_path_flag set.
 * Compared over incomplete, non-LOE activities (completed work is not on any live path). The path is traced to the project
 * finish, the activity set P6 flags, not to the indirect end milestone, so a mid-project milestone cannot raise a false alarm;
 * every activity that finishes last is traced (a tie is several ends). A file with no driving flag at all is not checked.
 * p6 = Set | array of activity ids flagged driving. → null (not checked) | { ok, onlySm: [ids], onlyP6: [ids], sm, p6 }
 */
export function p6DrivingCheck(project, res, p6) {
  const flagged = p6 ? new Set(p6) : null;
  if (!flagged || !flagged.size) return null;
  const live = project.activities.filter(a => !done(a) && a.kind !== 'LOE');
  if (!live.length) return null;
  const sm = drivingSet(project, res), liveIds = new Set(live.map(a => a.id));
  const onlySm = [...sm].filter(id => !flagged.has(id)).sort();
  const onlyP6 = [...flagged].filter(id => liveIds.has(id) && !sm.has(id)).sort();
  return { ok: !onlySm.length && !onlyP6.length, onlySm, onlyP6, sm: sm.size, p6: [...flagged].filter(id => liveIds.has(id)).length };
}

/** The live (not complete, not LOE) activities on the longest path to the project finish: every activity that finishes last, traced back through the tight links.
 *  This is the set P6 flags driving_path_flag = Y (the four client files and the P6 demo files, test-xer-task-fields.mjs). res = a CPM result. → Set of ids */
export function drivingSet(project, res) {
  const live = project.activities.filter(a => !done(a) && a.kind !== 'LOE'), out = new Set();
  if (!live.length) return out;
  const last = Math.max(...live.map(a => res.EF[a.id])), liveIds = new Set(live.map(a => a.id));
  for (const a of live) if (res.EF[a.id] === last) for (const id of drivingNet(project, res, a.id).acts) if (liveIds.has(id)) out.add(id);
  return out;
}

// ---- Dinic max-flow; returns { flow, side } (side = source side of the min cut), flow INF when no finite cut
function maxflow(n, edges, s, t) {
  const g = Array.from({ length: n }, () => []), to = [], cap = [];
  for (const [u, v, c] of edges) { if (!(c > 0)) continue; g[u].push(to.length); to.push(v); cap.push(c); g[v].push(to.length); to.push(u); cap.push(0); }
  let flow = 0;
  for (;;) {
    const lvl = new Int32Array(n).fill(-1); lvl[s] = 0; const q = [s];
    for (let i = 0; i < q.length; i++) for (const e of g[q[i]]) if (cap[e] > 1e-9 && lvl[to[e]] < 0) { lvl[to[e]] = lvl[q[i]] + 1; q.push(to[e]); }
    if (lvl[t] < 0) return { flow, side: new Set([...lvl.keys()].filter(i => lvl[i] >= 0)) };
    const it = new Int32Array(n);
    // ponytail: recursive DFS, depth = path length in events; iterative version if schedules pass ~5k chained activities
    const dfs = (u, f) => {
      if (u === t) return f;
      for (; it[u] < g[u].length; it[u]++) {
        const e = g[u][it[u]], v = to[e];
        if (cap[e] > 1e-9 && lvl[v] === lvl[u] + 1) { const d = dfs(v, Math.min(f, cap[e])); if (d > 0) { cap[e] -= d; cap[e ^ 1] += d; return d; } }
      }
      return 0;
    };
    for (let f; (f = dfs(s, INF)) > 0;) { if (f === INF) return { flow: INF, side: null }; flow += f; }
  }
}

// Minimum-cost cut: up[id] = cost to take 1 more day off, low[id] = refund for giving 1 crashed day back.
export function minCut(net, up, low) {
  const wasmCut = wasmMinCut(net, up, low);
  if (wasmCut !== undefined) return wasmCut;
  const idx = new Map(); const id = (k) => (idx.has(k) ? idx.get(k) : (idx.set(k, idx.size), idx.size - 1));
  const S = id('_s'), T = id('_t'), edges = [], hasIn = new Set();
  for (const [k, ls] of net.inLinks) {
    if (!net.events.has(k)) continue;
    for (const l of ls) if (net.events.has(l.from)) { edges.push([id(l.from), id(k), INF]); hasIn.add(k); }
  }
  const arcs = [];
  for (const a of net.acts) {
    const s = a + '|S', f = a + '|F';
    if (net.durOn.has(a)) {
      const u = up[a] ?? INF, l = low[a] ?? 0;
      arcs.push([a, l]);
      edges.push([id(s), id(f), u === INF ? INF : u - l], [id(s), T, l], [S, id(f), l]);
      hasIn.add(f);
    } else {
      edges.push([id(s), id(f), INF], [id(f), id(s), INF]);
      if (hasIn.has(s) || hasIn.has(f)) { hasIn.add(s); hasIn.add(f); }
    }
  }
  for (const a of net.acts) if (!hasIn.has(a + '|S')) edges.push([S, id(a + '|S'), INF]);
  edges.push([id(net.end + '|F'), T, INF]);
  const { flow, side } = maxflow(idx.size, edges, S, T);
  if (flow === INF || !side) return null;
  const inS = (k) => side.has(idx.get(k));
  return {
    cost: flow - arcs.reduce((s, [, l]) => s + l, 0),
    shorten: arcs.filter(([a]) => inS(a + '|S') && !inS(a + '|F')).map(([a]) => a),
    lengthen: arcs.filter(([a]) => inS(a + '|F') && !inS(a + '|S')).map(([a]) => a),
  };
}

// Crash options per activity from Project setup: explicit options (LINEAR / STEP, exclusive groups → cheapest
// per group) else the activity's slope up to the crash limit (% of remaining, whole working days).
export function optionsFor(project, inputs) {
  const pct = (inputs.crashLimitPct ?? 20) / 100, out = {};
  const explicit = {};
  for (const o of inputs.crashOptions || []) {
    if (!(o.daysSaved > 0) || o.totalCost == null || !(o.totalCost >= 0)) continue;
    const key = o.act + '|' + (o.group || o.optionId);
    const slope = o.totalCost / o.daysSaved;
    const prev = explicit[key];
    if (!prev || slope < prev.slope) explicit[key] = { act: o.act, cap: o.daysSaved, slope, mode: o.mode === 'STEP' ? 'STEP' : 'LINEAR', total: o.totalCost, label: o.label || o.optionId, measure: o.measure || null, risk: o.risk || null, minRem: o.minRem ?? 1 };
  }
  for (const o of Object.values(explicit)) (out[o.act] || (out[o.act] = [])).push(o);
  for (const a of project.activities) {
    if (out[a.id] || done(a) || a.kind === 'LOE') continue;
    const s = inputs.activities && inputs.activities[a.id];
    const cap = Math.floor(remOf(a) * pct + 1e-9);
    if (s && s.slope > 0 && cap >= 1) out[a.id] = [{ act: a.id, cap, slope: s.slope, mode: 'LINEAR', total: s.slope * cap, minRem: 1 }];
  }
  for (const k in out) out[k].sort((x, y) => x.slope - y.slope); // convex: cheapest segment first
  return out;
}

// cost of taking day number k+1 off (k already taken) — STEP options charge their whole price on the first day
function segCost(opts, k) {
  for (const o of opts || []) {
    if (k < o.cap) return o.mode === 'STEP' ? (k === 0 ? o.total : 0) : o.slope;
    k -= o.cap;
  }
  return null;
}
const capOf = (opts) => (opts || []).reduce((s, o) => s + o.cap, 0);

/** The activity the curve runs to: the setup's indirect end milestone when it is in the project, else the latest early finish. */
export function endIdFor(project, res, inputs) {
  const g = inputs && inputs.indirectEndMilestone;
  if (g && project.activities.some(a => a.id === g)) return g;
  const last = project.activities.filter(a => a.kind !== 'LOE').reduce((b, a) => (!b || res.EF[a.id] > res.EF[b.id] ? a : b), null);
  return last ? last.id : undefined;
}

/**
 * Crash model over one project. inputs = Project setup values (see costs.js):
 *   { indirectEndMilestone, money: { indirectRateWeek }, crashLimitPct, crashOptions, activities: {id: {slope, td, fixed}},
 *     exclude: [ids], include: [ids] }
 * opts = { soften: bool, normalDirect: number|null, coverage: 'full'|'partial'|'none', maxLenWd,
 *           p6Driving: ids flagged driving_path_flag in the XER (null = not an XER, no step-0 check),
 *           deadlineEnd: exclusive day index of the contract date (used when the end milestone has no FNLT),
 *           per: price.per ({id: {total}}) for the candidate grid's normal / crash direct cost }
 */
export function crashModel(project, inputs, opts = {}) {
  const map = new Map(project.activities.map(a => [a.id, a]));
  const optsBy = optionsFor(project, inputs);
  const rateWeek = inputs.money && inputs.money.indirectRateWeek;
  const endGiven = inputs.indirectEndMilestone && map.has(inputs.indirectEndMilestone) ? inputs.indirectEndMilestone : null;
  const base0 = solveCPM(project);
  const endId = endIdFor(project, base0, inputs);
  const warnings = [];
  // PRD US-CC01: the curve refuses to run when the rate or the milestone is blank (a setup message, never a silent default)
  const missingSetup = [!(rateWeek > 0) && 'indirect rate', !endGiven && 'indirect end milestone'].filter(Boolean);
  const setupStop = missingSetup.length ? 'setup: ' + missingSetup.join(' and ') + ' not set · enter ' + (missingSetup.length > 1 ? 'them' : 'it') + ' in Project setup' : null;
  if (setupStop) warnings.push(setupStop);
  const coverage = opts.coverage || 'none';
  if (coverage !== 'full') warnings.push(coverage === 'partial' ? 'Partial cost on the driving path: curve labelled "partial", no least-cost point.' : 'No cost: curve labelled "no cost", totals not priced.');
  const priced = !!endGiven && rateWeek > 0 && coverage === 'full';
  const stepUsed = Object.values(optsBy).some(l => l.some(o => o.mode === 'STEP'));
  const excluded = new Set(inputs.exclude || []), included = new Set(inputs.include || []);
  const maxLen = opts.maxLenWd ?? 100;
  // an explicit include wins over the pinned (ALAP / mandatory / must-on) rule and the exclude list; done and LOE never crash
  const eligible = (a) => {
    if (!a || done(a) || a.kind === 'LOE') return false;
    if (included.has(a.id)) return true;
    if (cstrs(a).some(c => PINNED.includes(c.type))) return false;
    if (excluded.has(a.id)) return false;
    return remOf(a) <= maxLen;
  };
  // deadline: finish-no-later-than on the end milestone, else the contract date (both exclusive day indexes)
  const endAct = map.get(endId);
  const fnlt = endAct ? cstrs(endAct).find(c => c.type === 'FNLT' && Number.isFinite(c.day)) : null;
  const deadline = fnlt ? { end: fnlt.day, source: 'FNLT' } : opts.deadlineEnd != null ? { end: opts.deadlineEnd, source: 'contract' } : null;
  const metAt = (log, end) => deadline != null && end <= deadline.end && !log.some(r => r.end <= deadline.end);
  const deadlineStep = (log) => { const r = deadline ? log.find(x => x.end <= deadline.end) : null; return r ? r.step : null; };
  const DD = project.dataDate | 0, rateDay = rateWeek > 0 ? rateWeek / 7 : 0;
  const defCal = project.calendars[project.defaultCal];

  function measure(cuts, soft) {
    const p = applyCuts(project, cuts, soft), res = solveCPM(p);
    if (!res.ok) return { p, res, ok: false };
    const end = res.EF[endId];
    return { p, res, ok: true, end, wd: wdBetween(defCal, DD, end), calDays: end - DD };
  }
  const direct = (added) => (opts.normalDirect == null ? null : opts.normalDirect + added);
  const indirect = (m) => rateDay * m.calDays;
  const row = (m, extra) => ({ end: m.end, wd: m.wd, calDays: m.calDays, indirect: rateWeek > 0 ? indirect(m) : null, ...extra });

  function hardOnPath(net) {
    const hit = [];
    for (const id of net.acts) {
      if (included.has(id)) continue; // the user added it back: its constraint is theirs to accept
      const a = map.get(id);
      for (const c of cstrs(a)) if (HARD.includes(c.type) && !(c === fnlt && id === endId)) hit.push({ id, type: c.type }); // the deadline itself is not a stop
    }
    return hit;
  }

  // state = { cuts, soft, log[], m (measure), added }
  function start(soften) {
    const soft = new Set();
    const m0 = measure({}, soft);
    let stop = null, block = null, p6 = null;
    if (!m0.ok) { stop = m0.res.error || 'CPM failed'; block = { kind: 'cpm', msg: stop }; }
    else {
      const hits = hardOnPath(drivingNet(m0.p, m0.res, endId));
      if (hits.length && soften) hits.forEach(h => soft.add(h.id));
      else if (hits.length) stop = 'hard constraint on the driving path: ' + hits.map(h => h.id + ' ' + h.type).join(', ') + ' · soften constraints as a what-if to continue';
      // step-0 check against P6 (XER only): checked on the unsoftened network, the one the file was scheduled on
      p6 = p6DrivingCheck(m0.p, m0.res, opts.p6Driving);
      if (p6 && !p6.ok) { stop = 'driving path differs from P6 driving_path_flag' + (p6.onlySm.length ? ' · only Solvarium: ' + p6.onlySm.join(', ') : '') + (p6.onlyP6.length ? ' · only P6: ' + p6.onlyP6.join(', ') : ''); block = { kind: 'p6', msg: stop }; }
    }
    if (setupStop) { stop = setupStop; block = { kind: 'setup', msg: setupStop }; } // the setup refusal comes first: nothing else to fix until it is set
    const m = soft.size ? measure({}, soft) : m0;
    const log = [{ step: 0, type: 'normal', acts: [], lengthen: [], cut: 0, cost: 0, added: 0, gained: 0, ...row(m, {}), direct: direct(0) }];
    log[0].total = total(log[0]);
    if (m.ok && metAt([], m.end)) log[0].deadlineMet = true;
    return { cuts: {}, soft, log, m, added: 0, stop, block, p6, softened: [...soft] };
  }
  const total = (r) => (r.direct == null || r.indirect == null ? null : r.direct + r.indirect);

  function candidatesUpLow(st) {
    const up = {}, low = {};
    const net = drivingNet(st.m.p, st.m.res, endId);
    for (const id of net.durOn) {
      const a = map.get(id), used = st.cuts[id] || 0, o = optsBy[id];
      if (!eligible(a) || !o) continue;
      const minRem = Math.max(1, ...o.map(x => x.minRem ?? 1));
      const c = segCost(o, used);
      if (c != null && remOf(a) - used - 1 >= minRem) up[id] = c;
      if (used >= 1) low[id] = segCost(o, used - 1);
    }
    return { net, up, low };
  }

  // one automatic step; returns a new state (never mutates)
  function step(st) {
    if (st.stop) return st;
    const { net, up, low } = candidatesUpLow(st);
    const cut = net.end ? minCut(net, up, low) : null;
    if (!cut || (!cut.shorten.length && !cut.lengthen.length)) return { ...st, stop: 'fully crashed: every driving path has an activity that cannot be crashed further' };
    const cuts = { ...st.cuts };
    cut.shorten.forEach(id => { cuts[id] = (cuts[id] || 0) + 1; });
    cut.lengthen.forEach(id => { cuts[id] = cuts[id] - 1; if (!cuts[id]) delete cuts[id]; });
    const m = measure(cuts, st.soft);
    if (!m.ok || m.end >= st.m.end) return { ...st, stop: 'cut bought no time (non-working gap on the path)' };
    const added = st.added + cut.cost;
    const kind = cut.lengthen.length ? 'cut' : cut.shorten.length === 1 ? (net.acts.size > 0 && pathCount(net) > 1 ? 'shared' : 'single') : cut.shorten.length === 2 ? 'pair' : 'cut';
    const r = { step: st.log.length, type: 'auto', kind, acts: cut.shorten, lengthen: cut.lengthen, cut: 1, cost: cut.cost, slope: cut.cost, added, gained: st.m.wd - m.wd, ...row(m, {}), direct: direct(added) };
    r.total = total(r);
    if (metAt(st.log, m.end)) r.deadlineMet = true;
    return { ...st, cuts, m, added, log: [...st.log, r] };
  }

  // parallel driving paths into the end = start events of the end's driving chain that branch
  function pathCount(net) {
    let n = 0;
    for (const a of net.acts) if (!(net.inLinks.get(a + '|S') || []).some(l => net.events.has(l.from))) n++;
    return n;
  }

  // manual cut of `days` on one activity; flags a cut that bought no time
  function manual(st, id, days) {
    if (st.block) return { ...st, error: st.block.msg };
    const a = map.get(id), o = optsBy[id];
    if (!a || !eligible(a) || !o || !(days > 0)) return { ...st, error: id + ' is not crashable' };
    const used = st.cuts[id] || 0, room = Math.min(capOf(o) - used, remOf(a) - used - 1);
    if (days > room) return { ...st, error: id + ': only ' + Math.max(0, room) + ' wd left to cut' };
    let cost = 0; for (let k = 0; k < days; k++) cost += segCost(o, used + k);
    const cuts = { ...st.cuts, [id]: used + days };
    const m = measure(cuts, st.soft);
    const added = st.added + cost, saved = st.m.end - m.end;
    const r = { step: st.log.length, type: 'manual', kind: 'manual', acts: [id], lengthen: [], cut: days, cost, slope: cost / days, added, gained: st.m.wd - m.wd, ...row(m, {}), direct: direct(added), noTime: saved <= 0 };
    r.total = total(r);
    if (metAt(st.log, m.end)) r.deadlineMet = true;
    if (r.noTime) {
      const tf = st.m.res.TF[id];
      r.why = '0 days bought · ' + id + ' has ' + (tf > 0 ? '+' + tf + ' d float' : 'no driving role') + ' · the driving path still ends at ' + st.m.wd + ' wd';
    }
    return { ...st, cuts, m, added, log: [...st.log, r], stop: null, error: null };
  }

  function run(st, maxSteps = 60) {
    let s = st;
    for (let i = 0; i < maxSteps && !s.stop; i++) s = step(s);
    if (!s.stop) s = { ...s, stop: 'step limit (' + maxSteps + ')' };
    return s;
  }

  const state0 = start(!!opts.soften);
  function leastCost(log) {
    if (!priced) return null;
    return log.reduce((b, r) => (b == null || r.total < b.total - 1e-9 ? r : b), null);
  }

  // candidate table: eligible activities on or near the driving path with their options
  function candidates(st, nearWd = 10) {
    const net = drivingNet(st.m.p, st.m.res, endId);
    const tfs = [...new Set(st.m.p.activities.filter(a => !done(a)).map(a => Math.max(0, st.m.res.TF[a.id] | 0)))].sort((x, y) => x - y);
    const out = [];
    for (const a of st.m.p.activities) {
      const o = optsBy[a.id];
      if (!o || done(a) || !(remOf(a) > 0)) continue;
      const onPath = net.durOn.has(a.id), tf = Math.max(0, st.m.res.TF[a.id] | 0);
      if (!onPath && tf > nearWd) continue;
      const used = st.cuts[a.id] || 0, orig = map.get(a.id);
      const lim = Math.max(0, Math.min(capOf(o), remOf(orig) - 1)), room = Math.max(0, lim - used);
      // normal direct cost of the remaining work (price.per) and the cost with the full crash limit taken (null = unpriced, never 0)
      const nc = opts.per && opts.per[a.id] && opts.per[a.id].total != null ? opts.per[a.id].total : null;
      let add = 0; for (let j = 0; j < lim; j++) add += segCost(o, j) ?? 0;
      out.push({ id: a.id, name: a.name, path: onPath ? 1 : tfs.indexOf(tf) + 1, onPath, normal: remOf(orig), limit: capOf(o), cut: used, slope: o[0].slope, mode: o[0].mode, tf: onPath ? 0 : tf, room,
        crashDur: remOf(orig) - lim, normalCost: nc, crashCost: nc == null ? null : nc + add, eligible: eligible(orig), added: included.has(a.id), pinned: cstrs(orig).some(c => PINNED.includes(c.type)) });
    }
    return out.sort((x, y) => x.path - y.path || x.slope - y.slope);
  }

  return {
    endId, endGiven, rateWeek, priced, stepUsed, warnings, coverage, options: optsBy, deadline, deadlineStep, setupStop,
    refused: !!setupStop, label: coverage === 'none' ? 'no cost' : coverage === 'partial' ? 'partial' : stepUsed ? 'best found' : 'optimal',
    start: () => state0, step, run, manual, leastCost, candidates, measure,
    soften: () => start(true),
  };
}
