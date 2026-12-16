import assert from 'node:assert/strict';
import {
  addBaselineCopy,
  convertProjectToBaseline,
  restoreBaselineToProject,
  deleteBaseline,
  assignBaselineSlot,
  setEvmBaselineSlot,
  previewUpdateBaseline,
  commitUpdateBaseline,
  computeBaselineEvm,
  baselineBarMetrics,
  readBaselines,
} from '../src/analysis/baselines/baselines.js';
import {
  previewUpdateProgress,
  applyUpdateProgress,
  previewApplyActuals,
  applyActuals,
  recalculateAssignmentCosts,
  spotlightActivities,
  progressLinePoints,
} from '../src/analysis/progress/p6Progress.js';
import {
  readFinancialPeriods,
  addFinancialPeriod,
  storePeriodPerformance,
  topDownEstimate,
} from '../src/analysis/progress/financialPeriods.js';
import {
  P6_CURVE_PRESETS,
  prorateCurve21,
  readCurveDictionary,
  upsertCustomCurve,
  deleteCustomCurve,
} from '../src/workspace/logic/curves.js';
import { setAssignment, assignmentRows } from '../src/workspace/p6bp/resources.js';
import actionsProject from '../src/workspace/p6mode/actionsProject.js';
import actionsEnterprise from '../src/workspace/p6mode/actionsEnterprise.js';
import actionsTools from '../src/workspace/p6mode/actionsTools.js';
import actionsAdmin from '../src/workspace/p6mode/actionsAdmin.js';

const baseProject = {
  code: 'MRTI-U14',
  name: 'Meranti Terminal Tie-In',
  dataDate: 10,
  resources: [{ id: 'WELD', name: 'Welder', rate: 110 }],
  roles: [{ id: 'R1', name: 'Pipe Fitter', rate: 95 }],
  activities: [
    { id: 'A1', name: 'AFC Isometrics', wbs: '1.1', dur: 10, remDur: 0, es: 0, ef: 10, status: 'Complete', pctComplete: 100, cost: 40000, actualCost: 39000, asg: [{ rsrc: 'WELD', unitsPerDay: 2, budgeted: 20, actual: 20, remaining: 0, autoComputeActuals: true, rateSource: 'resource', overtimeFactor: 1 }] },
    { id: 'A2', name: 'Spool Prefab', wbs: '1.2', dur: 10, remDur: 6, es: 6, ef: 16, status: 'In Progress', pctComplete: 40, cost: 80000, actualCost: 34000, asg: [{ rsrc: 'WELD', unitsPerDay: 2, budgeted: 20, actual: 8, remaining: 12, autoComputeActuals: true, rateSource: 'override', overrideRate: 135, overtimeFactor: 1.5 }] },
    { id: 'A3', name: 'Galvanizing', wbs: '1.2', dur: 8, remDur: 8, es: 12, ef: 20, status: 'Not Started', pctComplete: 0, cost: 30000, asg: [{ rsrc: 'WELD', unitsPerDay: 1, budgeted: 8, actual: 0, remaining: 8, autoComputeActuals: false, rateSource: 'role', role: 'R1', overtimeFactor: 1 }] },
  ],
};

let p = addBaselineCopy(baseProject, { name: 'Contract Rev 0', type: 'Contract Baseline' }).project;
p = convertProjectToBaseline(p, baseProject, { name: 'Recovery Rev 1', type: 'Mid-Project Status' }).project;
assert.equal(readBaselines(p).list.length, 2);
p = assignBaselineSlot(p, 'primary', 'BL-01').project;
assert.equal(readBaselines(p).slots.project, 'BL-00');
assert.equal(readBaselines(p).slots.primary, 'BL-01');

const modified = {
  ...p,
  activities: [
    ...p.activities.map((a) => (a.id === 'A2' ? { ...a, dur: 12, remDur: 8, ef: 18 } : a)),
    { id: 'A4', name: 'Hydrotest', wbs: '1.3', dur: 5, remDur: 5, es: 18, ef: 23, status: 'Not Started', pctComplete: 0, cost: 25000 },
  ],
};
const diff = previewUpdateBaseline(modified, 'BL-01', { addNew: true, updateDates: true, deleteRemoved: false });
assert.equal(diff.ok, true);
assert.equal(diff.counts.added, 1);
assert.equal(diff.counts.modified, 1);
const committed = commitUpdateBaseline(modified, 'BL-01', diff.rows);
assert.equal(committed.ok, true);
assert.equal(committed.applied, 2);
assert.equal(committed.baseline.activityCount, 4);

const evmProject = computeBaselineEvm(committed.project, 'project');
const evmPrimary = computeBaselineEvm(setEvmBaselineSlot(committed.project, 'primary').project);
assert.ok(evmProject.bcws > 0 && evmPrimary.bcws > 0);
assert.notEqual(evmProject.baselineId, evmPrimary.baselineId);

const bars = baselineBarMetrics(committed.project, 'project');
assert.equal(bars.A2.durVar, -2);
const restored = restoreBaselineToProject(committed.project, 'BL-00');
assert.equal(restored.ok, true);
assert.equal(restored.project.activities.find((a) => a.id === 'A2').dur, 10);
assert.equal(readBaselines(deleteBaseline(committed.project, 'BL-01').project).list.length, 1);

const updPrev = previewUpdateProgress(baseProject, { newDataDate: 14 });
assert.equal(updPrev.changes.length, 2);
const updDone = applyUpdateProgress(baseProject, { newDataDate: 14 });
assert.equal(updDone.project.dataDate, 14);
assert.equal(updDone.project.activities.find((a) => a.id === 'A2').remDur, 2);

const actPrev = previewApplyActuals(updDone.project);
assert.equal(actPrev.updated.length, 2);
assert.equal(actPrev.skipped.length, 1);
const actDone = applyActuals(updDone.project);
assert.ok(actDone.project.activities.find((a) => a.id === 'A2').actualCost > 0);

const recalc = recalculateAssignmentCosts(baseProject, { activeOnly: true, syncOvertime: true });
assert.equal(recalc.count, 2);
assert.equal(recalc.project.activities.find((a) => a.id === 'A2').asg[0].budgetedCost, Math.round(20 * 135 * 1.5));

const spot = spotlightActivities(baseProject, null, { startDay: 10, endDay: 15 });
assert.deepEqual(spot.ids, ['A1', 'A2', 'A3']);
const pl = progressLinePoints(baseProject.activities, null, 10);
assert.equal(pl.length, 3);

assert.equal(P6_CURVE_PRESETS.length, 6);
const norm = prorateCurve21([1, 2, 3, 4, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 4, 3, 2, 1, 0, 0]);
assert.equal(norm.length, 21);
assert.equal(+norm.reduce((s, v) => s + v, 0).toFixed(2), 100);
const withCurve = upsertCustomCurve(baseProject, { code: 'NIGHT', name: 'Night Tie-In', points: norm });
assert.equal(withCurve.ok, true);
assert.ok(readCurveDictionary(withCurve.project).some((c) => c.code === 'NIGHT'));
assert.equal(readCurveDictionary(deleteCustomCurve(withCurve.project, 'NIGHT').project).some((c) => c.code === 'NIGHT'), false);

let fp = addFinancialPeriod(baseProject, { name: '2027-01 Jan', start: '2027-01-01', end: '2027-01-31' }).project;
assert.equal(readFinancialPeriods(fp).periods.length, 5);
const stored = storePeriodPerformance(fp, 'FP-2026-11');
assert.equal(stored.ok, true);
assert.ok(stored.taskfinCount >= 1);
assert.equal(readFinancialPeriods(stored.project).periods.find((x) => x.id === 'FP-2026-11').status, 'Stored');

const td = topDownEstimate(baseProject, { wbs: '1.2', totalUnits: 1800 });
assert.equal(td.ok, true);
assert.equal(td.rows.length, 2);
assert.equal(td.rows.reduce((s, r) => s + r.units, 0), 1800);

const editedAsg = setAssignment(baseProject, 'A2', 0, { rateSource: 'override', overtimeFactor: 1.75, curve: 'TRAP' });
assert.ok(!editedAsg.error);
const a2Row = assignmentRows(editedAsg.project, editedAsg.project.activities.find((a) => a.id === 'A2'))[0];
assert.equal(a2Row.rateSource, 'override');
assert.equal(a2Row.overtimeFactor, 1.75);
assert.equal(a2Row.curve, 'TRAP');

const opened = [];
const mockApp = { wsOpen: (id, props) => opened.push([id, props || null]) };
actionsProject.mnuProjectBaselineMaintain(mockApp);
actionsProject.mnuProjectBaselinesAssign(mockApp);
actionsEnterprise.mnuRsrcCurve(mockApp);
actionsTools.mnuToolsUpdateProgress(mockApp);
actionsTools.mnuToolsStorePeriodPerformance(mockApp);
actionsTools.p6ScheduleComparison(mockApp);
actionsAdmin.p6FinPeriods(mockApp);
assert.deepEqual(opened.map((x) => x[0]), ['F209', 'F209', 'F210', 'F34', 'F210', 'F36', 'F210']);

console.log('test-p6-wave2a: all assertions passed');
