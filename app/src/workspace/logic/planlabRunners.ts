// Runners of the five features added with the PlanLab parity tab (F90): each turns one logic module into a small table the tab shows under its row.
// A runner never edits the schedule. Pure over the day-grid project (the Spider minute CPM is not read here; the tab says so).
//
//   RUNNERS[id] = { id, inputs: [{ key, kind: 'num' | 'act', def, min, max, step }], run(project, vals, ctx) }
//   run(...) -> { ok, kpis: [{ key, value }], cols: [key], rows: [{ <col>: value }] } or { ok: false, error: <i18n key> }
//   Cell text that starts with 'ws.' is an i18n key the window translates; a number or a boolean is shown as is. Inputs are clamped to [min, max].
//   ctx.scenarios = [{ name, project }] (the schedule on screen first) for scenario-rank.
//   inputDefaults(runner, project) -> { <key>: default }; the activity default is the open activity with the least float that still has some.
import * as E from '../../engine/engine.js';
import { decisionWindow, decisionDelay } from './decisionDelay.ts';
import { reportingAge } from './reportingAge.ts';
import { rankScenarios } from './scenarioRank.ts';
import { shiftAdvisor } from './shiftAdvisor.ts';
import { optimizeObjective, mobilisation, buildObjective, ALICE_PRESETS } from '../../analysis/optimize/objective.ts';
import { minCrews } from '../../analysis/alice/crews.ts';
import { costReport } from '../../analysis/alice/costReport.ts';
import { solveAdjacency } from '../../analysis/alice/adjacency.ts';
import { stockCheck, resolveStock } from '../../analysis/alice/materials.ts';
import { continuityCheck } from '../../analysis/alice/operations.ts';

export interface RunnerNumInput {
  key: string;
  kind: 'num';
  def: number;
  min: number;
  max: number;
  step: number;
}

export interface RunnerActInput {
  key: string;
  kind: 'act';
}

export type RunnerInput = RunnerNumInput | RunnerActInput;

export interface RunnerKpi {
  key: string;
  value: unknown;
}

export type RunnerResult =
  | { ok: true; kpis: RunnerKpi[]; cols: string[]; rows: Record<string, unknown>[] }
  | { ok: false; error: string };

export interface RunnerContext {
  scenarios?: Array<{ name: string; project: Record<string, any> }>;
}

export interface PlanlabRunner {
  id: string;
  inputs: RunnerInput[];
  run: (project: Record<string, any>, vals?: Record<string, unknown>, ctx?: RunnerContext) => RunnerResult;
}

const MOB_MAX_ACTS = 300; // the search re-levels the plan hundreds of times: keep a click under a couple of seconds
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function coerce(inputs: RunnerInput[], vals: Record<string, unknown> = {}): Record<string, any> {
  const out: Record<string, any> = {};
  for (const i of inputs) {
    if (i.kind === 'act') { out[i.key] = vals[i.key] == null ? '' : String(vals[i.key]); continue; }
    const x = Number(vals[i.key]);
    out[i.key] = clamp(Number.isFinite(x) && vals[i.key] !== '' && vals[i.key] != null ? x : i.def, i.min, i.max);
  }
  return out;
}

const def = (
  id: string,
  inputs: RunnerInput[],
  body: (project: Record<string, any>, v: Record<string, any>, ctx: RunnerContext) => RunnerResult,
): PlanlabRunner => ({ id, inputs, run: (project, vals, ctx) => body(project, coerce(inputs, vals), ctx || {}) });
const num = (key: string, d: number, min: number, max: number, step = 1): RunnerNumInput => ({ key, kind: 'num', def: d, min, max, step });

export const RUNNERS: Record<string, PlanlabRunner> = {
  'decision-delay': def('decision-delay', [{ key: 'act', kind: 'act' }, num('days', 5, 0, 365)], (project, v) => {
    const win: any[] = decisionWindow(project), row = win.find(r => r.id === v.act);
    const ladder = [...new Set([Math.ceil(v.days / 4), Math.ceil(v.days / 2), v.days, v.days * 2].filter(k => k >= 1))].sort((a, b) => a - b);
    const out: any[] = (ladder.length ? ladder : [1]).map(k => decisionDelay(project, v.act, k));
    const bad = out.find(r => !r.ok);
    if (bad) return bad;
    return { ok: true, kpis: [{ key: 'float', value: out[0].floatWd }, { key: 'latest', value: row ? row.ls : null }],
      cols: ['delay', 'dFinishWd', 'dCost', 'absorbed'], rows: out.map(r => ({ delay: r.days, dFinishWd: r.dFinishWd, dCost: r.dCost, absorbed: r.absorbed })) };
  }),

  'reporting-age': def('reporting-age', [num('days', 7, 0, 365), num('stale', 7, 1, 90)], (project, v) => {
    const dataDay = Number.isInteger(project.dataDate) && project.dataDate > 0 ? project.dataDate : 0;
    const r: any = reportingAge(project, { today: dataDay + v.days, staleDays: v.stale } as any);
    if (!r.ok) return r;
    const rows = [{ scope: 'ws.plp.v.project', what: project.name || '', asOf: r.dataDay, age: r.age, state: 'ws.plp.v.' + r.level }]
      .concat(r.active.map((a: any) => ({ scope: 'ws.plp.v.running', what: a.id + ' ' + a.name, asOf: a.asOf, age: a.age, state: a.stale ? 'ws.plp.v.stale' : 'ws.plp.v.fresh' })))
      .concat(r.missing.map((m: any) => ({ scope: 'ws.plp.v.latestart', what: m.id + ' ' + m.name, asOf: m.plannedStart, age: m.lateBy, state: 'ws.plp.v.late' })));
    return { ok: true, kpis: [{ key: 'stale', value: r.staleCount }, { key: 'late', value: r.missing.length }], cols: ['scope', 'what', 'asOf', 'age', 'state'], rows };
  }),

  'scenario-rank': def('scenario-rank', [num('wFinish', 1, 0, 10, 0.5), num('wCost', 1, 0, 10, 0.5)], (project, v, ctx) => {
    const list = ctx.scenarios && ctx.scenarios.length ? ctx.scenarios : [{ name: project.name || '', project }];
    const rows: any[] = rankScenarios(list, (p: any) => E.solveCPM(p), ((p: any, res: any) => E.computeCosts(p, res).total) as any, { finish: v.wFinish, cost: v.wCost });
    return { ok: true, kpis: [{ key: 'best', value: rows[0].name }, { key: 'count', value: rows.length }], cols: ['rank', 'name', 'finish', 'cost', 'delta', 'costDelta', 'score'],
      rows: rows.map(r => ({ rank: r.rank, name: r.name, finish: r.finish, cost: r.cost, delta: r.delta, costDelta: r.costDelta, score: Math.round(r.score * 1000) / 1000 })) };
  }),

  'shift-advisor': def('shift-advisor', [num('factor', 2, 1.1, 4, 0.1), num('premium', 0.5, 0, 2, 0.05)], (project, v) => {
    const r: any = shiftAdvisor(project, { factor: v.factor, premium: v.premium, limit: 8 });
    if (!r.ok) return r;
    return { ok: true, kpis: [{ key: 'gain', value: r.rows.length ? r.rows[0].gainWd : 0 }, { key: 'net', value: r.rows.length ? r.rows[0].net : 0 }],
      cols: ['id', 'name', 'dur', 'newDur', 'gainWd', 'extraCost', 'saving', 'net'], rows: r.rows };
  }),

  'mobilisation-cost': def('mobilisation-cost', [num('weight', 3, 0, 50), num('gap', 5, 0, 30)], (project, v) => {
    if (project.activities.length > MOB_MAX_ACTS) return { ok: false, error: 'ws.plp.err.too_big' };
    const side = (run: any) => ({ makespan: run.res.makespan, events: mobilisation(project as any, run.res, v.gap).events });
    const timeOnly: any = optimizeObjective(project as any, { makespan: 1 }, { seed: 12, iters: 150 });
    const weighted: any = optimizeObjective(project as any, { makespan: 1, mobil: v.weight, mobilGap: v.gap }, { seed: 12, iters: 150 });
    if (!timeOnly.ok || !weighted.ok) return { ok: false, error: 'ws.plp.err.no_plan' };
    const a = side(timeOnly), w = side(weighted), score = (x: { makespan: number; events: number }) => x.makespan + v.weight * x.events;
    const b = score(w) <= score(a) ? w : a; // the search may not beat the time-only plan on the combined score: then that plan stays the answer
    const rows = [{ plan: 'ws.plp.v.time_only', makespan: a.makespan, events: a.events, score: score(a) }, { plan: 'ws.plp.v.weighted', makespan: b.makespan, events: b.events, score: score(b) }];
    return { ok: true, kpis: [{ key: 'saved', value: a.events - b.events }, { key: 'days', value: b.makespan - a.makespan }], cols: ['plan', 'makespan', 'events', 'score'], rows };
  }),

  // ALICE parity (docs/roadmap/alice-parity.md G10, G24, G13): ranked objectives with a run time, the fewest crews for a finish, direct vs idle cost.
  'alice-ranked': def('alice-ranked', [num('preset', 0, 0, Object.keys(ALICE_PRESETS).length - 1), num('seconds', 2, 0.5, 30, 0.5)], (project, v) => {
    if (project.activities.length > MOB_MAX_ACTS) return { ok: false, error: 'ws.plp.err.too_big' };
    const preset = Object.keys(ALICE_PRESETS)[Math.round(v.preset)], spec = { preset };
    const run: any = optimizeObjective(project as any, spec as any, { seed: 12, iters: 400, budgetMs: v.seconds * 1000 });
    if (!run.ok) return { ok: false, error: 'ws.plp.err.no_plan' };
    const obj: any = buildObjective(spec as any), before = obj.terms(project, E.airl(project, E.makeOrder(project, 'LST'))), r2 = (x: number) => Math.round(x * 100) / 100;
    const rows = obj.spec.rank.map((k: string, i: number) => ({ rank: i + 1, term: 'ws.plp.v.obj_' + k, rule: r2(before[k]), ranked: r2(run.terms[k]) }));
    return { ok: true, kpis: [{ key: 'preset', value: preset }, { key: 'tried', value: run.tried }], cols: ['rank', 'term', 'rule', 'ranked'], rows };
  }),

  'alice-crews': def('alice-crews', [num('slack', 0, 0, 365)], (project, v) => {
    if (project.activities.length > MOB_MAX_ACTS) return { ok: false, error: 'ws.plp.err.too_big' };
    const cpm = E.solveCPM(project);
    const r: any = cpm.ok ? minCrews(project as any, { target: cpm.makespanWd + v.slack }) : null;
    if (!r || !r.ok) return { ok: false, error: 'ws.plp.err.no_plan' };
    const rows = (project.resources as any[]).filter(x => x.id in r.caps).map(x => ({ id: x.id, name: x.name || x.id, now: x.cap, min: r.caps[x.id], saved: x.cap - r.caps[x.id] }));
    return { ok: true, kpis: [{ key: 'target', value: r.target }, { key: 'saved', value: rows.reduce((s, x) => s + Math.max(0, x.saved), 0) }], cols: ['id', 'name', 'now', 'min', 'saved'], rows };
  }),

  'alice-cost': def('alice-cost', [], (project) => {
    const res = E.airl(project, E.makeOrder(project, 'LST'));
    if (!res.ok) return { ok: false, error: 'ws.plp.err.no_plan' };
    const rep: any = costReport(project as any, res as any), r2 = (x: number) => Math.round(x * 100) / 100;
    const rows = rep.resources.map((x: any) => ({ id: x.id, kind: 'ws.plp.v.kind_' + x.kind, busy: x.busyUnitDays, direct: r2(x.direct), idle: r2(x.idle), util: Math.round(x.utilization * 100) }));
    return { ok: true, kpis: [{ key: 'direct', value: r2(rep.total.direct) }, { key: 'idle', value: r2(rep.total.idle) }], cols: ['id', 'kind', 'busy', 'direct', 'idle', 'util'], rows };
  }),

  // G8 adjacency groups (project.alice.adjacency: [{ name, elements, links, starts }]), G7 material stock, G9 continuity check
  'alice-adjacency': def('alice-adjacency', [num('tries', 60, 1, 400)], (project, v) => {
    const groups: any[] = (project.alice && project.alice.adjacency) || [];
    if (!groups.length) return { ok: true, kpis: [{ key: 'state', value: 'ws.plp.v.none' }, { key: 'tried', value: 0 }], cols: ['problem'], rows: [{ problem: 'ws.plp.err.no_adjacency' }] };
    const r: any = solveAdjacency(project as any, groups, { seed: 1, tries: v.tries });
    if (!r.ok) return { ok: true, kpis: [{ key: 'state', value: 'ws.plp.v.infeasible' }, { key: 'tried', value: r.tried || 0 }], cols: ['problem'], rows: r.errors.map((e: any) => ({ problem: e })) };
    const rows = groups.flatMap((g, i) => Object.entries(r.parents[i]).map(([el, from]) => ({ group: g.name, element: el, opener: from })));
    return { ok: true, kpis: [{ key: 'finish', value: r.finish }, { key: 'tried', value: r.tried }], cols: ['group', 'element', 'opener'], rows };
  }),

  'alice-materials': def('alice-materials', [], (project) => {
    if (!(project.alice && project.alice.materials && project.alice.materials.length)) return { ok: true, kpis: [{ key: 'over', value: 0 }, { key: 'finish', value: null }], cols: ['material'], rows: [{ material: 'ws.plp.err.no_alice' }] };
    const before: any = stockCheck(project as any, E.airl(project, E.makeOrder(project, 'LST')) as any), fix: any = resolveStock(project as any);
    const rows = [...before.violations.map((x: any) => ({ material: x.material, what: 'ws.plp.v.over_stock', value: x.use + ' / ' + x.qty, day: x.day })),
      ...before.consumables.map((c: any) => ({ material: c.name, what: 'ws.plp.v.consumed', value: c.total, day: c.cost }))];
    return { ok: true, kpis: [{ key: 'over', value: before.violations.length }, { key: 'finish', value: fix.ok ? fix.res.makespanWd : null }], cols: ['material', 'what', 'value', 'day'], rows };
  }),

  'alice-continuity': def('alice-continuity', [], (project) => {
    const w: any[] = continuityCheck(project as any);
    return { ok: true, kpis: [{ key: 'count', value: w.length }], cols: ['id', 'message'], rows: w.length ? w : [{ id: '', message: 'ws.plp.v.no_too_long' }] };
  }),
};

export function inputDefaults(runner: PlanlabRunner, project: Record<string, any>): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const i of runner.inputs) {
    if (i.kind === 'act') { const win: any[] = decisionWindow(project); out[i.key] = (win.find(r => r.floatWd > 0) || win[0] || {}).id || ''; } else out[i.key] = i.def;
  }
  return out;
}
