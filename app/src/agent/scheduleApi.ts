// AGT-001: the typed schedule API of the chat agent. The agent's turn code (state/agent.js, state/agentChat.js, agent/analysisTools.js,
// agent/sources.js, agent/scheduleBuilder.js, the proposal impact, workspace/logic/chatWire.js and editStream.js) reaches the engine and the
// open plan only through this object: it reads and solves freely, a change is a change set that `propose` hands to the planner, and `commit`
// is the one place that writes the plan. No module of agent/ and no state/agent*.js imports the engine (test:pl5-worker 'AGT-001'). The skills sandbox has the same contract in a worker (workspace/logic/skillWorkerCore.js SCHEDULE_API).
import { toolGate } from './tiers.ts';
import { engineApi } from '../engine/engineApi.js';
import * as gridEngine from '../engine/engine.js';
import { solveRcpspRlJs } from '../engine/rcpspRl.ts';
import { cpmWithCalc } from '../workspace/logic/calcEngine.ts';
import { requireAgentWasm, wasmAgentScheduleApi } from '../engine/agentWasmBridge.ts';

const { airl, auditSchedule, computeCosts, crashWhatIf, createOptimizer, makeCalendar, makeOrder, mulberry32, solveCPM, wdBefore, wdBetween } = gridEngine;

// Detached what-if and historical calculations keep their original engine
// options. They never read or write the open plan.
export const detachedSchedule = Object.freeze({
  cpm: solveCPM,
  cpmWithProjectOptions: (project: Parameters<typeof solveCPM>[0]) => cpmWithCalc(project, solveCPM),
  level: airl,
  order: makeOrder,
  costs: computeCosts,
  audit: auditSchedule,
  crash: crashWhatIf,
  optimizer: createOptimizer,
  randomFromSeed: mulberry32,
  calendar: makeCalendar,
  wdBefore,
  wdBetween,
  searchPriority: solveRcpspRlJs,
});

export function cpmWithHostEngine(engine: { solveCPM: typeof solveCPM }, project: Parameters<typeof solveCPM>[0]) {
  return engine.solveCPM(project);
}

export function detachedPlannerScheduleApi(engine?: { airl: typeof airl }) {
  if (!engine) return scheduleApi({ E: gridEngine });
  const level = (order: Parameters<typeof airl>[1], project: Parameters<typeof airl>[0]) => engine.airl(project, order);
  return scheduleApi({ E: engine, levelPlan: level, levelPlanAsync: async (order: Parameters<typeof airl>[1], project: Parameters<typeof airl>[0]) => level(order, project) });
}

export const CHAT_SCHEDULE_API = {
  read: { args: '()', returns: 'a frozen copy of the open project (activities and resources copied, calendars shared)' },
  cpm: { args: '(project = open project)', returns: 'the CPM of the engine: { ok, makespan, makespanWd, ES, EF, LS, LF, TF, critical } or { ok: false, error }' },
  level: { args: '(order = current order, project = open project)', returns: 'the resource-levelled plan of the Level button' },
  levelAsync: { args: '(order = current order, project = open project)', returns: 'a promise of the same plan, made off the page from 2,000 activities' },
  order: { args: '(project, rule = "LST")', returns: '[id] priority order' },
  crashWhatIf: { args: '(activityId: string, cutDays: number)', returns: 'the finish with that activity shortened, on the current order' },
  costs: { args: '(project, result)', returns: '{ total, ... }' },
  drag: { args: '(mode = "cpm")', returns: 'the drag table of the Drag Lab: { rows: [{ id, name, drag, dragWd, dragCost }] }' },
  calendar: { args: '(id: string, name: string, week: [7 x 0 | 1], day0: number, horizon: number, options?)', returns: 'a working calendar of the engine' },
  wdBetween: { args: '(calendar, fromDay: number, toDay: number)', returns: 'working days of the calendar between two days' },
  constraintTypes: { args: '()', returns: '[string] the constraint types the engine solves' },
  demo: { args: '()', returns: 'the built-in construction project (the accuracy benchmark runs on it)' },
  optimize: { args: '(iterations?: number)', returns: 'undefined; starts the Optimize search of the header, the result is written by the app' },
  levelSpiderAsync: { args: '(project = open project)', returns: 'a promise of the Spider RSC run of that project, made off the page' },
  relevelSpider: { args: '(changeSet, by = "planner", run = none)', returns: 'undefined; the Spider RSC plan levelled again (or the run handed in), written through commit' },
  propose: { args: '(proposal: { summary: string, edits | rows: [object] })', returns: 'the proposal with its impact, status pending (nothing is applied)' },
  commit: { args: '(changeSet: { label: string, edits: [object] }, plan: { project?, baseline?, leveled?, levelEvents?, order?, orderRule? }, by = "planner")', returns: 'undefined; the planner only (tier T2)' },
};

/** Acumen Fuse metrics { metrics, rows, project, vars } for agent code (agent/fuseDcma.js): the engine door engineApi.fuseMetrics (RS-FUSE.2),
 *  Rust when loaded, else js (fuse.js evalMetrics, passed in so the Fuse library stays in its own chunk). Needs no open plan, so it is not on the API object. */
export const fuseMetrics = (input: any, js: any) => engineApi.fuseMetrics(input, js);

export function validateChangeSet(cs: any) {
  const w = requireAgentWasm(
    'validateChangeSet',
    wasmAgentScheduleApi<{ cs?: Array<string | null> }>({ changeSets: [cs ?? null] }),
    () => ({ cs: [null] }),
  );
  return Array.isArray(w.cs) && w.cs.length === 1 ? w.cs[0] : null;
}

const PLAN_KEYS = ['project', 'baseline', 'leveled', 'levelEvents', 'order', 'orderRule'];
const isProject = (p: any) => !!p && Array.isArray(p.activities);
const need = (c: any, m: any) => { if (!c) throw new TypeError(m); };
const frozen = (v: any) => { if (v && typeof v === 'object') { Object.values(v).forEach(frozen); Object.freeze(v); } return v; };

/** host: the App, or { E, project? } where no plan is open (the Reports screen, the schedule builder): then level is plain AIRL. */
export function scheduleApi(host: any) {
  const api = Object.freeze({
    read: () => { const p = host.project; return isProject(p) ? Object.freeze({ ...p, activities: frozen(structuredClone(p.activities)), resources: frozen(structuredClone(p.resources || [])) }) : p; },
    cpm: (project = host.project, opts: any = {}) => { need(isProject(project), 'cpm(project): a project'); return cpmWithCalc(project, (p, o) => host.E.solveCPM(p, o), opts); },
    level: (order = host.order, project = host.project) => { need(Array.isArray(order) && isProject(project), 'level(order, project): an order and a project'); return host.levelPlan ? host.levelPlan(order, project) : host.E.airl(project, order); },
    levelAsync: (order = host.order, project = host.project) => { need(Array.isArray(order) && isProject(project), 'levelAsync(order, project): an order and a project'); return project.activities.length < 2000 ? Promise.resolve(host.levelPlan(order, project)) : host.levelPlanAsync(order, project); },
    order: (project = host.project, rule = 'LST') => { need(isProject(project), 'order(project, rule): a project'); return host.E.makeOrder(project, rule); },
    crashWhatIf: (id: any, cut: any) => { need(id != null && Number.isFinite(cut), 'crashWhatIf(activityId, cutDays)'); return host.E.crashWhatIf(host.project, id, cut, { mode: 'airl', order: host.order }); },
    costs: (project: any, res: any) => { need(isProject(project) && res, 'costs(project, result)'); return host.E.computeCosts(project, res); },
    drag: (mode = 'cpm') => { need(typeof mode === 'string', 'drag(mode): a mode name'); return host.dragTable(mode); },
    calendar: (id: any, name: any, week: any, day0: any, horizon: any, options: any) => { need(typeof id === 'string' && Array.isArray(week) && week.length === 7 && Number.isFinite(day0) && Number.isFinite(horizon), 'calendar(id, name, week, day0, horizon, options)'); return host.E.makeCalendar(id, name, week, day0, horizon, options); },
    wdBetween: (cal: any, a: any, b: any) => { need(cal && Number.isFinite(a) && Number.isFinite(b), 'wdBetween(calendar, fromDay, toDay)'); return host.E.wdBetween(cal, a, b); },
    constraintTypes: () => host.E.CSTR_TYPES,
    demo: () => host.E.buildConstruction(),
    optimize: (iters: any) => { need(iters == null || Number.isFinite(iters), 'optimize(iterations): a number'); import('../workspace/logic/optRun.ts').then(m => m.chatOptimise(host, iters), () => host.runOptimize()); },
    levelSpiderAsync: (project = host.project) => { need(isProject(project), 'levelSpiderAsync(project): a project'); return host.spiderRunAsync({}, project); },
    relevelSpider: (cs: any, by = 'planner', run: any) => {
      const e = validateChangeSet(cs); if (e) throw new TypeError('relevelSpider: ' + e);
      host.spiderLevelRun({}, { silent: true, run, write: (plan: any) => api.commit(cs, plan, by) });
    },
    propose: (p: any) => { const e = validateChangeSet({ label: p && p.summary, edits: p && (p.edits || p.rows || []) }); if (e) throw new TypeError('propose: ' + e); return host.attachProposalImpact(p); },
    commit: (cs: any, plan: any, by = 'planner') => {
      const e = validateChangeSet(cs); if (e) throw new TypeError('commit: ' + e);
      need(plan && Object.keys(plan).every(k => PLAN_KEYS.includes(k)), 'commit(changeSet, plan): plan holds only ' + PLAN_KEYS.join(', '));
      need(!('project' in plan) || isProject(plan.project), 'commit: plan.project is a project');
      if (!toolGate('commit', by).ok) throw new TypeError('commit: only the planner commits');
      Object.assign(host, plan);
    },
  });
  return api;
}
