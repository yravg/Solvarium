// The Spider engine dispatch — the counterpart of Spider Project Professional's serverapi.dll request_spider().
//
// The original Spider Project software exposes its engine through a single dispatch function:
//   request_spider() — calling callback, reading from a file, error handling
// This module is the same pattern for Solvarium: ONE dispatch function that routes every Spider
// engine operation (CPM, RSC leveling, DRAG, floats, optimization, parity, cost, project duration).
//
//   requestSpider({ op, source, project, options }) -> { ok, op, result }
//
// Operations (op):
//   'cpm'       — Spider minute CPM forward/backward pass (solveTimeCpm on networkFromSpider)
//   'rsc'       — Spider RSC Advance resource-constrained leveling (solveSpiderRsc)
//   'drag'      — Spider CPM drag, removal-based (computeSpiderDrag)
//   'rsc-drag'  — Spider RSC drag, removal + re-leveling per activity (rscDrag)
//   'floats'    — Spider complete float set (spiderFloatSet)
//   'optimise'  — Solvarium's optimization pass on Spider dispatch kernel (spiderOptimize)
//   'parity'    — Spider parity check: live engine vs exported values (spiderParity)
//   'cost'      — Spider cost rollup (spiderCostRollup)
//   'duration'  — Spider project duration = union of working time (spiderProjectDuration)
//   'analysis'  — Full spiderAnalysis: CPM + floats + WBS summaries (the one call the views make)
//   'level'     — Full runSpiderLevel: leveling + RC float + delay reasons + links
//
// source: the Spider JSON export (text or parsed object) that project.spiderSource carries
// project: the engine project (for 'level' and 'parity', which need the full project)
// options: per-op options (unit, field, direction, variant, calendar, only, tolH, drag)
//
// This is pure: no database, no storage, no side effects. The server route in engine.mjs calls it.
// The same dispatch can be called from a Web Worker (serve pattern) or the API server.
import { networkFromSpider } from '../app/src/analysis/parity/network.js';
import { solveTimeCpm } from '../app/src/analysis/parity/timeCpm.js';
import { spiderAnalysis, spiderF19Options } from '../app/src/analysis/parity/api.js';
import { computeSpiderDrag } from '../app/src/analysis/parity/spiderDrag.js';
import { solveSpiderRsc, readSpiderResourceModel, rscDrag, bestOfDispatchVariants } from '../app/src/analysis/parity/spiderRsc.js';
import { spiderFloatSet, spiderExportFields, wbsSummaries } from '../app/src/analysis/parity/spiderFloats.js';
import { spiderOptimize } from '../app/src/analysis/parity/spiderOptimize.js';
import { spiderParity } from '../app/src/analysis/parity/spiderParity.js';
import { spiderProjectDuration, spiderFinishFloat, spiderCostRollup } from '../app/src/analysis/parity/spiderProject.js';
import { runSpiderLevel, LEVEL_FIELDS, LEVEL_DIRECTIONS, LEVEL_VARIANTS, normalizeLevelOptions } from '../app/src/analysis/parity/spiderLevel.js';
import { reviveProject } from '../app/src/projects/store.js';
import * as E from '../app/src/engine/engine.js';
import { HttpError } from './auth.mjs';

const OPS = ['cpm', 'rsc', 'drag', 'rsc-drag', 'floats', 'optimise', 'parity', 'cost', 'duration', 'analysis', 'level'];
const HEAVY_OPS = ['rsc-drag', 'optimise'];
const DEFAULT_UNIT = 1000; // Spider works to the second by default

/**
 * The Spider engine dispatch — request_spider() for Solvarium.
 * @param {object} job - { op, source?, project?, options? }
 * @returns {{ ok: boolean, op: string, result?: any, error?: string }}
 */
export function requestSpider(job) {
  if (!job || typeof job !== 'object') return { ok: false, op: '', error: 'The job needs an op and a source or project.' };
  const op = String(job.op || '');
  if (!OPS.includes(op)) return { ok: false, op, error: 'Unknown Spider op: ' + op + '. Valid: ' + OPS.join(', ') + '.' };
  if (job.options != null && (typeof job.options !== 'object' || Array.isArray(job.options))) return { ok: false, op, error: 'options must be an object.' };
  const opts = job.options || {};
  const unit = opts.unit == null ? DEFAULT_UNIT : Number(opts.unit);
  if (!Number.isInteger(unit) || unit < 1 || unit > 3600000) return { ok: false, op, error: 'options.unit must be a whole number of milliseconds, 1 to 3600000.' };

  try {
    return { ok: true, op, result: dispatch(op, job, opts, unit) };
  } catch (e) {
    return { ok: false, op, error: (e && e.message) || String(e) };
  }
}

function dispatch(op, job, opts, unit) {
  switch (op) {
    case 'cpm':       return opCpm(job, opts, unit);
    case 'rsc':       return opRsc(job, opts, unit);
    case 'drag':      return opDrag(job, opts, unit);
    case 'rsc-drag':  return opRscDrag(job, opts, unit);
    case 'floats':    return opFloats(job, opts, unit);
    case 'optimise':  return opOptimise(job, opts, unit);
    case 'parity':    return opParity(job, opts);
    case 'cost':      return opCost(job);
    case 'duration':  return opDuration(job, opts, unit);
    case 'analysis':  return opAnalysis(job, opts, unit);
    case 'level':     return opLevel(job, opts, unit);
    default:          throw new Error('Unreachable op: ' + op);
  }
}

// --- helpers ---

/** Build the minute network from a Spider source (text or object). */
function netOf(source, unit) {
  if (!source) throw new Error('A Spider source is needed (the text or object of project.spiderSource).');
  return networkFromSpider(source, { unit });
}

/** Read the resource model from a Spider source. */
function modelOf(source) {
  if (!source) throw new Error('A Spider source is needed for the resource model.');
  return readSpiderResourceModel(source);
}

/** Revive a project from serialized text (for ops that need the full engine project). */
function projectOf(job) {
  if (job.project && typeof job.project === 'object' && Array.isArray(job.project.activities)) return job.project;
  if (typeof job.project === 'string') {
    try { return reviveProject(E, job.project); } catch { throw new Error('project must be the text of a serialized project.'); }
  }
  return null;
}

// --- operations ---

/** Spider minute CPM: forward/backward pass, returns ES/EF/LS/LF/TF/FF/critical/finish. */
function opCpm(job, opts, unit) {
  const net = netOf(job.source, unit);
  if (opts.f19) Object.assign(net.options, spiderF19Options({ ext: { F19: opts.f19 } }));
  const res = solveTimeCpm(net);
  if (!res.ok) return { ok: false, error: res.error, loops: res.loops || [] };
  return serializeCpmResult(net, res, unit);
}

/** Spider RSC Advance leveling: serial priority-list, crews, skill pools, resource calendars, delay reasons. */
function opRsc(job, opts, unit) {
  const net = netOf(job.source, unit);
  const model = modelOf(job.source);
  const field = LEVEL_FIELDS.includes(opts.field) ? opts.field : 'start';
  const direction = LEVEL_DIRECTIONS.includes(opts.direction) ? opts.direction : 'asc';
  const extra = {};
  if (opts.minimizeParallel === true) extra.minimizeParallel = true;
  if (opts.priorityModel) extra.priorityModel = opts.priorityModel;
  if (opts.teams) extra.teams = opts.teams;
  if (opts.limits) extra.limits = opts.limits;
  if (opts.previous) extra.previous = opts.previous;
  const res = solveSpiderRsc(net, model, { field, direction, ...extra });
  if (!res.ok) return { ok: false, error: res.error };
  return serializeRscResult(net, res, unit);
}

/** Spider CPM drag: removal-based, set duration=0, re-solve, diff makespan. Calendar selectable. */
function opDrag(job, opts, unit) {
  const net = netOf(job.source, unit);
  const calendar = ['activity', 'project', '24h'].includes(opts.calendar) ? opts.calendar : 'activity';
  const only = Array.isArray(opts.only) ? opts.only : undefined;
  const adjust = opts.adjust !== false;
  const d = computeSpiderDrag(net, { calendar, only, adjust });
  if (!d.ok) return { ok: false, error: d.error || 'drag computation failed' };
  return {
    ok: true,
    calendar: d.calendar,
    finish: d.finish,
    base: d.base,
    hours: d.hours,
    days: d.days,
    meanDay: d.meanDay,
    activities: net.tasks.map((t, i) => ({ code: t.code, name: t.name, dragH: d.hours[i], dragD: d.days[i] })),
  };
}

/** Spider RSC drag: removal + full re-leveling per activity. */
function opRscDrag(job, opts, unit) {
  const net = netOf(job.source, unit);
  const model = modelOf(job.source);
  const field = LEVEL_FIELDS.includes(opts.field) ? opts.field : 'start';
  const direction = LEVEL_DIRECTIONS.includes(opts.direction) ? opts.direction : 'asc';
  const only = Array.isArray(opts.only) ? opts.only.map(c => net.tasks.findIndex(t => t.code === c)).filter(i => i >= 0) : undefined;
  const d = rscDrag(net, model, { field, direction, ...(only ? { only } : {}) });
  if (!d.ok) return { ok: false, error: d.error || 'RSC drag computation failed' };
  return {
    ok: true,
    activities: net.tasks.map((t, i) => ({ code: t.code, name: t.name, dragU: d.units[i], dragH: d.units[i] ? d.units[i] / (3600000 / unit) : 0 })),
  };
}

/** Spider complete float set: total, finish, free, super, flex, negative families, criticality. */
function opFloats(job, opts, unit) {
  const net = netOf(job.source, unit);
  const res = solveTimeCpm(net);
  if (!res.ok) return { ok: false, error: res.error, loops: res.loops || [] };
  if (!res.floats) return { ok: false, error: 'floats not computed (solveTimeCpm returned no floats).' };
  const perH = 3600000 / unit;
  const rows = net.tasks.map((t, i) => {
    const f = res.floats[i];
    if (!f) return { code: t.code, name: t.name };
    return {
      code: t.code, name: t.name, type: t.type, calName: (net.calMeta[t.cal] || {}).name || t.cal,
      ...f, fields: spiderExportFields(f),
    };
  });
  return { ok: true, unit, rows, finish: res.finish };
}

/** Solvarium optimization pass on Spider dispatch kernel (simulated annealing over priority orders). */
function opOptimise(job, opts, unit) {
  const net = netOf(job.source, unit);
  const model = modelOf(job.source);
  const o = spiderOptimize(net, model, {});
  if (!o.ok) return { ok: false, error: o.error || 'the optimiser pass found no feasible schedule' };
  return {
    ok: true,
    workingUnits: o.workingUnits, workingH: o.workingH, evaluated: o.evaluated,
    seed: o.seed, improved: o.improved, feasible: o.verify.ok,
    seeds: o.seeds, base: o.base, priorityValues: o.priorityValues,
    activities: net.tasks.map((t, i) => ({
      code: t.code, name: t.name, S: o.res.S[i], F: o.res.F[i],
      delay: o.res.delay[i] || null,
    })),
    finish: o.res.finish, start: o.res.start,
  };
}

/** Spider parity check: live engine results vs Spider's exported values. */
function opParity(job, opts) {
  const project = projectOf(job);
  if (!project) throw new Error('parity needs a project (the text of a serialized project carrying spiderSource).');
  if (!project.spiderSource) return { ok: false, error: 'no Spider source on this project' };
  const tolH = Number(opts.tolH) || 0.5;
  const drag = opts.drag === true ? null : null; // the parity function pulls drag from spiderAnalysis if the export carries f_DRAGH
  const result = spiderParity(project, { tolH });
  if (!result) return { ok: false, error: 'no Spider source on this project' };
  return { ok: true, ...result };
}

/** Spider cost rollup: obsCont.CostPlan vs sum of assignsCosts[].Plan. */
function opCost(job) {
  if (!job.source) throw new Error('A Spider source is needed for cost rollup.');
  return spiderCostRollup(job.source);
}

/** Spider project duration: union of working time where at least one activity executes. */
function opDuration(job, opts, unit) {
  const net = netOf(job.source, unit);
  const res = solveTimeCpm(net);
  if (!res.ok) return { ok: false, error: res.error, loops: res.loops || [] };
  const durH = spiderProjectDuration(net, res);
  const finFloat = spiderFinishFloat(net, res);
  return {
    ok: true, durPlanH: durH,
    finish: res.finish,
    activities: net.tasks.map((t, i) => ({
      code: t.code, name: t.name,
      ES: res.ES[i], EF: res.EF[i], LS: res.LS[i], LF: res.LF[i],
      finishFloat: finFloat[i],
    })),
  };
}

/** Full spiderAnalysis: CPM + float set + WBS summaries + project summary (the one call the views make). */
function opAnalysis(job, opts, unit) {
  const project = projectOf(job);
  if (!project) throw new Error('analysis needs a project (the text of a serialized project carrying spiderSource).');
  if (!project.spiderSource) return { ok: false, error: 'no Spider source on this project' };
  // spiderAnalysis is cached per project object + unit, so calling it repeatedly is cheap
  const a = spiderAnalysis(project, { unit });
  if (!a) return { ok: false, error: 'no Spider source on this project' };
  if (!a.ok) return { ok: false, error: a.error };
  // Serialize: strip the net/res (large internal objects) and return the rows + summaries
  return {
    ok: true, source: a.source, unit: a.unit, finish: a.finish, stale: a.stale,
    warnings: a.warnings || [], edits: a.edits || 0,
    rows: (a.rows || []).map(r => ({
      code: r.code, name: r.name, type: r.type, calName: r.calName, status: r.status,
      ES: r.ES, EF: r.EF, LS: r.LS, LF: r.LF,
      ...r.fields,
      exported: r.exported ? {
        ES: r.exported.EarlyStartDate, EF: r.exported.EarlyFinishDate,
        LS: r.exported.LateStartDate, LF: r.exported.LateFinishDate,
        TF: r.exported.Reserv, FF: r.exported.FreeReserv,
      } : null,
    })),
    project: a.project || null,
    wbs: a.wbs || [],
  };
}

/** Full runSpiderLevel: leveling + RC float + delay reasons + generated dependencies. */
function opLevel(job, opts, unit) {
  const project = projectOf(job);
  if (!project) throw new Error('level needs a project (the text of a serialized project carrying spiderSource).');
  if (!project.spiderSource) return { ok: false, error: 'no Spider source on this project' };
  const options = normalizeLevelOptions({
    field: opts.field, direction: opts.direction, variant: opts.variant,
    ...(opts.minimizeParallel === true ? { minimizeParallel: true } : {}),
    ...(opts.priorityModel ? { priorityModel: opts.priorityModel } : {}),
    ...(opts.teams ? { teams: opts.teams } : {}),
    ...(opts.limits ? { limits: opts.limits } : {}),
    ...(opts.previous ? { previous: opts.previous } : {}),
  });
  const run = runSpiderLevel(project, { ...options, unit });
  if (!run.ok) return { ok: false, error: run.error };
  // Serialize: return per-activity leveled dates, delay reasons, generated links
  return {
    ok: true, options: run.options, picked: run.picked, variants: run.variants, optimised: run.optimised,
    start: run.start, finish: run.finish, cpmFinish: run.cpmFinish,
    workingH: run.workingH, cpmWorkingH: run.cpmWorkingH,
    summary: run.summary,
    resourceCritical: run.resourceCritical,
    rows: [...(run.rows || []).values()].map(r => ({
      code: r.code, name: r.name, hammock: r.hammock,
      S: r.S, F: r.F, dur: r.dur,
      delay: r.delay, cpmES: r.cpmES, cpmEF: r.cpmEF,
      cpmTfH: r.cpmTfH, rcTfH: r.rcTfH, rcCritical: r.rcCritical,
    })),
    links: (run.links || []).map(l => ({
      from: l.from, to: l.to, pred: l.pred, succ: l.succ, resource: l.resource, delayH: l.delayH,
    })),
  };
}

// --- serialization helpers (plain JSON, no internal objects) ---

function serializeCpmResult(net, res, unit) {
  const perH = 3600000 / unit;
  return {
    ok: true, unit, finish: res.finish,
    activities: net.tasks.map((t, i) => ({
      code: t.code, name: t.name, type: t.type, calName: (net.calMeta[t.cal] || {}).name || t.cal,
      status: t.status,
      ES: res.ES[i], EF: res.EF[i], LS: res.LS[i], LF: res.LF[i],
      TF: res.TF[i], TFh: res.TF[i] != null ? res.TF[i] / perH : null,
      FF: res.FF[i], FFh: res.FF[i] != null ? res.FF[i] / perH : null,
      critical: !!res.critical[i],
    })),
    ...(res.project ? { project: res.project } : {}),
  };
}

function serializeRscResult(net, res, unit) {
  const perH = 3600000 / unit;
  return {
    ok: true, unit, start: res.start, finish: res.finish, cpmFinish: res.cpm && res.cpm.finish,
    activities: net.tasks.map((t, i) => ({
      code: t.code, name: t.name, type: t.type,
      S: res.S[i], F: res.F[i], dur: t.dur / perH,
      delay: res.delay[i] || null,
      assigned: res.assigned ? res.assigned[i] || [] : [],
      cpmES: res.cpm.ES[i], cpmEF: res.cpm.EF[i],
      cpmTfH: res.cpm.TF[i] != null ? res.cpm.TF[i] / perH : null,
    })),
    links: (res.links || []).map(l => ({
      from: l.from, to: l.to, pred: l.pred, succ: l.succ, resource: l.resource, delayH: l.delayMs / 3600000,
    })),
    order: res.order, priority: res.priority,
  };
}

/** List of valid Spider engine operations. */
export const SPIDER_OPS = OPS;

/** The server route handler — wraps requestSpider with auth and validation. */
export function spiderDispatchRoutes({ auth }) {
  return [
    ['POST', /^\/api\/orgs\/([\w-]+)\/spider\/run$/, async ({ user, m, body }) => {
      const role = await auth.roleIn(user.id, m[1]);
      if (!role) throw new HttpError(404, 'Not found.');
      // the engine runs on the server's one thread: the two long ops (one levelling per activity, a search) are for an owner or editor
      if (body && HEAVY_OPS.includes(body.op) && role !== 'owner' && role !== 'editor') throw new HttpError(403, 'Only an owner or editor runs ' + body.op + '.');
      return requestSpider(body);
    }, true],
  ];
}
