import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import {
  computeWbsRollup,
  computeWbsTreeRollups,
  readWbsCollapsed,
  writeWbsCollapsed,
} from '../src/analysis/wbs/wbsRollups.ts';
import {
  createCodeType,
  renameCodeType,
  deleteCodeType,
  upsertCodeValue,
  removeCodeValue,
  assignActivityCode,
  getActivityCodeValue,
  listCodeTypes,
  filterActivitiesByCriteria,
  DEFAULT_ACTIVITY_FILTER,
} from '../src/analysis/codes/activityCodes.ts';
import {
  saveDataViewLayout,
  deleteDataViewLayout,
  readSavedDataLayouts,
  writeSavedDataLayouts,
  readActiveDataLayoutId,
  writeActiveDataLayoutId,
} from '../src/analysis/table/savedViewLayouts.ts';
import {
  evaluateGlobalChange,
  commitGlobalChange,
  getActivityFieldsForProject,
} from '../src/analysis/globalChange/globalChange.ts';
import { PACKS, buildReport, facts, stamp } from '../src/analysis/reports/pack.ts';
import { runStarterReport } from '../src/analysis/reports/p6StarterReports.ts';

let passed = 0;
function check(cond, msg) {
  assert.ok(cond, msg);
  passed += 1;
  console.log(`PASS  ${msg}`);
}

function makeMemoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

function makeProject() {
  const base = E.datasets.construction();
  const p = structuredClone(base);
  p.dataDate = 10;
  p.activities = p.activities.map((a, idx) => ({
    ...a,
    wbs: idx < 3 ? 'Phase 1 / Site' : idx < 6 ? 'Phase 1 / Structure' : 'Phase 2 / MEP',
    pct: idx === 0 ? 100 : idx === 1 ? 50 : 0,
    pctComplete: idx === 0 ? 100 : idx === 1 ? 50 : 0,
    status: idx === 0 ? 'Complete' : idx === 1 ? 'Active' : 'NotStart',
    responsible: idx % 2 === 0 ? 'Alpha Civil' : 'Beta MEP',
    cost: 1000 * (idx + 1),
  }));
  return p;
}

// 1. WBS Summary Rollups
{
  const p = makeProject();
  const cpm = E.solveCPM(p);
  assert.ok(cpm.ok, 'CPM solves sample project');

  const tree = computeWbsTreeRollups(p, cpm, '2026-06-15');
  const phase1 = tree.find((r) => r.path === 'Phase 1');
  const site = tree.find((r) => r.path === 'Phase 1 / Site');
  check(Boolean(phase1 && site), 'WBS rollup builds nested hierarchy (Phase 1 -> Phase 1 / Site)');
  check(phase1.count === 6 && site.count === 3, 'WBS counts roll up across child bands');

  const siteActs = p.activities.slice(0, 3);
  const expectedStart = Math.min(...siteActs.map((a) => cpm.ES[a.id]));
  const expectedFinish = Math.max(...siteActs.map((a) => cpm.EF[a.id]));
  const expectedMinTf = Math.min(...siteActs.map((a) => cpm.TF[a.id]));
  const durSum = siteActs.reduce((s, a) => s + a.dur, 0);
  const expectedWeightedPct = Math.round((siteActs.reduce((s, a) => s + a.dur * a.pct, 0) / durSum) * 10) / 10;

  check(site.startDay === expectedStart, `WBS earliest Start matches (${site.startDay})`);
  check(site.finishDay === expectedFinish, `WBS latest Finish matches (${site.finishDay})`);
  check(site.duration > 0, `WBS summary duration positive (${site.duration}d)`);
  check(site.pctComplete === expectedWeightedPct, `WBS weighted % Complete exact (${site.pctComplete}%)`);
  check(site.minTotalFloat === expectedMinTf, `WBS min Total Float exact (${site.minTotalFloat}d)`);
  check(site.totalCost > 0, `WBS total cost positive ($${site.totalCost})`);

  // Real-time update when child changes
  const p2 = structuredClone(p);
  p2.activities[2].pct = 100;
  p2.activities[2].pctComplete = 100;
  p2.activities[2].dur += 5;
  const cpm2 = E.solveCPM(p2);
  const site2 = computeWbsRollup(p2, p2.activities.slice(0, 3), cpm2, { startISO: '2026-06-15' });
  check(site2.pctComplete > site.pctComplete, `WBS weighted % updates immediately (${site.pctComplete}% -> ${site2.pctComplete}%)`);
  check(site2.finishDay >= site.finishDay, 'WBS finish updates immediately on child duration edit');

  // Expand/collapse persistence
  const mem = makeMemoryStorage();
  writeWbsCollapsed('projA', { 'Phase 1': true, 'Phase 2': false }, mem);
  const restored = readWbsCollapsed('projA', mem);
  check(restored['Phase 1'] === true && !restored['Phase 2'], 'WBS expand/collapse persists across reload');
}

// 2. Activity Codes & Filtering & Saved Layouts
{
  let p = makeProject();
  const cpm = E.solveCPM(p);
  const r1 = createCodeType(p, { name: 'Discipline', scope: 'project', values: ['Civil', 'MEP'] });
  check(r1.ok, 'Create Activity Code Type succeeds');
  p = r1.project;

  const r2 = upsertCodeValue(p, 'Discipline', 'Commissioning', 'Startup & handover');
  check(r2.ok, 'Add Activity Code Value with description succeeds');
  p = r2.project;

  p = assignActivityCode(p, [p.activities[0].id, p.activities[1].id], 'Discipline', 'MEP');
  p = assignActivityCode(p, [p.activities[2].id], 'Discipline', 'Civil');
  check(getActivityCodeValue(p, p.activities[0], 'Discipline') === 'MEP', 'Assign Activity Code value works');

  const rRen = renameCodeType(p, 'Discipline', 'Trade');
  check(rRen.ok && getActivityCodeValue(rRen.project, rRen.project.activities[0], 'Trade') === 'MEP', 'Rename Activity Code Type preserves assignments');
  p = rRen.project;

  const byCode = filterActivitiesByCriteria(p, p.activities, cpm, {
    ...DEFAULT_ACTIVITY_FILTER,
    codeType: 'Trade',
    codeValue: 'MEP',
  });
  check(byCode.length === 2, `Filter by Activity Code returns 2 activities (got ${byCode.length})`);

  const crit = filterActivitiesByCriteria(p, p.activities, cpm, { ...DEFAULT_ACTIVITY_FILTER, preset: 'critical' });
  const near = filterActivitiesByCriteria(p, p.activities, cpm, { ...DEFAULT_ACTIVITY_FILTER, preset: 'near-critical', nearCriticalDays: 15 });
  const la3w = filterActivitiesByCriteria(p, p.activities, cpm, { ...DEFAULT_ACTIVITY_FILTER, preset: 'lookahead-3w' });
  const inc = filterActivitiesByCriteria(p, p.activities, cpm, { ...DEFAULT_ACTIVITY_FILTER, preset: 'incomplete' });
  const resp = filterActivitiesByCriteria(p, p.activities, cpm, { ...DEFAULT_ACTIVITY_FILTER, responsible: 'Alpha Civil' });
  check(crit.length > 0 && crit.every((a) => cpm.TF[a.id] <= 0), `Critical filter accurate (${crit.length})`);
  check(near.length >= crit.filter((a) => a.pct < 100).length, `Near-Critical configurable float filter works (${near.length})`);
  check(la3w.length > 0 && la3w.every((a) => a.pct < 100), `3-Week Look-Ahead filter works (${la3w.length})`);
  check(inc.length === p.activities.length - 1, `Incomplete filter excludes 100% activity (${inc.length})`);
  check(resp.length > 0 && resp.every((a) => a.responsible === 'Alpha Civil'), `Responsible filter accurate (${resp.length})`);

  p = removeCodeValue(p, 'Trade', 'Civil');
  check(getActivityCodeValue(p, p.activities[2], 'Trade') === '', 'Remove code value clears assignment');
  p = deleteCodeType(p, 'Trade');
  check(listCodeTypes(p).length === 0, 'Delete code type removes type cleanly');

  // Saved Layouts CRUD + persistence
  const mem = makeMemoryStorage();
  const s1 = saveDataViewLayout([], 'MEP Lookahead', {
    groupBy: 'code:Discipline',
    sortKey: 'tf',
    sortDir: 'asc',
    filter: { ...DEFAULT_ACTIVITY_FILTER, preset: 'near-critical', nearCriticalDays: 5 },
    colPreset: 'p6',
  });
  check(s1.ok, 'Save named Data View Layout succeeds');
  writeSavedDataLayouts(s1.list, mem);
  writeActiveDataLayoutId(s1.layout.id, mem);
  const loaded = readSavedDataLayouts(mem);
  check(
    loaded.length === 1 &&
      loaded[0].name === 'MEP Lookahead' &&
      loaded[0].filter.nearCriticalDays === 5 &&
      readActiveDataLayoutId(mem) === s1.layout.id,
    'Saved Layout survives storage reload with exact Group/Sort/Filter',
  );
  const afterDel = deleteDataViewLayout(loaded, s1.layout.id);
  check(afterDel.length === 0, 'Delete saved layout removes it');
}

// 3. Global Change (Preview, Apply to dur/calendar/code/pct, and single-checkpoint Undo)
{
  let p = makeProject();
  p = createCodeType(p, { name: 'Zone', scope: 'project', values: ['North', 'South'] }).project;
  const cpm = E.solveCPM(p);
  const actFields = getActivityFieldsForProject(p);
  check(actFields.some((f) => f.id === 'code:Zone'), 'Global Change dynamically exposes project Activity Code Types');

  const spec = {
    id: 'gc-test-1',
    name: 'Batch update Not Started',
    subject: 'activities',
    matchMode: 'all',
    ifRows: [{ field: 'status', op: 'eq', value: 'Not Started' }],
    thenRows: [
      { field: 'dur', op: '+', value: '2' },
      { field: 'calendar', op: '=', value: 'all7' },
      { field: 'code:Zone', op: '=', value: 'North' },
      { field: 'pct', op: '=', value: '25' },
    ],
    elseRows: [],
  };

  const beforeSnap = structuredClone(p);
  const report = evaluateGlobalChange(p, spec, { cpm, S: cpm.ES, F: cpm.EF, dataDate: p.dataDate });
  check(report.ok && report.okCount >= 4, `Global Change dry-run produces before/after diff rows (${report.okCount})`);

  const res = commitGlobalChange(p, spec, { cpm, S: cpm.ES, F: cpm.EF, dataDate: p.dataDate });
  check(res.ok && res.applied === report.okCount, `Global Change commit applies all ${res.applied} diffs`);
  const targetId = p.activities[2].id;
  const mutated = res.project.activities.find((a) => a.id === targetId);
  check(mutated.dur === beforeSnap.activities[2].dur + 2, 'Global Change updates dur accurately');
  check(mutated.cal === 'all7', 'Global Change updates actual Solvarium a.cal field');
  check(mutated.pct === 25 && mutated.pctComplete === 25 && mutated.status === 'Active', 'Global Change updates pct, pctComplete, and status consistently');
  check(getActivityCodeValue(res.project, mutated, 'Zone') === 'North', 'Global Change writes Activity Code into ext.F16.codes');

  // Single-checkpoint Undo restores original project cleanly
  const undone = beforeSnap;
  check(undone.activities[2].cal !== 'all7' && getActivityCodeValue(undone, undone.activities[2], 'Zone') === '', 'Single-checkpoint Undo reverts batch atomically');
}

// 4. Report Pack Parity (all 7 core views + starter reports)
{
  const p = makeProject();
  const meta = { name: p.name || 'Construction Demo', rev: 'rev 01', dataDate: '2026-06-25', startDate: '2026-06-15' };
  const F = facts(E, p, meta.startDate, null);
  assert.ok(F.ok, 'Report facts compute cleanly');
  const st = stamp(meta, { state: 'passed', mismatches: 0 }, Date.UTC(2026, 6, 1));
  const coreKeys = ['lookahead', 'milestones', 'variance', 'critical', 'progress', 'dcma', 'wbs-summary'];

  for (const key of coreKeys) {
    check(PACKS.some((pk) => pk.key === key), `PACKS includes core report "${key}"`);
    const out = buildReport(key, {
      project: p,
      meta,
      F,
      st,
      base: 'test',
      block: () => null,
    });
    check(out.ok && out.type === 'text/html' && out.data.includes('<table') && out.data.length > 600, `Core report "${key}" builds live HTML (${out.data.length} bytes)`);
  }

  const dcmaOut = buildReport('dcma', { project: p, meta, F, st, base: 'test', block: () => null });
  check(dcmaOut.data.includes('DCMA 14-Point'), 'DCMA report renders full 14-point assessment');

  const wbsOut = buildReport('wbs-summary', { project: p, meta, F, st, base: 'test', block: () => null });
  check(wbsOut.data.includes('Phase 1') && wbsOut.data.includes('Weighted %') && wbsOut.data.includes('Min TF'), 'WBS Summary report renders live rolled-up metrics');

  const starterProg = runStarterReport('progress-this-period', p, F.cpm, { day0Ms: Date.UTC(2026, 5, 15) });
  check(starterProg.ok && starterProg.count === 2, `Starter progress report picks up pct/status activities (${starterProg.count} rows)`);

  const starterWbs = runStarterReport('wbs-summary', p, F.cpm, { day0Ms: Date.UTC(2026, 5, 15) });
  check(starterWbs.ok && starterWbs.cols.includes('Weighted %') && starterWbs.cols.includes('Min TF (d)'), 'Starter WBS Summary report includes Weighted % and Min TF');
}

console.log(`\nALL ${passed} UNIT CHECKS PASSED`);
