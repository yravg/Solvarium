// T-04-08 mc_what_if: "What if there is weather risk and can be down time around 10% for the overall schedule" is a RISK question: one stretched
// finish date (the deterministic weather_downtime what-if) hides the spread. This module turns the percentage into a duration uncertainty and runs the
// existing Monte Carlo (analysis/risk/mc.js, solver label SolvaRisk) on a COPY of the open project; it never edits the live schedule, so there is no
// proposal and no Accept. Pure (no React, no app): chatWire.chatMcWhatIf builds the reply, state/agentChat.js only wires the "Show criticality" chip.
//
//   mcInputs(project, intent)            { ok, inputs, ids, label } | { ok:false, why }   O / ML / P of every affected activity
//   mcWhatIf(project, intent, opts)      the run in this process (below BIG activities)    -> mcFacts shape | { ok:false, why }
//   mcWhatIfAsync(project, intent, opts) the same off the page (mcPool workers; from BIG activities, NFR-003) -> Promise of the same
//   mcFacts(res, startDate)              the numbers a reply prints: baseline, P50 / P80 / P90, deltas, chance of the baseline date
//
// Shape of the uncertainty, per affected duration D and pct p (a fraction): the extra time is triangular (default) with min 0, most likely p,
// max 2p, so O = D, ML = D x (1 + p), P = D x (1 + 2p) (the mean extra time is p). 'pert' keeps the three points, 'uni' is flat between O and P.
import { simulate } from '../../analysis/risk/mc.js';
import { startSimulation } from '../../analysis/risk/mcPool.js';
import { mostLikely } from '../../analysis/risk/uncertainty.js';
import { percentiles, wdAt, probBy } from '../../analysis/risk/sensitivity.js';
import { resolveTargets } from '../../agent/agent.js';

export const MC_SEED = 42, MC_ITERATIONS = 2000, MC_ITERATIONS_BIG = 500;
const live = (a) => a.status !== 'Complete' && a.kind !== 'LOE' && mostLikely(a) > 0;
const r1 = (x) => Math.round(x * 10) / 10;

/** the activities the intent's scope names: 'overall' = every live activity, 'res:<id>' = those that demand the resource, else a WBS / activity label of the schedule */
export function scopeOf(project, scope) {
  const all = project.activities.filter(live);
  if (!scope || scope === 'overall') return { ids: all.map(a => a.id), label: 'overall' };
  if (String(scope).startsWith('res:')) {
    const id = scope.slice(4), r = (project.resources || []).find(x => x.id === id);
    return { ids: all.filter(a => (a.req || {})[id] > 0).map(a => a.id), label: r ? r.name + ' (' + r.id + ')' : id };
  }
  const t = resolveTargets(project, scope), set = new Set(t ? t.ids : []);
  return { ids: all.filter(a => set.has(a.id)).map(a => a.id), label: t ? t.label : scope };
}

export function mcInputs(project, intent) {
  const f = (+intent.pct || 0) / 100, shape = intent.shape || 'tri';
  if (!project || !project.activities || !project.activities.length) return { ok: false, why: 'empty' };
  if (!(f > 0)) return { ok: false, why: 'pct' };
  const sc = scopeOf(project, intent.scope), inputs = {};
  for (const a of project.activities) {
    if (!sc.ids.includes(a.id)) continue;
    const ml = mostLikely(a);
    inputs[a.id] = { o: ml, ml: r1(ml * (1 + f)), p: r1(ml * (1 + 2 * f)), dist: shape === 'uni' ? 'uni' : shape, basis: 'mc_what_if' };
  }
  if (!sc.ids.length) return { ok: false, why: 'scope', label: sc.label };
  return { ok: true, inputs, ids: sc.ids, label: sc.label, live: project.activities.filter(live).length };
}

const copyOf = (p) => ({ ...p, activities: p.activities.map(a => ({ ...a, preds: (a.preds || []).map(l => ({ ...l })), req: { ...(a.req || {}) } })), resources: (p.resources || []).map(r => ({ ...r })) });
const cfgOf = (inputs) => ({ inputs, events: [], groups: [], branches: [], weather: null, cost: null, mode: 'pre' });
const optsOf = (n, o) => ({ iterations: o.iterations || (n >= 2000 ? MC_ITERATIONS_BIG : MC_ITERATIONS), seed: o.seed ?? MC_SEED, hours: false, rc: false, startDate: o.startDate });
const dayIso = (startDate, t) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(startDate || '2024-07-15'), d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + Math.max(0, t))); return d.toISOString().slice(0, 10); };
const dmy = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);

/** the numbers of a finished run: baseline = the deterministic finish of the tracked (terminal) activity, P50 / P80 / P90 on the same activity */
export function mcFacts(res, startDate) {
  const k = 0, P = percentiles(res, k), det = res.det.EF[res.tracked[k]];
  const row = (t) => ({ t, date: dmy(dayIso(startDate, t - 1)), dDays: t - det, dWd: wdAt(res, t) - wdAt(res, det) });
  return { baseline: row(det), p50: row(P[50]), p80: row(P[80]), p90: row(P[90]), pBaseline: probBy(res, k, det - 1), iterations: res.iterations, seed: res.seed,
    tracked: res.names ? (res.names[res.tracked[k]] || res.tracked[k]) : res.tracked[k], trackedId: res.tracked[k], engine: res.engine, fingerprint: res.fingerprint || null };
}

const fail = (res) => ({ ok: false, why: 'run', error: (res && res.error) || 'no result' });
const wrap = (res, inp, startDate, o) => (res && res.ok ? { ok: true, res, facts: mcFacts(res, startDate), ...o, affected: inp.ids.length, of: inp.live, label: inp.label } : fail(res));

export function mcWhatIf(project, intent, opts = {}) {
  const inp = mcInputs(project, intent); if (!inp.ok) return inp;
  const run = opts.simulate || simulate, startDate = opts.startDate || '2024-07-15';
  const res = run(copyOf(project), cfgOf(inp.inputs), optsOf(project.activities.length, { ...opts, startDate }));
  return wrap(res, inp, startDate, {});
}
/** NFR-003: from BIG activities the run goes to the pool of Web Workers (page stays free); opts.spawn / opts.workers are the pool's test hooks */
export function mcWhatIfAsync(project, intent, opts = {}) {
  const inp = mcInputs(project, intent); if (!inp.ok) return Promise.resolve(inp);
  const startDate = opts.startDate || '2024-07-15', p = copyOf(project);
  const payload = { project: { name: p.name, activities: p.activities, calendars: p.calendars, defaultCal: p.defaultCal, horizon: p.horizon, dataDate: p.dataDate, resources: p.resources || [], dayCost: p.dayCost }, cfg: cfgOf(inp.inputs), opts: optsOf(p.activities.length, { ...opts, startDate }) };
  return new Promise((resolve) => startSimulation(payload, { onDone: (res) => resolve(wrap(res, inp, startDate, {})), onError: (e) => resolve({ ok: false, why: 'run', error: String(e) }) }, { spawn: opts.spawn, workers: opts.workers }));
}
