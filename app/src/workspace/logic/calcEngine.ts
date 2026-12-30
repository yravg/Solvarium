// Audit v2 D1: the calculation options of the day-grid CPM. Pure; small enough for the main chunk (state/schedule.js, state/commit.ts).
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
import { needsLagCalendar } from '../../analysis/parity/lagCalendar.ts';
import { solveCPM } from '../../engine/engine.js';
import { drivingSet } from '../../analysis/timecost/crash.ts';

export const PROGRESS_MODES = ['Retained logic', 'Progress override', 'Actual dates'];
export const CRITICAL_TYPES = ['CT_TotFloat', 'CT_DrivPath'];

let p6LiveSolver: ((project: any, extra?: any) => any) | null = null;
export function registerP6LiveSolver(fn: ((project: any, extra?: any) => any) | null) { p6LiveSolver = fn; }

export function calcEngineOptions(project: any) {
  const rec = (project && project.ext && project.ext.F19 && project.ext.F19.p6) || {}, file = (project && project.schedOptions) || {};
  const one = (key: string, allowed: string[]): [string, string] => (allowed.includes(rec[key]) ? [rec[key], 'record'] : allowed.includes(file[key]) ? [file[key], 'file'] : [allowed[0], 'default']);
  const bool = (key: string): [boolean, string] => (typeof rec[key] === 'boolean' ? [rec[key], 'record'] : typeof file[key] === 'boolean' ? [file[key], 'file'] : [false, 'default']);
  const [progress, s1] = one('progress', PROGRESS_MODES), [criticalType, s2] = one('criticalType', CRITICAL_TYPES);
  const [useExpectEnd, s3] = bool('useExpectEnd'), [multiPath, s4] = bool('multiPath');
  const srcs = [s1, s2, s3, s4];
  const source = srcs.includes('record') ? 'record' : srcs.includes('file') ? 'file' : 'default';
  return { progress, criticalType, useExpectEnd, multiPath, source, opts: progress === 'Progress override' ? { outOfSequence: 'progressOverride' } : {} };
}

export function setCalcEngineOptions(project: any, patch: any = {}) {
  const ext = project.ext || {}, F19 = ext.F19 || {}, p6 = { ...(F19.p6 || {}) };
  if (PROGRESS_MODES.includes(patch.progress)) p6.progress = patch.progress;
  if (CRITICAL_TYPES.includes(patch.criticalType)) p6.criticalType = patch.criticalType;
  if (typeof patch.useExpectEnd === 'boolean') p6.useExpectEnd = patch.useExpectEnd;
  if (typeof patch.multiPath === 'boolean') p6.multiPath = patch.multiPath;
  return { ...project, ext: { ...ext, F19: { ...F19, p6 } } };
}

export function needsP6Cpm(project: any, extra: any = {}) {
  if (!project || extra.durOverride || extra.profile === 'spider') return false;
  if (extra.p6Mode || extra.xer || project.mspProgress) return true;
  const o = calcEngineOptions(project);
  if (o.progress === 'Actual dates' || o.useExpectEnd || o.multiPath || needsLagCalendar(project)) return true;
  return (project.activities || []).some((a: any) => a && (a.type === 'TT_Rsrc' || a.kind === 'rsrc'));
}

export function cpmWithCalc(project: any, solve: (project: any, opts?: any) => any = solveCPM, extra: any = {}) {
  if (p6LiveSolver && needsP6Cpm(project, extra)) return p6LiveSolver(project, extra);
  const o = calcEngineOptions(project), res = solve(project, { ...o.opts, ...extra });
  if (res && res.ok && o.criticalType === 'CT_DrivPath') res.critical = drivingSet(project, res);
  return res;
}
