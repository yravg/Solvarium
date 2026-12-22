// Portable plan API (BRG-13): any yravg app sends one plain JSON plan (ISO dates, tasks, links, resources, calendar) and gets the CPM and the
// resource-constrained (AIRL) schedule back in one stateless call; solv.plan.stage keeps it in the workspace for the deeper solv.* tools.
// The plan is mapped onto the engine's day grid (day 0 = plan.start, durations and lags in whole working days); nothing else is assumed.
import { addDays, daysBetween } from '../../app/src/io/xlsxGantt.js';
import { engineApi } from '../../app/src/engine/engineApi.js';
import { hasResourceDemand } from '../../app/src/engine/resourceDemand.js';
import { E, obj, out, str, int, num, bool, arr, date, ann, check, stage, summary, ensureBridgeWasm } from './tools.mjs';
import { fail } from './core.mjs';

const ID = str('Task or resource id', { minLength: 1, maxLength: 64 });
const WEEK = arr({ type: 'integer', enum: [0, 1] }, 'Working days Monday..Sunday, 1 = works', { minItems: 7, maxItems: 7 });
const DAYS = arr(date('date'), 'ISO dates', { maxItems: 2000 });
const CAL = obj({ workweek: WEEK, holidays: DAYS, workdays: { ...DAYS, description: 'Extra working dates (a Saturday shift)' } });
const LINK = { oneOf: [str('"A" (finish-to-start), "A:SS", "A:FF+2", "A:+3" (FS lag 3) or "A:SS-1"', { minLength: 1, maxLength: 80 }),
  obj({ on: ID, type: { type: 'string', enum: ['FS', 'SS', 'FF', 'SF'], default: 'FS' }, lag: int('Lag in working days (negative = lead)', { minimum: -3650, maximum: 3650, default: 0 }) }, ['on'])] };
const TASK = obj({
  id: ID, name: str('Name', { maxLength: 200 }), duration: int('Working days (0 = milestone)', { minimum: 0, maximum: 3650 }), wbs: str('WBS / group', { maxLength: 200 }),
  depends: arr(LINK, 'Predecessors', { maxItems: 500 }), resources: { type: 'object', description: 'Units per day by resource id, like { "CRANE": 1 }', additionalProperties: { type: 'number', minimum: 0, maximum: 1e6 } },
  calendar: str('Calendar id from plan.calendars (default: plan.calendar)', { maxLength: 64 }),
  constraint: obj({ type: { type: 'string', enum: E.CSTR_TYPES }, date: date('Constraint date') }, ['type', 'date']),
}, ['id', 'duration']);
export const PLAN_SCHEMA = obj({
  name: str('Plan name', { maxLength: 200 }), start: date('Day 0: the first possible working day'), calendar: CAL,
  calendars: { type: 'object', description: 'More calendars by id, for tasks that name one', additionalProperties: CAL },
  resources: arr(obj({ id: ID, name: str('Name', { maxLength: 200 }), capacity: num('Units available per day', { minimum: 0, maximum: 1e6 }), costPerDay: num('Cost per unit-day', { minimum: 0 }) }, ['id', 'capacity']), 'Renewable resources', { maxItems: 2000 }),
  tasks: arr(TASK, 'Tasks', { minItems: 1, maxItems: 20000 }),
}, ['start', 'tasks']);
const OPTIONS = obj({ level: bool('Resource-constrained schedule when any task asks for a resource', true), rule: { type: 'string', enum: ['LST', 'LFT', 'SLK', 'ES', 'MTS'], default: 'LST', description: 'Priority rule for levelling' },
  engine: { type: 'string', enum: ['auto', 'rcpsp-dbga', 'rcpsp-rl', 'jsp-tabu', 'airl'], description: 'Optional solver selector via solve_auto (omit for rule-based AIRL / options.optimize)' },
  schedules: int('Schedule evaluation budget when options.engine is set', { minimum: 1, maximum: 200000, default: 2000 }),
  seed: int('Random seed when options.engine is set', { minimum: 0, maximum: 2147483647, default: 12 }),
  optimize: obj({ iterations: int('Search steps', { minimum: 1, maximum: 20000, default: 1000 }), seed: int('Seed', { minimum: 0, maximum: 2147483647, default: 1 }) }) });

const parseLink = (l, ids) => {
  if (typeof l !== 'string') return { id: l.on, type: l.type || 'FS', lag: l.lag || 0 };
  if (ids.has(l)) return { id: l, type: 'FS', lag: 0 };
  const m = /^(.+):(FS|SS|FF|SF)?([+-]\d+)?$/.exec(l);
  if (!m || (!m[2] && !m[3])) return { id: l, type: 'FS', lag: 0 }; // unknown id: refused below with its name
  return { id: m[1], type: m[2] || 'FS', lag: m[3] ? +m[3] : 0 };
};

/** A portable plan -> an engine project on the day grid of plan.start. Throws invalid_input with the first problem it finds. */
export function toProject(plan, horizon) {
  const ids = new Set(), resIds = new Set((plan.resources || []).map(r => r.id));
  for (const t of plan.tasks) { if (ids.has(t.id)) fail('invalid_input', 'task id ' + t.id + ' is used twice'); ids.add(t.id); }
  if (resIds.size !== (plan.resources || []).length) fail('invalid_input', 'a resource id is used twice');
  const day0 = (new Date(plan.start + 'T00:00:00Z').getUTCDay() + 6) % 7, at = d => daysBetween(plan.start, d);
  const cal = (id, c = {}) => E.makeCalendar(id, id, c.workweek || [1, 1, 1, 1, 1, 0, 0], day0, horizon, { nonWorkDays: (c.holidays || []).map(at), workDays: (c.workdays || []).map(at) });
  const calendars = { std: cal('std', plan.calendar) };
  for (const [id, c] of Object.entries(plan.calendars || {})) calendars[id] = cal(id, c);
  const activities = plan.tasks.map(t => {
    const preds = (t.depends || []).map(l => parseLink(l, ids));
    for (const l of preds) if (!ids.has(l.id)) fail('invalid_input', 'task ' + t.id + ' depends on ' + l.id + ', which is not a task');
    for (const r of Object.keys(t.resources || {})) if (!resIds.has(r)) fail('invalid_input', 'task ' + t.id + ' asks for resource ' + r + ', which is not in plan.resources');
    if (t.calendar && !calendars[t.calendar]) fail('invalid_input', 'task ' + t.id + ' names calendar ' + t.calendar + ', which is not in plan.calendars');
    const a = { id: t.id, name: t.name || t.id, dur: t.duration, preds, req: { ...(t.resources || {}) }, cal: t.calendar || 'std', wbs: t.wbs || '' };
    if (t.constraint) a.cstr = { type: t.constraint.type, day: at(t.constraint.date) };
    return a;
  });
  const resources = (plan.resources || []).map(r => ({ id: r.id, name: r.name || r.id, cap: r.capacity, rate: r.costPerDay || 0 }));
  return { key: 'plan', name: plan.name || 'Plan', unit: 'wd', horizon, defaultCal: 'std', calendars, resources, activities };
}

// Calendar days the plan can need: every working day, every lag and the latest constraint, stretched for weekends and holidays; doubled until it fits.
const firstHorizon = plan => {
  const work = plan.tasks.reduce((s, t) => s + t.duration + (t.depends || []).reduce((q, l) => q + Math.abs(typeof l === 'string' ? +((/[+-]\d+$/.exec(l) || [0])[0]) : l.lag || 0), 0), 0);
  const cst = Math.max(0, ...plan.tasks.filter(t => t.constraint).map(t => daysBetween(plan.start, t.constraint.date)));
  return Math.min(80000, cst + Math.ceil(work * 1.5) + 60);
};
function solveIn(plan, fn) {
  for (let h = firstHorizon(plan); ; h *= 2) {
    const p = check(toProject(plan, h)), r = fn(p);
    if (r.done || h >= 80000) return r;
  }
}

export function solvePlan(plan, o = {}) {
  return solveIn(plan, p => {
    const cpm = E.solveCPM(p);
    if (!cpm || cpm.ok === false) fail('invalid_input', 'the plan does not solve (' + ((cpm && (cpm.error || cpm.reason)) || 'no result') + ')');
    const needs = o.level !== false && hasResourceDemand(p);
    let lev = null, engine = null;
    if (needs) {
      if (o.engine) {
        const auto = engineApi.solveAuto(p, {
          engine: o.engine,
          schedules: o.schedules ?? (o.optimize && o.optimize.iterations) ?? 2000,
          seed: o.seed ?? (o.optimize && o.optimize.seed) ?? 12,
        });
        if (!auto || auto.ok === false) fail('invalid_input', 'solve_auto failed (' + ((auto && auto.error) || 'no result') + ')');
        const order = Array.isArray(auto.order) && auto.order.length === p.activities.length ? auto.order : E.makeOrder(p, 'LFT', o.seed ?? 12, cpm);
        const rep = E.airl(p, order);
        if (rep && rep.ok && rep.makespan === auto.makespan) lev = rep;
        else {
          const usage = {};
          for (const r of p.resources) usage[r.id] = new Int16Array(p.horizon + 2);
          for (const a of p.activities) {
            const s0 = auto.start[a.id] ?? 0, f0 = auto.finish[a.id] ?? s0;
            for (const [rid, u] of Object.entries(a.req || {})) if (u > 0 && usage[rid]) for (let t = s0; t < f0 && t < usage[rid].length; t++) usage[rid][t] += u;
          }
          lev = { ok: true, mode: auto.engine, S: auto.start, F: auto.finish, makespan: auto.makespan, makespanWd: E.wdBefore(p.calendars[p.defaultCal], auto.makespan), usage, overloads: [], order };
        }
        engine = auto.engine;
      } else {
        lev = E.airl(p, E.makeOrder(p, o.rule || 'LST')); engine = 'airl-' + (o.rule || 'LST');
        if (o.optimize) {
          const opt = E.createOptimizer(p, { objective: 'time', seed: o.optimize.seed ?? 1, iters: o.optimize.iterations ?? 1000 });
          for (let i = 0; i < (o.optimize.iterations ?? 1000); i++) opt.step();
          const best = E.airl(p, [...opt.best.order]); // replayed through plain AIRL: the answer is what airl(project, order) gives
          if (best.makespan <= lev.makespan) { lev = best; engine = 'airl-optimized'; }
        }
      }
    }
    const span = Math.max(cpm.makespan, lev ? lev.makespan : 0);
    return { done: span < p.horizon - 1, p, cpm, lev, engine };
  });
}

const d = (plan, day) => addDays(plan.start, day);
const fin = (plan, S, F) => d(plan, Math.max(S, F - 1)); // F is exclusive; a milestone finishes on its start
const peak = u => { let m = 0; for (const v of u || []) if (v > m) m = v; return +m.toFixed(4); };

export function planAnswer(plan, { p, cpm, lev, engine }) {
  const crit = new Set(cpm.critical || []), byS = (x, y) => (x.start < y.start ? -1 : x.start > y.start ? 1 : x.id < y.id ? -1 : 1);
  const tasks = p.activities.map(a => {
    // a 0-day task after an FS / FF link is a finish milestone: it sits on the day its predecessor ends (S is the exclusive boundary after it)
    const endMs = a.dur === 0 && a.preds.some(l => l.type === 'FS' || l.type === 'FF'), s = S => d(plan, endMs ? Math.max(0, S - 1) : S);
    const f = (S, F) => (a.dur === 0 ? s(S) : fin(plan, S, F));
    const r = { id: a.id, name: a.name, wbs: a.wbs, duration: a.dur, milestone: a.dur === 0, start: s(cpm.S[a.id]), finish: f(cpm.S[a.id], cpm.F[a.id]),
      lateStart: s(cpm.LS[a.id]), lateFinish: f(cpm.LS[a.id], cpm.LF[a.id]), totalFloat: cpm.TF[a.id] ?? null, critical: crit.has(a.id) };
    if (lev) { r.levelledStart = s(lev.S[a.id]); r.levelledFinish = f(lev.S[a.id], lev.F[a.id]); r.levelDelay = lev.S[a.id] - cpm.S[a.id]; }
    return r;
  }).sort(byS);
  const critical = tasks.filter(t => t.critical).map(t => t.id);
  const resources = p.resources.map(r => ({ id: r.id, name: r.name, capacity: r.cap, peakCpm: peak(cpm.usage && cpm.usage[r.id]), peakLevelled: lev ? peak(lev.usage && lev.usage[r.id]) : null,
    overloads: (cpm.overloads || []).filter(o => o.res === r.id).slice(0, 100).map(o => ({ from: d(plan, o.from), to: d(plan, Math.max(o.from, o.to - 1)), peak: o.peak })) }));
  const head = (res, eng) => ({ engine: eng, makespan: res.makespan, workingDays: res.makespanWd ?? null, start: plan.start, finish: d(plan, Math.max(0, res.makespan - 1)) });
  return { name: plan.name || 'Plan', cpm: head(cpm, 'cpm'), levelled: lev ? { ...head(lev, engine), delayDays: lev.makespan - cpm.makespan } : null, critical, tasks, resources };
}

const DATED = { type: ['string', 'null'] };
const HEAD = out({ engine: str('cpm, airl-<rule> or airl-optimized'), makespan: int('calendar days from start to finish'), workingDays: { type: ['integer', 'null'] }, start: date('start'), finish: date('finish'), delayDays: int('levelled minus CPM, calendar days') }, ['engine', 'finish']);
export const planTools = [
  {
    name: 'solv.plan.solve', since: '1.8.0', title: 'Schedule a portable plan (CPM + resource-constrained)', annotations: ann.RO,
    description: 'Stateless scheduling for any app: send one JSON plan (start date, tasks with working-day durations, FS/SS/FF/SF links with lags, resources with a daily capacity, calendar and holidays, constraints) and get the CPM schedule (early / late dates, total float in working days, critical path) and, when tasks use resources, the resource-constrained schedule (AIRL by a priority rule, optimised, or solve_auto via options.engine: deterministic for the same seed) with resource peaks and the overloads the CPM plan leaves. Nothing is stored.',
    input: obj({ plan: PLAN_SCHEMA, options: OPTIONS }, ['plan']),
    output: out({ name: str('plan name'), cpm: HEAD, levelled: { oneOf: [HEAD, { type: 'null' }] }, critical: arr({ type: 'string' }, 'critical task ids in time order'),
      tasks: arr(out({ id: str('id'), name: str('name'), wbs: str('wbs'), duration: int('working days'), milestone: { type: 'boolean' }, start: date('early start'), finish: date('early finish'), lateStart: date('late start'), lateFinish: date('late finish'), totalFloat: { type: ['integer', 'null'] }, critical: { type: 'boolean' }, levelledStart: DATED, levelledFinish: DATED, levelDelay: int('levelled start minus early start, calendar days') })),
      resources: arr(out({ id: str('id'), name: str('name'), capacity: num('per day'), peakCpm: num('peak demand unlevelled'), peakLevelled: { type: ['number', 'null'] }, overloads: arr(out({ from: date('from'), to: date('to'), peak: num('demand') })) })) }, ['cpm', 'levelled', 'critical', 'tasks', 'resources']),
    async run(a) {
      if (a.options && a.options.engine) await ensureBridgeWasm();
      return planAnswer(a.plan, solvePlan(a.plan, a.options || {}));
    },
  },
  {
    name: 'solv.plan.stage', since: '1.4.0', title: 'Stage a portable plan', annotations: ann.STAGE,
    description: 'Stage a portable plan (the same JSON as solv.plan.solve) in the bridge workspace and return its project id, so solv.schedule.* (health, drag, optimize), solv.risk.montecarlo, solv.changeset.* and solv.project.export (XER, MS Project XML, Excel) can work on it.',
    input: obj({ plan: PLAN_SCHEMA }, ['plan']),
    output: out({ id: str('project id'), name: str('name'), activities: int('activity count'), resources: int('resource count'), startDate: date('day 0') }, ['id', 'activities', 'startDate']),
    run(a, { ws }) {
      const { p } = solvePlan(a.plan, { level: false }), { id, rec } = stage(ws, p, { name: a.plan.name || 'Plan', format: 'plan', startDate: a.plan.start });
      return summary(id, rec);
    },
  },
];
