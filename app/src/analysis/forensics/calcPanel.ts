// AUD2-D1 · Calculation options panel: what the open schedule is calculated with, said the way a P6 planner reads it (progress logic,
// critical = total float or longest path, data date), and for each option whether the engine on screen honours it today.
// Three parts: readCalcOptions(app) is the ONE adapter to the app's option state (workspace/logic/calcEngine.js calcEngineOptions for the
// day grid), calcPanelRows(state) is pure and node-tested, commitCalcOption(app, patch) writes through setCalcEngineOptions + app.wsCommit.
//
// What the engines do today (read from the code, not assumed):
//   day grid  calcEngine.js cpmWithCalc on ext.F19.p6.progress / criticalType (else the file, else the defaults): retained logic and
//             progress override honoured, 'Actual dates' kept but solved as retained logic, critical = TF <= 0 or the longest (driving)
//             path (critical set only, no date moves), critical hours not applied, data date honoured.
//   p6        analysis/parity/timeCpm.js on the XER's own SCHEDOPTIONS: retained logic and progress override honoured, 'Actual dates' runs as
//             retained logic (timeCpm header), critical by TF threshold or longest path (CT_DrivPath) honoured, data date honoured.
//   spider    Spider minute CPM: Spider's own progress rule and criticality; the P6 options do not apply.
// The other F19 P6 edits (float type, lag calendar, critical hours ...) stay what-ifs shown inside F19 (p6WhatIf); the panel says so.
import { p6Options } from '../../workspace/logic/calcOptions.js';
import { calcEngineOptions, setCalcEngineOptions } from '../../workspace/logic/calcEngine.js';
import { isoAddDays } from '../../util/dates.js';

export interface CalcOptionsSnapshot {
  profile: string;
  file: any;
  engine: any;
  whatIf: Record<string, unknown> | null;
  dataDate: number | null;
  startDate: string | null;
  latestActual: number | null;
}

export interface CalcPanelRow {
  key: string;
  kind?: 'bool';
  value: unknown;
  raw?: unknown;
  source: string;
  honoured: string;
  why: string;
  edit?: string | null;
  latest?: string | null;
}

export interface CalcPanelRowsResult {
  rows: CalcPanelRow[];
  whatIf: Record<string, unknown> | null | undefined;
  profile: string;
}

/** the adapter: everything the panel shows, from the app instance. */
export function readCalcOptions(app: any): CalcOptionsSnapshot {
  const p = app.project || null, xer = app._custom && p && p.key === 'custom' ? app._custom.xer : null;
  const file = xer ? p6Options(xer) : null; // io/schedOptions.js readSchedOptions on the file: { present, rows, opts } or null
  // eslint-disable-next-line no-unused-vars
  const { progress, criticalType, useExpectEnd, multiPath, ...whatIf } = p && p.ext && p.ext.F19 && p.ext.F19.p6 ? p.ext.F19.p6 : {};
  return {
    profile: app.calcProfile ? app.calcProfile() : 'day', file, engine: p ? calcEngineOptions(p) : null, whatIf: Object.keys(whatIf).length ? whatIf : null,
    dataDate: p ? p.dataDate | 0 : null, startDate: (app.state && app.state.startDate) || null,
    latestActual: p ? latestActual(p) : null,
  };
}

// the latest actual start / finish day of the project (finish exclusive -> its last working day is F - 1), null without actuals
export function latestActual(p: any): number | null {
  let m: number | null = null;
  for (const a of p.activities || []) {
    if (a.actStart != null) m = Math.max(m ?? -Infinity, a.actStart);
    if (a.actFinish != null) m = Math.max(m ?? -Infinity, a.actFinish > (a.actStart ?? a.actFinish) ? a.actFinish - 1 : a.actFinish);
  }
  return m;
}

/** the panel's edit: one option onto the record, committed as one undo step (re-solved through cpmWithCalc). */
export const commitCalcOption = (app: any, patch: Record<string, unknown>, label?: string): unknown => app.wsCommit(setCalcEngineOptions(app.project, patch), label);

export const critLabel = (type: string, h = 0): string => (type === 'CT_DrivPath' ? 'Longest path' : 'Total float <= ' + h + 'h');

// honoured: 'yes' the CPM on screen uses it, 'no' shown only (the reason says what does happen), 'na' does not apply to this engine
export function calcPanelRows(s: CalcOptionsSnapshot): CalcPanelRowsResult {
  const o = (s.file && s.file.opts) || null, prof = s.profile, day = prof !== 'p6' && prof !== 'spider';
  const fileSrc = o ? (s.file.present ? 'file' : 'fileDefault') : 'default';
  // the day grid solves with calcEngineOptions (record, else file, else default); the P6 minute CPM reads the file itself
  const e = day && s.engine ? s.engine : {
    progress: (s.engine && s.engine.progress) || (o ? o.progress : 'Retained logic'),
    criticalType: (s.engine && s.engine.criticalType) || (o ? o.criticalType : 'CT_TotFloat'),
    useExpectEnd: s.engine && typeof s.engine.useExpectEnd === 'boolean' ? s.engine.useExpectEnd : !!(o && o.useExpectEnd),
    multiPath: s.engine && typeof s.engine.multiPath === 'boolean' ? s.engine.multiPath : !!(o && o.multiPath),
    source: (s.engine && s.engine.source) || fileSrc,
  };
  const src: string = e.source, progress: string = e.progress, crit: string = e.criticalType, critH: number = o ? o.criticalHours : 0;
  const useExp = !!e.useExpectEnd, multi = !!e.multiPath;
  const rows: CalcPanelRow[] = [];
  const prog = prof === 'spider' ? ['na', 'spider'] : prof === 'p6' ? ['yes', 'p6']
    : progress === 'Retained logic' ? ['yes', 'dayRetained'] : progress === 'Progress override' ? ['yes', 'dayOverride'] : ['no', 'dayActual'];
  rows.push({ key: 'progress', value: progress, source: src, honoured: prog[0], why: prog[1], edit: prof !== 'spider' ? 'progress' : null });
  const cr = prof === 'spider' ? ['na', 'spider'] : prof === 'p6' ? ['yes', 'p6'] : crit === 'CT_DrivPath' ? ['yes', 'dayLongest'] : !critH ? ['yes', 'dayTf0'] : ['no', 'dayTf0Only'];
  rows.push({ key: 'critical', value: critLabel(crit, critH), raw: crit, source: src, honoured: cr[0], why: cr[1], edit: prof !== 'spider' ? 'criticalType' : null });
  rows.push({ key: 'useExpectEnd', kind: 'bool', value: useExp, source: src, honoured: prof === 'spider' ? 'na' : 'yes', why: prof === 'spider' ? 'spider' : 'expectEnd', edit: prof !== 'spider' ? 'useExpectEnd' : null });
  rows.push({ key: 'multiPath', kind: 'bool', value: multi, source: src, honoured: prof === 'spider' ? 'na' : prof === 'p6' ? 'yes' : 'no', why: prof === 'spider' ? 'spider' : prof === 'p6' ? 'multiPath' : 'p6Only', edit: prof !== 'spider' ? 'multiPath' : null });
  if (o) {
    const p6only = prof === 'p6' ? ['yes', 'p6'] : prof === 'spider' ? ['na', 'spider'] : ['no', 'p6Only'];
    rows.push({ key: 'floatType', value: o.floatType, source: src, honoured: p6only[0], why: p6only[1] });
    rows.push({ key: 'lagCal', value: o.lagCal, source: src, honoured: p6only[0], why: p6only[1] });
  }
  const dd = s.dataDate == null ? null : s.startDate ? isoAddDays(s.startDate, s.dataDate) : String(s.dataDate);
  const late = s.latestActual != null && s.dataDate != null && s.latestActual > s.dataDate;
  rows.push({ key: 'dataDate', value: dd, source: 'project', honoured: 'yes', why: late ? 'actualAfterDd' : 'dd',
    latest: s.latestActual == null ? null : s.startDate ? isoAddDays(s.startDate, s.latestActual) : String(s.latestActual) });
  return { rows, whatIf: s.whatIf, profile: prof };
}
