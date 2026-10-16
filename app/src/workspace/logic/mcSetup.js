// F66 Monte Carlo setup, results and risk views. The simulation is src/analysis/risk/mc.js (seeded, block-based, the same result for any worker
// count); this module turns the setup stored in project.ext.F66 into a run (payload), and a result into the views and edits of the F66
// window. Pure functions: an edit returns a new project, so a window commits it with one api.commit (one undo step).
import * as E from '../../engine/engine.js';
import { inverse, pct } from '../../analysis/risk/sample.js';
import { expandTemplate } from '../../analysis/risk/uncertainty.js';
import { clampIterations, DEFAULT_ITERATIONS, startSimulation } from '../../analysis/risk/mcPool.js';
import { BLOCK } from '../../analysis/risk/mc.js';
import { impactBand } from '../../analysis/risk/register.js';
import { ssiTornado, crucialityTornado, costTornado, wdAt, convergence } from '../../analysis/risk/sensitivity.js';
import { scatterSample } from '../../analysis/risk/jcl.js';
import { fnv1a } from '../../analysis/risk/fingerprint.js';
import { hasPost } from '../../analysis/risk/qsra.js';
import { spiderOf, isEmpty as spiderEmpty, compileEvents } from '../../analysis/risk/spiderRisk.js';
import { finishTriples, actCost, setDur, scenOf } from './riskScenarios.js';

export const MODES = ['sched', 'rcs', 'none'];
export const DIST_LABELS = { tri: 'Triangle', pert: 'Beta (PERT)', logn: 'Log-normal', uni: 'Uniform' };
export const FIELDS = ['duration', 'cost', 'volume', 'productivity'];
/** The Setup "Defaults" button: the run settings back to their defaults; the inputs, events, groups, runs and trends the user built are kept. */
export const DEFAULTS_PATCH = () => ({ mode: DEFAULT.mode, base: DEFAULT.base, tpl: { ...DEFAULT.tpl }, dist: DEFAULT.dist, iterations: DEFAULT.iterations, seed: DEFAULT.seed, corr: { ...DEFAULT.corr }, fieldDist: {}, select: null, stop: { ...DEFAULT.stop } });
/** Which of the four Spider fields the simulation really samples. Cost follows the sampled duration; volume and productivity are not sampled. */
export const FIELD_SUPPORT = { duration: 'sampled', cost: 'derived', volume: 'none', productivity: 'none' };

// ------------------------------------------------------------------ stored setup
const DEFAULT = {
  mode: 'sched', basic: 'ml', base: 'scenarios', tpl: { lo: 0.9, hi: 1.4, minDur: 3 }, dist: 'tri', iterations: DEFAULT_ITERATIONS, seed: 42,
  corr: { fields: true, groups: true, resources: false }, fieldDist: {}, select: null, inputs: {}, events: [], groups: [],
  limits: { upper: 20, average: 8 }, classes: [80, 60, 40, 20], runs: [], trends: [],
  stop: { on: false, tolWd: 1 },   // QSR-002: end the run when P80 has converged (mc.js Aggregator); off = the run ends at the iteration cap
};
/** ext.F66 normalised (every field present, numbers clamped). */
export function setupOf(project) {
  const x = (project.ext && project.ext.F66) || {};
  const s = { ...DEFAULT, ...x, tpl: { ...DEFAULT.tpl, ...x.tpl }, corr: { ...DEFAULT.corr, ...x.corr }, limits: { ...DEFAULT.limits, ...x.limits }, stop: { ...DEFAULT.stop, ...x.stop } };
  if (!MODES.includes(s.mode)) s.mode = 'sched';
  if (!THREE.includes(s.basic)) s.basic = 'ml';
  if (!['scenarios', 'template', 'manual'].includes(s.base)) s.base = 'scenarios';
  if (!DIST_LABELS[s.dist]) s.dist = 'tri';
  s.fieldDist = Object.fromEntries(Object.entries(s.fieldDist || {}).filter(([f, d]) => FIELDS.includes(f) && DIST_LABELS[d]));
  s.iterations = clampIterations(s.iterations) || DEFAULT_ITERATIONS;
  s.seed = Number.isFinite(+s.seed) ? Math.trunc(+s.seed) : DEFAULT.seed;
  s.events = (s.events || []).map(e => ({ ...e })); s.groups = (s.groups || []).map(g => ({ ...g })); s.runs = [...(s.runs || [])]; s.trends = [...(s.trends || [])];
  return s;
}

// ------------------------------------------------------------------ inputs and configuration
/** One three-point input per activity: { id: { o, ml, p, dist, basis } }, and why an activity was left out. */
export function inputsOf(project, setup = setupOf(project)) {
  let raw = {}; const skipped = [];
  if (setup.base === 'template') raw = expandTemplate(project, setup.tpl);
  else if (setup.base === 'manual') raw = { ...setup.inputs };
  else {
    const tr = finishTriples(project).acts;
    for (const a of project.activities) {
      const d = tr[a.id] && tr[a.id].dur;
      if (!d || d.o == null || d.p == null || a.status === 'Complete' || a.kind === 'LOE') continue;
      if (d.o > d.ml || d.p < d.ml) { skipped.push({ id: a.id, reason: 'order' }); continue; }
      if (d.p > d.o) raw[a.id] = { o: d.o, ml: d.ml, p: d.p, dist: 'tri', basis: 'scenarios' };
    }
  }
  const sel = setup.select ? new Set(setup.select) : null, out = {};
  for (const [id, r] of Object.entries(raw)) if (!sel || sel.has(id)) out[id] = { ...r, dist: r.dist && DIST_LABELS[r.dist] ? r.dist : setup.dist };
  return { inputs: out, skipped };
}
/** Setup events plus the events of the Spider risk objects (trigger states, calendar exceptions of common risks). Without them: setup.events itself. */
export function spiderEvents(project, setup) {
  const sp = spiderOf(setup);
  if (spiderEmpty(sp)) return setup.events;
  return [...setup.events, ...compileEvents(sp, project)];
}
/** The mc.js configuration: duration inputs, risk events (percent -> fraction), correlation groups, time-dependent cost per activity. */
export function buildCfg(project, setup = setupOf(project)) {
  const { inputs } = inputsOf(project, setup), items = {};
  for (const a of project.activities) { const c = a.status === 'Complete' ? 0 : actCost(project, a); if (c > 0) items[a.id] = { timeDep: c, fixed: 0 }; }
  return {
    inputs,
    events: spiderEvents(project, setup).filter(e => e.acts && e.acts.length && +e.prob > 0).map(e => ({ id: e.id, acts: e.acts, prob: +e.prob / 100, o: +e.o || 0, ml: +e.ml || 0, p: +e.p || 0, cost: +e.cost || 0, ...(e.xg ? { xg: e.xg } : {}), ...(e.req ? { req: e.req } : {}), ...(e.postProb == null || e.postProb === '' ? {} : { postProb: +e.postProb / 100 }) })),
    groups: setup.corr.groups ? setup.groups.map(g => ({ id: g.id, name: g.name || g.id, acts: g.acts, rho: +g.rho || 0 })) : [],
    cost: Object.keys(items).length ? { items } : null, mode: 'pre',
  };
}
/** Mode None: the deterministic critical path is fixed (its own links, nothing re-schedules around it); every other activity floats free with
 *  the same inputs, so the draws line up with the Scheduling run iteration by iteration. */
export function fixedPathProject(project) {
  const res = E.solveCPM(project);
  if (!res.ok) return { ok: false, error: res.error };
  const by = new Map(project.activities.map(a => [a.id, a])), crit = (id) => res.TF[id] === 0 && !(by.get(id).status === 'Complete');
  const live = project.activities.filter(a => crit(a.id));
  if (!live.length) return { ok: false, error: 'nocritical' };
  let cur = live.reduce((m, a) => (res.EF[a.id] >= res.EF[m.id] ? a : m)), term = cur.id;
  const link = new Map();
  for (;;) {
    const cand = cur.preds.filter(l => by.has(l.id) && crit(l.id));
    if (!cand.length) break;
    const best = cand.reduce((m, l) => (res.EF[l.id] > res.EF[m.id] ? l : m));
    link.set(cur.id, { ...best }); cur = by.get(best.id);
  }
  return { ok: true, term, path: [...link.keys(), cur.id], project: { ...project, activities: project.activities.map(a => ({ ...a, preds: link.has(a.id) ? [link.get(a.id)] : [] })) } };
}
const portable = (p) => ({ name: p.name, activities: p.activities, calendars: p.calendars, defaultCal: p.defaultCal, horizon: p.horizon, dataDate: p.dataDate, resources: p.resources || [], dayCost: p.dayCost });
/** What startSimulation takes: { project, cfg, opts } (or { ok: false, error }). */
export function payloadOf(project, setup = setupOf(project)) {
  let p = project, cfg = buildCfg(project, setup);
  // Basic Values (Spider Monte Carlo settings): the installation version is scheduled with the optimistic / pessimistic values of the inputs (most likely = the plan as it is); the draws still come from cfg
  if (setup.basic === 'o' || setup.basic === 'p') p = setProjectValues(project, setup, setup.basic).project;
  if (setup.mode === 'none') {
    const f = fixedPathProject(p);
    if (!f.ok) return f;
    p = f.project; cfg = { ...cfg, tracked: [f.term] };
  }
  if (setup.subject) cfg = { ...cfg, alsoTrack: [setup.subject] }; // QSR-003: the milestone chosen as subject is kept by the run
  if (!Object.keys(cfg.inputs).length && !cfg.events.length) return { ok: false, error: 'noinputs' };
  return { ok: true, project: portable(p), cfg, opts: { iterations: setup.iterations, seed: setup.seed, rc: setup.mode === 'rcs', correlation: !!setup.corr.groups, ...(setup.stop.on ? { stop: { tolWd: Math.max(0, +setup.stop.tolWd || 0) } } : {}) } };
}
/** Run through the worker pool; resolves with the result. */
export function runPayload(payload, { onProgress, spawn, workers } = {}) {
  return new Promise((res, rej) => { startSimulation({ project: payload.project, cfg: payload.cfg, opts: payload.opts }, { onDone: res, onError: rej, onProgress }, { spawn, workers }); });
}

/** The run and, when a risk has values after mitigation, the same run in post-mitigation mode (same inputs, same seed), both through the worker
 *  pool: { res, post | null }. One progress count covers both passes; a post pass that fails leaves post null. */
export async function runPrePost(payload, o = {}) {
  const two = hasPost(payload.cfg), prog = (off) => o.onProgress && ((d, n) => o.onProgress(off * n + d, two ? 2 * n : n));
  const res = await runPayload(payload, { ...o, onProgress: prog(0) });
  const post = two ? await runPayload({ ...payload, cfg: { ...payload.cfg, mode: 'post' } }, { ...o, onProgress: prog(1) }).catch(() => null) : null;
  return { res, post };
}

/** T-03: the an.risk bag after an F66 run, so F09 (P50 / P80 / Prob. term, risk modifier values) and the Risk area read the same run.
 *  Keeps the other keys of the bag; a missing post run drops an older resultPost. */
export function publishedRisk(prev, res, post, sched, at) {
  const stamp = { iterations: res.iterations, seed: res.seed, sched, at, source: 'F66' }, { resultPost, ...rest } = prev || {};
  return { ...rest, result: { ...res, stamp }, ...(post ? { resultPost: { ...post, stamp: { ...stamp, mode: 'post' } } } : {}), mode: 'pre', running: null };
}
/** Delete results of F66 also clears the run it published (a run of the Risk area stays). */
export function withoutF66Run(bag) {
  const { result, resultPost, ...rest } = bag || {}, keep = (r) => r && !(r.stamp && r.stamp.source === 'F66');
  return { ...rest, ...(keep(result) ? { result } : {}), ...(keep(resultPost) ? { resultPost } : {}) };
}

// ------------------------------------------------------------------ results
const fmtInt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
/** "212 of 1,000 = 0.212" for one activity. */
export const critText = (res, id) => { const s = (res.crit && res.crit[id]) || 0, n = res.iterations; return `${fmtInt(Math.round(s * n))} of ${fmtInt(n)} = ${s.toFixed(3)}`; };
/** Finish of tracked activity k per iteration, in working days. */
export const finishWd = (res, k = 0) => Array.from(res.finish[k], t => wdAt(res, t));
const sortedWd = (res, k = 0) => finishWd(res, k).sort((a, b) => a - b);
/** P10..P90 finish (working days), cost P50 / P80, deterministic finish and its percentile rank. */
export function summary(res, k = 0) {
  const s = sortedWd(res, k), p = {};
  for (const q of [10, 20, 30, 40, 50, 60, 70, 80, 90]) p[q] = pct(s, q / 100);
  const det = wdAt(res, res.det.EF[res.tracked[k]]);
  let cost = null;
  if (res.hasCost && res.cost && k === 0) { const c = Array.from(res.cost).sort((a, b) => a - b); cost = { 10: pct(c, 0.1), 50: pct(c, 0.5), 80: pct(c, 0.8), 90: pct(c, 0.9) }; }
  return { p, cost, det, detRank: s.filter(x => x <= det).length / s.length, n: s.length };
}
/** QSR-003 subjects of a result: the whole project (tracked 0) first, then every milestone of the schedule. k = its place in the run, -1 = the
 *  run did not keep it (run again with setup.subject = id). */
export function subjectsOf(res, project) {
  const ms = project.activities.filter(a => a.dur === 0 && a.status !== 'Complete' && a.kind !== 'LOE').map(a => a.id);
  return [...new Set([res.tracked[0], ...res.tracked.slice(1), ...ms])].map((id, i) => ({ id, name: (res.names && res.names[id]) || id, k: res.tracked.indexOf(id), project: i === 0 }));
}
/** Metrics of subject k: finish always; cost when the run carries cost, for the whole project (the run cost is not split by milestone). */
export const metricsOf = (res, k = 0) => ['finish', ...(res.hasCost && res.cost && k === 0 ? ['cost'] : [])];
/** P10..P90 of the chosen subject and metric: { metric, unit: 'wd' | 'cost', p, det, detRank }. Cost asked where there is none reads finish. */
export function readout(res, { k = 0, metric = 'finish' } = {}) {
  if (metric === 'cost' && metricsOf(res, k).includes('cost')) {
    const c = Array.from(res.cost).sort((a, b) => a - b), p = {};
    for (const q of [10, 20, 30, 40, 50, 60, 70, 80, 90]) p[q] = pct(c, q / 100);
    return { metric: 'cost', unit: 'cost', p, det: null, detRank: null };
  }
  const s = summary(res, k);
  return { metric: 'finish', unit: 'wd', p: s.p, det: s.det, detRank: s.detRank };
}
/** QSR-002 read-out: iterations done and the cap, whether the stop rule ended the run, runtime (ms, null when not timed) and the precision
 *  (P80 drift over the last 20 % of iterations, working days). */
export const runStats = (res) => ({ iterations: res.iterations, of: (res.converged || res.cancelled || {}).of || res.iterations, converged: !!res.converged, ms: res.runInfo ? res.runInfo.ms : null, precisionWd: convergence(res).delta });
/** Histogram of the finish in working days with the cumulative share: [{ from, to, n, cum }]. */
export function histogramWd(res, bins = 24, k = 0) {
  const s = sortedWd(res, k), lo = s[0], hi = s[s.length - 1], w = Math.max(1, Math.ceil((hi - lo + 1) / bins)), out = [];
  for (let b = lo; b <= hi; b += w) out.push({ from: b, to: b + w - 1, n: 0, cum: 0 });
  for (const x of s) out[Math.min(out.length - 1, Math.floor((x - lo) / w))].n++;
  let c = 0; for (const o of out) { c += o.n; o.cum = c / s.length; }
  return out;
}
export const scatter = (res, n = 150) => (res.hasCost ? scatterSample(res, 0, n).map(([t, c]) => [wdAt(res, t), c]) : []);
/** Per-iteration data table: header + one row per iteration, finish in working days, cost, every fired event. */
export function dataTable(res) {
  const fin = finishWd(res, 0), E_ = res.events.length, head = ['iteration', 'finish_wd', ...(res.hasCost ? ['cost'] : []), ...res.events.map(e => 'fired_' + e.id)];
  return [head, ...fin.map((f, i) => [i + 1, f, ...(res.hasCost ? [Math.round(res.cost[i] * 100) / 100] : []), ...res.events.map((e, k) => (res.firedBits[i * Math.max(1, E_) + k] ? 1 : 0))])];
}
export const dataCsv = (res) => dataTable(res).map(r => r.join(',')).join('\n');
export const dataFileName = (res) => `mc-data-seed${res.seed}-n${res.iterations}.csv`;
/** The ranked drivers: kind 'ssi' (duration, SSI), 'cru' (event cruciality), 'rho' (cost correlation). */
export function tornado(res, kind = 'ssi', top = 10) {
  if (kind === 'cru') return crucialityTornado(res, top).map(e => ({ id: e.id, name: e.id, value: e.cruciality }));
  if (kind === 'rho') return costTornado(res, top).map(e => ({ id: e.id, name: e.name, value: e.r, kind: e.kind }));
  return ssiTornado(res, top).map(e => ({ id: e.id, name: e.name, value: e.ssi, ci: e.ci }));
}
/** Risk Gantt rows: the deterministic dates (working days) with the criticality index shading each bar. */
export function riskGantt(res, project) {
  const cal = project.calendars[project.defaultCal], by = new Map(project.activities.map(a => [a.id, a]));
  return project.activities.filter(a => res.det.EF[a.id] != null).map(a => ({ id: a.id, name: a.name, start: cal.idxBefore[res.det.ES[a.id]], finish: cal.idxBefore[res.det.EF[a.id]], crit: (res.crit && res.crit[a.id]) || 0, wbs: by.get(a.id).wbs || '' }));
}
/** Trigger chart: how often each risk event fired (fired / iterations). */
export const triggerChart = (res) => res.events.map(e => ({ id: e.id, acts: e.acts, prob: e.prob, fired: e.fired, n: res.iterations, share: e.fired / res.iterations }));
/** Risk periods: the span (working days) of the activities each event can hit, from the deterministic dates. */
export function riskPeriods(res, project) {
  const cal = project.calendars[project.defaultCal];
  return res.events.map(e => { const a = e.acts.filter(id => res.det.EF[id] != null); return a.length ? { id: e.id, from: Math.min(...a.map(id => cal.idxBefore[res.det.ES[id]])), to: Math.max(...a.map(id => cal.idxBefore[res.det.EF[id]])) } : null; }).filter(Boolean);
}
/** Areas for risk analysis: one row per top-level WBS phase with its activities, the highest criticality index and the events that touch it. */
export function areas(res, project) {
  const g = new Map(), phase = (a) => String(a.wbs || '').split(' / ')[0] || '(no WBS)';
  for (const a of project.activities) { const k = phase(a), r = g.get(k) || { area: k, n: 0, maxCrit: 0, events: new Set() }; r.n++; r.maxCrit = Math.max(r.maxCrit, (res.crit && res.crit[a.id]) || 0); g.set(k, r); }
  for (const e of res.events) for (const id of e.acts) { const a = project.activities.find(x => x.id === id); if (a) g.get(phase(a)).events.add(e.id); }
  return [...g.values()].map(r => ({ ...r, events: [...r.events] }));
}

// ------------------------------------------------------------------ common risks
const RANK = (prob, cls) => (prob >= cls[0] ? 4 : prob >= cls[1] ? 3 : prob >= cls[2] ? 2 : prob >= cls[3] ? 1 : 0);
/** Event table: probability class (VH / H / A / L / VL by the thresholds), impact 1..5 from the most likely impact, score = class rank x impact,
 *  level upper / average / low against the limits; `common` marks an event linked to several activities. */
export function commonRisks(setup) {
  const cls = setup.classes, names = ['VL', 'L', 'A', 'H', 'VH'], { upper, average } = setup.limits;
  return setup.events.map((e) => {
    const rank = RANK(+e.prob, cls), impact = impactBand(+e.ml || 0) + 1, score = rank * impact;
    return { id: e.id, name: e.name || e.id, acts: e.acts || [], common: (e.acts || []).length > 1, prob: +e.prob, cls: names[rank], rank, impact, score, level: score >= upper ? 'upper' : score >= average ? 'average' : 'low' };
  }).sort((a, b) => b.score - a.score);
}

// ------------------------------------------------------------------ Risk menu
/** S-04 which project fields "Set project values" may write: an allowlist stored as ext.F66.write. Default = today (durations only).
 *  ASSUMED: no Spider evidence which fields Monte Carlo may write; the three modes are a safe default plus two opt-ins. A resource cost follows the duration by itself
 *  (units x rate x duration), so "cost" means the fixed cost on the activity, scaled by the same ratio as the duration. The run samples durations only, so "any numeric
 *  field" offers volume and productivity in the list but has nothing to write for them yet. */
export const WRITE_MODES = ['dur', 'durcost', 'any'];
export const ALLOW = { dur: ['duration'], durcost: ['duration', 'cost'], any: ['duration', 'cost', 'volume', 'productivity'] };
export const writeModeOf = (project) => { const w = project && project.ext && project.ext.F66 && project.ext.F66.write; return WRITE_MODES.includes(w) ? w : 'dur'; };
/** p may also be 'o' | 'ml' | 'p' (Spider: Set Optimistic / Most Likely / Pessimistic Values): the input's own three-point value. */
const THREE = ['o', 'ml', 'p'];
/** Set project values from the Monte Carlo fields: every input's duration becomes the p-th percentile, rounded to whole days. One edit. from = the inputs of a stored run (default: the setup now).
 *  -> { project, changed: [{id, from, to}], costChanged: [{id, from, to}] } (costChanged is empty unless the write mode allows cost). */
export function setProjectValues(project, setup, p = 50, from) {
  const inputs = from || inputsOf(project, setup).inputs, q = THREE.includes(p) ? 0.5 : Math.min(0.999, Math.max(0.001, p / 100)), changed = [], costChanged = [], withCost = ALLOW[writeModeOf(project)].includes('cost');
  const activities = project.activities.map((a) => {
    const r = inputs[a.id];
    if (!r || a.status === 'Complete') return a;
    const v = Math.max(0, Math.round(THREE.includes(p) ? r[p] : inverse(r, q))), key = a.status === 'Active' ? 'remain' : 'dur', cur = key === 'remain' ? (a.remain ?? a.dur) : a.dur;
    if (v === cur) return a;
    changed.push({ id: a.id, from: cur, to: v });
    const x = { ...a, [key]: v };
    if (withCost && a.fixedCost > 0 && a.dur > 0) { x.fixedCost = Math.round(a.fixedCost * (key === 'remain' ? a.dur - cur + v : v) / a.dur * 100) / 100; costChanged.push({ id: a.id, from: a.fixedCost, to: x.fixedCost }); }
    return x;
  });
  return { project: { ...project, activities }, changed, costChanged };
}
/** Export MC data to Three scenarios: the optimistic / pessimistic version of every input becomes its lo-th / hi-th percentile (whole days, kept inside ML). */
export function exportToScenarios(project, setup, { lo = 10, hi = 90 } = {}) {
  const { inputs } = inputsOf(project, setup), by = new Map(project.activities.map(a => [a.id, a]));
  let p = project, n = 0;
  for (const [id, r] of Object.entries(inputs)) {
    const ml = by.get(id).dur, o = Math.min(ml, Math.max(0, Math.round(inverse(r, lo / 100)))), pe = Math.max(ml, Math.round(inverse(r, hi / 100)));
    p = setDur(setDur(p, 'opt', id, o), 'pes', id, pe); n++;
  }
  return { project: p, n, scenarios: scenOf(p) };
}
/** Delete risk analysis results: runs and trend points go; inputs, events, groups and the three scenarios stay. */
export function deleteResults(setup) { return { setup: { ...setup, runs: [], trends: [] }, runs: setup.runs.length, trends: setup.trends.length }; }
/** One line of the run history. */
export function runRecord(res, setup, extra = {}) {
  const s = summary(res);
  return { seed: res.seed, iterations: res.iterations, fingerprint: res.fingerprint || null, mode: setup.mode, p: { 10: s.p[10], 50: s.p[50], 80: s.p[80], 90: s.p[90] }, cost: s.cost ? { 50: s.cost[50], 80: s.cost[80] } : null, ...extra };
}
const SNAP_MAX = 200000;   // characters of JSON an inputs snapshot may take in the version; past it only the hash and the counts are kept
/** QSR-014 what a run was fed: the settings, the three-point inputs, risks and groups as run, and a signature of the schedule (durations, status,
 *  links). `hash` identifies the whole snapshot. */
export function snapshotOf(payload, setup) {
  const { cfg, opts, project } = payload;
  const snap = {
    settings: { mode: setup.mode, base: setup.base, dist: setup.dist, iterations: opts.iterations, seed: opts.seed, stop: opts.stop || null, subject: setup.subject || null },
    inputs: cfg.inputs, events: cfg.events, groups: cfg.groups,
    schedule: fnv1a(JSON.stringify(project.activities.map(a => [a.id, a.dur, a.remain, a.status, a.preds]))),
  };
  const text = JSON.stringify(snap), hash = fnv1a(text);
  return text.length <= SNAP_MAX ? { ...snap, hash } : { truncated: true, hash, settings: snap.settings, schedule: snap.schedule, counts: { inputs: Object.keys(cfg.inputs).length, events: cfg.events.length, groups: cfg.groups.length } };
}
/** A run record against the previous one: movement of the P-values (working days) and of the P80 cost, and what changed in the inputs (ids).
 *  A record without a snapshot (stored before QSR-014) compares its P-values only; a truncated snapshot compares settings and schedule. */
export function compareRuns(prev, cur) {
  const d = (a, b) => (a == null || b == null ? null : b - a), pi = prev.inputs, ci = cur.inputs;
  const diff = (a = {}, b = {}) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  const byId = (l) => Object.fromEntries(l.map(x => [x.id, x]));
  return {
    p: Object.fromEntries([10, 50, 80, 90].map(q => [q, d(prev.p[q], cur.p[q])])), cost80: d(prev.cost && prev.cost[80], cur.cost && cur.cost[80]),
    sameInputs: pi && ci ? pi.hash === ci.hash : null,
    changed: pi && ci ? { settings: diff(pi.settings, ci.settings), schedule: pi.schedule !== ci.schedule, ...(pi.truncated || ci.truncated ? {} : { inputs: diff(pi.inputs, ci.inputs), events: diff(byId(pi.events), byId(ci.events)), groups: diff(byId(pi.groups), byId(ci.groups)) }) } : null,
  };
}

// ------------------------------------------------------------------ determinism
/** Run the same payload with several worker counts: identical P50 / P80 and result hash proves the result does not depend on the pool. */
export async function verifyWorkers(payload, counts = [1, 4, 8], { spawn, onProgress } = {}) {
  const results = [];
  for (const w of counts) {
    const r = await runPayload(payload, { spawn, workers: w, onProgress });
    const s = summary(r);
    results.push({ workers: w, p50: s.p[50], p80: s.p[80], hash: fnv1a(JSON.stringify([Array.from(r.finish[0]), r.cost ? Array.from(r.cost) : null])) });
  }
  const identical = results.every(r => r.p50 === results[0].p50 && r.p80 === results[0].p80 && r.hash === results[0].hash);
  return { identical, results, seed: payload.opts.seed, iterations: payload.opts.iterations, block: BLOCK, hash: results[0].hash };
}
/** "seed 42 · 10,000 · blocks of 250 · 1 = 4 = 8 workers: identical P50/P80, result hash 1a2b3c4d" */
export const determinismLine = (v) => `seed ${v.seed} · ${fmtInt(v.iterations)} · blocks of ${v.block} · ${v.results.map(r => r.workers).join(' = ')} workers: ${v.identical ? 'identical' : 'DIFFERENT'} P50/P80, result hash ${v.hash}`;

// ------------------------------------------------------------------ View > Risk analysis
/** The eleven entries of View > Risk analysis with what this app has: built, partial or missing, and why. */
export function viewStatus() {
  const e = (id, status, why) => ({ id, status, why });
  return [
    e('trends', 'built', 'Targets, buffers and trends window'),
    e('templates', 'missing', 'No trend report template editor'),
    e('triggers', 'built', 'Event table in Setup and Common risks'),
    e('triggerChart', 'built', 'Fired share per event'),
    e('areas', 'built', 'Top-level WBS roll-up'),
    e('mcData', 'built', 'Per-iteration table, CSV with the seed in its name'),
    e('commonRisks', 'built', 'Classes, impacts, scores and limits'),
    e('riskGantt', 'built', 'Criticality shading on the deterministic bars'),
    e('periods', 'partial', 'Derived from the linked activities, no user-defined periods'),
    e('exceptions', 'missing', 'The simulation does not sample exception periods'),
    e('resProduction', 'missing', 'Volume and productivity are not sampled'),
  ];
}
