// Runners of the five features added with the PlanLab parity tab (F90): each turns one logic module into a small table the tab shows under its row.
// A runner never edits the schedule. Pure over the day-grid project (the Spider minute CPM is not read here; the tab says so).
//
//   RUNNERS[id] = { id, inputs: [{ key, kind: 'num' | 'act', def, min, max, step }], run(project, vals, ctx) }
//   run(...) -> { ok, kpis: [{ key, value }], cols: [key], rows: [{ <col>: value }] } or { ok: false, error: <i18n key> }
//   Cell text that starts with 'ws.' is an i18n key the window translates; a number or a boolean is shown as is. Inputs are clamped to [min, max].
//   ctx.scenarios = [{ name, project }] (the schedule on screen first) for scenario-rank.
//   inputDefaults(runner, project) -> { <key>: default }; the activity default is the open activity with the least float that still has some.
import * as E from '../../engine/engine.js';
import { decisionWindow, decisionDelay } from './decisionDelay.js';
import { reportingAge } from './reportingAge.js';
import { rankScenarios } from './scenarioRank.js';
import { shiftAdvisor } from './shiftAdvisor.js';
import { optimizeObjective, mobilisation } from '../../analysis/optimize/objective.js';

const MOB_MAX_ACTS = 300; // the search re-levels the plan hundreds of times: keep a click under a couple of seconds
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function coerce(inputs, vals = {}) {
  const out = {};
  for (const i of inputs) {
    if (i.kind === 'act') { out[i.key] = vals[i.key] == null ? '' : String(vals[i.key]); continue; }
    const x = Number(vals[i.key]);
    out[i.key] = clamp(Number.isFinite(x) && vals[i.key] !== '' && vals[i.key] != null ? x : i.def, i.min, i.max);
  }
  return out;
}

const def = (id, inputs, body) => ({ id, inputs, run: (project, vals, ctx) => body(project, coerce(inputs, vals), ctx || {}) });
const num = (key, d, min, max, step = 1) => ({ key, kind: 'num', def: d, min, max, step });

export const RUNNERS = {
  'decision-delay': def('decision-delay', [{ key: 'act', kind: 'act' }, num('days', 5, 0, 365)], (project, v) => {
    const win = decisionWindow(project), row = win.find(r => r.id === v.act);
    const ladder = [...new Set([Math.ceil(v.days / 4), Math.ceil(v.days / 2), v.days, v.days * 2].filter(k => k >= 1))].sort((a, b) => a - b);
    const out = (ladder.length ? ladder : [1]).map(k => decisionDelay(project, v.act, k));
    const bad = out.find(r => !r.ok);
    if (bad) return bad;
    return { ok: true, kpis: [{ key: 'float', value: out[0].floatWd }, { key: 'latest', value: row ? row.ls : null }],
      cols: ['delay', 'dFinishWd', 'dCost', 'absorbed'], rows: out.map(r => ({ delay: r.days, dFinishWd: r.dFinishWd, dCost: r.dCost, absorbed: r.absorbed })) };
  }),

  'reporting-age': def('reporting-age', [num('days', 7, 0, 365), num('stale', 7, 1, 90)], (project, v) => {
    const dataDay = Number.isInteger(project.dataDate) && project.dataDate > 0 ? project.dataDate : 0;
    const r = reportingAge(project, { today: dataDay + v.days, staleDays: v.stale });
    if (!r.ok) return r;
    const rows = [{ scope: 'ws.plp.v.project', what: project.name || '', asOf: r.dataDay, age: r.age, state: 'ws.plp.v.' + r.level }]
      .concat(r.active.map(a => ({ scope: 'ws.plp.v.running', what: a.id + ' ' + a.name, asOf: a.asOf, age: a.age, state: a.stale ? 'ws.plp.v.stale' : 'ws.plp.v.fresh' })))
      .concat(r.missing.map(m => ({ scope: 'ws.plp.v.latestart', what: m.id + ' ' + m.name, asOf: m.plannedStart, age: m.lateBy, state: 'ws.plp.v.late' })));
    return { ok: true, kpis: [{ key: 'stale', value: r.staleCount }, { key: 'late', value: r.missing.length }], cols: ['scope', 'what', 'asOf', 'age', 'state'], rows };
  }),

  'scenario-rank': def('scenario-rank', [num('wFinish', 1, 0, 10, 0.5), num('wCost', 1, 0, 10, 0.5)], (project, v, ctx) => {
    const list = ctx.scenarios && ctx.scenarios.length ? ctx.scenarios : [{ name: project.name || '', project }];
    const rows = rankScenarios(list, p => E.solveCPM(p), (p, res) => E.computeCosts(p, res).total, { finish: v.wFinish, cost: v.wCost });
    return { ok: true, kpis: [{ key: 'best', value: rows[0].name }, { key: 'count', value: rows.length }], cols: ['rank', 'name', 'finish', 'cost', 'delta', 'costDelta', 'score'],
      rows: rows.map(r => ({ rank: r.rank, name: r.name, finish: r.finish, cost: r.cost, delta: r.delta, costDelta: r.costDelta, score: Math.round(r.score * 1000) / 1000 })) };
  }),

  'shift-advisor': def('shift-advisor', [num('factor', 2, 1.1, 4, 0.1), num('premium', 0.5, 0, 2, 0.05)], (project, v) => {
    const r = shiftAdvisor(project, { factor: v.factor, premium: v.premium, limit: 8 });
    if (!r.ok) return r;
    return { ok: true, kpis: [{ key: 'gain', value: r.rows.length ? r.rows[0].gainWd : 0 }, { key: 'net', value: r.rows.length ? r.rows[0].net : 0 }],
      cols: ['id', 'name', 'dur', 'newDur', 'gainWd', 'extraCost', 'saving', 'net'], rows: r.rows };
  }),

  'mobilisation-cost': def('mobilisation-cost', [num('weight', 3, 0, 50), num('gap', 5, 0, 30)], (project, v) => {
    if (project.activities.length > MOB_MAX_ACTS) return { ok: false, error: 'ws.plp.err.too_big' };
    const side = (run) => ({ makespan: run.res.makespan, events: mobilisation(project, run.res, v.gap).events });
    const timeOnly = optimizeObjective(project, { makespan: 1 }, { seed: 12, iters: 150 });
    const weighted = optimizeObjective(project, { makespan: 1, mobil: v.weight, mobilGap: v.gap }, { seed: 12, iters: 150 });
    if (!timeOnly.ok || !weighted.ok) return { ok: false, error: 'ws.plp.err.no_plan' };
    const a = side(timeOnly), w = side(weighted), score = (x) => x.makespan + v.weight * x.events;
    const b = score(w) <= score(a) ? w : a; // the search may not beat the time-only plan on the combined score: then that plan stays the answer
    const rows = [{ plan: 'ws.plp.v.time_only', makespan: a.makespan, events: a.events, score: score(a) }, { plan: 'ws.plp.v.weighted', makespan: b.makespan, events: b.events, score: score(b) }];
    return { ok: true, kpis: [{ key: 'saved', value: a.events - b.events }, { key: 'days', value: b.makespan - a.makespan }], cols: ['plan', 'makespan', 'events', 'score'], rows };
  }),
};

export function inputDefaults(runner, project) {
  const out = {};
  for (const i of runner.inputs) {
    if (i.kind === 'act') { const win = decisionWindow(project); out[i.key] = (win.find(r => r.floatWd > 0) || win[0] || {}).id || ''; } else out[i.key] = i.def;
  }
  return out;
}
