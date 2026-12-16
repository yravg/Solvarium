// Shared synthetic sample schedule for Solvarium P6 Mode — OpenXER Parity canvas boards.
// Fictional project: "Meranti Terminal Tie-In — Update 14" (zero client names, zero lorem ipsum).
// Both the canvas generator (build.mjs) and the /canvas-to-app harness import this file so values never drift.

export const SAMPLE_PROJECT = {
  code: 'MRTI-U14',
  name: 'Meranti Terminal Tie-In — Update 14',
  dataDate: '2026-11-16',
  dataDateDisplay: '16-Nov-26 08:00',
  mustFinishBy: '2027-03-19',
  forecastFinish: '2027-03-26',
  varianceDays: -5,
  calendarDefault: '6D-10H Standard + 22:00–06:00 Night Tie-In',
  engineMode: 'rust-wasm (solvarium-p6-cpm)',
  totalActivities: 148,
  criticalCount: 19,
  nearCriticalCount: 24,
  completedCount: 61,
  inProgressCount: 28,
  notStartedCount: 59,
  openEnds: 2,
  oosCount: 3,
  autoSchedule: true,
};

export const SAMPLE_ACTIVITIES = [
  { id: 'MT-1010', wbs: '1.1 Engineering', name: 'Final Tie-In Isometric AFC Issue', status: 'Complete', type: 'TT_Task', origDur: 10, remDur: 0, pct: 100, start: '12-Oct-26 A', finish: '23-Oct-26 A', blStart: '12-Oct-26', blFinish: '23-Oct-26', tf: 0, ff: 0, fp: 1, driving: true, oos: false, ev: { bcws: 48000, bcwp: 48000, acwp: 46200 } },
  { id: 'MT-1020', wbs: '1.2 Fabrication', name: '24-inch Spool Prefab & NDT (Shop B)', status: 'In Progress', type: 'TT_Task', origDur: 18, remDur: 6, pct: 67, start: '26-Oct-26 A', finish: '24-Nov-26', blStart: '24-Oct-26', blFinish: '18-Nov-26', tf: -5, ff: 0, fp: 1, driving: true, oos: false, expFinish: '23-Nov-26', ev: { bcws: 124000, bcwp: 86800, acwp: 91400 } },
  { id: 'MT-1030', wbs: '1.2 Fabrication', name: 'Pipe Support Steel Galvanizing', status: 'In Progress', type: 'TT_Task', origDur: 12, remDur: 5, pct: 58, start: '02-Nov-26 A', finish: '21-Nov-26', blStart: '02-Nov-26', blFinish: '19-Nov-26', tf: 4, ff: 2, fp: 2, driving: false, oos: true, ev: { bcws: 52000, bcwp: 31200, acwp: 33500 } },
  { id: 'MT-1040', wbs: '1.3 Site Prep', name: 'Pipe Rack Foundation Curing & Grout', status: 'In Progress', type: 'TT_Rsrc', origDur: 14, remDur: 4, pct: 71, start: '29-Oct-26 A', finish: '20-Nov-26', blStart: '28-Oct-26', blFinish: '16-Nov-26', tf: -5, ff: 0, fp: 1, driving: true, oos: true, suspend: '09-Nov-26', resume: '12-Nov-26', ev: { bcws: 88000, bcwp: 62480, acwp: 66900 } },
  { id: 'MT-1050', wbs: '1.4 Installation', name: 'Night-Shift Hot-Tap Tie-In Window (22:00–06:00)', status: 'Not Started', type: 'TT_Task', origDur: 4, remDur: 4, pct: 0, start: '25-Nov-26', finish: '29-Nov-26', blStart: '19-Nov-26', blFinish: '23-Nov-26', tf: -5, ff: 0, fp: 1, driving: true, oos: false, ev: { bcws: 96000, bcwp: 0, acwp: 0 } },
  { id: 'MT-1060', wbs: '1.4 Installation', name: 'Hydrotest & Reinstatement Loop A', status: 'Not Started', type: 'TT_Task', origDur: 8, remDur: 8, pct: 0, start: '30-Nov-26', finish: '09-Dec-26', blStart: '24-Nov-26', blFinish: '03-Dec-26', tf: -5, ff: 0, fp: 1, driving: true, oos: false, ev: { bcws: 64000, bcwp: 0, acwp: 0 } },
  { id: 'MT-1070', wbs: '1.5 Commissioning', name: 'Mechanical Completion Certificate', status: 'Not Started', type: 'TT_FinMile', origDur: 0, remDur: 0, pct: 0, start: '10-Dec-26', finish: '10-Dec-26', blStart: '04-Dec-26', blFinish: '04-Dec-26', tf: -5, ff: 0, fp: 1, driving: true, oos: false, ev: { bcws: 0, bcwp: 0, acwp: 0 } },
  { id: 'MT-1080', wbs: '1.0 Management', name: 'Site Supervision & QA Oversight (LOE)', status: 'In Progress', type: 'TT_LOE', origDur: 52, remDur: 24, pct: 54, start: '12-Oct-26 A', finish: '10-Dec-26', blStart: '12-Oct-26', blFinish: '04-Dec-26', tf: 0, ff: 0, fp: 0, driving: false, oos: false, ev: { bcws: 112000, bcwp: 60480, acwp: 58900 } },
];

export const SAMPLE_BASELINES = [
  { id: 'BL-00', name: 'MRTI-BL00 — Contract Approved Rev 0', type: 'Contract Baseline', slot: 'Project Baseline', dataDate: '01-Sep-26', finish: '19-Mar-27', activities: 144, bcws: 1420000, spi: 0.92, cpi: 0.96 },
  { id: 'BL-01', name: 'MRTI-BL01 — Mid-Term Recovery Rev 1', type: 'Mid-Project Status', slot: 'Primary User Baseline', dataDate: '19-Oct-26', finish: '22-Mar-27', activities: 147, bcws: 1445000, spi: 0.95, cpi: 0.97 },
  { id: 'BL-02', name: 'MRTI-BL02 — Update 13 Snapshot', type: 'Weekly Snapshot', slot: 'Secondary User Baseline', dataDate: '09-Nov-26', finish: '24-Mar-27', activities: 148, bcws: 1452000, spi: 0.98, cpi: 0.98 },
  { id: 'BL-03', name: 'MRTI-BL03 — What-If Night Crew', type: 'Scenario Study', slot: 'Tertiary User Baseline', dataDate: '16-Nov-26', finish: '17-Mar-27', activities: 148, bcws: 1490000, spi: 1.01, cpi: 0.94 },
];

export const SAMPLE_UPDATE_BL_DIFF = [
  { id: 'MT-1020', action: 'Modified', field: 'Remaining Duration', before: '8d', after: '6d', selected: true },
  { id: 'MT-1040', action: 'Modified', field: 'Actual Start / Suspend', before: '28-Oct-26', after: '29-Oct-26 A (Susp 09-Nov)', selected: true },
  { id: 'MT-1055', action: 'Added', field: 'New Activity', before: '—', after: 'Flange Torque Verification (2d)', selected: true },
  { id: 'MT-1018', action: 'Deleted', field: 'Removed Scope', before: 'Temp Bypass Valve', after: 'Removed', selected: false },
];

export const SAMPLE_CURVES = [
  { name: 'Bell-Shaped (Standard)', code: 'BELL', points: [0, 0.5, 1.5, 3, 5, 7, 8.5, 9.5, 10, 10, 10, 9.5, 8.5, 7, 5, 3, 1.5, 0.5, 0, 0, 0] },
  { name: 'Front Loaded (Fabrication)', code: 'FRONT', points: [9, 10, 10, 9, 8.5, 8, 7, 6.5, 6, 5, 4.5, 4, 3.5, 3, 2.5, 1.5, 1, 0.5, 0.5, 0, 0] },
  { name: 'Back Loaded (Commissioning)', code: 'BACK', points: [0, 0.5, 0.5, 1, 1.5, 2.5, 3, 3.5, 4, 4.5, 5, 6, 6.5, 7, 8, 8.5, 9, 10, 10, 9, 0] },
  { name: 'Trapezoidal (Night Crew)', code: 'TRAP', points: [2, 4, 6, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 5, 3, 2, 0, 0, 0, 0] },
];

export const SAMPLE_FIN_PERIODS = [
  { id: 'FP-2026-09', name: '2026-09 Sep', start: '01-Sep-26', end: '30-Sep-26', status: 'Stored', actUnits: 1420, actCost: '$148,400' },
  { id: 'FP-2026-10', name: '2026-10 Oct', start: '01-Oct-26', end: '31-Oct-26', status: 'Stored', actUnits: 1860, actCost: '$194,250' },
  { id: 'FP-2026-11', name: '2026-11 Nov', start: '01-Nov-26', end: '30-Nov-26', status: 'Open (Current)', actUnits: 980, actCost: '$102,900' },
  { id: 'FP-2026-12', name: '2026-12 Dec', start: '01-Dec-26', end: '31-Dec-26', status: 'Planned', actUnits: 0, actCost: '$0' },
];

export const SAMPLE_GLOBAL_CHANGE = {
  ruleName: 'Shift Unstarted Night-Tie-In Calendar & Flag Critical Risk',
  subject: 'Activities',
  ifMode: 'All',
  ifRows: [
    { field: 'Activity Status', op: 'equals', val: 'Not Started' },
    { field: 'Total Float', op: 'is less than', val: '0d' },
    { field: 'Start', op: 'is less than or equals', val: 'DD+3W' },
  ],
  thenRows: [
    { target: 'Calendar', eq: '=', expr: '6D-10H + Night Tie-In' },
    { target: 'UDF: Risk Flag', eq: '=', expr: '"Critical Lookahead"' },
  ],
  elseRows: [
    { target: 'UDF: Risk Flag', eq: '=', expr: '"Standard"' },
  ],
  preview: [
    { id: 'MT-1050', field: 'Calendar', oldVal: '5D-8H Standard', newVal: '6D-10H + Night Tie-In', status: 'OK' },
    { id: 'MT-1050', field: 'UDF: Risk Flag', oldVal: '—', newVal: 'Critical Lookahead', status: 'OK' },
    { id: 'MT-1060', field: 'UDF: Risk Flag', oldVal: 'Standard', newVal: 'Critical Lookahead', status: 'OK' },
    { id: 'MT-1070', field: 'Calendar', oldVal: '5D-8H Standard', newVal: 'Skipped (Milestone)', status: 'Warning' },
  ],
};

export const SAMPLE_DCMA = [
  { metric: 'Open Ends (Missing Pred/Succ)', target: '<= 5%', actual: '1.4% (2)', pass: true, filterIds: ['MT-1010', 'MT-1070'] },
  { metric: 'Out-of-Sequence Progress', target: '0', actual: '3 activities', pass: false, filterIds: ['MT-1030', 'MT-1040', 'MT-1052'] },
  { metric: 'Negative Total Float', target: '0', actual: '5 activities', pass: false, filterIds: ['MT-1020', 'MT-1040', 'MT-1050', 'MT-1060', 'MT-1070'] },
  { metric: 'Hard Constraints', target: '<= 5%', actual: '2.0% (3)', pass: true, filterIds: ['MT-1050', 'MT-1070', 'MT-1088'] },
  { metric: 'High Duration (> 44d)', target: '<= 5%', actual: '0.7% (1)', pass: true, filterIds: ['MT-1080'] },
];

export const SAMPLE_REPORTS = [
  { id: 'RPT-01', name: '3-Week Lookahead (DD to DD+3W)', format: 'PDF / XLSX', group: 'Starter P6 Pack', lastRun: '16-Nov-26 09:12' },
  { id: 'RPT-02', name: 'Critical & Near-Critical Path (TF <= 5d)', format: 'PDF', group: 'Starter P6 Pack', lastRun: '16-Nov-26 09:15' },
  { id: 'RPT-03', name: 'Baseline Variance & EVM Summary', format: 'PDF / XLSX', group: 'Starter P6 Pack', lastRun: '16-Nov-26 09:20' },
  { id: 'RPT-04', name: 'Weekly S-Curve & Cumulative Earned Hours', format: 'XLSX', group: 'S-Curve Pack', lastRun: '16-Nov-26 09:24' },
  { id: 'RPT-05', name: 'Open Ends & Out-of-Sequence Audit (.rpt)', format: 'PDF', group: 'Imported .rpt', lastRun: '15-Nov-26 17:40' },
];

export const SAMPLE_CHANGESET = {
  schema: 'solvarium-changes/1',
  dryRun: true,
  recalculate: true,
  ops: [
    { op: 'progress.update', target: 'MT-1020', fields: 'remDur: 8d -> 6d, pct: 56% -> 67%', meta: 'weekly-update-u14' },
    { op: 'assignment.set', target: 'MT-1050 / WELD-NIGHT', fields: 'curve: TRAP, lag: 0.5d, rate_source: override', meta: 'night-shift-plan' },
    { op: 'baseline.update', target: 'MRTI-BL01', fields: 'add: 1, mod: 2, del: 0', meta: 'bl01-sync' },
    { op: 'globalchange.run', target: 'Shift Night Calendar', fields: '3 updated, 1 warning', meta: 'gc-batch-04' },
  ],
};
