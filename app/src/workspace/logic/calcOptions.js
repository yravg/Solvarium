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
import { engineApi } from '../../engine/engineApi.js';
import { LEVEL_FIELDS } from '../../analysis/parity/spiderLevel.js';
import { normalizeLimits } from './limitUse.js';
import { mostLikelyOf, setMostLikely } from './switches.js';
import { findOutOfSequence } from '../../analysis/quality/integrity.js';
import { VAR_LOAD_MODES } from './varLoad.js';
export { normalizeLimits };

export const CALC_DEFAULTS = Object.freeze({
  scope: 'afterDataDate', scopeDay: null, direction: 'forward', targetFinish: null, asap: 'asap', restoreBroken: 'none',
  adjustDurations: false, cancelAdjust: false, adjustEngine: 'spider', adjustShrink: false, adjustExclude: [], adjustSource: 'list', updateBaseline: false, mostLikely: false, fillDelay: true,
  chainPeaks: true, chainCosts: true, showBefore: false, openReport: true, p6: {},
});
export const CALC_SUPPORT = {
  // adjustDurations / cancelAdjust reach the Spider minute CPM view (dates, floats, drag) or, with adjustEngine 'airl', the day-grid plan (logic/dayAdjust.js, L-04), NOT Level / RSC (spiderF19Options adjust; test-adjust-mostlikely); mostLikely drives the branches of both engines (applyCalcRecord)
  // direction backward (from the F19 target finish, else the project DirTime), asap alap, restoreBroken inProgress and scope afterDate reach the Spider minute CPM (analysis/parity/api.js spiderF19Options;
  // test-ws-c04, test-sch002-f19): on the Spider profile only. scope 'all' = 'same': Spider's own text is "all activities from the data date" (Scheduling Engine PRD Addendum, SCH-OPT-012).
  scope: { all: 'same', afterDataDate: 'yes', afterDate: 'yes' }, direction: { forward: 'yes', backward: 'yes' }, asap: { asap: 'yes', alap: 'yes' },
  restoreBroken: { none: 'yes', inProgress: 'yes', all: 'yes', exceptInProgress: 'yes' }, adjustDurations: 'yes', cancelAdjust: 'yes', mostLikely: 'yes', fillDelay: 'yes',
  chainPeaks: 'yes', chainCosts: 'yes', showBefore: 'yes', openReport: 'yes',
};
// Restore broken dependencies (LNK-005), in the order of the Spider PRD: All / Except in-progress / In-progress only / None. Label keys are the F15 ones; the Spider mapping is in analysis/parity/api.js spiderF19Options (ASSUMED).
export const RESTORE_MODES = [{ v: 'all', key: 'ws.links.r_all' }, { v: 'exceptInProgress', key: 'ws.links.r_except' }, { v: 'inProgress', key: 'ws.opts.r_prog' }, { v: 'none', key: 'ws.opts.r_none' }];
/** L-02: the saved restoreBroken value when it is not one of the four (the window shows None and Apply writes 'none'), else null */
export const restoreUnknown = (rec) => { const v = rec && rec.restoreBroken; return v == null || RESTORE_MODES.some(m => m.v === v) ? null : String(v); };
/** L-02: how many broken links a restore choice touches on the plan now. ASSUMED (no Spider text): a broken link is an out-of-sequence one (findOutOfSequence: the successor started while an FS predecessor is unfinished
 *  or an SS predecessor unstarted); 'inProgress' = those on activities in progress, 'exceptInProgress' = those on the others (completed), 'all' = both. -> { links, onProgress, onOther, acts } */
export function restoreAffects(project, mode) {
  const by = new Map(((project && project.activities) || []).map(a => [a.id, a]));
  const keep = mode === 'all' ? () => true : mode === 'inProgress' ? (a) => a.status !== 'Complete' : mode === 'exceptInProgress' ? (a) => a.status === 'Complete' : () => false;
  const hit = (project ? findOutOfSequence(project) : []).filter(l => keep(by.get(l.to)));
  const onOther = hit.filter(l => by.get(l.to).status === 'Complete').length;
  return { links: hit.length, onProgress: hit.length - onOther, onOther, acts: new Set(hit.map(l => l.to)).size };
}
/** L-02: can a restore choice be picked? None always (a viewer: never); the other three are Spider-profile only (the day grid and P6 keep the logic of started activities, spiderF19Options). */
export const restoreEnabled = (mode, profile, locked) => !locked && (mode === 'none' || profile === 'spider');
const pick = (v, allowed, d) => (allowed.includes(v) ? v : d);
const localDateTime = (v) => { // a real wall-clock instant 'YYYY-MM-DDTHH:mm' (the F19 target finish), else null
  const ms = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) ? Date.parse(v + ':00Z') : NaN;
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 16) === v ? v : null;
};
export function normalizeCalcOptions(rec) {
  const r = rec && typeof rec === 'object' ? rec : {}, D = CALC_DEFAULTS;
  const day = Number.isInteger(r.scopeDay) && r.scopeDay >= 0 ? r.scopeDay : null;
  const p6 = r.p6 && typeof r.p6 === 'object' ? r.p6 : {};
  return {
    scope: pick(r.scope, ['all', 'afterDataDate', 'afterDate'], D.scope), scopeDay: day,
    direction: pick(r.direction, ['forward', 'backward'], D.direction), targetFinish: localDateTime(r.targetFinish), asap: pick(r.asap, ['asap', 'alap'], D.asap), restoreBroken: pick(r.restoreBroken, ['none', 'inProgress', 'all', 'exceptInProgress'], D.restoreBroken),
    adjustDurations: !!r.adjustDurations, cancelAdjust: !!r.cancelAdjust, adjustEngine: r.adjustEngine === 'airl' ? 'airl' : 'spider', adjustShrink: !!r.adjustShrink,
    adjustExclude: Array.isArray(r.adjustExclude) ? r.adjustExclude.filter(x => typeof x === 'string') : [], adjustSource: r.adjustSource === 'flag' ? 'flag' : 'list', updateBaseline: r.updateBaseline === true, mostLikely: !!r.mostLikely, fillDelay: r.fillDelay !== false,
    chainPeaks: r.chainPeaks !== false, chainCosts: r.chainCosts !== false, showBefore: !!r.showBefore, openReport: r.openReport !== false,
    p6: {
      ...(['Retained logic', 'Progress override', 'Actual dates'].includes(p6.progress) ? { progress: p6.progress } : {}), // progress + criticalType also drive the day grid (calcEngine.js, audit v2 D1)
      ...(['CT_TotFloat', 'CT_DrivPath'].includes(p6.criticalType) ? { criticalType: p6.criticalType } : {}),
      ...(['rcal_Predecessor', 'rcal_Successor', 'rcal_24hr', 'rcal_Project'].includes(p6.lagCal) ? { lagCal: p6.lagCal } : {}),
      ...(['FT_FF', 'FT_SF', 'FT_Smallest'].includes(p6.floatType) ? { floatType: p6.floatType } : {}),
      ...(Number.isFinite(p6.criticalHours) && p6.criticalHours >= 0 ? { criticalHours: p6.criticalHours } : {}),
      ...(typeof p6.useExpectEnd === 'boolean' ? { useExpectEnd: p6.useExpectEnd } : {}),
      ...(typeof p6.multiPath === 'boolean' ? { multiPath: p6.multiPath } : {}),
      ...(['TotalFloat', 'FreeFloat'].includes(p6.floatPathOrder) ? { floatPathOrder: p6.floatPathOrder } : {}),
      ...(Number.isInteger(p6.floatPathCount) && p6.floatPathCount > 0 ? { floatPathCount: p6.floatPathCount } : {}),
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
export const HAMMOCK_MIN = ['off', 'zero', 'quantity', 'workload'];
export const RCS_METHODS = ['standard', 'advanced', 'optimization', 'optimizationPlus', 'previous'];
export const RCS_DEFAULTS = Object.freeze({ method: 'standard', previousVersion: null, previousFile: null, field: 'alapFinish', direction: 'asc', budgetMs: 0, minimizeParallel: false, hammockMin: 'off', varLoad: 'off', priorFirst: false, ignorePrior: false, effectivePriority: false, phasePriority: false, teams: false, materials: false, funding: false, limits: [], levelRes: {}, showReport: true, showBefore: false, output: { detailed: false, compare: false } });
export function normalizeRcsOptions(rec) {
  const r = rec && typeof rec === 'object' ? rec : {}, D = RCS_DEFAULTS;
  const levelRes = {};
  if (r.levelRes && typeof r.levelRes === 'object') for (const [k, v] of Object.entries(r.levelRes)) if (v === false) levelRes[k] = false;
  return {
    method: pick(r.method, RCS_METHODS, D.method), previousVersion: Number.isInteger(r.previousVersion) && r.previousVersion > 0 ? r.previousVersion : D.previousVersion, // Previous version (RCS-009): a version of this project (cutoff id); null = the plan on screen
    previousFile: typeof r.previousFile === 'string' ? r.previousFile.slice(0, 260) : D.previousFile, // Storage = File (L-06): the name of the Spider project file read as the previous version, '' = File chosen and none picked yet, null = the version store (its content lives in memory only: prevVersion.js)
    field: pick(r.field, LEVEL_FIELDS, D.field), direction: pick(r.direction, ['asc', 'desc'], D.direction),
    budgetMs: Number.isFinite(r.budgetMs) ? (r.budgetMs > 0 ? Math.max(500, Math.min(600000, Math.round(r.budgetMs))) : 0) : D.budgetMs, // RCS-011: 0 = no wall-clock cut (Spider has none: the run ends on its fixed work, so the result is the same on every machine); a budget is a Solvarium option and a run it cut says timedOut
    varLoad: pick(r.varLoad, VAR_LOAD_MODES, D.varLoad), // L-11: Variable load, 'off' = today (varLoad.js); the day grid reads it in engineOptions.js, the Spider leveller through rcsLevelExtras
    hammockMin: pick(r.hammockMin, HAMMOCK_MIN, D.hammockMin), // RCS-012: the hammock minimum under levelling (Spider profile), 'off' = hammocks book nothing
    priorFirst: r.priorFirst === true, ignorePrior: r.ignorePrior === true, // PRIOROPER Y (the propagated Prior outranks the priority field) / N (the Prior column is ignored); N wins, opt-in
    minimizeParallel: r.minimizeParallel === true, effectivePriority: r.effectivePriority === true, phasePriority: r.phasePriority === true, teams: r.teams === true, // Spider RSC options (RCS-013, RCS-002, ASG-003), opt-in; relative priority has no option: Spider always observes it (PRD 6.9)
    materials: r.materials === true, funding: r.funding === true, // stock balance (F59) and funding (F64) inside the leveller (RCS-004, RCS-015, MAT-003, FIN-002), opt-in
    limits: normalizeLimits(r.limits), // funding / material limits (RCS-015), opt-in
    levelRes, showReport: r.showReport !== false, showBefore: !!r.showBefore,
    // what a run switches on afterwards: the F53 detailed schedule, the CPM ghost on the Gantt (peaks and costs are the F19 chain flags; splitting into resource periods is not in the engine)
    output: { detailed: !!(r.output && r.output.detailed === true), compare: !!(r.output && r.output.compare === true) },
  };
}
/** the opt-in options of a Spider levelling, explicit so a run without them clears them (spiderLevelRun merges over the version's last levelling): spiderLevel.js normalizeLevelOptions drops the false ones */
export const rcsLevelExtras = (rcs, limits = [], { phase = null, relative = null, teams = null } = {}) => { // phase / relative / teams: resolved from the project by levelRun.js
  const eff = rcs.effectivePriority === true, ign = rcs.ignorePrior === true, first = rcs.priorFirst === true && !ign, ph = rcs.phasePriority === true && phase ? phase : null, rel = relative;
  return { ignorePrior: ign, minimizeParallel: rcs.minimizeParallel === true, useLoadMin: rcs.varLoad === 'minimum', varLoad: rcs.varLoad === 'spider' || rcs.varLoad === 'extend' ? rcs.varLoad : null, // L-11: minimum = RCS-014 useLoadMin, spider / extend = crew rows and pools take a range, extend lengthens (spiderLevel.js)
    hammockMin: HAMMOCK_MIN.includes(rcs.hammockMin) && rcs.hammockMin !== 'off' ? rcs.hammockMin : null, limits, teams: rcs.teams === true ? teams : null, priorityModel: { effective: eff, ...(first ? { first: true } : {}), ...(rel ? { relative: rel } : {}), ...(ph ? { phase: ph } : {}) } }; // effective is explicit: the engine default is ON (RSC30), the window's unchecked box means own Prior only
};
// which engine runs a method on the active profile; null = not in SchedMate. o.previous = a Spider plan is on screen to start from (Previous version)
export function rcsMethod(method, profile, o = {}) {
  const spider = profile === 'spider';
  switch (method) {
    case 'standard': return spider ? { run: 'spider-advance', note: 'same-kernel' } : { run: 'airl', note: 'airl-pass' };
    // ASSUMED: Spider's Advanced operator is unpublished (Q11); the documented probes RSC04 / RSC25 give Standard's order, so the day grid runs the AIRL pass
    case 'advanced': return spider ? { run: 'spider-advance', note: 'advance' } : { run: 'airl', note: 'advanced-airl' };
    case 'optimization': return spider ? { run: 'spider-variants', note: 'variants' } : { run: 'airl-search', note: 'memetic' };
    case 'optimizationPlus': return spider ? { run: 'spider-variants', note: 'variants-plus' } : { run: 'airl-search', note: 'memetic-deep' };
    default: return o.previous ? (spider ? { run: 'spider-advance', note: 'previous-run' } : { run: 'airl', note: 'previous-order' }) : { run: null, note: 'no-previous' };
  }
}
// what the leveller honours, against Spider's list ('yes' modelled, 'no' not modelled; evidence in spiderRsc.js / HANDOFF.md)
export const RCS_SUPPORT = {
  renewable: 'yes', crews: 'yes', skills: 'yes', resourceCalendars: 'yes', prior: 'yes', delayReason: 'yes', resourceDeps: 'yes', eventDriven: 'yes',
  variableLoad: 'partial', limits: 'yes', materials: 'yes', funding: 'yes', effectivePriority: 'yes', relativePriority: 'yes', phasePriority: 'yes', interruptions: 'yes', minimizeParallel: 'yes', hammockMin: 'yes', teams: 'yes', previousVersion: 'yes', priorOper: 'yes', availability: 'yes', // priorOper: first = ASSUMED reading of PRIOROPER Y (spiderRsc.js), ignorePrior = probe RSC31
};

const SCRIPT_TYPE = { standard: 'STANDARD', advanced: 'ADVANCED', optimization: 'OPTIM', optimizationPlus: 'OPTIMPLUS', previous: 'PREVVER' };
export const SCRIPT_PRIOR = { start: 'Start', alapStart: 'AlapStart', asapStart: 'AsapStart', alapFinish: 'AlapFin', asapFinish: 'AsapFin' };
// prev = { code, ver, storage } of the chosen previous version: Spider's PREVVER also needs PROJSETPRECPROJ(code, ver, storage) (Scheduling Options reference 3.1)
export function rcsScriptLine(o, prev = null) {
  const n = normalizeRcsOptions(o), pre = n.method === 'previous' && prev ? `PROJSETPRECPROJ(${prev.code}, ${prev.ver}, ${prev.storage}) ; ` : '';
  return `PROJSETSCHED(TYPE:${SCRIPT_TYPE[n.method]}, DIRFORW:Y, PRIOR:${SCRIPT_PRIOR[n.field] || 'Start'}, ORDERASC:${n.direction === 'asc' ? 'Y' : 'N'}${n.ignorePrior ? ', PRIOROPER:N' : ''}) ; ${pre}PROJCALCSCHEDRES()`;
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
    if (override.progress) { o.override = override.progress === 'Progress override'; o.actualDates = override.progress === 'Actual dates'; o.retained = !o.override && !o.actualDates; o.progress = override.progress; }
    if (override.lagCal) o.lagCal = override.lagCal;
    if (override.floatType) o.floatType = override.floatType;
    if (override.criticalHours != null) o.criticalUnits = Math.round(override.criticalHours * U);
    if (typeof override.useExpectEnd === 'boolean') o.useExpectEnd = override.useExpectEnd;
    if (typeof override.multiPath === 'boolean') o.multiPath = override.multiPath;
    const run = (opts) => { const r = engineApi.p6Cpm({ ...net, _prep: undefined, options: opts }, {}, solveTimeCpm); return r.ok ? { ok: true, finish: r.finish, critical: Array.from(r.critical).filter(Boolean).length } : { ok: false, error: r.error }; };
    return { file: run(net.options), edited: run(o) };
  } catch (e) { return { error: (e && e.message) || String(e) }; }
}
