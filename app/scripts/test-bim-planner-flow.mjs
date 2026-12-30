import assert from 'node:assert/strict';
import {
  acceptedPlannerLinks, plannerAudit, plannerCompleteness, plannerElements, plannerFrame,
  plannerLinkReview, plannerPaint, plannerRiskKey, plannerRunCriticality,
} from '../src/bim/plannerFlow.ts';
import { getEpccRulebook } from '../src/workspace/logic/rulebookEngine.ts';

const project = {
  name: 'Deck fitout',
  dataDate: 1,
  activities: [
    { id: 'A', name: 'Install pump', dur: 4, blFinish: 3, commissioningSystem: 'Cooling' },
    { id: 'B', name: 'Install separator', dur: 2, udf: { '3D Element ID': 'SEP-A51' } },
    { id: 'C', name: 'Set pipe spool', dur: 1, elementId: 'pipe' },
    { id: 'D', name: 'Set second pipe spool', dur: 1, elementId: 'pipe' },
  ],
  ext: { F48: { books: getEpccRulebook().books }, F187: { links: { pump: 'A' } } },
};
const index = [
  { id: 10, guid: 'pump', cls: 'IfcPump', name: 'Pump' },
  { id: 12, guid: 'separator', cls: 'IfcTank', name: 'Separator' },
  { id: 13, guid: 'pipe', cls: 'IfcPipeSegment', name: 'Pipe' },
  { id: 14, guid: 'clearance', cls: 'IfcBuildingElementProxy', name: 'Access envelope' },
];
const state = { expectedParentCount: 3, exclusions: [{ elementId: 'clearance', category: 'Reference geometry', reason: 'Access only' }] };
const levels = new Map(index.map(e => [e.id, 'Deck 1']));
const elements = plannerElements(index, levels, [{ id: 'SEP-A51', guid: 'separator' }], state.exclusions);
const audit = plannerAudit(project, elements, state);
assert.equal(audit.reconciliation.passed, true);
assert.equal(audit.workElementCount, 3);
assert.equal(audit.excludedElements[0].reason, 'Access only');
assert.equal(audit.byDiscipline.find(x => x.name === 'Piping').count, 1);
assert.ok(audit.proposedWbs.length > 0);
assert.equal(plannerAudit(project, elements, { ...state, expectedParentCount: 4 }).reconciliation.passed, false);
assert.equal(plannerCompleteness(project, elements, state, new Map([[10, 'A']])).inputs.find(x => x.key.includes('mdr')).status, 'missing');
const checkedProject = { ...project, activities: [
  { ...project.activities[0], qty: 30, normKey: 'WELD_CRW' }, ...project.activities.slice(1),
  { id: 'M1', dur: 0 }, { id: 'M2', dur: 0 },
] };
const reference = 'Synthetic checked records';
const checked = plannerCompleteness(checkedProject, elements, { ...state, evidence: {
  contractMilestones: { reference, values: { hasScopeBaseline: true, hasContractDates: true } },
  mdrVendorData: { reference, values: { mdrDeliverableCount: 4, vendorDataCount: 2 } },
  boqMtoQuantities: { reference, values: { boqItemCount: 3 } },
  vendorLeadTimes: { reference, values: { procurementActivityCount: 4, hasVendorDurations: true } },
  executionPlan: { reference, values: { stagesPresent: ['Fabrication', 'Lift', 'Load-out'], logicLinkCount: 4 } },
  commissioningSystems: { reference, values: { commissioningActivityCount: 3, distinctSystemCount: 2 } },
} }, new Map([[10, 'A']]));
assert.equal(checked.checkedInputsPct, 100);
assert.ok(checked.inputs.every(input => input.status === 'present'));

const review = plannerLinkReview(project, elements, new Map([[10, 'A']]));
assert.equal(review.links.find(x => x.elementId === 'separator').activityId, 'B');
assert.deepEqual(review.ambiguousLinks.find(x => x.elementId === 'pipe').candidateActivityIds.sort(), ['C', 'D']);
assert.deepEqual(acceptedPlannerLinks(review, elements, { pump: 'A' }), { pump: 'A', separator: 'B' });

const cpm = { S: { A: 0, B: 1 }, F: { A: 5, B: 3 }, TF: { A: 0, B: 2 }, critical: new Set(['A']) };
const links = new Map([[10, 'A'], [12, 'B']]);
const run = { key: plannerRiskKey(project), iterations: 100, crit: { A: 1, B: 0.2 } };
const criticality = plannerRunCriticality(project, run);
assert.equal(criticality.B, 20);
assert.equal(plannerRunCriticality({ ...project, dataDate: 2 }, run), undefined);
assert.deepEqual(plannerRunCriticality(JSON.parse(JSON.stringify(project)), run), criticality);
assert.equal(plannerRunCriticality({ ...project, ext: { ...project.ext, F66: { seed: 123 } } }, run), undefined);
const frame = plannerFrame(project, cpm, elements, links, 4, 'baseline_variance', 'commissioning_system', criticality);
assert.equal(frame.elements.find(x => x.elementId === 'pump').visualClass, 'late_red');
assert.equal(frame.elements.find(x => x.elementId === 'pump').groupKey, 'Cooling');
assert.equal(frame.elements.find(x => x.elementId === 'separator').floatNotSafe, true);
assert.equal(frame.elements.find(x => x.elementId === 'separator').status, 'complete');
assert.equal(plannerPaint(frame, elements).colours.size, 3);
const moved = plannerFrame(project, { ...cpm, F: { ...cpm.F, B: 6 } }, elements, links, 4, 'critical_path', 'area_deck');
assert.equal(moved.elements.find(x => x.elementId === 'pump').visualClass, 'critical_highlight');
assert.equal(moved.elements.find(x => x.elementId === 'separator').status, 'in_progress');
assert.equal(moved.elements.find(x => x.elementId === 'pump').groupKey, 'Deck 1');
console.log('Connected 4D planner adapter passed');
