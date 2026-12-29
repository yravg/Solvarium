// Monte Carlo schedule + cost risk core (F24, F26, F28, F29, F31, F45; speed work WP4 / US-MC01). Pure and seeded:
// the same project, config, seed and iteration count give identical arrays, whatever number of workers ran them.
//
// How a run is built
//   prepare()      the engine project with fragnets and wide calendars, the deterministic CPM, the input checks.
//   makeRunCtx()   everything that does not change per iteration (typed tables, the CPM solver, the hour net).
//   blockSteps()   one block of BLOCK iterations: draw, solve, accumulate into typed arrays (a "partial").
//   Aggregator     merges partials in block order into the result the UI reads. Streaming: per-iteration arrays
//                  that the UI never reads (merge-node start dates, path tallies, criticality) are folded into
//                  counts, so 100,000 iterations of a 5,000-activity schedule stay in a few tens of MB.
//   simulate()     all of the above in one process; mcPool.js spreads the blocks over Web Workers and merges the
//                  same partials, which is why the result does not depend on the worker count.
// Reproducibility: block b draws from its own stream (sample.js blockSeed; block 0 = the plain seed), so the draws
// of iteration i depend on (seed, i) only. Each iteration solves with the typed-array CPM kernel (cpmKernel.js),
// which reproduces solveCPM's dates and critical set exactly (asserted in test:montecarlo); it falls back to
// solveCPM itself for what the kernel does not model (level-of-effort, ALAP, fractional durations) and for
// resource-constrained runs (opts.rc), and says so in result.engine / result.engineWhy.
// Hour resolution (opts.hours, the app always sets it, T-45-07): the same draws on the hour grid, see hourEvery().
import { solveCPM, airl, airlCritical, makeOrder, makeCalendar } from '../../engine/engine.js';
import { blockRng, inverse, sample, pct, checkOmlp, normal, normCdf } from './sample.ts';
import { groupIndex } from './correlate.ts';
import { buildKernel, buildCsr } from './cpmKernel.ts';
import { networkFromXer, networkFromProject } from '../parity/network.js';
import { solveTimeCpm } from '../parity/timeCpm.js';
import { hourKernelFor } from './hourKernel.ts';
import { spiderSamplerFor } from './spiderSampler.ts';
import { wasmRiskMcStatsBatch } from '../../engine/analysisWasmBridge.ts';

const isDone = a => a.status === 'Complete';
const isLOE = a => a.kind === 'LOE';

/** Iterations per block: the unit of seeding, of work hand-out to the workers and of cancel/progress granularity. */
export const BLOCK = 250;

/**
 * cfg = {
 *   inputs:   { [actId]: { o, ml, p, dist } }           duration uncertainty (remaining wd)
 *   events:   [{ id, acts:[actId], prob, o, ml, p, cost, postProb, postO, postMl, postP, postCost, xg?, req? }]  accepted risks
 *             xg  = exclusive group: at most one event of the group fires per iteration (later ones are drawn only if no earlier one fired)
 *             req = id of an earlier event that must have fired; then this one fires with it (no draw of its own)
 *   groups:   [{ id, acts:[actId], rho }]               rank correlation groups (F31)
 *   branches: [{ id, name, prob, after, o, ml, p }]     conditional fragnet after `after` (F31)
 *   weather:  { acts:[actId], monthly:[12 workable shares], allowanceWd, treatment, day0Month,
 *               perAct?: { [actId]: [12 workable shares] }   per-operation workable share (the operation's own Hs / Tp limits
 *                                                            and DNV alpha already applied; wins over `monthly`),
 *               allowanceAct?: { [actId]: wd }               per-operation allowance (wins over allowanceWd / acts),
 *               startMonth?: 'sampled' (default) | 'planned' } (F29, US-WW01)
 *             Month of an operation = the calendar month of ITS OWN START IN THIS ITERATION ('sampled': the iteration is
 *             solved once with its duration draws to read the start, the weather downtime is drawn for that month, and
 *             it is solved again with the downtime added; 'planned': the month of the deterministic start, one solve).
 *             The draws come from the block's own stream, so the result does not depend on the worker count.
 *             An operation with no workable-share row (perAct nor monthly) is not modelled and is listed in
 *             result.weather.skipped, never treated as always workable.
 *   cost:     { items: { [actId]: { timeDep, fixed } }, fixedLo, fixedHi,
 *               indirect?: { ratePerWeek, endId?, detWeeks? } }  cost (F45; index units or currency). `indirect` adds
 *             ratePerWeek x (the iteration's finish of endId, default the first tracked activity, minus the data date)
 *             / 7 to the time-dependent cost of every iteration (US-CRA01: the rate the time-cost track uses).
 *   tracked:  [actId]  start / finish dates to keep per iteration (default: terminal + zero-duration milestones)
 *   mode:     'pre' | 'post'   mitigation state of the register
 * }
 *
 * simulate() result (besides the per-iteration arrays): { ok, iterations, seed, fingerprint,
 *   modelled:[actId], unmodelled:[actId] (live, no range, run deterministic),
 *   skipped:[{ id, reason: 'unknown' | 'complete' | 'loe' | 'range', detail }] (inputs given but not sampled),
 *   engine: 'kernel' | 'solveCPM', engineWhy (why the kernel was not used), block (iterations per seed block),
 *   hours: { unit, det, finish[], source, every, kernel } (finish is NaN on iterations the hour pass skipped, see hourEvery),
 *   merges: [{ id, es[] (all start days, or 5,000 exact quantile points past 5,000 iterations), p80 (exact), n }],
 *   groupDurs (members kept: groupDursKept = { kept, of } when memory capped them), pathsOther (share of iterations
 *   whose path fell past the 5,000-path tally), runInfo ({ mode, workers, ms }, added by mcPool.js) }
 * or { ok:false, error } when the schedule cannot be solved.
 * opts: { iterations, seed, correlation, rc, hours, startDate, xer, progressEvery, onProgress,
 *   withoutCorrelation:false (skip the P80-without-correlation run),
 *   engine:'solveCPM' / noHourKernel / hourBudget (force the reference path, the full hour CPM, a hour budget: tests) }
 */
// A branch's fragnet in chain order: the branch itself (name, O/ML/P), then its steps [{ name, o, ml, p }].
// aid = the simulation-only activity id ('BR:B1', 'BR:B1.1', …); these never reach the deterministic schedule.
export const fragnetOf = b => [{ name: b.name, o: b.o, ml: b.ml, p: b.p }, ...(b.steps || [])].map((f, i) => ({ ...f, aid: 'BR:' + b.id + (i ? '.' + i : '') }));

// Branches that cannot be simulated: [{ id, code: 'rejoin-self' | 'loop' | 'unknown-rejoin' | 'step-range', at }].
// A rejoin activity that already leads into `after` would close a loop through the fragnet.
export function branchProblems(project, branches) {
  const byId = new Map(project.activities.map(a => [a.id, a])), out = [];
  for (const b of branches || []) {
    const bad = fragnetOf(b).find(f => !(+f.o >= 0 && +f.o <= +f.ml && +f.ml <= +f.p));
    if (bad) { out.push({ id: b.id, code: 'step-range', at: bad.name || bad.aid }); continue; }
    if (!b.rejoin) continue;
    if (!byId.has(b.rejoin)) { out.push({ id: b.id, code: 'unknown-rejoin', at: b.rejoin }); continue; }
    if (b.rejoin === b.after) { out.push({ id: b.id, code: 'rejoin-self', at: b.rejoin }); continue; }
    const seen = new Set(), stack = [b.after];
    while (stack.length) {
      const id = stack.pop();
      if (seen.has(id)) continue; seen.add(id);
      for (const q of (byId.get(id) || { preds: [] }).preds) stack.push(q.id);
    }
    if (seen.has(b.rejoin)) out.push({ id: b.id, code: 'loop', at: b.rejoin });
  }
  return out;
}

export function prepare(project, cfg = {}) {
  const acts = project.activities.map(a => ({ ...a, preds: a.preds.map(p => ({ ...p })) }));
  const byId = new Map(acts.map(a => [a.id, a]));
  // conditional branches: a fragnet chain of zero-duration activities after `after` (the branch itself, then
  // its steps), driving `rejoin` or, without one, every successor of `after`. A branch that loops back is refused.
  const branches = (cfg.branches || []).filter(b => byId.has(b.after) && +b.prob > 0);
  const bad = branchProblems(project, branches)[0];
  if (bad) return { ok: false, error: `${bad.id}: ${bad.code}`, branch: bad };
  for (const b of branches) {
    const after = byId.get(b.after), chain = fragnetOf(b);
    const succ = b.rejoin && byId.has(b.rejoin) ? [byId.get(b.rejoin)] : acts.filter(s => s.preds.some(p => p.id === b.after));
    let prev = b.after;
    for (const f of chain) {
      const na = { id: f.aid, name: f.name || f.aid, dur: 0, preds: [{ id: prev, type: 'FS', lag: 0 }], req: {}, cal: after.cal };
      acts.push(na); byId.set(f.aid, na); prev = f.aid;
    }
    for (const s of succ) s.preds.push({ id: prev, type: 'FS', lag: 0 });
  }
  // wider calendar horizon so sampled overruns never clip at the grid edge
  const H = (project.horizon || 365) * 3 + 120;
  const calendars = {};
  for (const [k, c] of Object.entries(project.calendars)) {
    calendars[k] = makeCalendar(c.id, c.name, c.week, c.day0, H, { nonWorkDays: c.exceptions, workDays: c.workExceptions });
  }
  const p = { ...project, activities: acts, calendars, horizon: H, resources: project.resources || [] };
  const det = solveCPM(p);
  if (!det.ok) return { ok: false, error: det.error };
  // inputs that cannot be sampled become skipped-input records instead of silently running deterministic
  const inputs = {}, skipped = [];
  for (const [id, r] of Object.entries(cfg.inputs || {})) {
    const a = byId.get(id), err = a && checkOmlp(id, r && { o: +r.o, ml: +r.ml, p: +r.p });
    const reason = !a || id.startsWith('BR:') ? 'unknown' : isDone(a) ? 'complete' : isLOE(a) ? 'loe' : err ? 'range' : '';
    if (reason) skipped.push({ id, reason, detail: err || '' }); else inputs[id] = r;
  }
  const base = new Map(acts.map(a => [a.id, a.status === 'Active' ? Math.max(0, a.remain ?? a.dur) : a.dur]));
  const baseDur = id => base.get(id);
  const live = acts.filter(a => !isDone(a) && !isLOE(a) && !a.id.startsWith('BR:'));
  const modelled = live.filter(a => inputs[a.id]).map(a => a.id);
  const unmodelled = live.filter(a => !inputs[a.id] && baseDur(a.id) > 0).map(a => a.id);
  let tracked = (cfg.tracked || []).filter(id => byId.has(id));
  if (!tracked.length) {
    const term = live.reduce((m, a) => (!m || det.EF[a.id] > det.EF[m.id] ? a : m), null);
    const ms = live.filter(a => a.dur === 0 && a !== term && a.preds.length).sort((a, b) => det.EF[b.id] - det.EF[a.id]).slice(0, 3);
    tracked = [term.id, ...ms.map(a => a.id)];
  }
  for (const id of cfg.alsoTrack || []) if (byId.has(id) && !tracked.includes(id)) tracked.push(id); // QSR-003: a subject added to the tracked set
  const post = cfg.mode === 'post';
  const evAll = (cfg.events || []).filter(e => e.enabled !== false).map(e => ({
    id: e.id, acts: (e.acts || []).filter(id => byId.has(id)), xg: e.xg, req: e.req,
    prob: post && e.postProb != null ? +e.postProb : +e.prob,
    spec: post && e.postMl != null ? { o: +e.postO, ml: +e.postMl, p: +e.postP } : { o: +e.o, ml: +e.ml, p: +e.p },
    cost: post && e.postCost != null ? +e.postCost : +(e.cost || 0),
  })).filter(e => e.acts.length && e.prob > 0);
  const events = evAll.filter(e => e.req == null || evAll.some(x => x.id === e.req)); // a dependent event needs the one it requires
  // merge nodes (≥2 live predecessors) for the merge-bias report, capped to bound memory
  const merges = live.filter(a => a.preds.filter(q => byId.has(q.id) && !isDone(byId.get(q.id))).length >= 2).map(a => a.id).slice(0, 200);
  return { ok: true, project: p, byId, det, cfg, inputs, modelled, unmodelled, skipped, tracked, events, branches, merges, baseDur, live: live.map(a => a.id) };
}


// Weather downtime for one activity: working days lost before `dur` workable days are found,
// each day workable with probability w (negative binomial draw).
function weatherDown(rng, dur, w) {
  if (dur <= 0 || w >= 1) return 0;
  const pw = Math.max(0.02, w);
  let got = 0, lost = 0;
  while (got < dur && lost < 400) { if (rng() < pw) got++; else lost++; }
  return lost;
}


// Why a schedule cannot be simulated (T-45-07): { code: 'nocal' | 'loop' | 'open', ids } or null.
// Open ends = live activities other than the first start without a predecessor or the last finish without a successor.
const blocks = new WeakMap();
export function runBlock(project) {
  if (!project) return null;
  if (blocks.has(project)) return blocks.get(project);
  let out = null;
  const cals = project.calendars || {};
  const noCal = !Object.keys(cals).length || !cals[project.defaultCal] ? [] : project.activities.filter(a => a.cal && !cals[a.cal]).map(a => a.id);
  if (!Object.keys(cals).length || !cals[project.defaultCal] || noCal.length) out = { code: 'nocal', ids: noCal };
  else {
    const det = solveCPM(project);
    if (!det.ok) out = { code: 'loop', ids: (det.loop || det.cycle || []).slice(0, 20), detail: det.error || '' };
    else {
      const acts = project.activities, succ = new Set();
      for (const a of acts) for (const q of a.preds || []) succ.add(q.id);
      const live = acts.filter(a => !isDone(a) && !isLOE(a));
      const starts = live.filter(a => !(a.preds || []).length), ends = live.filter(a => !succ.has(a.id));
      const last = ends.reduce((m, a) => (!m || det.EF[a.id] > det.EF[m.id] ? a : m), null);
      const ids = [...starts.slice(1), ...ends.filter(a => a !== last)].map(a => a.id);
      if (ids.length) out = { code: 'open', ids: [...new Set(ids)] };
    }
  }
  blocks.set(project, out);
  return out;
}


// ============================================================================ run context
const HOUR = 3600000;
const MERGE_KEEP = 5000;   // exact quantile points kept per merge node (n <= MERGE_KEEP: every value)
const GROUP_BYTES = 5e6;   // sampled durations of correlation-group members kept: floor(GROUP_BYTES / N) members, at least 8
const PATH_CAP = 5000;     // distinct driving paths tallied per block and per run; later ones count as "other"

// Hour-resolution network for the Monte Carlo (T-45-07): the imported P6 file when there is one (its own calendars
// and scheduling options), else the engine project on its calendars. null when it cannot be solved.
function hourNet(prep, opts) {
  let net;
  try {
    if (opts.xer) { if (prep.branches.length) return null; net = networkFromXer(opts.xer, { unit: HOUR }); } // ponytail: branch fragnets exist only in the engine project
    else net = networkFromProject(prep.project, opts.startDate || '2024-01-01', { unit: HOUR });
  } catch { return null; }
  const det = solveTimeCpm(net);
  if (!det.ok) return null;
  const idx = new Map(net.tasks.map((t, i) => [t.code, i]));
  // working days -> hour units, scaled on the task's own base so an unchanged draw keeps its exact duration
  const units = (id, days) => {
    const i = idx.get(id); if (i == null) return null;
    const b = prep.baseDur(id), t = net.tasks[i];
    return b > 0 ? Math.round(t.dur * days / b) : Math.round(days * net.cals[t.cal].unitsPerDay());
  };
  return { net, idx, det: det.finish, units };
}

// Hour CPM cost rule. The hour finish is the forward pass of the analysis CPM; hourKernel.js runs it on typed tables
// (~0.4 µs per activity), the full solveTimeCpm (opts.noHourKernel, or a net the kernel cannot read) costs ~3.6 µs.
// It is solved on every iteration while activities x iterations stays within a budget: HOUR_KERNEL_BUDGET (3e8:
// 5,000 activities up to 60,000 iterations) for the kernel, HOUR_FULL_BUDGET (8e6: 800 activities x 10,000) for the
// full CPM. Past it the hour CPM runs on every k-th iteration (k = ceil(activities x iterations / budget), a fixed
// stride on the global iteration number, so the sample does not depend on the worker count); the other hour
// finishes stay NaN and result.hours.every says k. The percentiles read the solved iterations only. Small schedules
// are never thinned, and the day-grid results are never thinned. opts.hourBudget overrides the budget (tests).
export const HOUR_FULL_BUDGET = 8e6, HOUR_KERNEL_BUDGET = 3e8;
export function hourEvery(nActs, N, kernel, budget) {
  return Math.max(1, Math.ceil(nActs * N / (budget || (kernel ? HOUR_KERNEL_BUDGET : HOUR_FULL_BUDGET))));
}

export function makeRunCtx(prep, opts = {}) {
  const N = Math.max(1, opts.iterations | 0 || 1000), seed = opts.seed | 0 || 1;
  const { project, cfg, byId, modelled, tracked, events, branches, merges, det } = prep;
  const xgIds = [...new Set(events.map(e => e.xg).filter(g => g != null))]; // exclusive groups (one trigger's states): at most one fires per iteration
  const acts = project.activities, n = acts.length;
  const aidx = new Map(acts.map((a, i) => [a.id, i]));
  const at = id => aidx.get(id);
  const useCorr = opts.correlation !== false;
  const gidx = useCorr ? groupIndex(cfg.groups) : new Map();
  const nGroups = useCorr ? (cfg.groups || []).length : 0;
  const M = modelled.length;
  // review F58 B: opts.spiderRsc levels every iteration with the Spider RSC kernel (Spider projects of SPIDER_RSC_MAX activities or fewer, no branches); otherwise opts.rc (AIRL) applies
  const sp = opts.spiderRsc ? (prep.branches.length ? { ok: false, why: 'branches' } : spiderSamplerFor(project, opts.startDate, opts.spiderLevel)) : null;
  if (sp && sp.ok) opts = { ...opts, rc: true, spiderRscOn: sp };
  const kern = sp && sp.ok ? { ok: false, reason: 'Spider RSC per iteration' } : opts.rc ? { ok: false, reason: 'resource-constrained iterations' } : opts.engine === 'solveCPM' ? { ok: false, reason: 'solveCPM requested' } : buildKernel(project);
  const num = kern.ok ? Int32Array : Float64Array;
  const origRemain = acts.map(a => a.remain), baseRem = new num(n), baseD = new num(n), baseDurPrep = new Float64Array(n);
  const status = new Uint8Array(n);
  acts.forEach((a, i) => { baseRem[i] = a.remain == null ? -1 : a.remain; baseD[i] = a.dur; baseDurPrep[i] = prep.baseDur(a.id); status[i] = a.status === 'Active' ? 1 : a.status === 'Complete' ? 2 : 0; });
  const gMemAll = useCorr ? modelled.map((id, i) => (gidx.has(id) ? i : -1)).filter(i => i >= 0) : [];
  const gKeep = Math.max(8, Math.floor(GROUP_BYTES / N));
  const wxc = cfg.weather || null, wxPer = (wxc && wxc.perAct) || {};
  const wxOk = m => Array.isArray(m) && m.length === 12 && m.every(x => typeof x === 'number' && x >= 0 && x <= 1);
  const wxWant = wxc ? [...new Set([...(wxc.acts || []), ...Object.keys(wxPer)])].filter(id => byId.has(id) && !isDone(byId.get(id))) : [];
  const wxShare = id => (wxOk(wxPer[id]) ? wxPer[id] : wxOk(wxc.monthly) ? wxc.monthly : null);
  const wxActs = wxWant.filter(id => wxShare(id)), wxSkipped = wxWant.filter(id => !wxShare(id));
  const wx0 = wxActs.length ? wxc : null;
  const costEntries = cfg.cost && cfg.cost.items ? Object.entries(cfg.cost.items).filter(([id]) => byId.has(id)) : [];
  const term = at(tracked[0]);
  const live = prep.live, liveSlot = new Int32Array(n).fill(-1);
  live.forEach((id, s) => { liveSlot[at(id)] = s; });
  const csr = buildCsr(project);
  const skipPath = Uint8Array.from(acts, a => (isDone(a) || isLOE(a) ? 1 : 0)), isBR = Uint8Array.from(acts, a => (a.id.startsWith('BR:') ? 1 : 0));
  const hr = opts.hours ? hourNet(prep, opts) : null;
  const hk = hr && !opts.noHourKernel ? hourKernelFor(hr.net) : null;
  const hIdx = new Int32Array(n).fill(-1), hTdur = new Float64Array(n), hB = new Float64Array(n), hUpd = new Float64Array(n);
  if (hr) acts.forEach((a, i) => { const t = hr.idx.get(a.id); if (t == null) return; const tk = hr.net.tasks[t]; hIdx[i] = t; hTdur[i] = tk.dur; hB[i] = prep.baseDur(a.id); hUpd[i] = hr.net.cals[tk.cal].unitsPerDay(); });
  const rcx = {
    N, seed, nBlocks: Math.ceil(N / BLOCK), n, M, useCorr, nGroups,
    every: opts.progressEvery || Math.max(50, Math.floor(N / 20)),
    engine: kern.ok ? 'kernel' : sp && sp.ok ? 'spiderRsc' : 'solveCPM', engineWhy: kern.ok ? '' : kern.reason, spiderRscSkipped: sp && !sp.ok ? sp.why : null,
    modIdx: Int32Array.from(modelled, at),
    specs: modelled.map(id => ({ dist: 'tri', ...prep.inputs[id], o: +prep.inputs[id].o, ml: +prep.inputs[id].ml, p: +prep.inputs[id].p })),
    mActive: Uint8Array.from(modelled, id => (byId.get(id).status === 'Active' ? 1 : 0)),
    gGrp: Int32Array.from(modelled, id => (gidx.has(id) ? gidx.get(id).g : -1)), gW: Float64Array.from(modelled, id => (gidx.has(id) ? gidx.get(id).w : 0)),
    gMem: gMemAll.slice(0, gKeep), gMemOf: gMemAll.length,
    events: events.map(e => ({ xg: e.xg == null ? -1 : xgIds.indexOf(e.xg), req: e.req == null ? -1 : events.findIndex(x => x.id === e.req), prob: e.prob, spec: e.spec, cost: e.cost, acts: Int32Array.from(e.acts, at), active: Uint8Array.from(e.acts, id => (byId.get(id).status === 'Active' ? 1 : 0)) })),
    branches: branches.map(b => ({ prob: +b.prob, frags: fragnetOf(b).map(f => ({ ai: at(f.aid), spec: { o: +f.o, ml: +f.ml, p: +f.p } })) })),
    wx: wx0 ? {
      treatment: wx0.treatment || 'included', ids: wxActs, skipped: wxSkipped, acts: Int32Array.from(wxActs, at),
      share: Float64Array.from(wxActs.flatMap(wxShare)), // 12 workable shares per operation
      day0Month: wx0.day0Month | 0, sampled: wx0.startMonth !== 'planned', month: new Int32Array(wxActs.length),
      month0: Int32Array.from(wxActs, id => (((wx0.day0Month | 0) + Math.floor((det.ES[id] || 0) / 30.44)) % 12)),
      allow: Float64Array.from(wxActs, id => (wx0.allowanceAct && wx0.allowanceAct[id] != null ? +wx0.allowanceAct[id] || 0 : (+wx0.allowanceWd || 0) / Math.max(1, wxActs.length))),
      perAct: wxActs.filter(id => wxOk(wxPer[id])),
    } : null,
    cost: { items: costEntries.map(([id, ci]) => ({ ai: at(id), b: prep.baseDur(id), td: +ci.timeDep || 0, fx: +ci.fixed || 0 })), fixedLo: cfg.cost ? (cfg.cost.fixedLo ?? -0.05) : 0, fixedHi: cfg.cost ? (cfg.cost.fixedHi ?? 0.12) : 0,
      ind: cfg.cost && cfg.cost.indirect && +cfg.cost.indirect.ratePerWeek > 0 ? { rate: +cfg.cost.indirect.ratePerWeek, ai: byId.has(cfg.cost.indirect.endId) ? at(cfg.cost.indirect.endId) : term, from: project.dataDate | 0 } : null },
    mrg: Int32Array.from(merges, at), live: Int32Array.from(live, at), liveSlot, trk: Int32Array.from(tracked, at), term,
    csr, skipPath, isBR, status, baseD, baseRem, baseDurPrep, origRemain,
    hr, hk, hIdx, hTdur, hB, hUpd, hourEvery: hr ? hourEvery(n, N, hk, opts.hourBudget) : 1,
    // iteration scratch (one block runs at a time per runner)
    U: new Float64Array(M), common: new Float64Array(nGroups), dur: new Int32Array(M), vDraw: new Float64Array(M),
    D: new num(n), REM: new num(n), ovFlag: new Uint8Array(n), ovList: new Int32Array(n), remList: new Int32Array(M + events.reduce((s, e) => s + e.acts.length, 0) + 8),
    rawVal: new Float64Array(n), rawSet: new Uint8Array(n), rawList: new Int32Array(n),
    pathBuf: new Int32Array(live.length + 8), actIds: acts.map(a => a.id),
  };
  rcx.solver = kern.ok ? kernelSolver(kern, rcx) : engineSolver(prep, rcx, opts);
  rcx.hasCost = rcx.cost.items.length > 0 || !!rcx.cost.ind || events.some(e => e.cost);
  return rcx;
}

const kernelSolver = (kern, rcx) => ({ ES: kern.ES, EF: kern.EF, S: kern.S, F: kern.F, crit: kern.crit, solve() { kern.solve(rcx.D, rcx.REM); } });

// The reference path: the engine's own per-iteration CPM (or AIRL when opts.rc), exactly as before the kernel.
// F151: opts.order is the adopted AIRL order (SolvaOpt / a stored best order); it replays through plain airl on the sampled durations, LST without one.
function adoptOrder(project, order) {
  if (!Array.isArray(order) || !order.length) return makeOrder(project, 'LST');
  const seen = new Set(order);
  const rest = project.activities.filter(a => !seen.has(a.id)).map(a => a.id); // conditional-branch fragnets exist only in the prepared project
  return rest.length ? order.concat(rest) : order;
}
function engineSolver(prep, rcx, opts) {
  const { project, byId } = prep, acts = project.activities, n = acts.length, ids = acts.map(a => a.id);
  const priority = opts.rc ? adoptOrder(project, opts.order) : null;
  const out = { ES: new Int32Array(n), EF: new Int32Array(n), S: new Int32Array(n), F: new Int32Array(n), crit: new Uint8Array(n) };
  out.solve = () => {
    const ov = {};
    for (let k = 0; k < rcx.ovN; k++) { const i = rcx.ovList[k]; ov[ids[i]] = rcx.D[i]; }
    for (let k = 0; k < rcx.remN; k++) { const i = rcx.remList[k]; acts[i].remain = rcx.REM[i]; }
    let res, crit;
    if (opts.spiderRscOn) { // review F58 B: the planned durations plus the sampled ones, levelled by the Spider kernel
      const all = { ...ov }; for (let k = 0; k < rcx.remN; k++) { const i = rcx.remList[k]; all[ids[i]] = rcx.REM[i]; }
      res = opts.spiderRscOn.solve(all); if (!res.ok) throw new Error('Spider RSC iteration: ' + res.error); crit = res.critical;
    } else if (opts.rc) { res = airl(project, priority, { durOverride: ov }); crit = airlCritical(project, res); res = { ...res, EF: res.F }; }
    else { res = solveCPM(project, { durOverride: ov }); crit = res.critical; }
    for (let k = 0; k < rcx.remN; k++) { const i = rcx.remList[k]; acts[i].remain = rcx.origRemain[i]; } // restore in-progress remaining durations
    out.crit.fill(0);
    for (const id of crit) { const i = byId.has(id) ? rcx.solverAt(id) : -1; if (i >= 0) out.crit[i] = 1; }
    for (let i = 0; i < n; i++) { const id = ids[i]; out.ES[i] = res.ES ? res.ES[id] : res.S[id]; out.EF[i] = res.EF[id]; out.S[i] = res.S[id]; out.F[i] = res.F[id]; }
  };
  const at = new Map(ids.map((id, i) => [id, i])); rcx.solverAt = id => at.get(id);
  return out;
}

// Plain, serialisable description of a run: what the Aggregator and the UI need besides the per-iteration arrays.
export function describeRun(prep, rcx, opts = {}) {
  const { project } = prep, cal = project.calendars[project.defaultCal];
  const ids = project.activities.map(a => a.id);
  return {
    N: rcx.N, seed: rcx.seed, every: rcx.every, tracked: prep.tracked, K: prep.tracked.length,
    events: prep.events.map(e => ({ id: e.id, acts: e.acts, prob: e.prob, cost: e.cost })), E: prep.events.length,
    branches: prep.branches.map(b => ({ id: b.id })),
    live: prep.live, modelled: prep.modelled, modelledSpans: prep.modelled.map(id => Math.max(0, (+prep.inputs[id].p || 0) - (+prep.inputs[id].o || 0))), mergeIds: prep.merges, actIds: ids,
    gMemIds: rcx.gMem.map(i => prep.modelled[i]), gMemOf: rcx.gMemOf,
    correlation: rcx.useCorr && rcx.nGroups > 0, rc: !!opts.rc,
    hasCost: rcx.hasCost, hasHours: !!rcx.hr,
    hours: rcx.hr ? { unit: HOUR, det: rcx.hr.det, source: opts.xer ? 'xer' : 'project', every: rcx.hourEvery, kernel: !!rcx.hk } : null,
    weather: rcx.wx ? { treatment: rcx.wx.treatment, acts: rcx.wx.ids, skipped: rcx.wx.skipped, perAct: rcx.wx.perAct, startMonth: rcx.wx.sampled ? 'sampled' : 'planned' } : null,
    engine: rcx.engine, engineWhy: rcx.engineWhy, spiderRscSkipped: rcx.spiderRscSkipped, block: BLOCK,
    stop: opts.stop && opts.stop.tolWd >= 0 ? { tolWd: +opts.stop.tolWd } : null,
    idxBefore: cal.idxBefore, horizon: cal.horizon,
    extras: {
      unmodelled: prep.unmodelled, modelled: prep.modelled, skipped: prep.skipped,
      names: Object.fromEntries(project.activities.map(a => [a.id, a.name])), cal: project.defaultCal,
      wdIdx: Array.from(cal.idxBefore), det: { TF: prep.det.TF, EF: prep.det.EF, ES: prep.det.ES },
    },
  };
}

// ============================================================================ one block of iterations
function drawInto(rcx, rng) {
  const { U, common, gGrp, gW, M, nGroups } = rcx;
  for (let g = 0; g < nGroups; g++) common[g] = normal(rng);
  for (let i = 0; i < M; i++) {
    const g = gGrp[i];
    if (g < 0) { U[i] = rng(); continue; }
    const w = gW[i];
    U[i] = normCdf(w * common[g] + Math.sqrt(1 - w * w) * normal(rng));
  }
}
const setOv = (rcx, ai, v) => { rcx.D[ai] = v; if (!rcx.ovFlag[ai]) { rcx.ovFlag[ai] = 1; rcx.ovList[rcx.ovN++] = ai; } };
const setRaw = (rcx, ai, v) => { rcx.rawVal[ai] = v; if (!rcx.rawSet[ai]) { rcx.rawSet[ai] = 1; rcx.rawList[rcx.rawN++] = ai; } };
const setRem = (rcx, ai, v) => { rcx.REM[ai] = v; rcx.remList[rcx.remN++] = ai; };

// The hour finish of this iteration: the same draws on the hour grid; a milestone lengthened by a risk runs as a
// task for this iteration. NaN when the hour CPM fails.
function hourFinish(rcx) {
  const { hr, hk, hIdx, hTdur, hB, hUpd } = rcx;
  if (hk) {
    hk.begin();
    for (let r = 0; r < rcx.rawN; r++) {
      const ai = rcx.rawList[r], i = hIdx[ai]; if (i < 0) continue;
      const u = hB[ai] > 0 ? Math.round(hTdur[ai] * rcx.rawVal[ai] / hB[ai]) : Math.round(rcx.rawVal[ai] * hUpd[ai]);
      const ty = hr.net.tasks[i].type;
      hk.set(i, u, u > 0 && (ty === 'start' || ty === 'finish'));
    }
    return hk.finish();
  }
  const d = {}, flip = [];
  for (let r = 0; r < rcx.rawN; r++) {
    const ai = rcx.rawList[r], i = hIdx[ai]; if (i < 0) continue;
    const u = hr.units(rcx.actIds[ai], rcx.rawVal[ai]), t = hr.net.tasks[i];
    d[i] = u;
    if (u > 0 && (t.type === 'start' || t.type === 'finish')) { flip.push([i, t.type]); t.type = 'task'; }
  }
  const h = solveTimeCpm(hr.net, { dur: d });
  for (const [i, ty] of flip) hr.net.tasks[i].type = ty;
  return h.ok ? h.finish : NaN;
}

/**
 * Block b of the run as a generator: yields the iterations done in the block after each one (next('stop') ends it
 * there) and returns the block's partial: typed arrays for its iterations plus its streaming tallies.
 */
export function* blockSteps(prep, rcx, b) {
  const { N, seed, M, n } = rcx, nGroups = rcx.nGroups;
  const from = b * BLOCK, len = Math.min(BLOCK, N - from), rng = blockRng(seed, b);
  const { events, branches, wx, cost, mrg, live, liveSlot, trk, term, csr, skipPath, isBR, solver, modIdx, specs, mActive, gMem, hr, D, REM, baseD, baseRem, baseDurPrep, status, ovFlag, ovList, rawSet, rawList, dur, vDraw, U, pathBuf } = rcx;
  const E = events.length, nl = live.length, nLive = live.length, nXg = events.reduce((m, e) => Math.max(m, e.xg + 1), 0), xgFired = nXg ? new Uint8Array(nXg) : null;
  const finish = Array.from(trk, () => new Int32Array(len)), start = Array.from(trk, () => new Int32Array(len));
  const costA = new Float64Array(len), costRisk = new Float64Array(len), costTime = new Float64Array(len), costFixed = new Float64Array(len);
  const wxDown = new Float32Array(len), wxClaim = new Float32Array(len), fired = new Uint8Array(len * Math.max(1, E));
  const hFin = new Float64Array(hr ? len : 0).fill(NaN);
  const branchFired = new Uint32Array(branches.length), eventCrit = new Uint32Array(E), critCount = new Uint32Array(nLive);
  const dSum = new Float64Array(M), dSq = new Float64Array(M), dxC = new Float64Array(M), dxT = new Float64Array(M);
  const idxBefore = prep.project.calendars[prep.project.defaultCal].idxBefore;
  const mergeEs = Array.from(mrg, () => new Int32Array(len)), gDur = gMem.map(() => new Float32Array(len)), pathOf = new Int32Array(len);
  const pathMap = new Map(), paths = [];
  let pathOther = 0, done = len;
  const { pS, pA, pT, pL } = csr;
  if (rcx.ovN == null) { rcx.ovN = 0; rcx.rawN = 0; rcx.remN = 0; }
  const clear = () => { // scratch back to plan: only what the last iteration touched
    for (let k = 0; k < rcx.ovN; k++) { const i = ovList[k]; ovFlag[i] = 0; D[i] = baseD[i]; }
    for (let k = 0; k < rcx.rawN; k++) rawSet[rawList[k]] = 0;
    for (let k = 0; k < rcx.remN; k++) { const i = rcx.remList[k]; REM[i] = baseRem[i]; }
    rcx.ovN = 0; rcx.rawN = 0; rcx.remN = 0;
  };
  clear();
  D.set(baseD); REM.set(baseRem);

  for (let j = 0; j < len; j++) {
    // ---- the iteration's state: durations back to plan, then the draws on top
    clear();
    drawInto(rcx, rng);
    for (let m = 0; m < M; m++) {
      const v = inverse(specs[m], U[m]), d = Math.max(0, Math.round(v)), ai = modIdx[m];
      dur[m] = d; vDraw[m] = Math.max(0, v); setRaw(rcx, ai, vDraw[m]);
      if (mActive[m]) setRem(rcx, ai, d); else setOv(rcx, ai, d);
    }
    let evCost = 0;
    if (xgFired) xgFired.fill(0);
    for (let k = 0; k < E; k++) {
      const e = events[k];
      if (e.xg >= 0 && xgFired[e.xg]) continue;
      if (e.req >= 0) { if (!fired[j * E + e.req]) continue; } else if (rng() >= e.prob) continue;
      if (e.xg >= 0) xgFired[e.xg] = 1;
      fired[j * E + k] = 1;
      const sv = sample(e.spec, rng), add = Math.round(sv);
      evCost += e.cost || 0;
      for (let q = 0; q < e.acts.length; q++) {
        const ai = e.acts[q];
        setRaw(rcx, ai, Math.max(0, (rcx.rawSet[ai] ? rcx.rawVal[ai] : baseDurPrep[ai]) + sv));
        if (status[ai] === 1) setRem(rcx, ai, Math.max(0, (REM[ai] >= 0 ? REM[ai] : baseDurPrep[ai]) + add));
        else setOv(rcx, ai, Math.max(0, D[ai] + add));
      }
    }
    for (let k = 0; k < branches.length; k++) {
      const br = branches[k];
      if (rng() >= br.prob) continue;
      branchFired[k]++;
      for (const f of br.frags) { const sv = sample(f.spec, rng); setOv(rcx, f.ai, Math.max(0, Math.round(sv))); setRaw(rcx, f.ai, Math.max(0, sv)); }
    }
    if (wx) {
      // the month of each operation = the month of its start in this iteration: one solve with the duration draws reads
      // the start, the downtime is then drawn for that month and the iteration is solved again below
      if (wx.sampled) { solver.solve(); for (let q = 0; q < wx.acts.length; q++) wx.month[q] = (wx.day0Month + Math.floor(solver.ES[wx.acts[q]] / 30.44)) % 12; }
      else wx.month.set(wx.month0);
      let down = 0, claim = 0;
      for (let q = 0; q < wx.acts.length; q++) {
        const ai = wx.acts[q], d0 = ovFlag[ai] ? D[ai] : baseDurPrep[ai];
        const lost = weatherDown(rng, d0, wx.share[q * 12 + wx.month[q]]);
        down += lost;
        const beyond = Math.max(0, lost - wx.allow[q]);
        claim += beyond;
        const add = wx.treatment === 'claimable' ? lost : beyond; // included: allowance already in the programme
        if (add > 0) { setOv(rcx, ai, d0 + Math.round(add)); setRaw(rcx, ai, (rcx.rawSet[ai] ? rcx.rawVal[ai] : baseDurPrep[ai]) + Math.round(add)); }
      }
      wxDown[j] = down; wxClaim[j] = claim;
    }
    // ---- solve
    solver.solve();
    if (hr && (from + j) % rcx.hourEvery === 0) hFin[j] = hourFinish(rcx);
    // ---- accumulate
    for (let k = 0; k < trk.length; k++) { finish[k][j] = solver.EF[trk[k]]; start[k][j] = solver.ES[trk[k]]; }
    for (let q = 0; q < gMem.length; q++) gDur[q][j] = vDraw[gMem[q]]; // the draw before rounding to whole days, so ties do not blur the measured rank correlation
    const crit = solver.crit, ES = solver.ES, S = solver.S, F = solver.F;
    for (let s = 0; s < nLive; s++) if (crit[live[s]]) critCount[s]++;
    const tEF = solver.EF[term];
    const tWd = idxBefore[Math.max(0, Math.min(tEF, idxBefore.length - 1))];
    for (let m = 0; m < M; m++) { dSum[m] += dur[m]; dSq[m] += dur[m] * dur[m]; dxT[m] += dur[m] * tWd; }
    for (let k = 0; k < E; k++) {
      if (!fired[j * E + k]) continue;
      const ea = events[k].acts;
      for (let q = 0; q < ea.length; q++) if (crit[ea[q]]) { eventCrit[k]++; break; }
    }
    for (let k = 0; k < mrg.length; k++) mergeEs[k][j] = ES[mrg[k]];
    // driving path: from the terminal, step to the predecessor that set its start (latest implied start: finish for
    // FS/FF, start for SS/SF, plus lag) until work is complete; recorded from the end backwards
    let plen = 0, cur = term, guard = 0, h1 = -2128831035, h2 = 0x9747b28c | 0;
    while (cur >= 0 && guard++ < nl + 4) {
      if (!isBR[cur]) { pathBuf[plen++] = cur; h1 = Math.imul(h1 ^ cur, 16777619); h2 = (Math.imul(h2 + cur + 1, 0x85ebca6b) ^ (h2 >>> 13)) | 0; }
      let next = -1, best = -Infinity;
      for (let k = pS[cur], e = pS[cur + 1]; k < e; k++) {
        const q = pA[k];
        if (skipPath[q]) continue;
        const t = (pT[k] === 1 || pT[k] === 3 ? S[q] : F[q]) + pL[k];
        if (t > best) { best = t; next = q; }
      }
      cur = next;
    }
    const hk2 = h1 + ':' + h2 + ':' + plen;
    let bucket = pathMap.get(hk2), pe = null;
    if (bucket) for (const c of bucket) { if (c.acts.length === plen) { let same = true; for (let q = 0; q < plen; q++) if (c.acts[q] !== pathBuf[q]) { same = false; break; } if (same) { pe = c; break; } } }
    if (!pe) {
      if (paths.length < PATH_CAP) { pe = { idx: paths.length, acts: pathBuf.slice(0, plen), count: 0 }; paths.push(pe); if (bucket) bucket.push(pe); else pathMap.set(hk2, [pe]); }
      else { pathOther++; pathOf[j] = -1; }
    }
    if (pe) { pe.count++; pathOf[j] = pe.idx; }
    if (cost.items.length || cost.ind || E) {
      let ct = cost.ind ? cost.ind.rate * Math.max(0, solver.EF[cost.ind.ai] - cost.ind.from) / 7 : 0, cf = 0; // indirect: rate per week x sampled duration in weeks
      for (const ci of cost.items) {
        const ai = ci.ai;
        const sd = ovFlag[ai] ? D[ai] : (status[ai] === 1 ? (rcx.origRemain[ai] == null ? baseDurPrep[ai] : rcx.origRemain[ai]) : baseD[ai]);
        ct += ci.td * (ci.b > 0 ? sd / ci.b : 1);
        if (ci.fx) cf += ci.fx * (1 + sample({ o: cost.fixedLo, ml: 0, p: cost.fixedHi }, rng));
      }
      costRisk[j] = evCost; costTime[j] = ct; costFixed[j] = cf;
      costA[j] = evCost + ct + cf;
      for (let m = 0; m < M; m++) dxC[m] += dur[m] * costA[j];
    }
    if ((yield j + 1) === 'stop' && j + 1 < len) { done = j + 1; break; }
  }
  clear(); // leave the scratch at plan for the next block
  const cut = done < len ? a => a.slice(0, done) : a => a;
  return {
    b, from, n: done,
    finish: finish.map(cut), start: start.map(cut), cost: cut(costA), costRisk: cut(costRisk), costTime: cut(costTime), costFixed: cut(costFixed),
    wxDown: cut(wxDown), wxClaim: cut(wxClaim), fired: done < len ? fired.slice(0, done * Math.max(1, E)) : fired, hFin: hr ? cut(hFin) : null,
    branchFired, eventCrit, critCount, dSum, dSq, dxC, dxT, mergeEs: mergeEs.map(cut), gDur: gDur.map(cut), pathOf: cut(pathOf),
    paths: paths.map(p => ({ acts: p.acts, count: p.count })), pathOther,
  };
}

/** The ArrayBuffers of a partial, for postMessage's transfer list. */
export function partialBuffers(p) {
  const out = [], add = a => { if (a && a.buffer && !out.includes(a.buffer)) out.push(a.buffer); };
  for (const k of ['cost', 'costRisk', 'costTime', 'costFixed', 'wxDown', 'wxClaim', 'fired', 'hFin', 'branchFired', 'eventCrit', 'critCount', 'dSum', 'dSq', 'dxC', 'dxT', 'pathOf']) add(p[k]);
  for (const k of ['finish', 'start', 'mergeEs', 'gDur']) for (const a of p[k]) add(a);
  for (const q of p.paths) add(q.acts);
  return out;
}

// ============================================================================ merging partials
const clampIdx = (a, t) => a[Math.max(0, Math.min(t, a.length - 1))];
export const STOP_EVERY = 1000, STOP_CHECKS = 3;   // stop rule: checkpoints of 4 blocks, three in a row must agree

/** Merges partials of one run, added in block order, into the run's result. */
export class Aggregator {
  constructor(meta) {
    this.m = meta;
    const N = meta.N, E = meta.E, mk = (T, len) => new T(len);
    this.finish = Array.from({ length: meta.K }, () => mk(Int32Array, N)); this.start = Array.from({ length: meta.K }, () => mk(Int32Array, N));
    this.cost = mk(Float64Array, N); this.costRisk = mk(Float64Array, N); this.costTime = mk(Float64Array, N); this.costFixed = mk(Float64Array, N);
    this.wxDown = mk(Float32Array, N); this.wxClaim = mk(Float32Array, N); this.fired = mk(Uint8Array, N * Math.max(1, E));
    this.hFin = meta.hasHours ? new Float64Array(N).fill(NaN) : null;
    this.branchFired = new Uint32Array(meta.branches.length); this.eventCrit = new Uint32Array(E); this.firedN = new Uint32Array(E);
    this.critCount = new Uint32Array(meta.live.length);
    this.dSum = new Float64Array(meta.modelled.length); this.dSq = new Float64Array(meta.modelled.length); this.dxC = new Float64Array(meta.modelled.length); this.dxT = new Float64Array(meta.modelled.length);
    this.mergeMaps = meta.mergeIds.map(() => new Map());
    this.gDur = meta.gMemIds.map(() => new Float32Array(N));
    this.pathOf = new Int32Array(N); this.pathMap = new Map(); this.paths = []; this.pathOther = 0;
    this.n = 0; this.blocks = 0;
    this.stopP = []; this.converged = null;
  }
  add(p) {
    const m = this.m, from = p.from, n = p.n, E = m.E;
    if (from !== this.n) throw new Error('blocks must be added in order');
    for (let k = 0; k < m.K; k++) { this.finish[k].set(p.finish[k], from); this.start[k].set(p.start[k], from); }
    this.cost.set(p.cost, from); this.costRisk.set(p.costRisk, from); this.costTime.set(p.costTime, from); this.costFixed.set(p.costFixed, from);
    this.wxDown.set(p.wxDown, from); this.wxClaim.set(p.wxClaim, from);
    this.fired.set(p.fired, from * Math.max(1, E));
    if (E) for (let i = 0, L = n * E; i < L; i++) if (p.fired[i]) this.firedN[i % E]++;
    if (this.hFin && p.hFin) this.hFin.set(p.hFin, from);
    for (let k = 0; k < this.branchFired.length; k++) this.branchFired[k] += p.branchFired[k];
    for (let k = 0; k < E; k++) this.eventCrit[k] += p.eventCrit[k];
    for (let s = 0; s < this.critCount.length; s++) this.critCount[s] += p.critCount[s];
    for (let i = 0; i < this.dSum.length; i++) { this.dSum[i] += p.dSum[i]; this.dSq[i] += p.dSq[i]; this.dxC[i] += p.dxC[i]; if (p.dxT) this.dxT[i] += p.dxT[i]; }
    for (let k = 0; k < this.mergeMaps.length; k++) { const mp = this.mergeMaps[k], es = p.mergeEs[k]; for (let j = 0; j < n; j++) mp.set(es[j], (mp.get(es[j]) || 0) + 1); }
    for (let q = 0; q < this.gDur.length; q++) this.gDur[q].set(p.gDur[q], from);
    const g = p.paths.map(pt => {
      const ids = []; for (let i = pt.acts.length - 1; i >= 0; i--) ids.push(m.actIds[pt.acts[i]]);
      const key = ids.join('>');
      let pe = this.pathMap.get(key);
      if (!pe) { if (this.paths.length >= PATH_CAP) { this.pathOther += pt.count; return -1; } pe = { idx: this.paths.length, acts: ids, count: 0 }; this.paths.push(pe); this.pathMap.set(key, pe); }
      pe.count += pt.count; return pe.idx;
    });
    for (let j = 0; j < n; j++) { const l = p.pathOf[j]; this.pathOf[from + j] = l >= 0 ? g[l] : -1; }
    this.pathOther += p.pathOther;
    this.n += n; this.blocks++;
    // QSR-002 stop rule (opts.stop = { tolWd }, off by default): at every STOP_EVERY iterations of the merged prefix, the P80 finish in working
    // days; when the last STOP_CHECKS of them lie within tolWd the run has converged. Blocks merge in order, so the stop point is the same in one
    // process and for any worker count. The drivers (driveBlocks, mcPool drain) end the run on `converged`.
    if (m.stop && !this.converged && this.n < m.N && this.n % STOP_EVERY === 0) {
      this.stopP.push(clampIdx(m.idxBefore, pct(this.finish[0].slice(0, this.n).sort(), 0.8)));
      const l = this.stopP.slice(-STOP_CHECKS);
      if (l.length === STOP_CHECKS && Math.max(...l) - Math.min(...l) <= m.stop.tolWd) this.converged = { at: this.n, of: m.N, tolWd: m.stop.tolWd };
    }
  }
  /** The run's result: { ok, iterations, seed, tracked, finish, cost, ... } (simulate() adds names, det, fingerprint). */
  result() {
    const m = this.m, N = m.N, n = this.n, E = m.E, cut = a => (n < N ? a.slice(0, n) : a);
    const finish = this.finish.map(cut), cost = cut(this.cost);
    const cancelled = n < N && !this.converged;
    const wd = t => clampIdx(m.idxBefore, t);
    const spans = new Float64Array(m.modelled.length);
    if (m.modelledSpans) for (let i = 0; i < m.modelled.length; i++) spans[i] = m.modelledSpans[i] || 0;
    const idxB = m.idxBefore instanceof Int32Array ? m.idxBefore : Int32Array.from(m.idxBefore);
    const wStats = n > 0 ? wasmRiskMcStatsBatch(finish[0], idxB, cost, this.dSum, this.dSq, this.dxC, this.dxT, spans, m.every) : null;
    const conv = [];
    let tSd, durStats;
    if (wStats) {
      tSd = wStats[1];
      const nConv = wStats[4] | 0;
      for (let i = 0; i < nConv; i++) conv.push({ n: wStats[5 + i * 2], p80: wStats[6 + i * 2] });
      const baseOff = 5 + nConv * 2;
      durStats = m.modelled.map((id, i) => ({
        id,
        mean: wStats[baseOff + i * 5],
        sd: wStats[baseOff + i * 5 + 1],
        costCorr: wStats[baseOff + i * 5 + 2],
        timeCorr: wStats[baseOff + i * 5 + 3],
        swingWd: wStats[baseOff + i * 5 + 4],
      }));
    } else {
      for (let at = m.every; at <= n; at += m.every) conv.push({ n: at, p80: wd(pct(finish[0].slice(0, at).sort(), 0.8)) });
      if (!conv.length || conv[conv.length - 1].n !== n) conv.push({ n, p80: wd(pct(finish[0].slice().sort(), 0.8)) });
      const sigma = (s, q) => Math.sqrt(Math.max(0, q / n - (s / n) ** 2));
      const tF = Array.from(finish[0], f => wd(f));
      const tMean = tF.reduce((a, b) => a + b, 0) / n;
      tSd = Math.sqrt(tF.reduce((a, b) => a + (b - tMean) ** 2, 0) / n);
      const cMean = cost.reduce((a, b) => a + b, 0) / n, cSd = Math.sqrt(cost.reduce((a, b) => a + (b - cMean) ** 2, 0) / n);
      const costCorr = i => { const sd = sigma(this.dSum[i], this.dSq[i]); return sd > 0 && cSd > 0 ? (this.dxC[i] / n - (this.dSum[i] / n) * cMean) / (sd * cSd) : 0; };
      const timeCorr = i => { const sd = sigma(this.dSum[i], this.dSq[i]); return sd > 0 && tSd > 0 ? Math.max(-1, Math.min(1, (this.dxT[i] / n - (this.dSum[i] / n) * tMean) / (sd * tSd))) : 0; };
      const swingWd = i => {
        const sd = sigma(this.dSum[i], this.dSq[i]), r = timeCorr(i), span = (m.modelledSpans && m.modelledSpans[i]) || 0;
        if (sd > 1e-9 && span > 0) return (r * tSd / sd) * span;
        return r * tSd * 2.5631;
      };
      durStats = m.modelled.map((id, i) => ({ id, mean: this.dSum[i] / n, sd: sigma(this.dSum[i], this.dSq[i]), costCorr: costCorr(i), timeCorr: timeCorr(i), swingWd: swingWd(i) }));
    }
    const merges = m.mergeIds.map((id, k) => mergeNode(id, this.mergeMaps[k], n));
    return {
      ok: true, iterations: n, seed: m.seed, correlation: m.correlation, rc: m.rc, engine: m.engine, engineWhy: m.engineWhy, spiderRscSkipped: m.spiderRscSkipped || null, block: BLOCK,
      ...(cancelled ? { cancelled: { at: n, of: N } } : {}), ...(this.converged ? { converged: this.converged } : {}),
      hours: m.hasHours ? { unit: HOUR, det: m.hours.det, finish: Array.from(this.hFin.subarray(0, n)), source: m.hours.source, every: m.hours.every, kernel: m.hours.kernel } : null,
      tracked: m.tracked, finish: finish.map(a => Array.from(a)), start: this.start.map(a => Array.from(cut(a))), cost: Array.from(cost),
      costParts: { risk: Array.from(cut(this.costRisk)), time: Array.from(cut(this.costTime)), fixed: Array.from(cut(this.costFixed)) }, hasCost: m.hasCost,
      weather: m.weather ? { down: Array.from(cut(this.wxDown)), claim: Array.from(cut(this.wxClaim)), treatment: m.weather.treatment, acts: m.weather.acts, skipped: m.weather.skipped, perAct: m.weather.perAct, startMonth: m.weather.startMonth } : null,
      events: m.events.map((e, k) => ({ id: e.id, acts: e.acts, prob: e.prob, fired: this.firedN[k], cruciality: this.eventCrit[k] / n })),
      firedBits: n < N ? this.fired.slice(0, n * Math.max(1, E)) : this.fired,
      branches: m.branches.map((b, k) => ({ id: b.id, fired: this.branchFired[k] })),
      crit: Object.fromEntries(m.live.map((id, s) => [id, this.critCount[s] / n])),
      durStats,
      projSdWd: tSd,
      paths: this.paths.slice().sort((a, b) => b.count - a.count).map(p => ({ acts: p.acts, index: p.count / n })),
      ...(this.pathOther ? { pathsOther: this.pathOther / n } : {}),
      pathOf: Array.from(cut(this.pathOf)),
      groupDurs: Object.fromEntries(m.gMemIds.map((id, q) => [id, Array.from(cut(this.gDur[q]))])),
      ...(m.gMemOf > m.gMemIds.length ? { groupDursKept: { kept: m.gMemIds.length, of: m.gMemOf } } : {}),
      merges, conv,
    };
  }
}

// A merge node's start dates over the run: every value when n <= MERGE_KEEP, else MERGE_KEEP exact quantile points
// (the value at rank ceil(k·n/MERGE_KEEP)), so the nearest-rank P80 of `es` is the P80 of all n iterations. p80 is exact.
function mergeNode(id, counts, n) {
  const keys = [...counts.keys()].sort((a, b) => a - b), pts = Math.min(n, MERGE_KEEP), es = new Array(pts);
  let k = 0, cum = 0, p80 = NaN;
  const rank80 = Math.min(n, Math.max(1, Math.ceil(0.8 * n)));
  for (const v of keys) {
    cum += counts.get(v);
    if (Number.isNaN(p80) && cum >= rank80) p80 = v;
    while (k < pts && Math.ceil(((k + 1) * n) / pts) <= cum) es[k++] = v;
  }
  return { id, es, p80, n };
}

// ============================================================================ running
// Streaming fingerprint: FNV-1a over the JSON text of [seed, iterations, tracked, finish, cost, firedBits(, hours.finish)]
// (fingerprint.js runFingerprint on plain arrays), without building the text.
function fnvNumbers(h, a, step) {
  h = fnvStr(h, '[');
  for (let i = 0; i < a.length; i++) { if (i) h = fnvStr(h, ','); const v = a[i]; h = fnvStr(h, Number.isFinite(v) ? String(v) : 'null'); }
  return fnvStr(h, ']');
}
function fnvStr(h, s) { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h; }
export function streamFingerprint(res) {
  let h = 0x811c9dc5 | 0;
  h = fnvStr(h, '[' + res.seed + ',' + res.iterations + ',' + JSON.stringify(res.tracked) + ',[');
  res.finish.forEach((a, i) => { if (i) h = fnvStr(h, ','); h = fnvNumbers(h, a); });
  h = fnvStr(h, '],'); h = fnvNumbers(h, res.cost); h = fnvStr(h, ','); h = fnvNumbers(h, res.firedBits);
  if (res.hours) { h = fnvStr(h, ','); h = fnvNumbers(h, res.hours.finish); }
  h = fnvStr(h, ']');
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The finished result of a run: the aggregate plus the project's names, deterministic CPM and the fingerprint. */
export function finalize(meta, agg, plainFinish0) {
  const out = agg.result();
  Object.assign(out, meta.extras);
  out.fingerprint = streamFingerprint(out);
  if (plainFinish0 && !out.cancelled) out.noCorr = { finish0: plainFinish0 };
  return out;
}

/** Everything one process needs to run blocks of a simulation: { ok, prep, rcx, meta, job(b, variant) } or { ok:false, error }. */
export function createRunner(project, cfg, opts = {}) {
  const prep = prepare(project, cfg);
  if (!prep.ok) return prep;
  const rcx = makeRunCtx(prep, opts), meta = describeRun(prep, rcx, opts);
  let plain = null;
  const withPlain = !!(cfg.groups || []).length && opts.correlation !== false && opts.withoutCorrelation !== false;
  const plainCtx = () => plain || (plain = makeRunCtx(prep, { ...opts, correlation: false, onProgress: null, hours: false }));
  return {
    ok: true, prep, rcx, meta, withPlain,
    plainMeta: withPlain ? describeRun(prep, plainCtx(), { ...opts, correlation: false, hours: false }) : null,
    // variant 'plain': the same blocks without correlation and without the hour pass (the P80 comparison, F31)
    job: (b, variant) => blockSteps(prep, variant === 'plain' ? plainCtx() : rcx, b),
  };
}

// Drives the blocks of one run in order inside this process: yields the iterations done, honours next('stop').
function* driveBlocks(rn, agg, onProgress, variant) {
  const { rcx } = rn, N = rcx.N;
  let stopAsked = false;
  for (let b = 0; b < rcx.nBlocks; b++) {
    const g = rn.job(b, variant);
    let r = g.next();
    while (!r.done) {
      const done = b * BLOCK + r.value;
      if (onProgress && (done % rcx.every === 0 || done === N)) onProgress(done, N);
      const cmd = yield done;
      if (cmd === 'stop') stopAsked = true;
      r = g.next(cmd);
    }
    agg.add(r.value);
    if (agg.converged) break;
    if (r.value.n < Math.min(BLOCK, N - r.value.from)) break; // cut short by stop
    if (stopAsked && b + 1 < rcx.nBlocks) break;
  }
}

export function run(prep, opts = {}) {
  const g = runSteps(prep, opts);
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}

// run() as a generator: yields the iterations done after each one; next('stop') ends the run there and
// returns the partial result (cancelled: { at, of }). The worker drives it in time slices so Cancel is heard.
export function* runSteps(prep, opts = {}) {
  const rcx = makeRunCtx(prep, opts), meta = describeRun(prep, rcx, opts), agg = new Aggregator(meta);
  yield* driveBlocks({ rcx, job: (b) => blockSteps(prep, rcx, b) }, agg, opts.onProgress, 'main');
  return agg.result();
}

// One call: prepare + run (what a single process does; mcPool.js is the multi-worker form).
export function simulate(project, cfg, opts) {
  const g = simulateSteps(project, cfg, opts);
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}

// simulate() as a generator (see runSteps): the cancellable, time-sliceable form.
export function* simulateSteps(project, cfg, opts = {}) {
  const rn = createRunner(project, cfg, opts);
  if (!rn.ok) return rn;
  const agg = new Aggregator(rn.meta);
  yield* driveBlocks(rn, agg, opts.onProgress, 'main');
  // F31: P80 without correlation from the same seed, when groups exist (the same blocks without correlation and hours;
  // its yields are N + done, so a time-slicing driver sees the run still going; a stop request does not apply to it)
  let plain = null;
  if (rn.withPlain && agg.n === rn.rcx.N) {
    const pa = new Aggregator(rn.plainMeta), N = rn.rcx.N, g = driveBlocks(rn, pa, null, 'plain');
    let r = g.next();
    while (!r.done) { yield N + r.value; r = g.next(); }
    plain = Array.from(pa.finish[0]);
  }
  return finalize(rn.meta, agg, plain);
}
