import assert from 'node:assert/strict';
import {
  SLV_DOMAINS,
  isSlvBytes,
  encodeSlvDocument,
  decodeSlvDocument,
} from '../src/io/slvFormat.js';
import { readSchedule, detectFormat } from '../src/io/readSchedule.js';
import {
  previewImportConflicts,
  applyImportWithPolicy,
} from '../src/io/slvConflictPolicy.js';
import {
  saveImportRollback,
  hasImportRollback,
  undoLastImport,
  clearImportRollback,
} from '../src/io/slvUndoImport.js';
import {
  buildUniversalXlsxWorkbook,
  isUniversalXlsxWorkbook,
  parseUniversalXlsxWorkbook,
  diffUniversalXlsx,
  applyXlsxFieldDiffs,
} from '../src/io/xlsxUniversal.js';
import {
  exportMultiBaseline,
  importMultiBaseline,
} from '../src/io/slvMultiBaseline.js';
import {
  upsertStepTemplate,
  duplicateStepTemplate,
  bulkAssignSteps,
  upsertResourceRateTier,
  upsertRole,
  upsertShift,
  computeRateCostRollup,
  upsertCostAccount,
  indentCostAccount,
  costAccountTreeRows,
  upsertProjectExpense,
  collectProjectExpenses,
} from '../src/io/slvDictionaries.js';
import { addBaselineCopy, assignBaselineSlot } from '../src/analysis/baselines/baselines.js';
import { P6_DOCK_MODES, normalizeDockMode } from '../src/workspace/p6bp/dockPanes.js';
import { ACTIONS } from '../src/workspace/p6mode/actions.js';

let passed = 0;
const check = (cond, msg) => {
  assert.ok(cond, msg);
  passed++;
};

const sampleProject = () => ({
  name: 'WaveB Demo',
  defaultCal: 'C1',
  dataDate: 5,
  currency: 'USD',
  calendars: { C1: { id: 'C1', name: '5-Day Standard', week: [0, 1, 1, 1, 1, 1, 0], day0: 0, horizon: 60 } },
  resources: [{ id: 'R1', name: 'Crane Crew', cap: 8, rate: 100 }],
  activities: [
    { id: 'A1', name: 'Mobilize', dur: 4, wbs: 'W1', cal: 'C1', status: 'In Progress', pct: 50, preds: [], req: { R1: 2 } },
    { id: 'A2', name: 'Install Pile', dur: 6, wbs: 'W1', cal: 'C1', status: 'Not Started', pct: 0, preds: [{ id: 'A1', type: 'FS', lag: 1 }], req: { R1: 4 } },
    { id: 'A3', name: 'Inspect', dur: 2, wbs: 'W2', cal: 'C1', status: 'Not Started', pct: 0, preds: [{ id: 'A2', type: 'FS', lag: 0 }], req: {} },
  ],
  risk: { iterCount: 500 },
  views: { activeLayout: 'default' },
  extensions: { customTag: 'wave-b' },
});

const p0 = sampleProject();
const enc = encodeSlvDocument(p0, { originFormat: 'XER' });
check(enc.ok && enc.bytes.length > 50, 'SLV-06: encodeSlvDocument produces SLV1 ZIP bytes');
check(isSlvBytes(enc.bytes, 'demo.slv'), 'SLV-06: isSlvBytes detects SLV1 container');
check(detectFormat(enc.bytes, 'demo.slv').kind === 'SLV', 'SLV-06: readSchedule detectFormat detects SLV');
const dec = decodeSlvDocument(enc.bytes);
check(dec.ok && dec.project.activities.length === 3, 'SLV-06: decodeSlvDocument restores activities');
check(dec.meta.domains.length === SLV_DOMAINS.length, 'SLV-06: all 10 SLV1 domains preserved');
check(dec.project.sourceEnvelope.originFormat === 'XER', 'SLV-06: SourceEnvelope preserved');
const readRes = readSchedule(enc.bytes.buffer.slice(enc.bytes.byteOffset, enc.bytes.byteOffset + enc.bytes.byteLength), 'demo.slv');
check(readRes.kind === 'SLV' && readRes.project.activities.length === 3, 'SLV-06: readSchedule reads .slv natively');

const incoming = sampleProject();
incoming.calendars.C1.name = 'Updated 6-Day';
incoming.resources[0].name = 'Updated Crane';
incoming.activities[1].dur = 9;
incoming.activities.push({ id: 'A4', name: 'Handover', dur: 1, wbs: 'W2', cal: 'C1', status: 'Not Started', pct: 0, preds: [{ id: 'A3', type: 'FS', lag: 0 }], req: {} });

const prev = previewImportConflicts(p0, incoming, { mode: 'merge_update', dictionaries: { calendars: 'keep', resources: 'copy' } });
check(prev.ok && prev.summary.totalConflicts >= 2, 'SLV-07: previewImportConflicts detects calendar + resource collisions');
check(prev.summary.addedActivities === 1 && prev.summary.updatedActivities === 1, 'SLV-07: previewImportConflicts counts added & updated activities');

const kept = applyImportWithPolicy(p0, incoming, 'merge_update', { calendars: 'keep', resources: 'copy' });
check(kept.ok && kept.project.calendars.C1.name === '5-Day Standard', 'SLV-07: keep policy retains existing calendar');
check(kept.project.resources.some((r) => r.id === 'R1_copy'), 'SLV-07: copy policy duplicates colliding resource');
check(kept.project.activities.length === 4 && kept.project.activities.find((a) => a.id === 'A2').dur === 9, 'SLV-07: merge_update merges activities');

const updated = applyImportWithPolicy(p0, incoming, 'merge_update', { calendars: 'update', resources: 'update' });
check(updated.project.calendars.C1.name === 'Updated 6-Day', 'SLV-07: update policy overwrites colliding calendar');

clearImportRollback();
const fakeApp = { project: p0, state: { startDate: '2026-01-01', rev: 1 }, wsApi: () => ({ commit: (np) => { fakeApp.project = np; return { ok: true }; } }) };
saveImportRollback(fakeApp, { label: 'incoming.xer', format: 'XER', mode: 'merge_update' });
check(hasImportRollback(), 'SLV-08: saveImportRollback arms Undo Last Import');
fakeApp.project = kept.project;
const undone = undoLastImport(fakeApp);
check(undone.ok && fakeApp.project.activities.length === 3, 'SLV-08: undoLastImport restores exact pre-import state');
check(!hasImportRollback(), 'SLV-08: undoLastImport clears rollback slot after restore');

const wb = buildUniversalXlsxWorkbook(p0);
check(wb.ok && isUniversalXlsxWorkbook(wb.bytes), 'SLV-09: buildUniversalXlsxWorkbook creates valid multi-sheet XLSX');
const parsedWb = parseUniversalXlsxWorkbook(wb.bytes);
check(parsedWb.ok && parsedWb.project.activities.length === 3 && parsedWb.sheets.TASKPRED.length === 2, 'SLV-09: parseUniversalXlsxWorkbook round-trips TASK/TASKPRED/TASKRSRC/SLV');
parsedWb.sheets.TASK[0].dur_days = 7;
parsedWb.sheets.TASK.push({ task_code: 'A4', task_name: 'Closeout', dur_days: 2, wbs_code: 'W2', clndr_id: 'C1', status_code: 'Not Started', phys_complete_pct: 0 });
const xlsxDiff = diffUniversalXlsx(p0, parsedWb.sheets);
check(xlsxDiff.ok && xlsxDiff.counts.modified >= 1 && xlsxDiff.counts.added === 1, 'SLV-09: diffUniversalXlsx detects field modifications and additions');
const patchedProj = applyXlsxFieldDiffs(p0, xlsxDiff.diffs);
check(patchedProj.activities.find((a) => a.id === 'A1').dur === 7 && patchedProj.activities.length === 4, 'SLV-09: applyXlsxFieldDiffs commits checked diffs');

let pb = addBaselineCopy(p0, { name: 'BL Primary', type: 'Initial Planning Baseline' });
pb = assignBaselineSlot(pb.project, 'primary', pb.baseline.id);
for (const fmt of ['slv', 'xer', 'p6xml', 'json']) {
  const mb = exportMultiBaseline(pb.project, fmt);
  check(mb.ok && mb.baselineCount >= 1 && mb.bytes.length > 20, `SLV-10: exportMultiBaseline(${fmt}) succeeds`);
  const imp = importMultiBaseline(fmt, fmt === 'slv' ? mb.bytes : mb.text);
  check(imp.ok && imp.baselines.list.length >= 1, `SLV-10: importMultiBaseline(${fmt}) restores baseline list`);
}

let pd = p0;
const st1 = upsertStepTemplate(pd, { name: 'QA Pour', steps: [{ name: 'Formwork', weight: 2 }, { name: 'Pour', weight: 3 }] });
pd = st1.project;
const st2 = duplicateStepTemplate(pd, st1.template.id);
pd = st2.project;
check(pd.stepTemplates.length === 2, 'SLV-14: Step Templates create + duplicate');
const assigned = bulkAssignSteps(pd, st1.template.id, ['A1', 'A2']);
pd = assigned.project;
check(assigned.ok && assigned.count === 2 && pd.activities[0].steps.length === 2 && pd.activities[1].steps.length === 2, 'SLV-15: bulkAssignSteps attaches template steps to N activities');

pd = upsertRole(pd, { name: 'Lead Rigging', defaultRate: 140 }).project;
pd = upsertShift(pd, { name: 'Night Shift', startHour: 20, hoursPerShift: 8 }).project;
pd = upsertResourceRateTier(pd, 'R1', { effectiveDate: '2026-01-01', pricePerUnit1: 120, pricePerUnit2: 150, pricePerUnit3: 180, pricePerUnit4: 210, pricePerUnit5: 250, overtimeFactor: 1.5, rateSource: 'resource' }).project;
const rollup = computeRateCostRollup(pd, '2026-06-01', 2);
check(rollup.ok && rollup.byResource.R1.rate === 150 && rollup.totalCost > 0, 'SLV-16/17: 5-tier effective-dated RSRCRATE & cost rollup');

const ca1 = upsertCostAccount(pd, { code: 'CA.1', name: 'Marine', budget: 50000 });
pd = ca1.project;
const ca2 = upsertCostAccount(pd, { code: 'CA.1.1', name: 'Barge', budget: 20000 });
pd = indentCostAccount(ca2.project, ca2.account.id, 1);
pd = upsertProjectExpense(pd, { activityId: 'A1', name: 'Tug Fuel', costAccountId: ca2.account.id, budgetedCost: 5000, actualCost: 1000 }).project;
const tree = costAccountTreeRows(pd.costAccounts, collectProjectExpenses(pd));
check(tree.length === 2 && tree[1].depth === 1 && tree[0].rolledBudget === 75000, 'SLV-18/19: Hierarchical Cost Accounts indent + expense budget rollup');

const slvFull = decodeSlvDocument(encodeSlvDocument(pd).bytes);
check(slvFull.project.stepTemplates.length === 2 && slvFull.project.costAccounts.length === 2 && slvFull.project.expenses.length === 1, 'SLV-14..19: F213 dictionaries round-trip cleanly in .slv');

check(P6_DOCK_MODES.includes('table') && P6_DOCK_MODES.includes('gantt'), 'SLV-28: P6_DOCK_MODES includes table and gantt');
check(normalizeDockMode('table') === 'table' && normalizeDockMode('gantt') === 'gantt', 'SLV-28: normalizeDockMode supports table and gantt');
check(typeof ACTIONS.dxBarButtonProgressLine === 'function', 'SLV-11: View > Progress Line wired');
check(typeof ACTIONS.p6LockToolbars === 'function', 'SLV-11: View > Lock the Toolbars wired');
check(typeof ACTIONS.mnuRefresh === 'function', 'SLV-11: File > Refresh Data wired');
check(typeof ACTIONS.p6SummarizeOpen === 'function' && typeof ACTIONS.p6SummarizeAll === 'function', 'SLV-11: Tools > Summarize wired');

console.log(`test-slv-wave-b: ${passed} checks passed`);
