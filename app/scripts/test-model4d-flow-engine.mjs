import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as M4D from '../src/analysis/quality/model4dFlowEngine.ts';

let fails = 0;
let passes = 0;
const ok = (cond, msg, got) => {
  console.log((cond ? '  ✓ ' : '  ✗ ') + msg + (!cond && got !== undefined ? '  -> ' + JSON.stringify(got) : ''));
  if (cond) passes++;
  else fails++;
};
const section = (s) => console.log('\n' + s);

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');

section('1. Feature 1 — Model-to-WBS Assistant (10,746 elements 100% rule + 120-element delta + exclusions)');
{
  const disciplines = [
    ['Civil', 646],
    ['Structure', 2400],
    ['Equipment', 1200],
    ['Piping', 3900],
    ['Electrical', 1500],
    ['Instrumentation', 1100],
  ];
  const areas = ['FPU-UT-D1', 'FPU-PL-D2', 'FPU-COMP-D3', 'FPU-LQ-D4'];
  const elements = [];
  let idx = 0;
  for (const [disc, count] of disciplines) {
    for (let j = 0; j < count; j++) {
      idx++;
      elements.push({
        id: `EL-${String(idx).padStart(5, '0')}`,
        name: `FPU ${disc} item ${idx}`,
        discipline: disc,
        areaModule: areas[idx % areas.length],
        facility: 'FPU Topside',
      });
    }
  }
  const exclusions = [
    { elementId: 'EXCL-MNT-01', category: 'maintenance_clearance', reason: 'Pump pull-space envelope', count: 10 },
    { elementId: 'EXCL-HUM-01', category: 'human_scale_reference', reason: 'Human scale figure', count: 4 },
  ];

  const passRes = M4D.auditModelToWbs(elements, exclusions);
  ok(passRes.workElementCount === 10746 && passRes.excludedElementCount === 14, '10,746 work elements + 14 excluded counted separately', {
    work: passRes.workElementCount,
    excl: passRes.excludedElementCount,
  });
  ok(
    passRes.reconciliation.passed === true &&
      passRes.reconciliation.areaDelta === 0 &&
      passRes.reconciliation.disciplineDelta === 0,
    '100% rule reconciliation passes with 0 areaDelta and 0 disciplineDelta',
    passRes.reconciliation,
  );
  ok(passRes.proposedWbs[0]?.templateCode === 'EPCC-WBS-FPU', 'Top proposed WBS template is EPCC-WBS-FPU', passRes.proposedWbs[0]?.templateCode);

  for (let i = 0; i < 120; i++) elements[i].areaModule = null;
  const failRes = M4D.auditModelToWbs(elements, exclusions);
  ok(
    failRes.reconciliation.passed === false &&
      failRes.reconciliation.areaDelta === 120 &&
      failRes.reconciliation.unassignedElementIds.length === 120,
    'Missing area on 120 elements detected with exact areaDelta = 120',
    { passed: failRes.reconciliation.passed, delta: failRes.reconciliation.areaDelta, unassigned: failRes.reconciliation.unassignedElementIds.length },
  );
  const assigned = { id: 'SPOOL-01', areaModule: 'Deck 1', discipline: 'Piping', elementCount: 2 };
  const actual = M4D.auditProjectModelToWbs({}, [assigned, { ...assigned, areaModule: 'Deck 2' }], [], [], 4);
  ok(actual.reconciliation.parentCountSource === 'expected_scope' &&
    actual.reconciliation.areaDelta === 0 && actual.reconciliation.workElementDelta === 2 &&
    actual.reconciliation.duplicateElementCount === 2 && !actual.reconciliation.passed,
  'A duplicate cannot mask missing real work scope even when gross child totals match', actual.reconciliation);
  const missing = M4D.auditModelToWbs([assigned, {
    id: 'SPOOL-02', areaModule: 'Deck 1', elementCount: 3,
  }], [], [], 7).reconciliation;
  ok(missing.areaDelta === 2 && missing.disciplineDelta === 5 &&
    missing.disciplineDeltaByArea['Deck 1'] === 3 &&
    missing.unassignedDisciplineIds.includes('SPOOL-02') && !missing.passed,
  'An area parent independently reconciles all discipline children against imported scope', missing);
}

section('2. Feature 2 — Schedule Input Completeness Check (55% model-only vs 100% full controls)');
{
  const r55 = M4D.evaluateScheduleCompleteness({
    has3dModel: true,
    modelElementCount: 10746,
    activityCount: 120,
    linked3dActivityCount: 100,
  });
  ok(
    r55.modelBaselineAppliedPct === 55 && r55.checkedInputsPct === 0 && r55.scorePct === 55 &&
    r55.modelEvidenceVerified && r55.missingCount === 6 && r55.readinessBand === 'model_only',
    'Geometry alone earns estimated model weight and zero checked control input points',
    { score: r55.scorePct, missing: r55.missingCount, band: r55.readinessBand },
  );
  ok(
    r55.inputs.every((i) => i.rulebookSuggestions.length > 0),
    'Every missing input returns actionable Rule Book suggestions',
  );

  const r100 = M4D.evaluateScheduleCompleteness({
    has3dModel: true,
    modelElementCount: 10746,
    activityCount: 420,
    linked3dActivityCount: 300,
    contractMilestones: { milestoneCount: 6, hasContractDates: true, hasScopeBaseline: true, constrainedMilestoneCount: 3 },
    mdrVendorData: { mdrDeliverableCount: 18, vendorDataCount: 8, hasEngineeringRegister: true },
    boqMtoQuantities: { quantityActivityCount: 120, normLinkedActivityCount: 95, hasProductivityNorms: true, boqItemCount: 80 },
    vendorLeadTimes: { procurementActivityCount: 25, longLeadCount: 6, hasVendorDurations: true },
    executionPlan: { executionStageCount: 5, stagesPresent: ['fabrication', 'lifting', 'load_out', 'tow', 'marine'], logicLinkCount: 500 },
    commissioningSystems: { commissioningActivityCount: 30, distinctSystemCount: 6, hasSystemBreakdown: true },
  });
  ok(
    r100.scorePct === 100 && r100.presentCount === 6 && r100.readinessBand === 'execution_grade',
    'Complete 6-input schedule scores 100% (execution_grade)',
    { score: r100.scorePct, present: r100.presentCount, band: r100.readinessBand },
  );

  const absent = M4D.evaluateProjectScheduleCompleteness({ ext: { F187: { links: { orphan: 'missing' } } } });
  ok(absent.scorePct === 0 && absent.checkedInputsPct === 0 && absent.modelBaselineAppliedPct === 0 &&
    !absent.modelEvidenceVerified && absent.readinessBand === 'unverified_missing_evidence',
  'Saved links without geometry cannot supply model evidence', absent);
  const named = M4D.evaluateProjectScheduleCompleteness({ activities: [
    { id: 'A', name: 'MDR and vendor data', dur: 0, blStart: 10 },
    { id: 'B', name: 'RFQ and vendor data', dur: 0, blFinish: 40 },
  ] });
  ok(named.inputs[0]?.subChecks.contractScope === 'missing' &&
    named.inputs[0]?.subChecks.contractMilestones === 'partial' &&
    named.inputs[1]?.status === 'missing' && named.inputs[3]?.status === 'missing',
  'Milestones, generic baseline dates and activity labels cannot substitute for contract or register evidence', named.inputs);
  const f48 = M4D.evaluateProjectScheduleCompleteness({
    activities: [
      { id: 'A', qty: 2, normKey: ' weld_crw ' },
      { id: 'B', qty: 5, normKey: 'OPEN' },
      { id: 'C', qty: 3, normKey: 'MISSING' },
    ],
    ext: { F48: { books: [{ kind: 'productivity', rows: [
      { key: 'WELD_CRW', ratePerDay: 10 },
      { key: 'OPEN', ratePerDay: null },
    ] }] } },
  });
  ok(f48.inputs[2]?.status === 'present' &&
    f48.inputs[2]?.evidenceCounts.normLinkedActivityCount === 1,
  'F48 positive daily rates contribute evidence while open or unknown norms remain uncounted', f48.inputs[2]);
  for (const scopeOnly of [true, false]) {
    const result = M4D.evaluateScheduleCompleteness({
      modelBaselinePctOverride: 32,
      contractMilestones: scopeOnly ? { hasScopeBaseline: true } : { milestoneCount: 2, hasContractDates: true },
      mdrVendorData: scopeOnly ? { mdrDeliverableCount: 2 } : { vendorDataCount: 2 },
      boqMtoQuantities: { boqItemCount: 3, hasProductivityNorms: true },
      vendorLeadTimes: { longLeadCount: 2 },
    });
    const [contract, register, quantities, procurement] = result.inputs;
    ok(contract.status === 'partial' && register.status === 'partial' &&
      contract.subChecks.contractScope === (scopeOnly ? 'present' : 'missing') &&
      contract.subChecks.contractMilestones === (scopeOnly ? 'missing' : 'present') &&
      register.subChecks.mdrDeliverables === (scopeOnly ? 'present' : 'missing') &&
      register.subChecks.vendorData === (scopeOnly ? 'missing' : 'present') &&
      quantities.status === 'partial' && procurement.status === 'partial' &&
      result.assumptions.some((a) => a.value === 32 && a.sourceKind === 'user_override'),
    `Separate evidence subchecks and partial scores for ${scopeOnly ? 'scope and MDR' : 'milestones and vendor data'}`, result);
  }
}

section('3. Feature 3 — Automatic 3D Element-to-Activity Linking (4-tier priority + unmatched review lists)');
{
  const elements = [
    { id: 'EL-1', name: 'Utility Column', areaModule: 'FPU-UT', discipline: 'Structure' },
    { id: 'SP-101A-EQUIP-SHELL-0001', name: 'Sphere Shell Plate 1', areaModule: 'SP-101A', discipline: 'Equipment' },
    { id: 'GUID-PIP-140', bindingKey: 'FPU-PL-D2-PIP-0140', name: 'Deck 2 Piping Spool', areaModule: 'PL', deck: 'D2', discipline: 'Piping' },
    { id: 'GUID-TOK-1', name: 'Platform X Mezz Beam', areaModule: 'PX-MEZZ', discipline: 'Structure', component: 'Beam' },
    { id: 'GUID-UNMATCHED', name: 'Stray Bracket', areaModule: 'ZZ', discipline: 'Other' },
    { id: 'GUID-EXCL', name: 'Human scale', excluded: true },
  ];
  const activities = [
    { id: 'A1', name: 'Utility Columns', phaseKind: 'construction' },
    { id: 'A2', name: 'Sphere Shell Erection', elementId: 'SP-101A-EQUIP-SHELL-0001', phaseKind: 'construction' },
    { id: 'A3', name: 'FPU PL Deck 2 Piping', bindingKey: 'FPU-PL-D2-PIP', phaseKind: 'construction' },
    { id: 'A4', name: 'PX-MEZZ Structure Beams', areaModule: 'PX-MEZZ', discipline: 'Structure', phaseKind: 'construction' },
    { id: 'A5', name: 'System SYS-04 Hydrotest', phaseKind: 'commissioning' },
    { id: 'ENG-1', name: 'Issue IFC Drawings', phaseKind: 'engineering' },
  ];
  const existing = [{ elementId: 'EL-1', activityId: 'A1', source: 'F187' }];

  const linkRes = M4D.autoLinkElementsToActivities(elements, activities, existing);
  ok(
    linkRes.linkedElementsCount === 4 && linkRes.linkedElementsPct === 80 && linkRes.excludedElementsSkipped === 1,
    '4 of 5 work elements linked (80%), 1 excluded skipped',
    { linked: linkRes.linkedElementsCount, pct: linkRes.linkedElementsPct, excl: linkRes.excludedElementsSkipped },
  );
  ok(
    linkRes.methodCounts.existing_explicit === 1 &&
      linkRes.methodCounts.exact_element_id === 1 &&
      linkRes.methodCounts.binding_pattern === 1 &&
      linkRes.methodCounts.structured_tokens === 1,
    'All 4 priority chain methods verified',
    linkRes.methodCounts,
  );
  ok(
    linkRes.unmatchedElements.length === 1 &&
      linkRes.unmatchedElements[0].elementId === 'GUID-UNMATCHED' &&
      linkRes.unmatchedActivities.length === 1 &&
      linkRes.unmatchedActivities[0].activityId === 'A5',
    'Unmatched elements & physical activities review lists accurate (engineering excluded)',
    { uEl: linkRes.unmatchedElements, uAct: linkRes.unmatchedActivities },
  );
  const ambiguousElements = [
    { id: 'TOK', areaModule: 'PX-MEZZ', discipline: 'Structure', deck: 'D2', component: 'Beam' },
    { id: 'KEY', bindingKey: 'FPU-PL-D2-PIP-0140' },
  ];
  const ambiguousActivities = [
    { id: 'T1', name: 'PX-MEZZ Structure D2', phaseKind: 'construction' },
    { id: 'T2', name: 'PX-MEZZ Structure Beam', phaseKind: 'construction' },
    { id: 'B1', name: 'Pipe install one', bindingKey: 'FPU-PL-D2-PIP-0001', phaseKind: 'construction' },
    { id: 'B2', name: 'Pipe install two', bindingKey: 'FPU-PL-D2-PIP-0002', phaseKind: 'construction' },
    { id: 'ENG', name: 'Issue drawing', bindingKey: 'FPU-PL-D2-PIP-0140', phaseKind: 'engineering' },
  ];
  const ambiguous = M4D.autoLinkElementsToActivities(ambiguousElements, ambiguousActivities);
  const reversed = M4D.autoLinkElementsToActivities(ambiguousElements, ambiguousActivities.toReversed());
  ok(ambiguous.links.length === 0 && ambiguous.unmatchedElements.length === 2 &&
    JSON.stringify(ambiguous.ambiguousLinks.map((l) => l.candidateActivityIds)) === '[["B1","B2"],["T1","T2"]]' &&
    JSON.stringify(ambiguous) === JSON.stringify(reversed),
  'Competing binding prefixes and near-tied tokens remain unlinked and reviewable in any input order', ambiguous);
}

section('4. Features 4, 5 & 6 — 4D Playback, Critical Path, Late-Red Baseline, MC Criticality & View Switch');
{
  const project = {
    name: 'FPU 4D Demo',
    activities: [
      {
        id: 'A-CRIT',
        name: 'Deck 2 Process Piping',
        dur: 30,
        blStart: 10,
        blFinish: 30,
        actualStart: 10,
        pct: 45,
        areaDeck: 'Module PL / Deck 2',
        commissioningSystem: 'SYS-01 Process Gas',
        phaseKind: 'construction',
      },
      {
        id: 'A-FLOAT',
        name: 'Compressor Tie-In',
        dur: 25,
        blStart: 20,
        blFinish: 45,
        pct: 0,
        areaDeck: 'Module COMP / Deck 3',
        commissioningSystem: 'SYS-01 Process Gas',
        phaseKind: 'commissioning',
      },
      {
        id: 'A-DONE',
        name: 'Utility Primary Steel',
        dur: 14,
        blStart: 1,
        blFinish: 15,
        actualStart: 1,
        actualFinish: 14,
        pct: 100,
        areaDeck: 'Module UT / Deck 1',
        commissioningSystem: 'SYS-02 Utilities',
        phaseKind: 'construction',
      },
    ],
    ext: {
      F187: {
        links: { E1: 'A-CRIT', E2: 'A-FLOAT', E3: 'A-DONE' },
        elements: [
          { id: 'E1', areaModule: 'Module PL / Deck 2', commissioningSystem: 'SYS-01 Process Gas' },
          { id: 'E2', areaModule: 'Module COMP / Deck 3', commissioningSystem: 'SYS-01 Process Gas' },
          { id: 'E3', areaModule: 'Module UT / Deck 1', commissioningSystem: 'SYS-02 Utilities' },
        ],
      },
    },
  };
  const cpm = {
    ES: { 'A-CRIT': 10, 'A-FLOAT': 20, 'A-DONE': 1 },
    EF: { 'A-CRIT': 40, 'A-FLOAT': 45, 'A-DONE': 15 },
    TF: { 'A-CRIT': 0, 'A-FLOAT': 25, 'A-DONE': 12 },
    critical: ['A-CRIT'],
  };
  const criticalityByActivity = { 'A-CRIT': 82, 'A-FLOAT': 58, 'A-DONE': 6 };

  const cpFrame = M4D.computeProject4dFrameState(project, cpm, {
    playbackDate: 18,
    dataDate: 18,
    overlayMode: 'critical_path',
    groupBy: 'area_deck',
    criticalityByActivity,
  });
  ok(
    cpFrame.elements.find((e) => e.elementId === 'E1')?.visualClass === 'critical_highlight' &&
      cpFrame.elements.find((e) => e.elementId === 'E2')?.visualClass === 'context_muted' &&
      cpFrame.groups.length === 3,
    'Critical path overlay highlights critical E1 and groups 3 area/decks',
  );

  const bvFrame = M4D.computeProject4dFrameState(project, cpm, {
    playbackDate: 18,
    dataDate: 18,
    overlayMode: 'baseline_variance',
    groupBy: 'area_deck',
    criticalityByActivity,
  });
  const bvE1 = bvFrame.elements.find((e) => e.elementId === 'E1');
  ok(
    bvE1?.visualClass === 'late_red' && bvE1?.varianceDays === -10 && bvE1?.isLateRed === true,
    'Baseline variance flags E1 as late_red with varianceDays = -10',
    bvE1,
  );

  const mcFrame = M4D.computeProject4dFrameState(project, cpm, {
    playbackDate: 18,
    dataDate: 18,
    overlayMode: 'mc_criticality',
    groupBy: 'commissioning_system',
    criticalityByActivity,
  });
  const mcE2 = mcFrame.elements.find((e) => e.elementId === 'E2');
  ok(
    mcE2?.visualClass === 'hotspot' &&
      mcE2?.totalFloat === 25 &&
      mcE2?.criticalityIndex === 58 &&
      mcE2?.floatNotSafe === true &&
      mcFrame.groups.length === 2,
    'MC criticality flags TF=25d CI=58% as hotspot + floatNotSafe=true, grouped into 2 commissioning systems',
    { mcE2, groups: mcFrame.groups.map((g) => g.groupKey) },
  );

  // Project-schema completeness adapter check
  const projComp = M4D.evaluateProjectScheduleCompleteness(project);
  ok(
    projComp.modelBaselineAppliedPct === 55 && projComp.checkedInputsPct === 0,
    'The project adapter separates model evidence from unprovided control inputs',
    { score: projComp.scorePct, band: projComp.readinessBand },
  );
  const tuned = M4D.computeProject4dFrameState(project, cpm, {
    playbackDate: 18,
    dataDate: 18,
    overlayMode: 'mc_criticality',
    groupBy: 'commissioning_system',
    criticalityByActivity,
    mcThresholds: { hotspotCiPct: 70, floatNotSafeCiPct: 60 },
  });
  const tunedElement = tuned.elements.find((e) => e.elementId === 'E2');
  ok(tunedElement?.mcHeatTier === 'elevated' && !tunedElement.floatNotSafe &&
    tuned.assumptions.filter((a) => a.sourceKind === 'user_override').length === 2,
  'CI override thresholds affect heat and float safety and expose applied values', tunedElement);
}

section('5. Clean-room banned-word audit across all PR 4 files');
{
  const filesToScan = [
    'engine-rs/crates/solvarium-core/src/model4d_flow.rs',
    'engine-rs/crates/solvarium-core/tests/golden_model4d_flow_lock.rs',
    'engine-rs/crates/solvarium-wasm/src/model4d.rs',
    'app/src/analysis/quality/model4dFlowEngine.ts',
    'app/scripts/test-model4d-flow-engine.mjs',
  ];
  const banned = [
    ['de', 'wi'].join(''),
    ['mur', 'wani'].join(''),
    ['4d ', 'integrators'].join(''),
    ['4d', 'i-'].join(''),
    ['kao', 'mbo'].join(''),
    ['ubr7s', '5sp0bc'].join(''),
    ['eu78o', '36heek'].join(''),
    ['8m9ud', 'zxvrak'].join(''),
    ['0opy2', 'qjd-ta'].join(''),
    ['-dy9k', 'sed7y8'].join(''),
    ['lnkd', '.in'].join(''),
    ['handoffs/', 'solvarium-rulebook'].join(''),
  ];
  const hits = [];
  for (const rel of filesToScan) {
    const content = fs.readFileSync(path.join(repoRoot, rel), 'utf8').toLowerCase();
    for (const word of banned) {
      if (content.includes(word)) hits.push(`${rel}: ${word}`);
    }
  }
  ok(hits.length === 0, 'ZERO banned strings across all 5 PR 4 files', hits);
}

console.log(`\nMODEL4D FLOW ENGINE: ${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
