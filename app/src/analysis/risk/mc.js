// Monte Carlo schedule + cost risk core (F24, F26, F28, F29, F31, F45). Pure and seeded: the same
// project, config, seed and iteration count give identical arrays. Runs in mc.worker.js in the app
// and directly in node tests. Every iteration re-runs the engine CPM (native calendars, P6 status,
// constraints) with sampled durations passed through solveCPM's durOverride.
// The engine grid is whole working days, so its sampled durations round to days. With opts.hours (the app
// always sets it, T-45-07) each iteration also re-runs the F01 analysis CPM (parity/timeCpm.js) at one-hour
// resolution on every activity's own calendar, with the unrounded draws: result.hours.finish holds the
// project finish of each iteration in UTC ms, to the hour.
import { solveCPM, airl, airlCritical, makeOrder, makeCalendar, wdBefore } from '../../engine/engine.js';
import { makeRng, inverse, sample, pct, checkOmlp } from './sample.js';
import { groupIndex, drawUniforms } from './correlate.js';
import { runFingerprint } from './fingerprint.js';
import { networkFromXer, networkFromProject } from '../parity/network.js';
import { solveTimeCpm } from '../parity/timeCpm.js';

const isDone = a => a.status === 'Complete';
const isLOE = a => a.kind === 'LOE';

/**
 * cfg = {
 *   inputs:   { [actId]: { o, ml, p, dist } }           duration uncertainty (remaining wd)
 *   events:   [{ id, acts:[actId], prob, o, ml, p, cost, postProb, postO, postMl, postP, postCost }]  accepted risks
 *   groups:   [{ id, acts:[actId], rho }]               rank correlation groups (F31)
 *   branches: [{ id, name, prob, after, o, ml, p }]     conditional fragnet after `after` (F31)
 *   weather:  { acts:[actId], monthly:[12 workable shares], allowanceWd, treatment, day0Month } (F29)
 *   cost:     { items: { [actId]: { timeDep, fixed } }, fixedLo, fixedHi }  cost index (F45)
 *   tracked:  [actId]  finish dates to keep per iteration (default: terminal + zero-duration milestones)
 *   mode:     'pre' | 'post'   mitigation state of the register
 * }
 *
 * simulate() result (besides the per-iteration arrays): { ok, iterations, seed, fingerprint,
 *   modelled:[actId], unmodelled:[actId] (live, no range, run deterministic),
 *   skipped:[{ id, reason: 'unknown' | 'complete' | 'loe' | 'range', detail }] (inputs given but not sampled) }
 * or { ok:false, error } when the schedule cannot be solved.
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
  const post = cfg.mode === 'post';
  const events = (cfg.events || []).map(e => ({
    id: e.id, acts: (e.acts || []).filter(id => byId.has(id)),
    prob: post && e.postProb != null ? +e.postProb : +e.prob,
    spec: post && e.postMl != null ? { o: +e.postO, ml: +e.postMl, p: +e.postP } : { o: +e.o, ml: +e.ml, p: +e.p },
    cost: post && e.postCost != null ? +e.postCost : +(e.cost || 0),
  })).filter(e => e.acts.length && e.prob > 0);
  // merge nodes (≥2 live predecessors) for the merge-bias report, capped to bound memory
  const merges = live.filter(a => a.preds.filter(q => byId.has(q.id) && !isDone(byId.get(q.id))).length >= 2).map(a => a.id).slice(0, 200);
  return { ok: true, project: p, byId, det, cfg, inputs, modelled, unmodelled, skipped, tracked, events, branches, merges, baseDur, live: live.map(a => a.id) };
}

// Driving path of one solved iteration: from the terminal, step to the predecessor that set its
// start (latest implied start: finish for FS/FF, start for SS/SF, plus lag) until work is complete.
function drivingPath(prep, res, term) {
  const out = [];
  let cur = term, guard = 0;
  while (cur && guard++ < prep.live.length + 4) {
    if (!cur.startsWith('BR:')) out.push(cur);
    const a = prep.byId.get(cur);
    let next = null, best = -Infinity;
    for (const q of a.preds) {
      const pa = prep.byId.get(q.id);
      if (!pa || isDone(pa) || isLOE(pa)) continue;
      const t = (q.type === 'SS' || q.type === 'SF' ? res.S[q.id] : res.F[q.id]) + (q.lag || 0);
      if (t > best) { best = t; next = q.id; }
    }
    cur = next;
  }
  return out.reverse();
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

/**
 * opts = { iterations, seed, correlation (default true), rc (resource-constrained via airl),
 *          onProgress(done, total, partial) , progressEvery }
 * Returns plain arrays so the worker can post them. The result record, per iteration i:
 *   finish[k][i]   engine day index of tracked[k]'s finish (tracked[0] = project finish)
 *   cost[i]        total cost = costParts.risk[i] + costParts.time[i] + costParts.fixed[i]
 *                  (risk-event cost, time-dependent cost scaled by sampled duration, fixed cost with its spread)
 * plus seed, iterations and, from simulate(), fingerprint; the UI adds the run stamp (common.jsx).
 */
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

const HOUR = 3600000;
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

export function run(prep, opts = {}) {
  const g = runSteps(prep, opts);
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}

// run() as a generator: yields the iterations done after each one; next('stop') ends the run there and
// returns the partial result (cancelled: { at, of }). The worker drives it in time slices so Cancel is heard.
export function* runSteps(prep, opts = {}) {
  const N = Math.max(1, opts.iterations | 0 || 1000), seed = opts.seed | 0 || 1;
  const hr = opts.hours ? hourNet(prep, opts) : null;
  const hFin = new Float64Array(hr ? N : 0);
  let stopped = 0;
  const rng = makeRng(seed);
  const { project, cfg, byId, modelled, tracked, events, branches, merges, det } = prep;
  const useCorr = opts.correlation !== false;
  const gidx = useCorr ? groupIndex(cfg.groups) : new Map();
  const nGroups = useCorr ? (cfg.groups || []).length : 0;
  const specs = modelled.map(id => ({ dist: 'tri', ...prep.inputs[id], o: +prep.inputs[id].o, ml: +prep.inputs[id].ml, p: +prep.inputs[id].p }));
  const active = modelled.map(id => byId.get(id).status === 'Active');
  const wx = cfg.weather && cfg.weather.monthly && (cfg.weather.acts || []).length ? cfg.weather : null;
  const wxActs = wx ? wx.acts.filter(id => byId.has(id) && !isDone(byId.get(id))) : [];
  const wxAllow = wx ? (+wx.allowanceWd || 0) / Math.max(1, wxActs.length) : 0;
  const costItems = cfg.cost && cfg.cost.items ? Object.entries(cfg.cost.items).filter(([id]) => byId.has(id)) : [];
  const fixedLo = cfg.cost ? (cfg.cost.fixedLo ?? -0.05) : 0, fixedHi = cfg.cost ? (cfg.cost.fixedHi ?? 0.12) : 0;
  const term = tracked[0];
  const priority = opts.rc ? makeOrder(project, 'LST') : null;
  const defCal = project.calendars[project.defaultCal];

  let finish = tracked.map(() => new Int32Array(N));
  let cost = new Float64Array(N);
  let costRisk = new Float64Array(N), costTime = new Float64Array(N), costFixed = new Float64Array(N); // per-iteration breakdown of cost
  let wxDown = new Float32Array(N), wxClaim = new Float32Array(N);
  let fired = new Uint8Array(N * Math.max(1, events.length));
  const branchFired = new Uint32Array(branches.length);
  const eventCrit = new Uint32Array(events.length);
  const critCount = {}; for (const id of prep.live) critCount[id] = 0;
  const dSum = new Float64Array(modelled.length), dSq = new Float64Array(modelled.length);
  const dxT = new Float64Array(modelled.length); // Σ dur·finish for the SSI correlation sign check
  const dxC = new Float64Array(modelled.length); // Σ dur·cost for the cost tornado correlation
  let mergeEs = merges.map(() => new Int32Array(N));
  const paths = new Map(); // key → { acts, count }
  let pathOf = new Int32Array(N);
  const conv = [];
  // F31 scatter: per-iteration sampled durations of correlation-group members (modelled ones only)
  const gMem = useCorr ? modelled.map((id, i) => (gidx.has(id) ? i : -1)).filter(i => i >= 0) : [];
  let gDur = gMem.map(() => new Float32Array(N));
  const every = opts.progressEvery || Math.max(50, Math.floor(N / 20));

  for (let it = 0; it < N; it++) {
    const ov = {}, raw = {}; // raw: unrounded working days for the hour CPM
    const U = drawUniforms(rng, modelled, gidx, nGroups);
    const dur = new Float64Array(modelled.length);
    for (let i = 0; i < modelled.length; i++) {
      const v = inverse(specs[i], U[i]), d = Math.max(0, Math.round(v));
      dur[i] = d; raw[modelled[i]] = Math.max(0, v);
      if (active[i]) byId.get(modelled[i]).remain = d; else ov[modelled[i]] = d;
    }
    let evCost = 0;
    events.forEach((e, k) => {
      if (rng() >= e.prob) return;
      fired[it * events.length + k] = 1;
      const sv = sample(e.spec, rng), add = Math.max(0, Math.round(sv));
      evCost += e.cost || 0;
      for (const id of e.acts) {
        const a = byId.get(id);
        raw[id] = (id in raw ? raw[id] : prep.baseDur(id)) + Math.max(0, sv);
        if (a.status === 'Active') a.remain = (a.remain ?? prep.baseDur(id)) + add;
        else ov[id] = (id in ov ? ov[id] : a.dur) + add;
      }
    });
    branches.forEach((b, k) => {
      if (rng() >= +b.prob) return;
      branchFired[k]++;
      for (const f of fragnetOf(b)) { const sv = sample({ o: +f.o, ml: +f.ml, p: +f.p }, rng); ov[f.aid] = Math.max(0, Math.round(sv)); raw[f.aid] = Math.max(0, sv); }
    });
    if (wx) {
      let down = 0, claim = 0;
      for (const id of wxActs) {
        const m = ((wx.day0Month | 0) + Math.floor((det.ES[id] || 0) / 30.44)) % 12;
        const d0 = id in ov ? ov[id] : prep.baseDur(id);
        const lost = weatherDown(rng, d0, wx.monthly[m]);
        down += lost;
        const beyond = Math.max(0, lost - wxAllow);
        claim += beyond;
        const add = wx.treatment === 'claimable' ? lost : beyond; // included: allowance already in the programme
        if (add > 0) { ov[id] = d0 + Math.round(add); raw[id] = (id in raw ? raw[id] : prep.baseDur(id)) + Math.round(add); }
      }
      wxDown[it] = down; wxClaim[it] = claim;
    }
    let res, crit;
    if (opts.rc) { res = airl(project, priority, { durOverride: ov }); crit = airlCritical(project, res); res = { ...res, EF: res.F }; }
    else { res = solveCPM(project, { durOverride: ov }); crit = res.critical; }
    // restore in-progress remaining durations for the next iteration
    for (let i = 0; i < modelled.length; i++) if (active[i]) byId.get(modelled[i]).remain = prep.baseDur(modelled[i]);
    for (const e of events) for (const id of e.acts) { const a = byId.get(id); if (a.status === 'Active') a.remain = prep.baseDur(id); }

    if (hr) {
      // the same draws on the hour grid; a milestone lengthened by a risk runs as a task for this iteration
      const d = {}, flip = [];
      for (const id in raw) {
        const u = hr.units(id, raw[id]); if (u == null) continue;
        const i = hr.idx.get(id), t = hr.net.tasks[i];
        d[i] = u;
        if (u > 0 && (t.type === 'start' || t.type === 'finish')) { flip.push([i, t.type]); t.type = 'task'; }
      }
      const h = solveTimeCpm(hr.net, { dur: d });
      for (const [i, ty] of flip) hr.net.tasks[i].type = ty;
      hFin[it] = h.ok ? h.finish : NaN;
    }
    tracked.forEach((id, k) => { finish[k][it] = res.EF[id]; });
    // the draw before rounding to whole days, so ties do not blur the measured rank correlation
    gMem.forEach((i, k) => { gDur[k][it] = Math.max(0, inverse(specs[i], U[i])); });
    for (const id of crit) if (id in critCount) critCount[id]++;
    for (let i = 0; i < modelled.length; i++) { dSum[i] += dur[i]; dSq[i] += dur[i] * dur[i]; dxT[i] += dur[i] * res.EF[term]; }
    events.forEach((e, k) => { if (fired[it * events.length + k] && e.acts.some(id => crit.has(id))) eventCrit[k]++; });
    merges.forEach((id, k) => { mergeEs[k][it] = res.ES ? res.ES[id] : res.S[id]; });
    const path = drivingPath(prep, res, term);
    const key = path.join('>');
    let pe = paths.get(key);
    if (!pe) { pe = { idx: paths.size, acts: path, count: 0 }; paths.set(key, pe); }
    pe.count++; pathOf[it] = pe.idx;
    if (costItems.length || events.length) {
      let ct = 0, cf = 0;
      for (const [id, ci] of costItems) {
        const b = prep.baseDur(id), a = byId.get(id);
        const sd = id in ov ? ov[id] : (a.status === 'Active' ? a.remain : a.dur);
        ct += (+ci.timeDep || 0) * (b > 0 ? sd / b : 1);
        if (+ci.fixed) cf += +ci.fixed * (1 + sample({ o: fixedLo, ml: 0, p: fixedHi }, rng));
      }
      costRisk[it] = evCost; costTime[it] = ct; costFixed[it] = cf;
      cost[it] = evCost + ct + cf;
      for (let i = 0; i < modelled.length; i++) dxC[i] += dur[i] * cost[it];
    }
    if ((it + 1) % every === 0 || it === N - 1) {
      const done = it + 1;
      const s = Array.from(finish[0].subarray(0, done)).sort((a, b) => a - b);
      conv.push({ n: done, p80: wdBefore(defCal, pct(s, 0.8)) });
      if (opts.onProgress) opts.onProgress(done, N);
    }
    if ((yield it + 1) === 'stop' && it + 1 < N) { stopped = it + 1; break; }
  }
  const n = stopped || N;
  if (stopped) { // cancelled: keep the iterations done so far
    const cut = a => a.slice(0, n);
    finish = finish.map(cut); cost = cut(cost); costRisk = cut(costRisk); costTime = cut(costTime); costFixed = cut(costFixed);
    wxDown = cut(wxDown); wxClaim = cut(wxClaim); fired = fired.slice(0, n * Math.max(1, events.length)); mergeEs = mergeEs.map(cut); pathOf = cut(pathOf); gDur = gDur.map(cut);
    const s = Array.from(finish[0]).sort((a, b) => a - b);
    if (!conv.length || conv[conv.length - 1].n !== n) conv.push({ n, p80: wdBefore(defCal, pct(s, 0.8)) });
  }
  const sigma = (s, q) => Math.sqrt(Math.max(0, q / n - (s / n) ** 2));
  const tF = Array.from(finish[0], f => wdBefore(defCal, f));
  const tMean = tF.reduce((a, b) => a + b, 0) / n;
  const tSd = Math.sqrt(tF.reduce((a, b) => a + (b - tMean) ** 2, 0) / n);
  const cMean = cost.reduce((a, b) => a + b, 0) / n, cSd = Math.sqrt(cost.reduce((a, b) => a + (b - cMean) ** 2, 0) / n);
  // Pearson correlation of a sampled duration with total cost (0 when either does not vary)
  const costCorr = i => { const sd = sigma(dSum[i], dSq[i]); return sd > 0 && cSd > 0 ? (dxC[i] / n - (dSum[i] / n) * cMean) / (sd * cSd) : 0; };
  return {
    ok: true, iterations: n, seed, correlation: useCorr && nGroups > 0, rc: !!opts.rc,
    ...(stopped ? { cancelled: { at: n, of: N } } : {}),
    hours: hr ? { unit: HOUR, det: hr.det, finish: Array.from(hFin.subarray(0, n)), source: opts.xer ? 'xer' : 'project' } : null,
    tracked, finish: finish.map(a => Array.from(a)), cost: Array.from(cost), costParts: { risk: Array.from(costRisk), time: Array.from(costTime), fixed: Array.from(costFixed) }, hasCost: costItems.length > 0 || events.some(e => e.cost),
    weather: wx ? { down: Array.from(wxDown), claim: Array.from(wxClaim), treatment: wx.treatment || 'included', acts: wxActs } : null,
    events: events.map((e, k) => ({ id: e.id, acts: e.acts, prob: e.prob, fired: countFired(fired, events.length, k, n), cruciality: eventCrit[k] / n })),
    firedBits: Array.from(fired),
    branches: branches.map((b, k) => ({ id: b.id, fired: branchFired[k] })),
    crit: Object.fromEntries(Object.entries(critCount).map(([id, c]) => [id, c / n])),
    durStats: modelled.map((id, i) => ({ id, mean: dSum[i] / n, sd: sigma(dSum[i], dSq[i]), costCorr: costCorr(i) })),
    projSdWd: tSd,
    paths: [...paths.values()].sort((a, b) => b.count - a.count).map(p => ({ acts: p.acts, index: p.count / n })),
    pathOf: Array.from(pathOf),
    groupDurs: Object.fromEntries(gMem.map((i, k) => [modelled[i], Array.from(gDur[k])])),
    merges: merges.map((id, k) => ({ id, es: Array.from(mergeEs[k]) })),
    conv,
  };
}

function countFired(bits, E, k, n) { let c = 0; for (let i = 0; i < n; i++) c += bits[i * E + k]; return c; }

// One call: prepare + run (what the worker does).
export function simulate(project, cfg, opts) {
  const g = simulateSteps(project, cfg, opts);
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}

// simulate() as a generator (see runSteps): the worker's time-sliced, cancellable form.
export function* simulateSteps(project, cfg, opts) {
  const prep = prepare(project, cfg);
  if (!prep.ok) return prep;
  const out = yield* runSteps(prep, opts);
  out.unmodelled = prep.unmodelled;
  out.modelled = prep.modelled;
  out.skipped = prep.skipped;
  out.names = Object.fromEntries(prep.project.activities.map(a => [a.id, a.name]));
  out.cal = prep.project.defaultCal;
  out.wdIdx = Array.from(prep.project.calendars[prep.project.defaultCal].idxBefore); // working days before day t
  out.det = { TF: prep.det.TF, EF: prep.det.EF, ES: prep.det.ES };
  out.fingerprint = runFingerprint(out);
  // F31: P80 without correlation from the same seed, when groups exist
  if (!out.cancelled && opts.withoutCorrelation !== false && (cfg.groups || []).length && opts.correlation !== false) {
    const plain = run(prepare(project, cfg), { ...opts, correlation: false, onProgress: null, hours: false });
    out.noCorr = { finish0: plain.finish[0] };
  }
  return out;
}
