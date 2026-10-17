// F43 / F63: targets from a required probability, buffers, the critical schedule and the success-probability trends.
// A target is the value the three-point curve (riskCurves.js) reaches at the required probability; a buffer is the target minus the plan value
// (most likely by default). Targets are fixed at the baseline; later data dates are scored against them. Pure functions, no state.
import * as E from '../../engine/engine.js';
import { fnv1a } from '../../analysis/risk/fingerprint.js';
import { cdf, quantile, A20_REFERENCE } from './riskCurves.js';
import { finishTriples, variantProject, a20Project, threeVersions, A20 } from './riskScenarios.js';
import { cloneProject } from './projectEdit.js';

export const DEFAULT_PROB = 75;
export const clampProb = (x) => (Number.isFinite(+x) && x !== '' && x !== null ? Math.min(100, Math.max(0, +x)) : DEFAULT_PROB);
const BASE = { ml: 'ml', opt: 'o' };
const full = (tp) => !!tp && tp.o != null && tp.ml != null && tp.p != null;

export const measure = (tp, prob, model, base) => {
  if (!full(tp)) return null;
  const plan = tp[BASE[base] || 'ml'], target = quantile(model, tp, prob / 100);
  return { tp, plan, target, buffer: target - plan, planProb: cdf(model, tp, plan) * 100 };
};

/**
 * One row per parameter: the project, every WBS phase and every activity, each with its required probability (percent, default 75),
 * the finish target (working days from the start) and the cost target, the buffer to the plan value and the probability of the plan value.
 * probs = { rowKey: percent } overrides one row; keys are 'project', 'wbs:<phase>', 'act:<id>'.
 */
export function targetRows(project, { prob = DEFAULT_PROB, probs = {}, model = 'spider', base = 'ml', triples } = {}) {
  const tr = triples || finishTriples(project), names = new Map(project.activities.map(a => [a.id, a.name]));
  const row = (key, kind, id, name, fin, cost) => {
    const p = clampProb(key in probs ? probs[key] : prob);
    return { key, kind, id, name, prob: p, finish: measure(fin, p, model, base), cost: measure(cost, p, model, base) };
  };
  return [
    row('project', 'project', '', project.name || '', tr.project.finish, tr.project.cost),
    ...Object.keys(tr.phases).sort().map(w => row('wbs:' + w, 'wbs', w, w, tr.phases[w].finish, tr.phases[w].cost)),
    ...Object.keys(tr.acts).map(id => row('act:' + id, 'act', id, names.get(id) || id, tr.acts[id].finish, tr.acts[id].cost)),
  ];
}

/** The probability (percent) of reaching `value` for one parameter of a row ('finish' | 'cost'): value to %. */
export const probOfValue = (row, kind, value, model = 'spider') => (row && row[kind] ? cdf(model, row[kind].tp, +value) * 100 : null);

// ------------------------------------------------------------------ fixed targets and buffer consumption
/** Targets captured at the baseline (project and phases): what later data dates are scored against. */
export function fixTargets(project, opts = {}) {
  const rows = targetRows(project, opts).filter(r => r.kind !== 'act'), o = { prob: DEFAULT_PROB, model: 'spider', base: 'ml', ...opts };
  const targets = {};
  for (const r of rows) targets[r.key] = { finish: r.finish && r.finish.target, cost: r.cost && r.cost.target, finishPlan: r.finish && r.finish.plan, costPlan: r.cost && r.cost.plan };
  return { prob: o.prob, probs: o.probs || {}, model: o.model, base: o.base, dataDate: project.dataDate | 0, targets };
}

const BUFFER_LEVELS = [[50, 'ok'], [100, 'watch']];
/** Consumed share of one buffer: (plan now - plan at the baseline) / baseline buffer; state ok < 50 %, watch < 100 %, over beyond. */
const consumption = (target, plan0, planNow) => {
  const buffer0 = target - plan0, used = planNow - plan0;
  if (!(buffer0 > 0)) return { buffer0, remaining: target - planNow, consumed: null, state: planNow > target ? 'over' : 'ok' };
  const consumed = (used / buffer0) * 100;
  return { buffer0, remaining: target - planNow, consumed, state: (BUFFER_LEVELS.find(([lim]) => consumed < lim) || [0, 'over'])[1] };
};
/** Buffer state of one fixed target (default the project) against the project as it is now. */
export function bufferState(fixed, project, key = 'project', triples = finishTriples(project)) {
  const t = fixed.targets[key], tp = key === 'project' ? triples.project : triples.phases[key.slice(4)];
  if (!t || !tp) return null;
  return { finish: consumption(t.finish, t.finishPlan, tp.finish[BASE[fixed.base] || 'ml']), cost: consumption(t.cost, t.costPlan, tp.cost[BASE[fixed.base] || 'ml']) };
}

// ------------------------------------------------------------------ trends
/** The success probability (percent) of meeting the fixed project targets with the project as it stands at its data date. */
export function trendPoint(project, fixed, { model = fixed.model, label = '' } = {}) {
  const tr = finishTriples(project), f = tr.project.finish, c = tr.project.cost, tg = fixed.targets.project;
  return {
    label, dataDate: project.dataDate | 0, model, finishProb: cdf(model, f, tg.finish) * 100, costProb: cdf(model, c, tg.cost) * 100, finish: f, cost: c,
    seed: null, iterations: null, fingerprint: fnv1a(JSON.stringify([f, c, tg.finish, tg.cost, model])),
  };
}
/** Re-create the whole trend from a list of versions ({ label, project }, oldest first), the targets staying fixed. */
export const recreateTrends = (versions, fixed, opts = {}) => versions.map(v => trendPoint(v.project, fixed, { ...opts, label: v.label }));

// ------------------------------------------------------------------ critical schedule
const withFnlt = (a, day) => {
  const c = { type: 'FNLT', day };
  if (!a.cstr || !a.cstr.type) return { ...a, cstr: c };
  if (a.cstr.type === 'FNLT') return { ...a, cstr: { ...a.cstr, day: Math.min(a.cstr.day | 0, day) } };
  return { ...a, cstr2: c };
};
/**
 * The schedule that finishes at the target: durations of the chosen version (opt | exp), the project must end by the target (the end of the
 * working day that holds it); every activity's late finish is its target finish date. rows: the finish in working days, the target finish
 * (late finish) and the total float; applied = the project with those target finishes as FNLT constraints; copy = the same on the chosen
 * version's durations, ready to become a project of its own.
 */
export function criticalSchedule(project, { prob = DEFAULT_PROB, model = 'spider', durations = 'exp', target } = {}) {
  const T = target != null ? +target : quantile(model, finishTriples(project).project.finish, clampProb(prob) / 100);
  const v = variantProject(project, durations), cal = v.calendars[v.defaultCal], need = Math.ceil(T - 1e-9);
  let day = 0;
  while (day < cal.idxBefore.length - 1 && cal.idxBefore[day] < need) day++;
  if (cal.idxBefore[day] < need) return { ok: false, error: 'horizon', target: T };
  const hasSucc = new Set(v.activities.flatMap(a => a.preds.map(l => l.id)));
  const sinks = v.activities.filter(a => !hasSucc.has(a.id)).map(a => ({ id: a.id, type: 'FS', lag: 0 }));
  const END = '__END__';
  const res = E.solveCPM({ ...v, activities: [...v.activities, { id: END, name: END, dur: 0, preds: sinks, req: {}, cal: v.defaultCal, cstr: { type: 'MFO', day } }] });
  if (!res.ok) return { ok: false, error: res.error, target: T };
  const rows = v.activities.map(a => ({ id: a.id, name: a.name, dur: a.dur, finish: cal.idxBefore[res.EF[a.id]], targetFinish: cal.idxBefore[res.LF[a.id]], lateDay: res.LF[a.id], lsDay: res.LS[a.id], tf: res.TF[a.id] }));
  const stamp = (p) => ({ ...p, activities: p.activities.map(a => withFnlt(a, res.LF[a.id])) });
  const base = cloneProject(project);
  return { ok: true, target: T, day, rows, applied: stamp(base), copy: { ...stamp(v), name: (project.name || 'Project') + ' (critical schedule)' } };
}

// ------------------------------------------------------------------ exports
const COLS = ['key', 'kind', 'name', 'prob', 'finishTarget', 'finishBuffer', 'costTarget', 'costBuffer', 'model', 'seed', 'iterations', 'fingerprint'];
const r2 = (x) => (x == null ? '' : Math.round(x * 100) / 100);
/** Rows for a CSV / Markdown export: every row carries the curve model, seed, iterations and its own fingerprint (analytic curves have no seed). */
export function exportRows(rows, { model = 'spider', seed = null, iterations = null } = {}) {
  return rows.map(r => ({
    key: r.key, kind: r.kind, name: r.name, prob: r.prob, finishTarget: r2(r.finish && r.finish.target), finishBuffer: r2(r.finish && r.finish.buffer),
    costTarget: r2(r.cost && r.cost.target), costBuffer: r2(r.cost && r.cost.buffer), model, seed, iterations,
    fingerprint: fnv1a(JSON.stringify([r.key, r.finish && r.finish.tp, r.cost && r.cost.tp, r.prob, model, seed, iterations])),
  }));
}
const cell = (x) => { const s = x == null ? '' : String(x); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export const toCsv = (rows) => [COLS.join(','), ...rows.map(r => COLS.map(c => cell(r[c])).join(','))].join('\n');
export const toMarkdown = (rows) => [`| ${COLS.join(' | ')} |`, `|${COLS.map(() => '---').join('|')}|`, ...rows.map(r => `| ${COLS.map(c => String(r[c] == null ? '' : r[c]).replace(/\|/g, '/')).join(' | ')} |`)].join('\n');

// ------------------------------------------------------------------ buffer table (F63): every activity, phase and the project
/**
 * One row per object: the probable value (plan), the target at the required probability, the reserve (target - probable), the buffer against the optimistic value
 * (target - optimistic), cost the same, and the consumed share where the targets were fixed (project and phases). `share` = the project's time reserve spread
 * over the critical activities of the most likely schedule in proportion to their duration (null for the others).
 */
export function bufferTable(project, { prob = DEFAULT_PROB, probs = {}, model = 'spider', base = 'ml', fixed = null, triples } = {}) {
  const tr = triples || finishTriples(project), rows = targetRows(project, { prob, probs, model, base, triples: tr });
  const res = E.solveCPM(project), crit = res.ok ? res.critical : new Set();
  const proj = rows[0] && rows[0].finish, dur = new Map(project.activities.map(a => [a.id, a.dur || 0]));
  const critDur = project.activities.filter(a => crit.has(a.id)).reduce((s, a) => s + (a.dur || 0), 0);
  return rows.map((r) => {
    const f = r.finish, c = r.cost, st = fixed && fixed.targets && fixed.targets[r.key] ? bufferState(fixed, project, r.key, tr) : null;
    return {
      key: r.key, kind: r.kind, id: r.id, name: r.name, prob: r.prob,
      probable: f && f.plan, target: f && f.target, reserve: f && f.buffer, optimistic: f && f.tp.o, bufferVsOpt: f && f.target - f.tp.o,
      costProbable: c && c.plan, costTarget: c && c.target, costReserve: c && c.buffer, costBufferVsOpt: c && c.target - c.tp.o,
      consumed: st ? st.finish.consumed : null, costConsumed: st ? st.cost.consumed : null,
      share: r.kind === 'act' && proj && crit.has(r.id) && critDur > 0 ? proj.buffer * dur.get(r.id) / critDur : null,
    };
  });
}

// ------------------------------------------------------------------ the A20 regression fixture (SP-09-14)
/**
 * The A20 SDPM example computed now by the engine and the curve model, against what the book and Spider publish: hard checks (must hold) and tracked differences
 * (known, shown with both numbers until the curve model closes them). -> { checks: [{ id, ok, got, want }], tracked: [{ id, book, here, diff }], hard, passed }
 */
export function a20Fixture(Eng = E) {
  const p = a20Project(Eng), v = threeVersions(p), row = targetRows(p, { prob: 70 })[0], tp = row.finish.tp;
  const durs = p.activities.map(a => a.dur);
  const chk = (id, got, want, tol = 0) => ({ id, got, want, ok: typeof want === 'number' ? Math.abs(got - want) <= tol : JSON.stringify(got) === JSON.stringify(want) });
  const checks = [
    chk('durations', durs, [4, 6, 7, 3, 2]), chk('ml_finish', v.exp.wd, 19), chk('opt_finish', v.opt.wd, 12), chk('pes_finish', v.pes.wd, 35),
    chk('target70', row.finish.target, A20_REFERENCE.target, 0.0005), chk('time_reserve', row.finish.buffer, 4.05, 0.005),
  ];
  const at = (x) => cdf('spider', tp, x) * 100;
  const tracked = [
    { id: 'p23', book: A20_REFERENCE.at[23] * 100, here: at(23) }, { id: 'p25', book: A20_REFERENCE.at[25] * 100, here: at(25) },
    { id: 'cost_target', book: 10488.64, here: row.cost.target },
  ].map(x => ({ ...x, diff: x.here - x.book }));
  return { checks, tracked, hard: checks.length, passed: checks.filter(c => c.ok).length, tp, ml: v.exp, opt: v.opt, pes: v.pes, target: row.finish.target, costTarget: row.cost.target, costBuffer: row.cost.buffer, timeBuffer: row.finish.buffer };
}
