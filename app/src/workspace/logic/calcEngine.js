// Audit v2 D1: the calculation options of the day-grid CPM. Pure; small enough for the main chunk (state/schedule.js, state/commit.js).
//
// State key (saved with every version, P6's own vocabulary from io/schedOptions.js readSchedOptions):
//   project.ext.F19.p6.progress      'Retained logic' (default) | 'Progress override' | 'Actual dates'
//   project.ext.F19.p6.criticalType  'CT_TotFloat' (default: critical = total float <= 0) | 'CT_DrivPath' (critical = the longest path)
// An XER import without the record uses the file's options (project.schedOptions); any other project uses the defaults, which give
// solveCPM's numbers unchanged.
//
//   calcEngineOptions(project)            -> { progress, criticalType, source: 'record' | 'file' | 'default', opts }   opts = the solveCPM options
//   setCalcEngineOptions(project, patch)  -> a new project with { progress?, criticalType? } on the record (unknown values dropped);
//                                            commit it with app.wsCommit(next, label): one undo step, re-solved through cpmWithCalc
//   cpmWithCalc(project, solve?, extra?)  -> solve(project, { ...opts, ...extra }) with the critical rule applied (solve defaults to solveCPM; extra = durOverride ...)
//
// Engine reach: 'Progress override' = solveCPM outOfSequence 'progressOverride'. 'Actual dates' is kept and shown but NOT modelled on the
// day grid (solved as retained logic; the P6 minute CPM does not model it either). 'CT_DrivPath' replaces res.critical by
// analysis/timecost/crash.js drivingSet (the driving path to the last finish); dates and floats do not move.
import { solveCPM } from '../../engine/engine.js';
import { drivingSet } from '../../analysis/timecost/crash.js';

export const PROGRESS_MODES = ['Retained logic', 'Progress override', 'Actual dates'];
export const CRITICAL_TYPES = ['CT_TotFloat', 'CT_DrivPath'];

export function calcEngineOptions(project) {
  const rec = (project && project.ext && project.ext.F19 && project.ext.F19.p6) || {}, file = (project && project.schedOptions) || {};
  const one = (key, allowed) => (allowed.includes(rec[key]) ? [rec[key], 'record'] : allowed.includes(file[key]) ? [file[key], 'file'] : [allowed[0], 'default']);
  const [progress, s1] = one('progress', PROGRESS_MODES), [criticalType, s2] = one('criticalType', CRITICAL_TYPES);
  const source = s1 === 'record' || s2 === 'record' ? 'record' : s1 === 'file' || s2 === 'file' ? 'file' : 'default';
  return { progress, criticalType, source, opts: progress === 'Progress override' ? { outOfSequence: 'progressOverride' } : {} };
}

export function setCalcEngineOptions(project, patch = {}) {
  const ext = project.ext || {}, F19 = ext.F19 || {}, p6 = { ...(F19.p6 || {}) };
  if (PROGRESS_MODES.includes(patch.progress)) p6.progress = patch.progress;
  if (CRITICAL_TYPES.includes(patch.criticalType)) p6.criticalType = patch.criticalType;
  return { ...project, ext: { ...ext, F19: { ...F19, p6 } } };
}

export function cpmWithCalc(project, solve = solveCPM, extra = {}) {
  const o = calcEngineOptions(project), res = solve(project, { ...o.opts, ...extra });
  if (res && res.ok && o.criticalType === 'CT_DrivPath') res.critical = drivingSet(project, res);
  return res;
}
