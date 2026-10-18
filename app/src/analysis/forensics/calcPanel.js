// AUD2-D1 · Calculation options panel: what the open schedule is calculated with, said the way a P6 planner reads it (progress logic,
// critical = total float or longest path, data date), and for each option whether the engine on screen honours it today.
// Two parts: readCalcOptions(app) is the ONE adapter to the app's option state (the coordinator re-points it when the progress-aware
// engine work lands), calcPanelRows(state) is pure and node-tested.
//
// What the engines do today (read from the code, not assumed):
//   day grid  engine.solveCPM as the app calls it: retained logic only (no outOfSequence option passed), critical = TF <= 0, data date honoured.
//   p6        analysis/parity/timeCpm.js on the XER's own SCHEDOPTIONS: retained logic and progress override honoured, 'Actual dates' runs as
//             retained logic (timeCpm header), critical by TF threshold or longest path (CT_DrivPath) honoured, data date honoured.
//   spider    Spider minute CPM: Spider's own progress rule and criticality; the P6 options do not apply.
// F19 P6 edits are what-ifs shown inside F19 (p6WhatIf), never applied to the CPM on screen; the panel says so.
import { p6Options } from '../../workspace/logic/calcOptions.js';
import { isoAddDays } from '../../util/dates.js';

/** the adapter: everything the panel shows, from the app instance. Re-point THIS function to the progress engine's option record. */
export function readCalcOptions(app) {
  const p = app.project || null, xer = app._custom && p && p.key === 'custom' ? app._custom.xer : null;
  const file = xer ? p6Options(xer) : null; // io/schedOptions.js readSchedOptions on the file: { present, rows, opts } or null
  const f19 = p && p.ext && p.ext.F19 && p.ext.F19.p6 ? p.ext.F19.p6 : {};
  return {
    profile: app.calcProfile ? app.calcProfile() : 'day', file, whatIf: Object.keys(f19).length ? f19 : null,
    dataDate: p ? p.dataDate | 0 : null, startDate: (app.state && app.state.startDate) || null,
    latestActual: p ? latestActual(p) : null,
  };
}

// the latest actual start / finish day of the project (finish exclusive -> its last working day is F - 1), null without actuals
export function latestActual(p) {
  let m = null;
  for (const a of p.activities || []) {
    if (a.actStart != null) m = Math.max(m ?? -Infinity, a.actStart);
    if (a.actFinish != null) m = Math.max(m ?? -Infinity, a.actFinish > (a.actStart ?? a.actFinish) ? a.actFinish - 1 : a.actFinish);
  }
  return m;
}

// honoured: 'yes' the CPM on screen uses it, 'no' shown only (the reason says what does happen), 'na' does not apply to this engine
export function calcPanelRows(s) {
  const o = (s.file && s.file.opts) || null, prof = s.profile;
  const src = o ? (s.file.present ? 'file' : 'fileDefault') : 'default';
  const progress = o ? o.progress : 'Retained logic';
  const crit = o ? o.criticalType : 'CT_TotFloat', critH = o ? o.criticalHours : 0;
  const rows = [];
  const prog = prof === 'spider' ? ['na', 'spider'] : prof === 'p6' ? (progress === 'Actual dates' ? ['no', 'actualAsRetained'] : ['yes', 'p6'])
    : progress === 'Retained logic' ? ['yes', 'dayRetained'] : ['no', 'dayRetainedOnly'];
  rows.push({ key: 'progress', value: progress, source: src, honoured: prog[0], why: prog[1] });
  const cr = prof === 'spider' ? ['na', 'spider'] : prof === 'p6' ? ['yes', 'p6'] : crit === 'CT_TotFloat' && !critH ? ['yes', 'dayTf0'] : ['no', 'dayTf0Only'];
  rows.push({ key: 'critical', value: crit === 'CT_DrivPath' ? 'Longest path' : 'Total float <= ' + critH + 'h', source: src, honoured: cr[0], why: cr[1] });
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
