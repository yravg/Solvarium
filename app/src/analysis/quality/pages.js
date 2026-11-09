// Settings › Quality pages (chat shell CH22 Accuracy benchmark, CH23 Solvers, CH24 Readiness; rows CHS-400..452). Pure logic: every number
// comes from data passed in (ratchet.json, autoresearch/results.tsv, bench/engines-summary.json, bench/spider-parity.json, a benchmark or
// solver run made in this browser, the model setup state). Nothing here invents a result. Owner 2026-11-09: the Solvers page lists only
// solvers and algorithms that exist in code; dropped research engines are never named.
import { tierOf } from '../../agent/tiers.js';

// ------------------------------------------------------------------ CH22 Accuracy benchmark
/** The ratchet sets in page order; `on` says what runs them today. */
export const EVAL_SETS = [
  { key: 'EVAL_CASES', id: 'core', on: 'rules_model' }, { key: 'BROAD_CASES', id: 'broad', on: 'rules' }, { key: 'REALWORLD_CASES', id: 'realworld', on: 'rules' },
  { key: 'DASH_CASES', id: 'dash', on: 'rules' }, { key: 'BUILDER', id: 'builder', on: 'builder' },
];
/** Eval sets table (CHS-403): passed, pending and pass rate of each set's floor. */
export const evalSetRows = (ratchet) => EVAL_SETS.filter(s => ratchet && ratchet[s.key]).map(s => {
  const r = ratchet[s.key];
  return { id: s.id, key: s.key, on: s.on, pass: r.pass, total: r.total, pending: r.pending || 0, pct: r.total ? Math.round(100 * r.pass / r.total) : 0 };
});
/** The four numbers first (CH22): rules cases passing over cases scored, known gaps (pending), builder briefs. */
export function rulesKpis(ratchet) {
  const rules = ['EVAL_CASES', 'BROAD_CASES', 'REALWORLD_CASES', 'DASH_CASES'].map(k => ratchet[k]).filter(Boolean);
  const pass = rules.reduce((s, r) => s + r.pass, 0), scored = rules.reduce((s, r) => s + r.total - (r.pending || 0), 0);
  return { pass, scored, gaps: rules.reduce((s, r) => s + (r.pending || 0), 0), broadGaps: (ratchet.BROAD_CASES || {}).pending || 0,
    realGaps: (ratchet.REALWORLD_CASES || {}).pending || 0, builder: ratchet.BUILDER ? { pass: ratchet.BUILDER.pass, total: ratchet.BUILDER.total } : null };
}

/** autoresearch/results.tsv (CHS-404) → [{ at, mode, score, rules, broad, model, status: 'keep'|'discard'|..., desc }], file order. */
export function parseAutoresearch(tsv) {
  const lines = String(tsv || '').split(/\r?\n/).filter(l => l.trim());
  if (!lines.length) return [];
  const head = lines[0].split('\t'), col = (n) => head.indexOf(n);
  return lines.slice(1).map(l => l.split('\t')).filter(c => c.length >= head.length - 1).map(c => ({
    at: c[col('timestamp')], mode: c[col('mode')], score: Number(c[col('score')]), rules: c[col('rules')], broad: c[col('broad')],
    model: c[col('model')] === '-' ? null : c[col('model')], status: c[col('status')], desc: c[col('description')] || '',
  })).filter(r => Number.isFinite(r.score));
}
/** Points of the trend chart: x = run number, kind 'kept' | 'discarded' | 'model'; the line joins kept and model runs only. */
export const trendPoints = (runs) => runs.map((r, i) => ({ x: i + 1, y: r.score, kind: r.mode === 'model' ? 'model' : r.status === 'keep' ? 'kept' : 'discarded', at: r.at, desc: r.desc }));

/** Rules pass per family (CHS-407) from a runBroad result: [{ family, pass, total, pending, pct|null }]; all pending → pct null. */
export const familyRows = (broad) => Object.entries((broad && broad.families) || {}).map(([family, f]) => ({
  family, pass: f.pass, total: f.total, pending: f.pending, pct: f.total ? Math.round(100 * f.pass / f.total) : null,
}));

/** Misses of a run (CHS-402, 412): failing and pending rows with the reason, one family or all. */
export const missRows = (rows, { family = 'all', pending = 'all' } = {}) => (rows || []).filter(r => !r.pass)
  .filter(r => family === 'all' || r.family === family).filter(r => pending === 'all' || (pending === 'pending' ? r.pending : !r.pending));

/** Expected or got as short lines (CHS-412): kind, scope ids, value; or the what-if intent fields. null got → null. */
export function editLines(x) {
  if (!x) return null;
  const out = [String(x.kind)];
  if (x.ids && x.ids.length) out.push('ids: ' + [...x.ids].sort().join(', '));
  if (x.value != null) out.push('value: ' + x.value);
  if (x.intent) for (const [k, v] of Object.entries(x.intent)) out.push(k + ': ' + (Array.isArray(v) ? v.join(', ') : v));
  return out.join('\n');
}

/**
 * Estimate before Run (CHS-408). sets: picked set ids; sizes: { core, broad, realworld }; model: null = Rules only.
 * One model call per case (alone and pipeline share the reply, as agentBench does). mode 'byok': the provider bills the key, 0 credits;
 * mode 'credits' with cost (credits per call, GET models): calls × cost; unknown cost → credits null.
 */
export function estimateRun({ sets = ['core'], sizes = {}, model = null, mode = 'byok', cost = null }) {
  const ids = sets.includes('all') ? ['core', 'broad', 'realworld'] : sets;
  const cases = ids.reduce((s, id) => s + (sizes[id] || 0), 0);
  if (!model) return { cases, calls: 0, credits: 0, billing: 'free' };
  return { cases, calls: cases, credits: mode === 'credits' ? (Number.isFinite(cost) ? cases * cost : null) : 0, billing: mode === 'credits' ? 'credits' : 'own-key' };
}

export const BENCH_RUNS_KEY = 'airl.quality.benchruns.v1';
const MAX_BENCH_RUNS = 60;
/** A stored run (CHS-406, 409): { id, at, model, modelName, sets, core, alone, pipeline, broad, realworld, ms, cases, credits }. */
export function benchRunRecord({ at, model = null, modelName = '', sets = ['core'], core, alone = null, pipeline = null, broad = null, realworld = null, ms = 0, credits = 0 }) {
  const n = (r) => (r ? { pass: r.pass, total: r.total, ...(r.pendingCount != null ? { pending: r.pendingCount } : {}) } : null);
  const cases = (core ? core.total : 0) + (broad ? broad.total + (broad.pendingCount || 0) : 0) + (realworld ? realworld.total : 0);
  return { id: 'b' + at.toString(36), at, model: model || 'rules', modelName, sets, core: n(core), alone: n(alone), pipeline: n(pipeline), broad: n(broad), realworld: n(realworld), ms: Math.round(ms), cases, credits };
}
export const appendRun = (list, rec, cap = MAX_BENCH_RUNS) => [...(list || []).filter(r => r.id !== rec.id), rec].sort((a, b) => a.at - b.at).slice(-cap);
const pctOf = (r) => (r && r.total ? Math.round(100 * r.pass / r.total) : null);
/** Per-model table (CHS-405): one row per model, newest run first in the row, trend = last 8 pass rates (pipeline, else core). */
export function modelRows(runs) {
  const by = new Map();
  for (const r of [...(runs || [])].sort((a, b) => a.at - b.at)) { if (!by.has(r.model)) by.set(r.model, []); by.get(r.model).push(r); }
  return [...by.entries()].map(([model, list]) => {
    const last = list[list.length - 1];
    return { model, name: last.modelName || model, alone: last.alone, pipeline: last.model === 'rules' ? last.core : last.pipeline, runs: list.length,
      trend: list.slice(-8).map(r => pctOf(r.model === 'rules' ? r.core : r.pipeline)).filter(x => x != null),
      sPerCase: last.cases ? last.ms / 1000 / last.cases : null, credits: last.credits, at: last.at };
  }).sort((a, b) => (a.model === 'rules' ? -1 : b.model === 'rules' ? 1 : b.at - a.at));
}
export function readRuns(storage, key = BENCH_RUNS_KEY) { try { const v = JSON.parse((storage && storage.getItem(key)) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
export function writeRuns(storage, list, key = BENCH_RUNS_KEY) { try { storage.setItem(key, JSON.stringify(list)); return true; } catch { return false; } }

// ------------------------------------------------------------------ CH23 Solvers
/** The five solvers that exist (CHS-420): status, how repeatable, the agent tools that call each (from tiers.js) and the code behind. */
export const SOLVERS = [
  { id: 'cpm', status: 'built', repeat: 'none', tools: ['cpm', 'q:crash_advice'], code: 'engine.js solveCPM' },
  { id: 'level', status: 'built', repeat: 'order', tools: ['q:level'], code: 'engine.js airl' },
  { id: 'opt', status: 'partial', repeat: 'seed', tools: ['q:optimize', 'q:optimize_n'], code: 'engine.js createOptimizer' },
  { id: 'spider', status: 'built', repeat: 'det', tools: [], code: 'analysis/parity, timeCpm.js' },
  { id: 'gen', status: 'partial', repeat: 'keys', tools: ['scenarios'], code: 'agent/scheduleBuilder.js, builderScore.js' },
];
export const solverTools = (id) => (SOLVERS.find(s => s.id === id) || { tools: [] }).tools.map(t => ({ id: t, tier: tierOf(t) }));
/** SolvaOpt settings with their code defaults (CHS-422: state/schedule.js, F19Window). */
export const OPT_SETTINGS = [
  { id: 'rule', def: 'LST' }, { id: 'objective', def: 'time' }, { id: 'effort', def: 'standard' }, { id: 'iters', def: 'auto' }, { id: 'samples', def: 'auto' }, { id: 'seed', def: '12' },
];
export const EFFORT_MULT = { quick: 0.25, standard: 1, deep: 4 };
export const ITERS_MIN = 50, ITERS_MAX = 200000, DEFAULT_SEED = 12;
/** Auto iterations on the fast path (schedule.js): 20,000, or 88,000 over 60 activities, times the effort, clamped 50 to 200,000. */
export const autoIters = (nActs, effort = 'standard') => Math.max(ITERS_MIN, Math.min(ITERS_MAX, Math.round((nActs > 60 ? 88000 : 20000) * (EFFORT_MULT[effort] ?? 1))));
/** Algorithms in code (CHS-428). Only what exists is listed. */
export const ALGORITHMS = [{ id: 'sa', code: 'createLegacyOptimizer' }, { id: 'gadj', code: 'createFastOptimizer' }];

/** Benchmark rows (CHS-424) from bench/engines-summary.json and bench/spider-parity.json. A missing file gives no rows for it. */
export function solverBenchRows(engines, parity) {
  const out = [];
  for (const k of ['j30', 'j60', 'j120']) {
    const s = engines && engines.sets && engines.sets[k];
    if (s) out.push({ id: k, instances: s.instances, devPct: s.airl_dev_bk_mean_pct, atBest: s.airl_at_best_known, optimal: s.best_known_kind === 'optimal', seed: engines.seed, iters: engines.iters });
  }
  if (parity && parity.cpm) out.push({ id: 'spider_cpm', checks: parity.cpm.checks, failed: parity.cpm.failed, exports: parity.cpm.exports, maxDevH: parity.cpm.maxDevH, date: parity.cpm.date });
  if (parity && Array.isArray(parity.rsc)) out.push({ id: 'spider_rsc', exports: parity.rsc.length, matched: parity.rsc.filter(r => r.starts === r.n && r.finishes === r.n).length });
  if (parity && Array.isArray(parity.optimiser)) out.push({ id: 'spider_opt', runs: parity.optimiser.length, reached: parity.optimiser.filter(r => r.reached).length });
  return out;
}

/**
 * Run CPM, Level (AIRL, LST order) and SolvaOpt on a project (CHS-423, 425), with timings and the after-run checks (CHS-427).
 * E = the engine module (read-only), clock in ms. Nothing is written to the project: the best order is returned for a proposal.
 * → { ok, error?, n, cpm, level, opt, replay, order, timings: [{ id, ms }], checks: [{ id, ok, a?, b? }] }
 */
export function runSolvers(E, project, { seed = DEFAULT_SEED, iters = 1500, clock = () => Date.now(), twice = true } = {}) {
  const timings = [], t = (id, fn) => { const a = clock(); const r = fn(); timings.push({ id, ms: Math.max(0, clock() - a) }); return r; };
  try {
    const cpm = t('cpm', () => E.solveCPM(project));
    if (cpm.ok === false) return { ok: false, error: cpm.error || 'cpm', timings };
    const level = t('level', () => E.airl(project, E.makeOrder(project, 'LST')));
    const search = () => { const o = E.createOptimizer(project, { objective: 'time', seed, iters }); while (o.iter < o.total) o.step(); return o.best; };
    const best = t('opt', search);
    const replay = t('replay', () => E.airl(project, best.order));
    const checks = [
      { id: 'replay', ok: replay.makespan === best.res.makespan, a: replay.makespan, b: best.res.makespan },
      { id: 'lower', ok: best.res.makespan >= cpm.makespan, a: best.res.makespan, b: cpm.makespan },
    ];
    if (twice) { const again = search(); checks.push({ id: 'same', ok: again.res.makespan === best.res.makespan && again.order.join() === best.order.join() }); }
    return { ok: true, n: project.activities.length, cpm: cpm.makespan, level: level.makespan, opt: best.res.makespan, replay: replay.makespan, order: best.order.slice(), seed, iters, timings, checks };
  } catch (e) { return { ok: false, error: String(e && e.message), timings }; }
}
export const SOLVER_RUNS_KEY = 'airl.quality.solverruns.v1';

// ------------------------------------------------------------------ CH24 Readiness
export const CHECK_GROUPS = [['chat', ['rule', 'keys', 'usage', 'models', 'default']], ['more', ['compare', 'skills', 'solvers']], ['optional', ['jev', 'integrations']]];
const OPTIONAL = new Set(['jev', 'integrations']);
/**
 * The checks (CHS-440..450). input = { modelMode, aiUsage: { used, limit, resetsAt } | null, providers: [{ id, name, kind, ready, model }],
 * chatOn, activeId, skills: { ok, total } | null, solvers: { j30, replay } | null, integrations: [{ id, ok }] }.
 * status 'ok' | 'warn' (needs you) | 'fail' | 'na' (does not apply) | 'pending' (not run yet). vals feed the UI strings.
 */
export function buildChecks(input) {
  const chat = (input.providers || []).filter(p => p.kind !== 'systemone'), ready = chat.filter(p => p.ready);
  const act = chat.find(p => p.id === input.activeId), u = input.aiUsage;
  const c = (id, status, vals = {}) => ({ id, status, optional: OPTIONAL.has(id), vals });
  const jev = (input.providers || []).filter(p => p.kind === 'systemone' && p.ready);
  const integ = input.integrations || [];
  return [
    c('rule', 'ok'),
    c('keys', 'ok', { mode: input.modelMode === 'hosted' || input.modelMode === 'server' ? input.modelMode : 'browser' }),
    u ? c('usage', u.used < u.limit ? 'ok' : 'fail', { used: u.used, limit: u.limit, resetsAt: u.resetsAt }) : c('usage', 'na'),
    c('models', ready.length ? 'ok' : 'warn', { names: ready.map(p => p.name).join(', '), n: ready.length }),
    c('default', !input.chatOn ? 'ok' : act && act.ready ? 'ok' : 'warn', { rules: !input.chatOn, name: act ? act.name : '', model: act ? act.model || '' : '' }),
    c('compare', ready.length >= 2 ? 'ok' : 'warn', { n: ready.length }),
    !input.skills ? c('skills', 'pending') : c('skills', input.skills.ok === input.skills.total ? 'ok' : 'fail', input.skills),
    !input.solvers ? c('solvers', 'pending') : c('solvers', input.solvers.j30 === 43 && input.solvers.replay === 227 ? 'ok' : 'fail', input.solvers),
    jev.length ? c('jev', 'ok', { name: jev[0].name }) : c('jev', 'na'),
    !integ.length ? c('integrations', 'na') : c('integrations', integ.every(x => x.ok) ? 'ok' : 'fail', { n: integ.length, bad: integ.filter(x => !x.ok).length }),
  ];
}
/** Ready score (CHS-443): passing over checks that apply; 'na' and 'pending' do not count, so an optional check counts only when it runs. */
export function readyScore(checks) {
  const app = checks.filter(k => k.status !== 'na' && k.status !== 'pending');
  const pass = app.filter(k => k.status === 'ok').length;
  return { pass, applicable: app.length, pct: app.length ? Math.round(100 * pass / app.length) : 0, pending: checks.filter(k => k.status === 'pending').length };
}
/** Five feature tiles (CHS-444): Chat, Compare, Skills, Solvers, Integrations → 'ready' | 'rules-only' | 'needs-model' | 'failed' | 'checking' | 'not-set-up'. */
export function featureTiles(checks) {
  const s = Object.fromEntries(checks.map(k => [k.id, k]));
  const tile = (id, state, vals = {}) => ({ id, state, vals });
  const st = (k) => (k.status === 'ok' ? 'ready' : k.status === 'pending' ? 'checking' : 'failed');
  return [
    tile('chat', s.usage.status === 'fail' || s.models.status !== 'ok' ? 'rules-only' : 'ready', { names: s.models.vals.names }),
    tile('compare', s.compare.status === 'ok' ? 'ready' : 'needs-model', { n: s.compare.vals.n }),
    tile('skills', st(s.skills), s.skills.vals), tile('solvers', st(s.solvers)),
    tile('integrations', s.integrations.status === 'na' ? 'not-set-up' : st(s.integrations)),
  ];
}
/** The check to open first (CHS-452): the first failed, else the first that needs you; null when all pass. */
export const firstFailing = (checks) => (checks.find(k => k.status === 'fail') || checks.find(k => k.status === 'warn') || null);
/** Providers table (CHS-445): key state (never the key), model, last test, status. */
export const providerRows = (providers) => (providers || []).map(p => ({
  id: p.id, name: p.name, kind: p.kind, model: p.model || '', key: !p.needsKey ? 'none-needed' : p.keySet ? 'set' : 'missing', hint: p.keySet ? p.keyHint || '' : '',
  test: p.test ? { ok: !!p.test.ok, detail: p.test.detail || '' } : null, status: p.ready ? 'ready' : p.keySet || !p.needsKey ? (p.test && p.test.ok === false ? 'failed' : 'not-tested') : 'not-set-up',
}));
export const READY_KEY = 'airl.quality.readiness.v1';
/** Last checked time per check (CHS-442): keep the time of every check that ran now; others keep theirs. */
export const stampChecks = (prev, checks, ids, at) => ({ ...(prev || {}), ...Object.fromEntries(checks.filter(k => ids.includes(k.id) && k.status !== 'pending').map(k => [k.id, at])) });
