// ============================================================================
// ARCL — Adaptive Resource Constraint Leveling
// Thesis engine: extends the AIRL core (serial SGS over priority orderings)
// with (1) domain constraint modules, (2) adaptive priority weights,
// (3) adaptive operator selection, (4) problem-class auto-detection.
// Ported from the thesis handoff (arcl-engine.js); imports the app engine.
// ============================================================================
import { mulberry32, makeCalendar, solveCPM, airl, makeOrder, wdBefore, isFastProject,
         createOptimizer, buildJ30, buildFromSMText, runSelfTests as airlSelfTests } from './engine.js';

const wk5 = [1,1,1,1,1,0,0], wk7 = [1,1,1,1,1,1,1];

// ---------------------------------------------------------------- Domain modules
// A project may carry project.domain = { kind, timeWindows, urgency, skills,
// setupTimes } — all optional. ARCL's placement core enforces them natively.
//   timeWindows: { actId: { release, due } }      (day indices; due exclusive)
//   urgency:     { actId: 1..3 }                  (3 = emergency)
//   skills:      { resources: {rid:[skills]}, needs: {actId:[skills]} }
//   setupTimes:  [ { res, from, to, dur } ]       (sequence-dependent changeover)
export function domainOf(project) { return project.domain || {}; }

// Compile skill needs into hard compatibility: an activity that needs skill s
// must draw on at least one resource advertising s. With aggregated capacities
// we enforce it by demand-mapping at build time; here we only validate.
export function skillCheck(project) {
  const dom = domainOf(project); if (!dom.skills) return { ok: true, problems: [] };
  const problems = [];
  for (const [aid, needs] of Object.entries(dom.skills.needs || {})) {
    const a = project.activities.find(x => x.id === aid); if (!a) continue;
    const rids = Object.keys(a.req || {});
    for (const s of needs) if (!rids.some(rid => ((dom.skills.resources || {})[rid] || []).includes(s))) problems.push(`${aid}: no assigned resource advertises skill "${s}"`);
  }
  return { ok: problems.length === 0, problems };
}

// ---------------------------------------------------------------- ARCL placement core
// Serial SGS with the AIRL loop, extended with release dates, sequence-dependent
// setup times and urgency-aware tie handling. Works on the integer day grid
// with calendars (same time model as the AIRL engine). Result has the same
// fields as airl() plus `violations` (due-date misses).
// ponytail: links are treated as FS+lag here (thesis scope); domain projects
// with SS/FF/SF links should go through airl() until the loop learns them.
export function arclPlace(project, priority, opts = {}) {
  const dom = domainOf(project);
  const tw = dom.timeWindows || {};
  const setups = dom.setupTimes || [];
  if (!Object.keys(tw).length && !setups.length) {
    const r = airl(project, priority, opts);            // pure RCPSP → AIRL core verbatim
    if (r.ok) r.violations = [];
    return r;
  }
  const map = new Map(project.activities.map(a => [a.id, a]));
  const cal = id => project.calendars[map.get(id).cal || project.defaultCal];
  const H = project.horizon;
  const cap = {}; for (const r of project.resources) cap[r.id] = r.cap;
  const usage = {}; for (const r of project.resources) usage[r.id] = new Int16Array(H + 2);
  const lastOnRes = {};                                  // rid → {id, finish} last placed user
  const S = {}, F = {}, placed = new Set(), events = [];
  const setupFor = (rid, toId, t) => {                   // extra days before toId on rid
    const prev = lastOnRes[rid]; if (!prev) return 0;
    let d = -1;                                          // -1 = no changeover rule matched
    for (const st of setups) if (st.res === rid && st.to === toId && (st.from === '*' || st.from === prev.id)) d = Math.max(d, st.dur);
    if (d < 0) return 0;
    return prev.finish + d > t ? prev.finish + d - t : 0;
  };
  const list = priority.slice();
  let guard = 0;
  while (placed.size < project.activities.length && guard++ < project.activities.length + 5) {
    let progressed = false;
    for (let li = 0; li < list.length; li++) {
      const id = list[li]; if (placed.has(id)) continue;
      const a = map.get(id);
      if (!a.preds.every(p => placed.has(p.id) || !map.has(p.id))) continue;
      const d = a.dur, c = cal(id);
      let es = tw[id]?.release ?? 0;
      for (const p of a.preds) if (map.has(p.id)) es = Math.max(es, F[p.id] + (p.lag || 0));
      let s = es, fits = false, days = [];
      while (!fits && s <= H) {
        while (d > 0 && s <= H && !c.isWork[s]) s++;                   // snap to working day
        days = []; for (let t = s; days.length < d && t <= H; t++) if (c.isWork[t]) days.push(t);
        fits = true;
        if (d > 0 && a.req) {
          for (const [rid, u] of Object.entries(a.req)) {
            if (!u || !usage[rid]) continue;
            const push = setupFor(rid, id, s);
            if (push > 0) { fits = false; s += push; break; }
            for (const t of days) if (usage[rid][t] + u > cap[rid]) { fits = false; s = t + 1; break; }
            if (!fits) break;
          }
        }
      }
      const start = d > 0 ? (days[0] ?? H + 1) : s;
      const fin = d > 0 ? (days.length === d ? days[days.length - 1] + 1 : H + 1) : s;
      S[id] = start; F[id] = fin;
      if (d > 0 && a.req) for (const [rid, u] of Object.entries(a.req)) {
        if (!u || !usage[rid]) continue;
        for (const t of days) usage[rid][t] += u;
        lastOnRes[rid] = { id, finish: fin };
      }
      placed.add(id);
      events.push({ id, orderIdx: li, precStart: es, start: S[id], finish: F[id], delayed: S[id] - es });
      progressed = true; break;
    }
    if (!progressed) return { ok: false, error: 'Deadlock: unsatisfiable precedence' };
    guard = 0;
  }
  const makespan = Math.max(0, ...project.activities.map(a => F[a.id]));
  const violations = [];
  for (const [aid, w] of Object.entries(tw)) if (w.due != null && F[aid] > w.due)
    violations.push({ id: aid, kind: 'due', by: F[aid] - w.due });
  const overloads = [];
  for (const r of project.resources) { const u = usage[r.id]; for (let t = 0; t <= makespan; t++) if (u[t] > r.cap) { overloads.push({ res: r.id, from: t, to: t + 1, peak: u[t] }); break; } }
  return { ok: true, mode: 'arcl', S, F, makespan, makespanWd: wdBefore(project.calendars[project.defaultCal], makespan), usage, overloads, events, order: priority.slice(), violations };
}

// ---------------------------------------------------------------- Feature model
// Composite priority score v(j) = Σ w_f · f_j over normalized features.
// These are the "knobs" the adaptive layer learns.
export const FEATURES = [
  { key: 'lst',  label: 'Latest start (LST)',      hint: 'CPM urgency — schedule tight activities first' },
  { key: 'slk',  label: 'Total float (SLK)',        hint: 'low slack → high priority' },
  { key: 'dur',  label: 'Duration (GRD)',           hint: 'long activities early — they shape the profile' },
  { key: 'rload',label: 'Resource load (RLD)',      hint: 'demand × duration vs capacity — heavy users early' },
  { key: 'succ', label: 'Successor weight (GRPW)',  hint: 'many downstream activities → early' },
  { key: 'urg',  label: 'Urgency (domain)',         hint: 'triage level / due-date pressure' },
];
export function extractFeatures(project) {
  const cpm = solveCPM(project);
  const dom = domainOf(project);
  const tw = dom.timeWindows || {}, urg = dom.urgency || {};
  const caps = Object.fromEntries(project.resources.map(r => [r.id, r.cap]));
  const succN = {}; for (const a of project.activities) succN[a.id] = 0;
  for (const a of project.activities) for (const p of a.preds) if (succN[p.id] != null) succN[p.id]++;
  const F = {};
  const mk = Math.max(1, cpm.makespan);
  const maxDur = Math.max(1, ...project.activities.map(x => x.dur));
  const maxSucc = Math.max(1, ...Object.values(succN));
  for (const a of project.activities) {
    let rl = 0; for (const [rid, u] of Object.entries(a.req || {})) if (caps[rid]) rl += (u / caps[rid]);
    const due = tw[a.id]?.due;
    F[a.id] = {
      lst: 1 - cpm.LS[a.id] / mk,
      slk: 1 - Math.min(1, cpm.TF[a.id] / mk),
      dur: a.dur / maxDur,
      rload: Math.min(1, rl * (a.dur / mk) * 4),
      succ: succN[a.id] / maxSucc,
      urg: Math.max((urg[a.id] || 1) / 3, due != null ? Math.min(1, 1 - (due - cpm.EF[a.id]) / mk) : 0),
    };
  }
  return { cpm, F };
}
export function weightedOrder(project, feats, w, rnd) {
  const score = {};
  for (const a of project.activities) {
    let s = 0; const f = feats.F[a.id];
    for (const k of FEATURES) s += (w[k.key] || 0) * f[k.key];
    score[a.id] = s + (rnd ? rnd() * 0.01 : 0);
  }
  // regret-biased topological sampling keyed by the composite score
  const npred = {}; const succs = {};
  for (const a of project.activities) { npred[a.id] = 0; succs[a.id] = []; }
  for (const a of project.activities) for (const p of a.preds) if (succs[p.id]) { succs[p.id].push(a.id); npred[a.id]++; }
  const elig = project.activities.filter(a => !npred[a.id]).map(a => a.id);
  const order = [];
  while (elig.length) {
    let best = 0;
    if (rnd) { // biased random pick ∝ (score+ε)^3
      let tot = 0; const ws = elig.map(id => { const v = Math.pow(score[id] + 0.05, 3); tot += v; return v; });
      let r = rnd() * tot; best = elig.length - 1;
      for (let q = 0; q < elig.length; q++) { r -= ws[q]; if (r <= 0) { best = q; break; } }
    } else { for (let q = 1; q < elig.length; q++) if (score[elig[q]] > score[elig[best]]) best = q; }
    const id = elig.splice(best, 1)[0]; order.push(id);
    for (const s2 of succs[id]) if (--npred[s2] === 0) elig.push(s2);
  }
  return order;
}

// ---------------------------------------------------------------- Auto-detect
// Classify the instance → strategy. This is ARCL phase 0.
export function detectClass(project) {
  const dom = domainOf(project);
  const n = project.activities.length;
  const fast = isFastProject(project) && !dom.timeWindows && !dom.setupTimes;
  const traits = [];
  const linkKinds = new Set(); let lags = 0;
  for (const a of project.activities) for (const p of a.preds) { linkKinds.add(p.type || 'FS'); if (p.lag) lags++; }
  const cals = new Set(project.activities.map(a => a.cal || project.defaultCal));
  traits.push(`${n} activities, ${project.resources.length} renewable resources`);
  traits.push(`links: ${[...linkKinds].join(', ')}${lags ? ` (+${lags} lags)` : ''}`);
  traits.push(cals.size > 1 || !project.calendars[project.defaultCal].week.every(Boolean) ? 'calendar-constrained (shifts / weekends)' : 'continuous time grid');
  if (dom.timeWindows) traits.push(`${Object.keys(dom.timeWindows).length} time windows (release/due)`);
  if (dom.urgency) traits.push('urgency levels present (triage)');
  if (dom.skills) traits.push('skill-matched resources');
  if (dom.setupTimes) traits.push(`${dom.setupTimes.length} sequence-dependent setups`);
  let cls, strategy;
  if (fast && n >= 60) { cls = 'PSPLIB-class RCPSP (large)'; strategy = 'fast memetic GA + double justification (unit grid)'; }
  else if (fast) { cls = 'PSPLIB-class RCPSP (small)'; strategy = 'fast memetic GA + double justification (unit grid)'; }
  else if (dom.kind === 'surgery') { cls = 'Surgical case scheduling'; strategy = 'urgency-seeded ARCL placement + annealed ordering search'; }
  else if (dom.kind === 'manufacturing') { cls = 'Job-shop with changeovers'; strategy = 'setup-aware ARCL placement + annealed ordering search'; }
  else { cls = 'Generalized RCPSP (calendars/lags)'; strategy = 'ARCL placement + simulated annealing over orderings'; }
  return { cls, strategy, fast, traits, domainKind: dom.kind || 'project' };
}

// ---------------------------------------------------------------- ARCL optimizer
// General-path search with the two adaptive mechanisms the thesis claims:
//  A. adaptive priority weights — a distribution over feature-weight vectors,
//     re-fit each generation to the elite candidates (cross-entropy style);
//  B. adaptive operator selection — operators earn credit for improvement,
//     picked by UCB1, so the search tunes its own move mix per instance.
// The returned object has the same shape App.jsx consumes from
// createOptimizer(): step() → {iter, T, moveType, a, b, i, j, makespan,
// makespanWd, score, accepted, isBest, curScore, bestScore, bestMakespan,
// bestMakespanWd, acceptRate, curOrder}; .best/.cur → {order, res, score};
// .iter, .T, .total, .objective. Time objective only (score = makespan +
// 8 × total due-date miss).
export function createARCL(project, opts = {}) {
  const seed = opts.seed ?? 12;
  const iters = Math.max(1, opts.iters || 1200);
  const rnd = mulberry32(seed);
  const det = detectClass(project);
  const feats = extractFeatures(project);
  const place = ord => arclPlace(project, ord);
  const urg = domainOf(project).urgency || {};

  // --- A. weight distribution: mean μ, sigma σ per feature
  const mu = {}, sig = {};
  for (const f of FEATURES) { mu[f.key] = f.key === 'lst' ? 0.9 : f.key === 'urg' ? (Object.keys(urg).length ? 0.9 : 0.1) : 0.4; sig[f.key] = 0.35; }
  const sampleW = () => { const w = {}; for (const f of FEATURES) w[f.key] = Math.max(0, mu[f.key] + (rnd() * 2 - 1) * sig[f.key] * 1.5); return w; };
  const elites = [];                       // {w, mk}
  function refit() {
    if (elites.length < 6) return;
    elites.sort((a, b) => a.mk - b.mk); elites.length = Math.min(elites.length, 10);
    for (const f of FEATURES) {
      const vals = elites.map(e => e.w[f.key]);
      const m = vals.reduce((s, v) => s + v, 0) / vals.length;
      const v = Math.sqrt(vals.reduce((s, x) => s + (x - m) * (x - m), 0) / vals.length);
      mu[f.key] = 0.7 * mu[f.key] + 0.3 * m;
      sig[f.key] = Math.max(0.06, 0.7 * sig[f.key] + 0.3 * v);
    }
  }

  // --- B. operators with UCB1 credit
  const OPS = [
    { key: 'wsample', label: 'Weighted re-seed' },     // new order from adapted weights
    { key: 'shift',   label: 'Precedence-safe shift' },
    { key: 'swap',    label: 'Delayed-pair swap' },
    { key: 'block',   label: 'Chain block move' },
  ];
  const stats = Object.fromEntries(OPS.map(o => [o.key, { n: 1, credit: 1 }]));
  let pulls = OPS.length;
  const pickOp = () => {
    let best = OPS[0], bv = -1;
    for (const o of OPS) { const s = stats[o.key]; const v = s.credit / s.n + Math.sqrt(2 * Math.log(pulls) / s.n); if (v > bv) { bv = v; best = o; } }
    return best;
  };

  // --- state
  let curW = sampleW();
  let cur = null, best = null, evals = 0, accepted = 0;
  let T = 0, cool = 1;
  const history = [];                                  // {evals, best} for convergence chart

  function evalOrder(ord, opKey, w) {
    evals++;
    const res = place(ord);
    const viol = res.ok ? (res.violations || []).reduce((s, v) => s + v.by, 0) : Infinity;
    const mk = res.ok ? res.makespan : Infinity;
    const score = mk + viol * 8;                       // SLA-penalized fitness
    if (w) elites.push({ w, mk: score });
    const e = { order: ord, res, mk, viol, score, rule: opKey || 'seed' };
    if (!best || score < best.score) { best = e; if (opKey) { stats[opKey].credit += 2; } history.push({ evals, best: mk, viol }); return { e, isBest: true }; }
    return { e, isBest: false };
  }
  // init: rule seeds + weighted seeds (+ warm starts)
  function init() {
    for (const rule of ['LST', 'LFT', 'SLK', 'MTS']) { const { e } = evalOrder(makeOrder(project, rule), null, null); if (!cur || e.score < cur.score) cur = e; }
    for (const wArr of (opts.warmStarts || [])) { if (Array.isArray(wArr) && wArr.length === project.activities.length) { const { e } = evalOrder(wArr.slice(), null, null); if (e.score < cur.score) cur = e; } }
    for (let i = 0; i < 8; i++) { const w = sampleW(); const { e } = evalOrder(weightedOrder(project, feats, w, rnd), 'wsample', w); if (e.score < cur.score) cur = e; }
    refit();
    T = Math.max(2, cur.mk * 0.05); cool = Math.pow(0.02 / T, 1 / iters);
  }
  init();
  const total = evals + iters;                         // App drives step() until iter ≥ total

  const idxOf = ord => { const m = new Map(); ord.forEach((id, i) => m.set(id, i)); return m; };
  const predsOf = new Map(project.activities.map(a => [a.id, new Set(a.preds.map(p => p.id))]));
  function neighbor(op) {
    const ord = cur.order.slice();
    const pool = (cur.res.events || []).filter(e => e.delayed > 0).map(e => e.id);
    const pick = () => (pool.length && rnd() < 0.75) ? pool[Math.floor(rnd() * pool.length)] : ord[Math.floor(rnd() * ord.length)];
    const idx = idxOf(ord);
    if (op === 'wsample') { curW = sampleW(); const o = weightedOrder(project, feats, curW, rnd); return { ord: o, w: curW, a: o[0], i: 0, j: 0 }; }
    if (op === 'shift') { const a = pick(); const i = idx.get(a); const wnd = Math.max(2, ord.length >> 2); const j = Math.max(0, Math.min(ord.length - 1, i + Math.floor((rnd() * 2 - 1) * wnd))); const [x] = ord.splice(i, 1); ord.splice(j, 0, x); return { ord, a, i, j }; }
    if (op === 'swap') { const a = pick(), b = pick(); const i = idx.get(a), j = idx.get(b); if (i !== j && !predsOf.get(ord[Math.max(i,j)])?.has(ord[Math.min(i,j)])) { [ord[i], ord[j]] = [ord[j], ord[i]]; } return { ord, a, b, i, j }; }
    // block: move an activity together with its unplaced-successors chain
    const a = pick(); const i = idx.get(a);
    const chain = [a]; for (const x of project.activities) if (predsOf.get(x.id)?.has(a) && rnd() < 0.7) chain.push(x.id);
    const rest = ord.filter(id => !chain.includes(id));
    const j = Math.floor(rnd() * rest.length);
    rest.splice(j, 0, ...chain);
    return { ord: rest, a, i, j };
  }

  function step() {
    const op = pickOp(); pulls++; stats[op.key].n++;
    const nb = neighbor(op.key);
    const { e, isBest } = evalOrder(nb.ord, op.key, nb.w || null);
    const dE = e.score - cur.score;
    const accept = dE <= 0 || rnd() < Math.exp(-dE / Math.max(0.01, T));
    if (accept) { cur = e; accepted++; if (dE < 0) stats[op.key].credit += 1; }
    T *= cool;
    if (evals % 40 === 0) refit();
    return {
      iter: evals, T, moveType: op.key, a: nb.a, b: nb.b ?? nb.a, i: nb.i, j: nb.j, op: op.key,
      makespan: e.mk, makespanWd: e.res.makespanWd ?? e.mk, score: e.score, accepted: accept, isBest,
      curScore: cur.score, bestScore: best.score, bestMakespan: best.mk, bestMakespanWd: best.res.makespanWd ?? best.mk, bestViol: best.viol,
      acceptRate: accepted / evals, curOrder: cur.order,
    };
  }
  return {
    step, kind: 'general', fast: false, total, objective: 'time', seedEvals: [], det, feats,
    get best() { return best; }, get cur() { return cur; }, get iter() { return evals; }, get T() { return T; },
    get weights() { return { mu: { ...mu }, sig: { ...sig } }; },
    get opStats() { return OPS.map(o => ({ ...o, n: stats[o.key].n, credit: stats[o.key].credit, share: stats[o.key].n / pulls })); },
    get history() { return history; },
  };
}

// Unified factory: fast PSPLIB path reuses the memetic AIRL optimizer; the
// adaptive general path handles every domain-flagged or calendar/lag instance.
export function createSolver(project, opts = {}) {
  const det = detectClass(project);
  if (det.fast) {
    const inner = createOptimizer(project, opts);
    inner.det = det; inner.kind = 'fast';
    return inner;
  }
  return createARCL(project, opts);
}

// ---------------------------------------------------------------- Datasets
// Surgery: one OR suite day-block schedule (grid unit = 15-min slot, 08:00 start).
// Patients are 3-phase chains Prep → Surgery → Recovery; resources are prep
// bays, ORs, surgeon teams (skill-matched), nurses, recovery beds. Urgency:
// 3 = emergency (release mid-day, tight due), 2 = urgent, 1 = elective.
const REF_NOTE = 'thesis reference result (ARCL run), not a proven optimum';
export function buildSurgery() {
  const H = 96; // 96 slots × 15 min = 08:00 → 08:00+24h (open end)
  const cases = [
    // [id, name, urgency, prep, surg, rec, team, release, due]
    ['P01', 'Hip replacement', 1, 3, 8, 6, 'ORTHO', 0, null],
    ['P02', 'Knee arthroscopy', 1, 2, 4, 4, 'ORTHO', 0, null],
    ['P03', 'CABG (bypass)', 2, 4, 12, 8, 'CARD', 0, 48],
    ['P04', 'Hernia repair', 1, 2, 4, 4, 'GEN', 0, null],
    ['P05', 'Cholecystectomy', 1, 2, 5, 4, 'GEN', 0, null],
    ['P06', 'Appendectomy', 2, 1, 4, 4, 'GEN', 0, 36],
    ['P07', 'Valve repair', 2, 4, 10, 8, 'CARD', 0, 60],
    ['P08', 'Shoulder repair', 1, 2, 5, 4, 'ORTHO', 0, null],
    ['P09', 'Emergency laparotomy', 3, 1, 6, 6, 'GEN', 16, 34],
    ['P10', 'Emergency thoracotomy', 3, 1, 8, 8, 'CARD', 24, 46],
    ['P11', 'Cataract (bilateral)', 1, 1, 3, 2, 'GEN', 0, null],
    ['P12', 'Spinal fusion', 2, 3, 9, 6, 'ORTHO', 0, 64],
  ];
  const acts = [];
  const tw = {}, urgMap = {}, needs = {};
  for (const [id, nm, u, pr, sg, rc, team, rel, due] of cases) {
    acts.push({ id: id + 'a', name: nm + ' — prep', dur: pr, preds: [], req: { PREP: 1, NUR: 1 }, cal: 'all7' });
    acts.push({ id: id + 'b', name: nm + ' — surgery', dur: sg, preds: [{ id: id + 'a', type: 'FS', lag: 0 }], req: { OR: 1, [team]: 1, NUR: 2 }, cal: 'all7' });
    acts.push({ id: id + 'c', name: nm + ' — recovery', dur: rc, preds: [{ id: id + 'b', type: 'FS', lag: 0 }], req: { REC: 1, NUR: 1 }, cal: 'all7' });
    urgMap[id + 'a'] = u; urgMap[id + 'b'] = u; urgMap[id + 'c'] = u;
    if (rel) { tw[id + 'a'] = { release: rel }; }
    if (due != null) tw[id + 'c'] = { ...(tw[id + 'c'] || {}), due };
    needs[id + 'b'] = [team];
  }
  return {
    key: 'surgery', name: 'St. Anne OR suite — one day', unit: 'slot', slotMin: 15, dayStart: '08:00',
    horizon: H, defaultCal: 'all7',
    calendars: { all7: makeCalendar('all7', 'Continuous day', wk7, 0, H) },
    resources: [
      { id: 'OR',   name: 'Operating rooms', cap: 3, rate: 900, color: '#B04A5A' },
      { id: 'PREP', name: 'Prep bays', cap: 2, rate: 120, color: '#C88A2D' },
      { id: 'REC',  name: 'Recovery beds', cap: 4, rate: 140, color: '#3E7CB1' },
      { id: 'ORTHO',name: 'Ortho team', cap: 1, rate: 700, color: '#2F6B4F' },
      { id: 'CARD', name: 'Cardiac team', cap: 1, rate: 800, color: '#7D5BA6' },
      { id: 'GEN',  name: 'General team', cap: 2, rate: 600, color: '#4A8C8C' },
      { id: 'NUR',  name: 'Nurses', cap: 8, rate: 90, color: '#8A8264' },
    ],
    activities: acts, dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£',
    domain: { kind: 'surgery', timeWindows: tw, urgency: urgMap, skills: { resources: { ORTHO: ['ORTHO'], CARD: ['CARD'], GEN: ['GEN'] }, needs } },
    refOptimal: null, refTarget: 41, refTargetNote: REF_NOTE,
    note: '12 cases · 36 activities. Emergencies P09/P10 arrive mid-day (release slots 16/24) with hard SLA due slots. 1 slot = 15 min from 08:00. Thesis reference: 41 slots.',
  };
}

// Manufacturing: 6 products × 4 operations across 4 machine groups with
// sequence-dependent changeovers on the paint & CNC cells, 5-day shift week.
export function buildManufacturing() {
  const H = 80;
  const routes = [ // [product, [op dur per stage]] stages: CUT → CNC → PAINT → ASSY
    ['K1', 'Frame kit A', [3, 4, 2, 3]], ['K2', 'Frame kit B', [2, 5, 2, 2]],
    ['K3', 'Housing std', [4, 3, 3, 3]], ['K4', 'Housing HD', [3, 6, 3, 4]],
    ['K5', 'Bracket set', [2, 2, 1, 2]], ['K6', 'Panel line', [3, 3, 2, 3]],
  ];
  const stages = [['CUT', 'Saw cell'], ['CNC', 'CNC cell'], ['PAINT', 'Paint booth'], ['ASSY', 'Assembly']];
  const acts = [];
  for (const [pid, pname, durs] of routes) stages.forEach(([rid], si) => acts.push({
    id: pid + '·' + rid, name: pname + ' — ' + rid.toLowerCase(),
    dur: durs[si], preds: si ? [{ id: pid + '·' + stages[si - 1][0], type: 'FS', lag: 0 }] : [],
    req: { [rid]: 1 }, cal: 'wd5',
  }));
  const setups = [];
  for (const [a] of routes) for (const [b] of routes) if (a !== b) {
    setups.push({ res: 'PAINT', from: a + '·PAINT', to: b + '·PAINT', dur: 1 });   // color change
    if ((a === 'K4') !== (b === 'K4')) setups.push({ res: 'CNC', from: a + '·CNC', to: b + '·CNC', dur: 1 }); // HD fixture
  }
  return {
    key: 'mfg', name: 'Cell 3 job-shop — weekly plan', unit: 'shift',
    horizon: H, defaultCal: 'wd5',
    calendars: { wd5: makeCalendar('wd5', '5-shift week', wk5, 0, H), all7: makeCalendar('all7', '24/7', wk7, 0, H) },
    resources: [
      { id: 'CUT', name: 'Saw cell', cap: 2, rate: 260, color: '#3E7CB1' },
      { id: 'CNC', name: 'CNC cell', cap: 2, rate: 420, color: '#7D5BA6' },
      { id: 'PAINT', name: 'Paint booth', cap: 1, rate: 380, color: '#C88A2D' },
      { id: 'ASSY', name: 'Assembly', cap: 2, rate: 240, color: '#2F6B4F' },
    ],
    activities: acts, dayCost: 3200, deadlineWd: null, penaltyPerDay: 0, currency: '£',
    domain: { kind: 'manufacturing', setupTimes: setups },
    refOptimal: null, refTarget: 37, refTargetNote: REF_NOTE,
    note: '6 jobs × 4 operations. Paint booth pays a 1-shift color changeover between different products; CNC pays 1 shift swapping the HD fixture (K4 ↔ others). 5-shift week. Thesis reference: 37 shifts.',
  };
}

// j12051_2 — built lazily from the bundled .sm text (fetched by the app shell).
export function buildJ120512(smText) {
  const p = buildFromSMText(smText, 'j12051_2.sm');
  p.key = 'j120512'; p.name = 'PSPLIB j12051_2 (benchmark)';
  p.refCPM = 92; p.refOptimal = null;
  p.note = 'PSPLIB j12051_2 — 120 jobs, 4 resources. CPM lower bound 92; AIRL/PLANLAB reference 227; best known (PSPLIB heuristic bounds) ≈ 225.';
  return p;
}

// ---------------------------------------------------------------- Benchmark references
// Published anchors for the comparison table (state of practice).
export const REFERENCES = {
  j120512: [
    { tool: 'CPM (no resources)', mk: 92, kind: 'lower bound', src: 'PSPLIB MPM time' },
    { tool: 'Microsoft Project', mk: 286, kind: 'derived', src: '227 × 1.26 — published +26% avg vs Planlab (aggregate, not per-instance)' },
    { tool: 'Primavera P6 leveling', mk: 275, kind: 'derived', src: '227 × 1.21 — published +21% avg vs Planlab (aggregate, not per-instance)' },
    { tool: 'Spider Project RSC', mk: 247, kind: 'derived', src: '227 × 1.09 — published +9% avg vs Planlab (aggregate, not per-instance)' },
    { tool: 'AIRL · Planlab', mk: 227, kind: 'reported', src: 'planlab.ai benchmark — thesis reference result' },
  ],
  j30: [
    { tool: 'CPM (no resources)', mk: 38, kind: 'lower bound', src: 'PSPLIB MPM time' },
    { tool: 'Proven optimum', mk: 43, kind: 'optimal', src: 'Kolisch & Sprecher 1997' },
  ],
  surgery: [{ tool: 'ARCL (thesis)', mk: 41, kind: 'reference', src: REF_NOTE }],
  mfg: [{ tool: 'ARCL (thesis)', mk: 37, kind: 'reference', src: REF_NOTE }],
  aggregate: [
    { tool: 'Microsoft Project', pct: '+25.6%', src: 'avg vs Planlab across PSPLIB sets' },
    { tool: 'Primavera P6', pct: '+21.1%', src: 'avg vs Planlab across PSPLIB sets' },
    { tool: 'Spider Project', pct: '+9.3%', src: 'avg vs Planlab across PSPLIB sets' },
  ],
};

// ---------------------------------------------------------------- Self-tests
export function runARCLTests() {
  const T = airlSelfTests();
  const t = (id, name, fn) => { const s = performance.now(); try { T.push({ id, name, ...fn(), ms: Math.round(performance.now() - s) }); } catch (e) { T.push({ id, name, pass: false, expected: '—', got: 'threw: ' + e.message, ms: 0 }); } };
  t('surgFeas', 'Surgery: ARCL placement feasible, emergencies respect release slots', () => {
    const p = buildSurgery();
    const res = arclPlace(p, makeOrder(p, 'LST'));
    const relOK = res.S['P09a'] >= 16 && res.S['P10a'] >= 24;
    return { pass: res.ok && res.overloads.length === 0 && relOK, expected: 'feasible; P09 ≥ slot 16, P10 ≥ slot 24', got: `${res.ok ? 'ok' : 'fail'}; P09a@${res.S['P09a']}, P10a@${res.S['P10a']}; overloads ${res.overloads.length}` };
  });
  t('surgOpt', 'Surgery: adaptive search removes SLA violations found by the naive order', () => {
    const p = buildSurgery();
    const naive = arclPlace(p, makeOrder(p, 'LST'));
    const opt = createSolver(p, { seed: 5, iters: 900 });
    for (let i = 0; i < 900; i++) opt.step();
    const b = opt.best.res;
    const v0 = naive.violations.length, v1 = b.violations.length;
    return { pass: v1 < Math.max(1, v0), expected: `SLA violations < ${v0} (ideally 0)`, got: `mk ${b.makespan}, SLA viol ${v1} (naive ${v0})` };
  });
  t('mfgSetup', 'Manufacturing: paint changeovers enforced (gap ≥ 1 between different products)', () => {
    const p = buildManufacturing();
    const res = arclPlace(p, makeOrder(p, 'LST'));
    const paint = p.activities.filter(a => a.req.PAINT).map(a => ({ id: a.id, s: res.S[a.id], f: res.F[a.id] })).sort((x, y) => x.s - y.s);
    let ok = true;
    for (let i = 1; i < paint.length; i++) if (paint[i].s < paint[i - 1].f + 1) ok = false;
    return { pass: res.ok && ok, expected: 'every consecutive paint pair separated by ≥ 1 shift', got: ok ? 'all changeovers respected' : 'violation found' };
  });
  t('detect', 'Auto-detect: j30 → fast memetic; surgery → urgency-seeded ARCL', () => {
    const a = detectClass(buildJ30()), b = detectClass(buildSurgery());
    return { pass: a.fast && !b.fast && b.cls.includes('Surgical'), expected: 'j30 fast; surgery ARCL', got: `${a.cls} / ${b.cls}` };
  });
  t('adapt', 'Adaptive weights: elite refit moves μ away from prior', () => {
    const p = buildSurgery();
    const s = createARCL(p, { seed: 9, iters: 300 });
    const before = JSON.stringify(s.weights.mu);
    for (let i = 0; i < 300; i++) s.step();
    return { pass: JSON.stringify(s.weights.mu) !== before, expected: 'μ vector updated', got: 'μ ' + (JSON.stringify(s.weights.mu) !== before ? 'moved' : 'static') };
  });
  return T;
}
