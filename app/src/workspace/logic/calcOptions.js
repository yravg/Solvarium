// F19 scheduling options and F18 resource-constrained scheduling options: the records kept on the project (api.setExt('F19' | 'F18', ...), saved with
// every version), what SchedMate's engines really honour, and the pieces the dialogs show. Pure.
//
//   normalizeCalcOptions(rec) / normalizeRcsOptions(rec)   untrusted saved record -> complete record
//   CALC_SUPPORT / RCS_SUPPORT                              per option value: 'yes' (wired to an engine), 'same' (no separate behaviour in SchedMate),
//                                                           'always' (always on in SchedMate), 'partial' (some cases wired, the rest not: the F18 window says which), 'no' (Spider has it, SchedMate does not: shown, never faked)
//   rcsMethod(method, profile)                              -> { run: 'airl' | 'airl-search' | 'spider-advance' | 'spider-variants' | null, note }
//   rcsScriptLine(o)                                        -> Spider's script equivalent PROJSETSCHED(TYPE:..., DIRFORW:..., PRIOR:..., ORDERASC:...)
//   setResourceLevelling(project, levelMap)                 -> project whose Spider source marks unlevelled resources (f_UseInSched = No, Spider's own flag)
//   p6Options(xerText) / p6WhatIf(xerText, override)        -> the file's P6 scheduling options and the minute CPM with edited options
import { readSchedOptions } from '../../io/schedOptions.js';
import { parseXER } from '../../io/xer.js';
import { networkFromXer } from '../../analysis/parity/network.js';
import { solveTimeCpm } from '../../analysis/parity/timeCpm.js';
import { LEVEL_FIELDS } from '../../analysis/parity/spiderLevel.js';
import { normalizeLimits } from './limitUse.js';
import { mostLikelyOf, setMostLikely } from './switches.js';
export { normalizeLimits };

export const CALC_DEFAULTS = Object.freeze({
  scope: 'afterDataDate', scopeDay: null, direction: 'forward', asap: 'asap', restoreBroken: 'none',
  adjustDurations: false, cancelAdjust: false, mostLikely: false, fillDelay: true,
  chainPeaks: true, chainCosts: true, showBefore: false, openReport: true, p6: {},
});
export const CALC_SUPPORT = {
  // adjustDurations / cancelAdjust reach the Spider minute CPM view (dates, floats, drag) only, NOT Level / RSC (spiderF19Options adjust; test-adjust-mostlikely); mostLikely drives the branches of both engines (applyCalcRecord)
  // direction backward (from the project DirTime), asap alap and restoreBroken inProgress reach the Spider minute CPM (analysis/parity/api.js spiderF19Options; test-ws-c04): on the Spider profile only
  scope: { all: 'same', afterDataDate: 'yes', afterDate: 'yes' }, direction: { forward: 'yes', backward: 'yes' }, asap: { asap: 'yes', alap: 'yes' },
  restoreBroken: { none: 'yes', inProgress: 'yes' }, adjustDurations: 'yes', cancelAdjust: 'yes', mostLikely: 'yes', fillDelay: 'yes',
  chainPeaks: 'yes', chainCosts: 'yes', showBefore: 'yes', openReport: 'yes',
};
const pick = (v, allowed, d) => (allowed.includes(v) ? v : d);
export function normalizeCalcOptions(rec) {
  const r = rec && typeof rec === 'object' ? rec : {}, D = CALC_DEFAULTS;
  const day = Number.isInteger(r.scopeDay) && r.scopeDay >= 0 ? r.scopeDay : null;
  const p6 = r.p6 && typeof r.p6 === 'object' ? r.p6 : {};
  return {
    scope: pick(r.scope, ['all', 'afterDataDate', 'afterDate'], D.scope), scopeDay: day,
    direction: pick(r.direction, ['forward', 'backward'], D.direction), asap: pick(r.asap, ['asap', 'alap'], D.asap), restoreBroken: pick(r.restoreBroken, ['none', 'inProgress'], D.restoreBroken),
    adjustDurations: !!r.adjustDurations, cancelAdjust: !!r.cancelAdjust, mostLikely: !!r.mostLikely, fillDelay: r.fillDelay !== false,
    chainPeaks: r.chainPeaks !== false, chainCosts: r.chainCosts !== false, showBefore: !!r.showBefore, openReport: r.openReport !== false,
    p6: {
      ...(['Retained logic', 'Progress override'].includes(p6.progress) ? { progress: p6.progress } : {}),
      ...(['rcal_Predecessor', 'rcal_Successor', 'rcal_24hr', 'rcal_Project'].includes(p6.lagCal) ? { lagCal: p6.lagCal } : {}),
      ...(['FT_FF', 'FT_SF', 'FT_Smallest'].includes(p6.floatType) ? { floatType: p6.floatType } : {}),
      ...(Number.isFinite(p6.criticalHours) && p6.criticalHours >= 0 ? { criticalHours: p6.criticalHours } : {}),
    },
  };
}

/** The F19 record on the project, as one project (one undo step). "Select most likely schedule" is the `on` switch of the F61 record (switches.js; rule and
 *  threshold stay there): it is baked into the day grid and the Spider source, so every engine takes the same branches. Other options are read from the record. */
export function applyCalcRecord(project, rec) {
  const ml = mostLikelyOf(project), on = rec.mostLikely === true;
  const p = !!(ml && ml.on) === on ? project : setMostLikely(project, { rule: 'most_likely', threshold: 50, ...ml, on }).project;
  return { ...p, ext: { ...(p.ext || {}), F19: rec } };
}

// The order of work of one calculation (Spider PRD 6.1); `on` per step for the plan on screen
export const FLOW_STEPS = ['validate', 'durations', 'forward', 'backward', 'hammocks', 'floats', 'level', 'peaks', 'costs'];

// Where the P6 and the Spider profiles differ in SchedMate's engines (analysis/parity: networkFromXer vs networkFromSpider / solveSpiderCpm)
export const PROFILE_DIFFS = ['calendar', 'float', 'finishLimit', 'lag', 'hammock', 'critical', 'progress', 'levelling'];

// ---------------------------------------------------------------- F18
export const RCS_METHODS = ['standard', 'advanced', 'optimization', 'optimizationPlus', 'previous'];
export const RCS_DEFAULTS = Object.freeze({ method: 'standard', field: 'start', direction: 'asc', budgetMs: 10000, minimizeParallel: false, effectivePriority: false, phasePriority: false, teams: false, limits: [], levelRes: {}, showReport: true, showBefore: false, output: { detailed: false, compare: false } });
export function normalizeRcsOptions(rec) {
  const r = rec && typeof rec === 'object' ? rec : {}, D = RCS_DEFAULTS;
  const levelRes = {};
  if (r.levelRes && typeof r.levelRes === 'object') for (const [k, v] of Object.entries(r.levelRes)) if (v === false) levelRes[k] = false;
  return {
    method: pick(r.method, RCS_METHODS, D.method), field: pick(r.field, LEVEL_FIELDS, D.field), direction: pick(r.direction, ['asc', 'desc'], D.direction),
    budgetMs: Number.isFinite(r.budgetMs) ? Math.max(500, Math.min(600000, Math.round(r.budgetMs))) : D.budgetMs,
    minimizeParallel: r.minimizeParallel === true, effectivePriority: r.effectivePriority === true, phasePriority: r.phasePriority === true, teams: r.teams === true, // Spider RSC options (RCS-013, RCS-002, ASG-003), opt-in; relative priority has no option: Spider always observes it (PRD 6.9)
    limits: normalizeLimits(r.limits), // funding / material limits (RCS-015), opt-in
    levelRes, showReport: r.showReport !== false, showBefore: !!r.showBefore,
    // what a run switches on afterwards: the F53 detailed schedule, the CPM ghost on the Gantt (peaks and costs are the F19 chain flags; splitting into resource periods is not in the engine)
    output: { detailed: !!(r.output && r.output.detailed === true), compare: !!(r.output && r.output.compare === true) },
  };
}
/** the opt-in options of a Spider levelling, explicit so a run without them clears them (spiderLevelRun merges over the version's last levelling): spiderLevel.js normalizeLevelOptions drops the false ones */
export const rcsLevelExtras = (rcs, limits = [], { phase = null, relative = null, teams = null } = {}) => { // phase / relative / teams: resolved from the project by levelRun.js
  const eff = rcs.effectivePriority === true, ph = rcs.phasePriority === true && phase ? phase : null, rel = relative;
  return { minimizeParallel: rcs.minimizeParallel === true, limits, teams: rcs.teams === true ? teams : null, priorityModel: eff || rel || ph ? { ...(eff ? { effective: true } : {}), ...(rel ? { relative: rel } : {}), ...(ph ? { phase: ph } : {}) } : null };
};
// which engine runs a method on the active profile; null = not in SchedMate. o.previous = a Spider plan is on screen to start from (Previous version)
export function rcsMethod(method, profile, o = {}) {
  const spider = profile === 'spider';
  switch (method) {
    case 'standard': return spider ? { run: 'spider-advance', note: 'same-kernel' } : { run: 'airl', note: 'airl-pass' };
    case 'advanced': return spider ? { run: 'spider-advance', note: 'advance' } : { run: null, note: 'no-lookahead' };
    case 'optimization': return spider ? { run: 'spider-variants', note: 'variants' } : { run: 'airl-search', note: 'memetic' };
    case 'optimizationPlus': return spider ? { run: 'spider-variants', note: 'variants-plus' } : { run: 'airl-search', note: 'memetic-deep' };
    default: return spider && o.previous ? { run: 'spider-advance', note: 'previous-run' } : { run: null, note: 'no-previous' };
  }
}
// what the leveller honours, against Spider's list ('yes' modelled, 'no' not modelled; evidence in spiderRsc.js / HANDOFF.md)
export const RCS_SUPPORT = {
  renewable: 'yes', crews: 'yes', skills: 'yes', resourceCalendars: 'yes', prior: 'yes', delayReason: 'yes', resourceDeps: 'yes', eventDriven: 'yes',
  variableLoad: 'partial', limits: 'yes', effectivePriority: 'yes', relativePriority: 'yes', phasePriority: 'yes', interruptions: 'yes', minimizeParallel: 'yes', teams: 'yes', previousVersion: 'yes',
};

const SCRIPT_TYPE = { standard: 'STANDARD', advanced: 'ADVANCED', optimization: 'OPTIM', optimizationPlus: 'OPTIMPLUS', previous: 'PREVVERSION' };
const SCRIPT_PRIOR = { start: 'Start', alapStart: 'AlapStart', asapStart: 'AsapStart', alapFinish: 'AlapFin', asapFinish: 'AsapFin' };
export function rcsScriptLine(o) {
  const n = normalizeRcsOptions(o);
  return `PROJSETSCHED(TYPE:${SCRIPT_TYPE[n.method]}, DIRFORW:Y, PRIOR:${SCRIPT_PRIOR[n.field] || 'Start'}, ORDERASC:${n.direction === 'asc' ? 'Y' : 'N'}) ; PROJCALCSCHEDRES()`;
}

/** levelMap { resCode: false } = do not level. Returns a new project (or the same one when nothing changes); Spider's f_UseInSched = No means
 *  unlimited capacity in the levelling (spiderRsc.js readSpiderResourceModel), overloads still show in the plan. */
export function setResourceLevelling(project, levelMap) {
  const src = project && project.spiderSource;
  if (!src || !Array.isArray(src.resources)) return project;
  let changed = false;
  const resources = src.resources.map(r => {
    const want = levelMap[String(r.Code)] === false ? 'No' : 'Yes', cur = String(r.f_UseInSched || 'Yes') === 'No' ? 'No' : 'Yes';
    if (want === cur) return r;
    changed = true;
    return { ...r, f_UseInSched: want };
  });
  return changed ? { ...project, spiderSource: { ...src, resources } } : project;
}
export const levelledResources = (project) => {
  const src = project && project.spiderSource;
  if (!src) return null;
  return Object.fromEntries((src.resources || []).map(r => [String(r.Code), String(r.f_UseInSched || 'Yes') !== 'No']));
};

// ---------------------------------------------------------------- P6 scheduling options (an imported XER)
export function p6Options(xerText) {
  if (!xerText) return null;
  try { const r = readSchedOptions(parseXER(xerText)); return { present: r.present, rows: r.rows, opts: r.opts }; } catch { return null; }
}
/** the P6 minute CPM of the file with edited options: finish (ms) and critical count, file options vs edited */
export function p6WhatIf(xerText, override = {}, unit = 60000) {
  try {
    const net = networkFromXer(xerText, { unit });
    const U = 3600000 / unit;
    const o = { ...net.options };
    if (override.progress) { o.override = override.progress === 'Progress override'; o.retained = !o.override; o.progress = override.progress; }
    if (override.lagCal) o.lagCal = override.lagCal;
    if (override.floatType) o.floatType = override.floatType;
    if (override.criticalHours != null) o.criticalUnits = Math.round(override.criticalHours * U);
    const run = (opts) => { const r = solveTimeCpm({ ...net, _prep: undefined, options: opts }); return r.ok ? { ok: true, finish: r.finish, critical: Array.from(r.critical).filter(Boolean).length } : { ok: false, error: r.error }; };
    return { file: run(net.options), edited: run(o) };
  } catch (e) { return { error: (e && e.message) || String(e) }; }
}
