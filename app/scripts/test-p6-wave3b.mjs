import assert from 'node:assert/strict';
import {
  resolveRelativeDay,
  evaluateGlobalChange,
  commitGlobalChange,
  exportDiffCsv,
  serializeGlobalChangeSpecs,
  parseGlobalChangeSpecs,
  DEFAULT_GC_SPECS,
} from '../src/analysis/globalChange/globalChange.js';
import {
  normalizeDockMode,
  buildTraceLogic,
  buildUsageProfile,
  buildUsageSpreadsheet,
  applyManualPeriodUnit,
} from '../src/workspace/p6bp/dockPanes.js';
import {
  dateIntervalKey,
  dateIntervalBandTree,
} from '../src/analysis/gantt/groupSort.js';
import { normalizeSettings } from '../src/analysis/gantt/settings.js';
import {
  previewDissolveActivity,
  dissolveActivity,
  previewRenumberActivityIds,
  renumberActivityIds,
  nextAutoActivityId,
  nextAutoResourceId,
  createActivityFromWizard,
  createResourceFromWizard,
  computeActivityCriticalPath,
} from '../src/analysis/p6edit/p6EditOps.js';

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log('  ok ', name);
}

const sampleProject = () => ({
  name: 'MRTI-U14',
  dataDate: 10,
  resources: [
    { id: 'WELD-NIGHT', name: 'Night Welder Crew', cap: 8, rate: 110 },
    { id: 'RIG-01', name: 'Rigging Crew', cap: 6, rate: 95 },
  ],
  activities: [
    { id: 'MT-1010', name: 'Mobilize', wbs: '1 / 1.1', dur: 4, pct: 100, status: 'Complete', preds: [], req: { 'RIG-01': 4 } },
    { id: 'MT-1020', name: 'Spool Prefab', wbs: '1 / 1.2', dur: 6, pct: 50, status: 'In Progress', preds: [{ id: 'MT-1010', type: 'FS', lag: 0 }], req: { 'WELD-NIGHT': 10 } },
    { id: 'MT-1030', name: 'Galvanizing', wbs: '1 / 1.2', dur: 5, pct: 0, status: 'Not Started', preds: [{ id: 'MT-1010', type: 'FS', lag: 2 }], req: { 'RIG-01': 4 } },
    { id: 'MT-1050', name: 'Night Hot-Tap', wbs: '1 / 1.4', dur: 4, pct: 0, status: 'Not Started', calendar: '5D-8H Standard', preds: [{ id: 'MT-1020', type: 'FS', lag: 0 }, { id: 'MT-1030', type: 'FS', lag: 1 }], req: { 'WELD-NIGHT': 12 } },
    { id: 'MT-1060', name: 'Hydrotest', wbs: '1 / 1.4', dur: 3, pct: 0, status: 'Not Started', calendar: '5D-8H Standard', preds: [{ id: 'MT-1050', type: 'FS', lag: 0 }], req: { 'WELD-NIGHT': 6 } },
    { id: 'MT-1070', name: 'Ready for Start-Up', wbs: '1 / 1.4', dur: 0, type: 'milestone', pct: 0, status: 'Not Started', calendar: '5D-8H Standard', preds: [{ id: 'MT-1060', type: 'FS', lag: 0 }], req: {} },
  ],
});

const sampleCpm = {
  ES: { 'MT-1010': 0, 'MT-1020': 4, 'MT-1030': 6, 'MT-1050': 10, 'MT-1060': 14, 'MT-1070': 17 },
  EF: { 'MT-1010': 4, 'MT-1020': 10, 'MT-1030': 11, 'MT-1050': 14, 'MT-1060': 17, 'MT-1070': 17 },
  TF: { 'MT-1010': 0, 'MT-1020': 0, 'MT-1030': 4, 'MT-1050': -2, 'MT-1060': -2, 'MT-1070': -2 },
  FF: { 'MT-1010': 0, 'MT-1020': 0, 'MT-1030': 0, 'MT-1050': 0, 'MT-1060': 0, 'MT-1070': 0 },
};

console.log('Wave 3B unit tests:');

check('Global Change relative date tokens DD/DD+3W/PS/PF', () => {
  assert.equal(resolveRelativeDay('DD', { dataDate: 10 }), 10);
  assert.equal(resolveRelativeDay('DD+3W', { dataDate: 10 }), 31);
  assert.equal(resolveRelativeDay('DD-5D', { dataDate: 10 }), 5);
  assert.equal(resolveRelativeDay('PF', { projectFinish: 42 }), 42);
});

check('Global Change dry-run evaluates If All -> Then / Else and flags milestone warning without mutating', () => {
  const proj = sampleProject();
  const spec = DEFAULT_GC_SPECS[0];
  const rep = evaluateGlobalChange(proj, spec, { cpm: sampleCpm, dataDate: 10 });
  assert.equal(rep.ok, true);
  assert.equal(rep.evaluated, 6);
  assert.ok(rep.okCount >= 4);
  assert.ok(rep.warnCount >= 1);
  const warn = rep.diffs.find((d) => d.itemId === 'MT-1070' && d.status === 'warning');
  assert.ok(warn);
  assert.equal(proj.activities.find((a) => a.id === 'MT-1050').calendar, '5D-8H Standard');
});

check('Global Change commit applies valid diffs atomically and CSV/JSON helpers round-trip', () => {
  const proj = sampleProject();
  const res = commitGlobalChange(proj, DEFAULT_GC_SPECS[0], { cpm: sampleCpm, dataDate: 10 });
  assert.ok(res.applied >= 4);
  assert.equal(res.project.activities.find((a) => a.id === 'MT-1050').calendar, '6D-10H + Night Tie-In');
  assert.equal(res.project.activities.find((a) => a.id === 'MT-1050').udf['Risk Flag'], 'Critical Lookahead');
  assert.equal(res.project.activities.find((a) => a.id === 'MT-1070').calendar, '5D-8H Standard');
  const csv = exportDiffCsv(res.report);
  assert.ok(csv.includes('MT-1050') && csv.includes('Skipped (Milestone)'));
  const round = parseGlobalChangeSpecs(serializeGlobalChangeSpecs(DEFAULT_GC_SPECS));
  assert.equal(round.ok, true);
  assert.equal(round.specs.length, DEFAULT_GC_SPECS.length);
});

check('Docked bottom pane Trace Logic builds driving pred/succ graph', () => {
  assert.equal(normalizeDockMode('trace'), 'trace');
  assert.equal(normalizeDockMode('unknown'), 'details');
  const trace = buildTraceLogic(sampleProject(), 'MT-1050', sampleCpm);
  assert.equal(trace.selected.id, 'MT-1050');
  assert.deepEqual(trace.preds.map((x) => x.id), ['MT-1020', 'MT-1030']);
  assert.deepEqual(trace.succs.map((x) => x.id), ['MT-1060']);
  assert.equal(trace.preds.find((x) => x.id === 'MT-1020').critical, true);
});

check('Docked bottom pane Usage Profile detects overloads and computes cumulative S-curve', () => {
  const dd = { S: sampleCpm.ES, F: sampleCpm.EF, makespan: 17 };
  const prof = buildUsageProfile(sampleProject(), dd, 'WELD-NIGHT', { bucketDays: 5 });
  assert.equal(prof.resourceId, 'WELD-NIGHT');
  assert.ok(prof.peak > prof.cap);
  assert.ok(prof.overloadCount >= 1);
  assert.equal(prof.buckets[prof.buckets.length - 1].cumUnits, prof.totalUnits);
});

check('Docked bottom pane Usage Spreadsheet supports inline manual period unit edit', () => {
  const proj = sampleProject();
  const dd = { S: sampleCpm.ES, F: sampleCpm.EF, makespan: 17 };
  const sheet1 = buildUsageSpreadsheet(proj, dd, { mode: 'activities', metric: 'remaining', bucketDays: 5 });
  assert.ok(sheet1.rows.length === 6);
  const edited = applyManualPeriodUnit(proj, 'act:MT-1050', 2, 140);
  assert.equal(edited.ok, true);
  const sheet2 = buildUsageSpreadsheet(edited.project, dd, { mode: 'activities', metric: 'remaining', bucketDays: 5 });
  const row = sheet2.rows.find((r) => r.id === 'MT-1050');
  assert.equal(row.cells[2].value, 140);
  assert.equal(row.cells[2].isManual, true);
});

check('Date-interval grouping (week/month) and Gantt settings normalize curtains/sightLines/lineNumbers/autoSchedule', () => {
  const startUtc = Date.UTC(2026, 10, 1);
  assert.equal(dateIntervalKey(10, startUtc, 'month'), 'Nov 2026');
  assert.equal(dateIntervalKey(35, startUtc, 'month'), 'Dec 2026');
  assert.ok(dateIntervalKey(10, startUtc, 'week').startsWith('W'));
  const tree = dateIntervalBandTree(sampleProject().activities, (a) => (a.id === 'MT-1070' ? 35 : 10), startUtc, 'month', { groupPageBreak: true });
  assert.deepEqual(tree.order, ['Nov 2026', 'Dec 2026']);
  assert.equal(tree.nodes.get('Nov 2026').pageBreak, true);
  const ns = normalizeSettings({ groupInterval: 'month', groupPageBreak: true, sightLines: true, lineNumbers: true, autoSchedule: false, curtains: [{ id: 'c1', label: 'Outage', startDay: 5, endDay: 9 }] });
  assert.equal(ns.groupInterval, 'month');
  assert.equal(ns.groupPageBreak, true);
  assert.equal(ns.sightLines, true);
  assert.equal(ns.lineNumbers, true);
  assert.equal(ns.autoSchedule, false);
  assert.equal(ns.curtains.length, 1);
});

check('Dissolve Activity bridges pred->succ links with optional lag retention', () => {
  const proj = sampleProject();
  const plan = previewDissolveActivity(proj, 'MT-1030', { retainLag: true });
  assert.equal(plan.ok, true);
  assert.equal(plan.bridgedLinks.length, 1);
  assert.equal(plan.bridgedLinks[0].from, 'MT-1010');
  assert.equal(plan.bridgedLinks[0].to, 'MT-1050');
  assert.equal(plan.bridgedLinks[0].lag, 3);
  const res = dissolveActivity(proj, 'MT-1030', { retainLag: true });
  assert.equal(res.ok, true);
  assert.equal(res.project.activities.some((a) => a.id === 'MT-1030'), false);
  const mt1050 = res.project.activities.find((a) => a.id === 'MT-1050');
  assert.ok(mt1050.preds.some((p) => p.id === 'MT-1010' && p.lag === 3));
});

check('Renumber Activity IDs updates selected IDs and preserves all predecessor references', () => {
  const proj = sampleProject();
  const plan = previewRenumberActivityIds(proj, ['MT-1010', 'MT-1020'], { prefix: 'MT-', start: 2000, step: 10 });
  assert.equal(plan.ok, true);
  const res = renumberActivityIds(proj, ['MT-1010', 'MT-1020'], { prefix: 'MT-', start: 2000, step: 10 });
  assert.equal(res.ok, true);
  assert.ok(res.project.activities.some((a) => a.id === 'MT-2000'));
  assert.ok(res.project.activities.some((a) => a.id === 'MT-2010'));
  const mt1050 = res.project.activities.find((a) => a.id === 'MT-1050');
  assert.ok(mt1050.preds.some((p) => p.id === 'MT-2010'));
});

check('New Activity & New Resource Wizards auto-number and create cleanly', () => {
  const proj = sampleProject();
  assert.equal(nextAutoActivityId(proj), 'MT-1080');
  assert.equal(nextAutoResourceId(proj), 'RES-02');
  const aRes = createActivityFromWizard(proj, { name: 'Commissioning', predId: 'MT-1070', dur: 3 });
  assert.equal(aRes.ok, true);
  assert.equal(aRes.activity.id, 'MT-1080');
  const rRes = createResourceFromWizard(aRes.project, { name: 'QA Inspector', cap: 8, rate: 120 });
  assert.equal(rRes.ok, true);
  assert.equal(rRes.resource.id, 'RES-02');
});

check('Activity Critical Path computes backward, forward, both, resource_backward, and multi-path count', () => {
  const proj = sampleProject();
  const back = computeActivityCriticalPath(proj, 'MT-1070', 'backward', { cpm: sampleCpm, maxPaths: 1 });
  assert.equal(back.ok, true);
  assert.ok(back.ids.includes('MT-1070') && back.ids.includes('MT-1050') && back.ids.includes('MT-1020'));
  const fwd = computeActivityCriticalPath(proj, 'MT-1020', 'forward', { cpm: sampleCpm, maxPaths: 1 });
  assert.ok(fwd.ids.includes('MT-1050') && fwd.ids.includes('MT-1070'));
  const multi = computeActivityCriticalPath(proj, 'MT-1070', 'backward', { cpm: sampleCpm, maxPaths: 3 });
  assert.ok(multi.ids.includes('MT-1030'));
  const resBack = computeActivityCriticalPath(proj, 'MT-1060', 'resource_backward', { cpm: sampleCpm, maxPaths: 2 });
  assert.ok(resBack.ids.includes('MT-1050'));
});

console.log(`Wave 3B unit tests passed: ${passed}/${passed}`);
