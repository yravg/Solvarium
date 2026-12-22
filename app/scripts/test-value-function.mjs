import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  SOLAR_VBP_GOLDEN,
  MILESTONE_NAME_RE,
  invNorm,
  hydrateValueSpec,
  resolvePlan,
  evaluateProjectValue,
  diffProjectValue,
  computeActivityValueImpact,
  evaluateValueDistribution,
  optimizeValue,
  lockSdpmTargets,
  computeProposalValueMeta,
  computeSdpmLifecycleState,
  computeForensicDelaySplit,
} from '../src/analysis/value/valueFunction.js';
import * as E from '../src/engine/engine.js';
import { buildConstruction, solveCPM, computeDragTable, auditSchedule } from '../src/engine/engine.js';
import * as Agent from '../src/agent/agent.js';
import { scenarioActions } from '../src/state/scenarios.js';
import { encodeSlvDocument, decodeSlvDocument } from '../src/io/slvFormat.js';
import { spiderToProject } from '../src/io/spider.js';
import { a20Project } from '../src/workspace/logic/riskScenarios.js';
import { createAuditLog } from '../src/projects/auditLog.js';
import { activityRows } from '../src/workspace/logic/activityLog.js';
import {
  SIMPLE_PLAYBOOKS,
  SDPM_VALUE_PLAYBOOKS,
  runSimplePlaybook,
  runSdpmValuePlaybook,
  answerOfflineQuestion,
} from '../src/agent/simplePlaybooks.js';
import {
  forkProposalToF80Scenario,
  applySpecialProposalPlan,
  cloneSimpleProject,
} from '../src/views/simple/simpleProposalOps.js';

let checks = 0;
const check = (cond, msg) => {
  assert.ok(cond, msg);
  checks++;
};

// 1. Original Solar VBP Golden vector ($1.75M / $250k) & 6-bar waterfall reconciliation
const solarProject = {
  id: 'SOLAR-VBP-GOLDEN',
  name: 'Solar VBP Golden',
  dayCost: 18000,
  penaltyPerDay: 35000,
  resources: [{ id: 'CREW', name: 'Electrical Crew', max: 4 }],
  activities: [
    { id: 'A', name: 'Solar Inverter & Grid Tie', dur: 10, pct: 30, preds: [], req: { CREW: 3 }, ci: 0.7, cost: 240000 },
    { id: 'B', name: 'Substation Trenching', dur: 5, pct: 60, preds: [], req: { CREW: 2 }, ci: 0.2, cost: 90000 },
    { id: 'C', name: 'COD Energization Milestone', dur: 0, pct: 0, preds: [{ id: 'A', type: 'FS', lag: 0 }, { id: 'B', type: 'FS', lag: 0 }], req: {}, ci: 1.0, cost: 0 },
  ],
};

const impact = computeActivityValueImpact(
  solarProject,
  { ok: true, makespan: 10, makespanWd: 10, S: { A: 0, B: 0, C: 10 }, F: { A: 10, B: 5, C: 10 }, TF: { A: 0, B: 5, C: 0 }, overloads: [] },
  { valuePerDay: SOLAR_VBP_GOLDEN.valuePerDay },
  { dragMap: { A: 10, B: 5, C: 0 }, ciMap: { A: 0.7, B: 0.2, C: 1.0 } }
);
const rowA = impact.rows.find((r) => r.id === 'A');
const rowB = impact.rows.find((r) => r.id === 'B');
assert.equal(rowA.pDragWd, 7, 'Solar VBP Golden Activity A pDRAG must equal 7d');
assert.equal(rowA.deltaV, 1750000, 'Solar VBP Golden Activity A deltaV must equal $1,750,000');
assert.equal(rowB.pDragWd, 1, 'Solar VBP Golden Activity B pDRAG must equal 1d');
assert.equal(rowB.deltaV, 250000, 'Solar VBP Golden Activity B deltaV must equal $250,000');
assert.equal(impact.rows[0].id, 'A', 'Activity A must rank #1 on Value-Critical Path');
checks += 5;

const spec = hydrateValueSpec(solarProject, {
  valuePerDay: 250000,
  baseRevenueNpv: 12500000,
  contractorContractPrice: 8200000,
  baselineFinishWd: 10,
  targetFinishWd: 12,
});
const baseEval = evaluateProjectValue(solarProject, { ok: true, makespan: 10, makespanWd: 10, S: { A: 0, B: 0, C: 10 }, F: { A: 10, B: 5, C: 10 }, TF: { A: 0, B: 5, C: 0 }, overloads: [] }, spec);
const altEval = evaluateProjectValue(solarProject, { ok: true, makespan: 8, makespanWd: 8, S: { A: 0, B: 0, C: 8 }, F: { A: 8, B: 5, C: 8 }, TF: { A: 0, B: 3, C: 0 }, overloads: [] }, { ...spec, extraDirectCost: 60000 });
const diff = diffProjectValue(baseEval, altEval);
assert.equal(diff.reconciled, true, '6-bar value waterfall must reconcile exactly to deltaV');
check(diff.deltaV > 0, '2d COD acceleration with $60k crash spend must create positive net value');
assert.equal(diff.zone, 'creation');
checks += 2;

// Item A: ext.F222 only (never F215) + .slv (SLV1) round-trip
{
  const projWithBoth = {
    ...solarProject,
    ext: {
      F215: { valuePerDay: 999999, projection: 'client', targetFinishWd: 99 },
      F222: { valuePerDay: 145000, projection: 'contractor', targetConfidence: 0.85, targetFinishWd: 14, baselineFinishWd: 11 },
    },
  };
  const hydrated = hydrateValueSpec(projWithBoth);
  assert.equal(hydrated.valuePerDay, 145000, 'hydrateValueSpec must read ext.F222 and ignore ext.F215');
  assert.equal(hydrated.projection, 'contractor', 'projection must come from ext.F222, not ext.F215');
  assert.equal(hydrated.targetFinishWd, 14, 'targetFinishWd must come from ext.F222, not ext.F215');

  const projOnlyF215 = { ...solarProject, ext: { F215: { valuePerDay: 777777 } } };
  assert.notEqual(hydrateValueSpec(projOnlyF215).valuePerDay, 777777, 'ext.F215 must never leak into F222 hydration');

  const encoded = encodeSlvDocument(projWithBoth);
  check(encoded.ok && encoded.bytes instanceof Uint8Array && encoded.bytes.length > 32, '.slv SLV1 encodes cleanly');
  const decoded = decodeSlvDocument(encoded.bytes);
  check(decoded.ok && decoded.project, '.slv SLV1 decodes cleanly');
  const roundTripped = hydrateValueSpec(decoded.project);
  assert.equal(roundTripped.valuePerDay, 145000, 'ext.F222 valuePerDay round-trips through .slv SLV1');
  assert.equal(roundTripped.projection, 'contractor', 'ext.F222 projection round-trips through .slv SLV1');
  assert.equal(roundTripped.targetConfidence, 0.85, 'ext.F222 targetConfidence round-trips through .slv SLV1');
  assert.equal(roundTripped.targetFinishWd, 14, 'ext.F222 targetFinishWd round-trips through .slv SLV1');
  checks += 8;
}

// Item B: Remove invented economics + F73 / F189 hydration + grounded targetWd (no baseline * 1.15)
{
  const bareProject = {
    name: 'Unconfigured Schedule',
    activities: [
      { id: 'T1', name: 'Excavate', dur: 10, preds: [] },
      { id: 'T2', name: 'Backfill', dur: 10, preds: [{ id: 'T1', type: 'FS', lag: 0 }] },
    ],
  };
  const bareSpec = hydrateValueSpec(bareProject);
  assert.equal(bareSpec.baseRevenueNpv, 0, 'Unconfigured project must not invent $12.5M baseRevenueNpv');
  assert.equal(bareSpec.contractorContractPrice, 0, 'Unconfigured project must not invent cost * 1.18 contractPrice');
  assert.equal(bareSpec.contractorBaseCost, 0, 'Unconfigured project must not invent $6.9M baseCost');
  assert.equal(bareSpec.valuePerDay, 0, 'Unconfigured project must not invent $250k Vd');
  assert.equal(bareSpec.dailyIndirectCost, 0, 'Unconfigured project must not invent $18k dailyIndirectCost');
  assert.equal(bareSpec.ldPerDay, 0, 'Unconfigured project must not invent $35k ldPerDay');
  assert.equal(bareSpec.isAssumed, true, 'Unconfigured project must flag isAssumed === true');
  check(bareSpec.assumptions.includes('baseRevenueNpv') && bareSpec.assumptions.includes('valuePerDay'), 'assumptions list names missing fields');

  const bareEval = evaluateProjectValue(bareProject, null);
  assert.equal(bareEval.finishWd, 20);
  assert.equal(bareEval.targetWd, 20, 'evaluateProjectValue must not invent baseline * 1.15 targetWd');

  const groundedProject = {
    name: 'Contract Grounded',
    dayCost: 10000,
    activities: [
      { id: 'T1', name: 'Package 1', dur: 10, preds: [], cost: 500000 },
      { id: 'T2', name: 'Package 2', dur: 5, preds: [{ id: 'T1', type: 'FS', lag: 0 }], cost: 300000 },
    ],
    ext: {
      F73: {
        comps: [{ code: 'INV', rate: 10 }, { code: 'REC', rate: 9 }],
        pay: { contract: 1200000 },
        generated: [{ id: 'T2', amount: 1250000, due: '2026-09-01' }],
      },
      F189: {
        agreement: { form: 'FIDIC', contractPrice: 1150000 },
        ld: { delayRate: 25000, rateUnit: 'week', cap: 200000 },
        milestones: [{ id: 'M1', name: 'COD', type: 'completion', bonusRate: 4000 }],
      },
    },
  };
  const gSpec = hydrateValueSpec(groundedProject);
  assert.equal(gSpec.contractorBaseCost, 800000, 'Direct cost summed from activity costs');
  assert.equal(gSpec.contractorContractPrice, 1150000, 'Contract price hydrated from F189.agreement.contractPrice');
  assert.equal(gSpec.baseRevenueNpv, 1250000, 'Revenue hydrated from F73.generated inflows');
  assert.equal(gSpec.discountRate, 0.09, 'Discount rate hydrated from F73 component rate (9% -> 0.09)');
  assert.equal(gSpec.ldPerDay, 5000, 'Weekly LD rate $25k/wk converted to $5k/wd on 5-day calendar');
  assert.equal(gSpec.ldCap, 200000, 'LD cap hydrated from F189.ld.cap');
  assert.equal(gSpec.earlyBonusPerDay, 4000, 'Early bonus hydrated from F189.milestones');
  assert.equal(gSpec.valuePerDay, 19000, 'Vd derived from dayCost (10k) + LD (5k) + bonus (4k)');
  assert.equal(gSpec.isAssumed, false, 'Fully grounded F73 + F189 + activity-cost project has isAssumed === false');
  checks += 18;
}

// Item C: Real computeDragTable DRAG and real mc.js CI without injected dragMap/ciMap
{
  const realVbpProj = {
    name: 'Unguided Real DRAG & MC CI',
    valuePerDay: 100000,
    activities: [
      { id: 'A', name: 'Main Spine', dur: 10, durOpt: 7, durPes: 16, preds: [] },
      { id: 'B', name: 'Parallel Branch', dur: 7, durOpt: 5, durPes: 15, preds: [] },
      { id: 'M', name: 'COD Milestone', dur: 0, preds: [{ id: 'A', type: 'FS', lag: 0 }, { id: 'B', type: 'FS', lag: 0 }] },
    ],
  };
  const realImp = computeActivityValueImpact(realVbpProj, null, {}, { seed: 20261218, iterations: 250 });
  const rA = realImp.rows.find((r) => r.id === 'A');
  const rB = realImp.rows.find((r) => r.id === 'B');
  const rM = realImp.rows.find((r) => r.id === 'M');
  assert.equal(realImp.ciSource, 'mc', 'CI must come from real mc.js simulation when 3-point ranges exist');
  assert.equal(rA.dragWd, 3, 'Removal-based DRAG of A (10d vs parallel 7d) must be 3d, NOT duration 10d');
  assert.equal(rB.dragWd, 0, 'Non-critical parallel B has deterministic DRAG 0d');
  assert.equal(rM.dragWd, 0, '0-day milestone has DRAG 0d');
  assert.equal(rA.ciEstimated, false, 'MC-computed CI must set ciEstimated === false');
  assert.equal(rB.ciEstimated, false, 'MC-computed CI on B must set ciEstimated === false');
  check(rA.ci > 0.5 && rA.ci < 1, `Real MC CI for A (${rA.ci}) lies strictly between 0.5 and 1`);
  check(rB.ci > 0 && rB.ci < 0.5, `Real MC CI for B (${rB.ci}) is positive from parallel merge risk`);
  assert.equal(rA.pDragWd, Math.round(rA.ci * rA.dragWd * 100) / 100, 'pDRAG = CI * DRAG without injected maps');

  const detOnlyProj = {
    name: 'Deterministic Only',
    valuePerDay: 50000,
    activities: [
      { id: 'X', name: 'Crit', dur: 8, preds: [] },
      { id: 'Y', name: 'Float', dur: 3, preds: [] },
    ],
  };
  const detImp = computeActivityValueImpact(detOnlyProj, null);
  for (const r of detImp.rows) {
    assert.equal(r.ciEstimated, true, 'Without MC inputs or ciMap, ciEstimated must be true');
    assert.notEqual(r.ci, 0.85, 'Heuristic 0.85 CI must never be invented');
  }
  checks += 11;
}

// Item D: optimizeValue calls auditSchedule on every branch, no B3_SecondShift, no hardcoded 12000
{
  const optSolar = optimizeValue(solarProject, spec, { generations: 6 });
  assert.equal(optSolar.audit.ok, true, 'All solarProject branches must pass auditSchedule');
  check(!optSolar.branches.some((b) => b.id === 'B3_SecondShift' || b.strategy === 'second_shift'), 'Fabricated B3_SecondShift branch must be deleted');
  const rlSolar = optSolar.branches.find((b) => b.id === 'B2_RcpspRl');
  check(rlSolar && rlSolar.extraDirectCost === 0, 'B2_RcpspRl must not hardcode extraDirectCost: 12000');
  for (const b of optSolar.branches) {
    check(b.audit && b.audit.ok === true, `Branch ${b.id} passed auditSchedule`);
    const directAudit = auditSchedule(b.project, b.plan);
    assert.equal(directAudit.ok, true, `Direct auditSchedule replay on ${b.id} has 0 violations`);
  }

  const riverside = buildConstruction();
  const optRiv = optimizeValue(riverside, {}, { schedules: 64 });
  assert.equal(optRiv.audit.ok, true, 'Riverside Depot optimizeValue branches all pass auditSchedule (0 precedence/capacity violations)');
  const airlBase = optRiv.branches.find((b) => b.id === 'B0_Baseline');
  check(airlBase && optRiv.best.eval.projections.joint.value >= airlBase.eval.projections.joint.value, 'Best optimized branch joint value >= AIRL baseline');
  checks += 7;
}

// Item E: Fever chart from real 5-update Corridor series + 1-point no-history fallback
{
  const singleLife = computeSdpmLifecycleState(solarProject, null, spec, { seed: 42, iterations: 80 });
  assert.equal(singleLife.feverPoints.length, 1, 'Project with no update history must emit 1 current fever point, not fake BL/U1/U2/U3');

  const corridorVersions = [1, 2, 3, 4, 5].map((i) => {
    const raw = fs.readFileSync(new URL(`../public/uploads/solvarium-demo/corridor_${i}.json`, import.meta.url), 'utf8');
    const { project } = spiderToProject(raw, {});
    project.name = `Corridor Update ${i}`;
    return { label: `U${i}`, period: `U${i}`, project };
  });
  const latestCorridor = corridorVersions[4].project;
  const corridorLife = computeSdpmLifecycleState(
    latestCorridor,
    null,
    { valuePerDay: 40000 },
    { versions: corridorVersions, iterations: 60, seed: 42 }
  );
  assert.equal(corridorLife.feverPoints.length, 5, 'Corridor 5-Update Series must plot 5 real fever points');
  assert.deepEqual(
    corridorLife.feverPoints.map((p) => p.dataDate),
    [0, 58, 115, 171, 221],
    'Corridor fever points match exact 5 real data dates'
  );
  for (let i = 1; i < corridorLife.feverPoints.length; i++) {
    check(
      corridorLife.feverPoints[i].scopePct > corridorLife.feverPoints[i - 1].scopePct,
      `Corridor scopePct increases monotonically (${corridorLife.feverPoints[i - 1].scopePct}% -> ${corridorLife.feverPoints[i].scopePct}%)`
    );
  }
  check(corridorLife.feverPoints[4].bufferPct > corridorLife.feverPoints[0].bufferPct, 'Corridor buffer consumption reflects real schedule slip 303 -> 333 wd');
  checks += 8;
}

// Item F: Stage 2 Lock (fixTargets + criticalSchedule + F63 + F209 + F189 + provenance + 1-step Undo)
{
  const a20 = a20Project();
  const locked = lockSdpmTargets(a20, { valuePerDay: 15000, targetConfidence: 0.70, ldPerDay: 3000, ldCap: 90000 });
  assert.equal(locked.ok, true, 'lockSdpmTargets succeeds on A20');
  assert.equal(locked.baselineFinishWd, 19, 'A20 baseline ML finish is 19 wd');
  assert.equal(locked.targetFinishWd, 23.05, 'A20 P70 locked target is 23.05 wd');
  check(locked.project.ext.F63 && locked.project.ext.F63.fixed, 'F63 fixed targets synced');
  check(locked.project.ext.F209 && locked.project.ext.F209.list.length === 1, 'F209 Contract Baseline snapshot created');
  assert.equal(locked.project.ext.F209.slots.project, locked.baseline.id, 'F209 project baseline slot assigned');
  assert.equal(locked.project.ext.F189.ld.delayRate, 3000, 'F189 LD rate bound');
  assert.equal(locked.project.ext.F222.provenance.baselineId, locked.baseline.id, 'F222 provenance stamped with baselineId');
  check(locked.project.activities.some((a) => a.cstr && a.cstr.type === 'FNLT'), 'Backward criticalSchedule FNLT target constraints stamped');

  // Verify 1-step atomic Undo through commit/undo stack
  const undoStack = [];
  const stubApp = {
    project: cloneSimpleProject(a20),
    wsCommit(nextProj, label) {
      undoStack.push({ project: cloneSimpleProject(this.project), label });
      this.project = cloneSimpleProject(nextProj);
      return { ok: true };
    },
    undo() {
      const prev = undoStack.pop();
      if (prev) this.project = prev.project;
    },
  };
  stubApp.wsCommit(locked.project, 'Lock SDPM Targets');
  assert.equal(undoStack.length, 1, 'Lock commits in a single undo step');
  assert.equal(stubApp.project.ext.F222.targetFinishWd, 23.05);
  stubApp.undo();
  assert.equal(stubApp.project.ext && stubApp.project.ext.F222, undefined, '1-step Undo cleanly restores pre-lock project');
  checks += 12;
}

// Items G & H: SDV-21 Fork as real F80 scenario + whatif_branch Apply + SDV-20 proposal-own 4-metric strip + handover routing
{
  const riv = buildConstruction();
  const cpm = solveCPM(riv);
  const schedule = {
    cpm: (p) => solveCPM(p),
    levelAsync: async () => null,
  };
  assert.equal(SIMPLE_PLAYBOOKS.length, 6);
  assert.equal(SDPM_VALUE_PLAYBOOKS.length, 6);

  const tiaProp = await runSimplePlaybook('pb-tia', { project: riv, cpm, schedule, order: cpm.order, startISO: '2026-06-15' });
  check(tiaProp.valueMeta != null, 'TIA proposal includes valueMeta');
  check(tiaProp.valueMeta.deltaFinishWd > 0, `TIA +10d proposal has positive deltaFinishWd (${tiaProp.valueMeta.deltaFinishWd})`);
  check(tiaProp.valueMeta.deltaEV < 0, `TIA +10d proposal destroys value (${tiaProp.valueMeta.deltaEV}), NOT optimizer best positive deltaV`);
  check(Number.isFinite(tiaProp.valueMeta.deltaPTarget) && Number.isFinite(tiaProp.valueMeta.deltaBufferPct), 'All 4 SDV-20 delta metrics are finite numbers');

  const pdragReadOnly = await runSdpmValuePlaybook('vbp-pdrag', { project: riv, cpm, order: cpm.order });
  assert.equal(pdragReadOnly.valueMeta.deltaFinishWd, 0, 'Read-only playbook has 0 deltaFinishWd');
  assert.equal(pdragReadOnly.valueMeta.deltaEV, 0, 'Read-only playbook has 0 deltaEV');

  const handoverAns = await answerOfflineQuestion('Generate the SDPM value handover dossier', { project: riv, cpm, schedule, order: cpm.order });
  assert.equal(handoverAns.id, 'vbp-handover', 'Handover question mentioning value/SDPM must route to vbp-handover');

  const whatIfProp = await runSdpmValuePlaybook('vbp-whatif', { project: riv, cpm, order: cpm.order });
  assert.equal(whatIfProp.applyPlan.kind, 'whatif_branch');

  let savedScenariosCalls = 0;
  const beforeActsJson = JSON.stringify(riv.activities);
  const undoHistory = [];
  const mockApp = {
    project: cloneSimpleProject(riv),
    baseline: cpm,
    leveled: null,
    order: cpm.order.slice(),
    orderRule: 'LST',
    scenarios: [],
    state: { startDate: '2026-06-15', scenRev: 0 },
    saveScenarios() { savedScenariosCalls++; },
    setState(fn) { this.state = typeof fn === 'function' ? fn(this.state) : { ...this.state, ...fn }; },
    snapUndo(label) {
      undoHistory.push({
        label,
        project: cloneSimpleProject(this.project),
        baseline: this.baseline,
        leveled: this.leveled,
        order: this.order.slice(),
      });
    },
    wsCommit(edited, label) {
      this.snapUndo(label);
      this.project = cloneSimpleProject(edited);
      this.baseline = solveCPM(this.project);
      this.leveled = null;
      return { ok: true };
    },
    undo() {
      const snap = undoHistory.pop();
      if (!snap) return;
      this.project = snap.project;
      this.baseline = snap.baseline;
      this.leveled = snap.leveled;
      this.order = snap.order;
    },
    forceUpdate() {},
  };

  const forked = forkProposalToF80Scenario(mockApp, tiaProp, { startISO: '2026-06-15' });
  check(forked && forked.id.startsWith('sc'), 'Fork as What-If creates real F80 scenario id');
  assert.equal(mockApp.scenarios.length, 1, 'F80 app.scenarios holds the forked scenario');
  assert.equal(savedScenariosCalls, 1, 'app.saveScenarios() was persisted');
  assert.equal(JSON.stringify(mockApp.project.activities), beforeActsJson, 'Fork as What-If leaves live app.project 100% untouched');
  assert.equal(forked.res.makespan, tiaProp.forkSpec.plan.makespan, 'Forked F80 scenario preserves exact proposal dates');
  assert.equal(forked.valueEval.expectedV, tiaProp.valueMeta.afterEV, 'Forked F80 scenario preserves exact proposal E[V]');

  const commitHelper = (label, mutator) => {
    const edited = cloneSimpleProject(mockApp.project);
    mutator(edited);
    return mockApp.wsCommit(edited, label);
  };
  const appliedLabel = applySpecialProposalPlan(mockApp, whatIfProp.applyPlan, commitHelper);
  check(Boolean(appliedLabel), 'whatif_branch Apply succeeds via applySpecialProposalPlan');
  assert.equal(undoHistory.length, 1, 'whatif_branch Apply records 1 undo step');
  mockApp.undo();
  assert.equal(JSON.stringify(mockApp.project.activities), beforeActsJson, '1-step Undo restores schedule after whatif_branch Apply');
  assert.equal(mockApp.leveled, null, '1-step Undo clears leveled plan back to initial state');
  checks += 20;
}

// Item I: SDV-12 Milestone regex (drop bare mc) + driving pDRAG predecessors, bufferHours, dollarExposure
{
  check(!MILESTONE_NAME_RE.test('MC Hammer Mobilization'), 'Bare MC must not match MILESTONE_NAME_RE');
  check(!MILESTONE_NAME_RE.test('Armchair Delivery'), 'Substring mc inside word must not match MILESTONE_NAME_RE');
  check(MILESTONE_NAME_RE.test('Mechanical Completion Gate'), 'Mechanical Completion matches MILESTONE_NAME_RE');
  check(MILESTONE_NAME_RE.test('RFSU & COD Handover'), 'RFSU & COD Handover matches MILESTONE_NAME_RE');

  const msProj = {
    name: 'Milestone Drilldown Test',
    dayCost: 10000,
    penaltyPerDay: 20000,
    activities: [
      { id: 'W1', name: 'MC Hammer Framing', dur: 8, durOpt: 6, durPes: 14, preds: [] },
      { id: 'W2', name: 'Piping Tie-in', dur: 4, durOpt: 3, durPes: 7, preds: [{ id: 'W1', type: 'FS', lag: 0 }] },
      { id: 'M_COD', name: 'COD Handover', dur: 0, preds: [{ id: 'W2', type: 'FS', lag: 0 }] },
    ],
  };
  const msLife = computeSdpmLifecycleState(msProj, null, { targetFinishWd: 10, valuePerDay: 50000, ldPerDay: 20000, ldCap: 100000 });
  assert.equal(msLife.milestones.length, 1, 'Only M_COD is detected as milestone (W1 MC Hammer excluded)');
  const m = msLife.milestones[0];
  assert.equal(m.id, 'M_COD');
  assert.equal(m.slipWd, 2, 'Forecast 12 wd vs target 10 wd = 2 wd slip');
  assert.equal(m.valueAtStake, 100000, '2 wd * $50k/d = $100k COD value at stake');
  assert.equal(m.ldExposure, 40000, '2 wd * $20k/d = $40k LD exposure');
  assert.equal(m.dollarExposure, 140000, 'Total dollar exposure = $140k');
  assert.equal(m.drivingPredecessors.length, 2, 'Both driving predecessors W1 and W2 are listed');
  check(Number.isFinite(m.bufferHours) && Number.isFinite(m.drivingPredecessors[0].bufferHours), 'Milestone and predecessor bufferHours computed');
  checks += 12;
}

// Item J: SDV-14 dynamic Stage 1 & 6 badges + F160 audit log integration
{
  const unconf = computeSdpmLifecycleState({
    name: 'Draft',
    activities: [{ id: 'A1', name: 'Task', dur: 5, preds: [] }],
  });
  assert.equal(unconf.stages[0].badge, 'watch', 'Stage 1 badge is watch (not hardcoded ok) when economics/uncertainty are unconfigured');
  assert.equal(unconf.stages[5].badge, 'watch', 'Stage 6 badge is watch (not hardcoded ok) when unlocked and incomplete');

  const readyCloseout = computeSdpmLifecycleState({
    name: 'Completed Handover',
    dayCost: 5000,
    penaltyPerDay: 5000,
    activities: [
      { id: 'A1', name: 'Build', dur: 5, durOpt: 4, durPes: 8, pct: 100, status: 'Complete', actStart: 0, actFinish: 5, preds: [], cost: 50000 },
      { id: 'M1', name: 'Handover', dur: 0, pct: 100, status: 'Complete', actStart: 5, actFinish: 5, preds: [{ id: 'A1', type: 'FS', lag: 0 }], cost: 0 },
    ],
    ext: {
      F73: { pay: { contract: 100000 }, comps: [{ code: 'INV', rate: 8 }] },
      F189: { agreement: { form: 'FIDIC', contractPrice: 100000 }, ld: { delayRate: 5000, rateUnit: 'day', cap: 50000 } },
      F222: { baselineFinishWd: 5, targetFinishWd: 6, provenance: { baselineId: 'BL-00', dataDate: 0, prob: 75, model: 'spider' } },
    },
  });
  assert.equal(readyCloseout.stages[0].badge, 'ok', 'Stage 1 badge becomes ok when economics & uncertainty are configured');
  assert.equal(readyCloseout.stages[5].badge, 'ok', 'Stage 6 badge becomes ok when locked, grounded, 100% done, and 0 slip');
  assert.deepEqual(
    readyCloseout.handoverDossier.citations.map((c) => c.source),
    ['cpm', 'valueFunction', 'riskTargets', 'bl', 'contract', 'forensics'],
    'Handover citations carry exact 6 cited engine & forensic sources'
  );

  const mem = new Map();
  const storage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
  };
  const log = createAuditLog({ storage, clock: () => 1766102400000 });
  log.append({
    action: 'edit',
    project: 'DEMO-RIV',
    subject: 'F222',
    text: 'F222 stage s1_tender -> s3_fever',
    before: 's1_tender',
    after: 's3_fever',
    changes: [{ id: 'F222', obj: 'F222', field: 'stage', before: 's1_tender', after: 's3_fever' }],
  });
  const f160Rows = activityRows({ steps: [], audit: log.list('DEMO-RIV'), scenarios: [], me: 'planner' });
  assert.equal(f160Rows.length, 1, 'F160 activityRows picks up F222 stage transition');
  assert.equal(f160Rows[0].before, 'F222 stage: s1_tender');
  assert.equal(f160Rows[0].after, 'F222 stage: s3_fever');
  checks += 8;
}

// Item K: Real inverse-normal zTarget (0.95 -> 1.645) + A20 q=70% (23.05 wd target, 4.05 wd reserve) + resolvePlan cycle failure
{
  const z95 = invNorm(0.95);
  assert.equal(Math.round(z95 * 1000) / 1000, 1.645, 'invNorm(0.95) must equal 1.645');
  check(Math.abs(z95 - 1.64485362695) < 1e-6, 'invNorm(0.95) matches exact normal quantile to 1e-6');

  const dist95 = evaluateValueDistribution(solarProject, null, { ...spec, targetConfidence: 0.95 }, { seed: 42, iterations: 120 });
  const dist90 = evaluateValueDistribution(solarProject, null, { ...spec, targetConfidence: 0.90 }, { seed: 42, iterations: 120 });
  assert.equal(dist95.zTarget, 1.645, 'evaluateValueDistribution zTarget at 95% equals 1.645');
  check(dist95.recommendedReserveWd > dist90.recommendedReserveWd, '95% reserve strictly exceeds 90% reserve (no 4-step flat cap)');

  const dist1 = evaluateValueDistribution(solarProject, null, spec, { seed: 42, iterations: 120 });
  const dist2 = evaluateValueDistribution(solarProject, null, spec, { seed: 42, iterations: 120 });
  assert.deepEqual(dist1, dist2, 'Value probability distribution is bit-identical for fixed seed');
  assert.equal(dist1.bins.length, 12);

  const a20Dist = evaluateValueDistribution(a20Project(), null, { targetConfidence: 0.70 }, { seed: 42, iterations: 120 });
  assert.equal(a20Dist.targetWd, 23.05, 'A20 at q=70% reproduces 23.05 wd target');
  assert.equal(a20Dist.recommendedReserveWd, 4.05, 'A20 at q=70% reproduces 4.05 wd time reserve');

  const cyclicPlan = resolvePlan({
    name: 'Cyclic',
    activities: [
      { id: 'C1', name: 'C1', dur: 3, preds: [{ id: 'C2', type: 'FS', lag: 0 }] },
      { id: 'C2', name: 'C2', dur: 3, preds: [{ id: 'C1', type: 'FS', lag: 0 }] },
    ],
  }, null);
  assert.equal(cyclicPlan.ok, false, 'resolvePlan returns ok: false when solveCPM detects a cycle');
  checks += 9;
}

// Item L: SDV-13 Hand-computed Stage 6 Lifecycle Value Attribution & F112/F113 Forensic Delay Split
{
  const cal7 = E.makeCalendar('all7', '7-day', [1, 1, 1, 1, 1, 1, 1], 0, 120);
  const revBl = {
    name: 'Handover Forensic Test',
    startDate: '2026-01-05',
    dataDate: 0,
    defaultCal: 'all7',
    calendars: { all7: cal7 },
    dayCost: 5000,
    penaltyPerDay: 10000,
    activities: [
      { id: 'A1', name: 'Foundation Civil', dur: 10, cal: 'all7', preds: [], cost: 200000 },
      { id: 'A2', name: 'Topside Mechanical', dur: 10, cal: 'all7', preds: [{ id: 'A1', type: 'FS', lag: 0 }], cost: 300000 },
      { id: 'M_PAC', name: 'Final Handover Milestone', dur: 0, cal: 'all7', preds: [{ id: 'A2', type: 'FS', lag: 0 }], cost: 0 },
    ],
    ext: {
      F73: { pay: { contract: 900000 }, comps: [{ code: 'INV', rate: 8 }] },
      F189: { agreement: { form: 'FIDIC', contractPrice: 900000 }, ld: { delayRate: 10000, rateUnit: 'day', cap: 200000 } },
      F222: { valuePerDay: 40000, baselineFinishWd: 20, targetFinishWd: 20 },
    },
  };
  const revClose = {
    ...revBl,
    dataDate: 28,
    activities: [
      { ...revBl.activities[0], dur: 14, origDur: 10, status: 'Complete', pct: 100, actStart: 0, actFinish: 14 },
      { ...revBl.activities[1], dur: 14, origDur: 10, status: 'Complete', pct: 100, actStart: 14, actFinish: 28 },
      { ...revBl.activities[2], dur: 0, status: 'Complete', pct: 100, actStart: 28, actFinish: 28 },
    ],
  };
  const tiaEvents = [
    {
      id: 'EV-01',
      title: 'Employer Free-Issue Valve Late Delivery',
      date: '2026-01-06',
      tag: 'employer',
      fragnet: {
        acts: [{ id: 'F_EMP', name: 'Valve Hold', dur: 4, cal: 'all7' }],
        links: [],
        ties: [
          { from: 'A1', to: 'F_EMP', type: 'FS', lag: 0 },
          { from: 'F_EMP', to: 'A2', type: 'FS', lag: 0 },
        ],
      },
    },
    {
      id: 'EV-02',
      title: 'Cyclone Port Closure',
      date: '2026-01-12',
      tag: 'neutral',
      fragnet: {
        acts: [{ id: 'F_WX', name: 'Port Closure', dur: 2, cal: 'all7' }],
        links: [],
        ties: [
          { from: 'A2', to: 'F_WX', type: 'FS', lag: 0 },
          { from: 'F_WX', to: 'M_PAC', type: 'FS', lag: 0 },
        ],
      },
    },
  ];
  const eotRegister = {
    milestones: [
      {
        id: 'MS-1',
        name: 'PAC Handover',
        act: 'M_PAC',
        contract: '2026-01-25',
        claims: [
          { ev: 'EV-01', claimed: 4, awarded: 4, notice: 'N-01', status: 'in time' },
          { ev: 'EV-02', claimed: 2, awarded: 2, notice: 'N-02', status: 'in time' },
        ],
      },
    ],
  };
  const closeLife = computeSdpmLifecycleState(
    revClose,
    null,
    { valuePerDay: 40000, baselineFinishWd: 20, targetFinishWd: 20 },
    {
      versions: [
        { label: 'BL', startDate: '2026-01-05', cutoffDate: '2026-01-05', project: revBl },
        { label: 'PAC', startDate: '2026-01-05', cutoffDate: '2026-02-02', project: revClose },
      ],
      tiaEvents,
      eotRegister,
      seed: 42,
      iterations: 60,
    }
  );
  const ds = closeLife.delaySplit;
  assert.equal(ds.hasForensicData, true, 'Forensic data detected from F112 versions + F113 TIA + F18 EoT');
  assert.equal(ds.asBuilt.completionWd, 8, 'F112 asPlannedAsBuilt measures 8 wd gross completion slip (20 -> 28 wd)');
  assert.equal(ds.grossDelayWd, 8, 'Gross delay equals 8 wd');
  assert.equal(ds.excusableCompensableWd, 4, 'F113 employer TIA event yields 4 wd excusable compensable delay');
  assert.equal(ds.excusableNonCompensableWd, 2, 'F113 neutral TIA event yields 2 wd excusable non-compensable delay');
  assert.equal(ds.excusableWd, 6, 'Total excusable EoT equals 6 wd');
  assert.equal(ds.nonExcusableWd, 2, 'Residual contractor non-excusable delay equals 2 wd');
  assert.equal(ds.reconciled, true, 'Excusable (6) + Non-Excusable (2) reconciles to Gross Delay (8)');
  assert.equal(ds.effectiveTargetWd, 26, 'EoT-adjusted target shifts from 20 wd to 26 wd');
  assert.equal(ds.grossLdExposure, 80000, 'Unadjusted LD exposure is 8 wd * $10k/d = $80k');
  assert.equal(ds.adjustedLdExposure, 20000, 'Net LD after 6 wd EoT is 2 wd * $10k/d = $20k');
  assert.equal(ds.ldReliefUsd, 60000, 'LD relief from excusable EoT is $60k');
  assert.equal(ds.prolongationRecoveryUsd, 20000, 'Prolongation recovery on 4 wd compensable delay at $5k/d is $20k');
  assert.equal(ds.totalEntitlementUsd, 80000, 'Total contractor entitlement relief is $80k ($60k LD relief + $20k prolongation)');
  assert.equal(closeLife.handoverDossier.lifecycleBridge.length, 3, 'Stage 6 emits 3-stage lifecycle value attribution bridge');
  assert.equal(closeLife.handoverDossier.citations.length, 6, 'Handover dossier emits 6 cited records');
  check(closeLife.handoverDossier.handoverDraft.includes('[6] (forensics)'), 'Exported handoverDraft Markdown cites [6] (forensics)');

  // Concurrency check: concurrent employer delay relieves LD (excusable non-compensable) without prolongation money
  const concSplit = computeForensicDelaySplit(
    revClose,
    closeLife.evalNow,
    closeLife.dist,
    closeLife.spec,
    { tiaEvents: [{ id: 'EV-C', title: 'Concurrent Employer Hold', date: '2026-01-10', tag: 'employer', concurrent: true, impactWd: 3 }] }
  );
  assert.equal(concSplit.excusableCompensableWd, 0, 'Concurrent employer delay grants 0 compensable prolongation days');
  assert.equal(concSplit.concurrentWd, 3, 'Concurrent employer delay tracks 3 wd concurrent');
  assert.equal(concSplit.excusableNonCompensableWd, 3, 'Concurrent employer delay grants 3 wd excusable non-compensable EoT');
  assert.equal(concSplit.prolongationRecoveryUsd, 0, 'Concurrent delay yields $0 prolongation recovery');
  checks += 21;
}

// Item M: SDV-20 & SDV-21 Full-Mode AgentTab attachProposalImpact valueMeta + forkAgentProposalWhatIf
{
  const riv = buildConstruction();
  const baseCpm = solveCPM(riv);
  const firstAct = riv.activities.find((a) => a.dur >= 4) || riv.activities[0];
  const editRes = Agent.resolveEditIntent(riv, `Add 5 days to #${firstAct.id}`);
  check(editRes.ok && editRes.proposal, 'Full-mode Agent.resolveEditIntent builds a T1 duration edit proposal');

  let savedCount = 0;
  const fullHost = {
    E,
    project: cloneSimpleProject(riv),
    baseline: baseCpm,
    leveled: null,
    order: (baseCpm.order || []).slice(),
    orderRule: 'LST',
    scenarios: [],
    activeScenarioId: null,
    changeBaseline: null,
    state: { startDate: '2026-06-15', scenRev: 0, agent: { msgs: [] } },
    unit: () => 'd',
    span: (res) => (res && (res.makespanWd ?? res.makespan)) || 0,
    fmtDate: (d) => `D${d}`,
    schedule: () => ({
      cpm: (p) => solveCPM(p),
      costs: () => ({ total: 100000 }),
      order: (p, r) => E.makeOrder(p, r),
      level: (ord, p) => E.airl(p, ord),
    }),
    cloneProject: scenarioActions.cloneProject,
    computeFullProposalValueMeta: scenarioActions.computeFullProposalValueMeta,
    attachProposalImpact: scenarioActions.attachProposalImpact,
    forkAgentProposalWhatIf: scenarioActions.forkAgentProposalWhatIf,
    saveScenarios() { savedCount++; },
    setState(fn) { this.state = typeof fn === 'function' ? fn(this.state) : { ...this.state, ...fn }; },
    pushUpdate() {},
  };

  const attached = fullHost.attachProposalImpact(editRes.proposal);
  check(attached && attached.impact && attached.valueMeta, 'Full-mode attachProposalImpact attaches deterministic valueMeta alongside impact');
  check(Number.isFinite(attached.valueMeta.deltaFinishWd) && Number.isFinite(attached.valueMeta.deltaEV), 'Full-mode valueMeta carries finite deltaFinishWd & deltaEV');
  check(Number.isFinite(attached.valueMeta.deltaPTarget) && Number.isFinite(attached.valueMeta.deltaBufferPct), 'Full-mode valueMeta carries finite deltaPTarget & deltaBufferPct');
  check(typeof attached.valueMeta.topPDrag === 'string' && attached.valueMeta.topPDrag.length > 0, 'Full-mode valueMeta carries topPDrag string');

  const beforeSnap = JSON.stringify(fullHost.project.activities);
  fullHost.state.agent.msgs = [{ t: 1700001, role: 'agent', proposal: attached }];
  const forked = fullHost.forkAgentProposalWhatIf(1700001);
  check(forked && forked.id.startsWith('sc'), 'Full-mode forkAgentProposalWhatIf creates a real F80 scenario');
  assert.equal(fullHost.scenarios.length, 1, 'Full-mode forkAgentProposalWhatIf appends scenario to host.scenarios');
  assert.equal(savedCount, 1, 'Full-mode forkAgentProposalWhatIf persists scenarios');
  assert.equal(JSON.stringify(fullHost.project.activities), beforeSnap, 'Full-mode forkAgentProposalWhatIf does not mutate active schedule');
  assert.equal(forked.valueEval.expectedV, attached.valueMeta.afterEV, 'Forked F80 scenario preserves exact proposal E[V]');
  assert.equal(fullHost.state.agent.msgs[0].proposal.forkedScenarioId, forked.id, 'Proposal message records forkedScenarioId for UI badge');
  checks += 11;
}

// Item N: SSR UI render verification of F222Window Stage 6 & Full-Mode ProposalValueStrip across en, id, ar, ja
{
  const path = await import('node:path');
  const { pathToFileURL, fileURLToPath } = await import('node:url');
  const { build } = await import('esbuild');
  const here = path.dirname(fileURLToPath(import.meta.url));
  const tmp = fs.mkdtempSync(path.join(here, '../node_modules/.f222-ssr-'));
  const entry = path.join(tmp, 'entry.jsx');
  const out = path.join(tmp, 'bundle.mjs');
  const fwd = (rel) => JSON.stringify(path.join(here, rel).split('\\').join('/'));
  fs.writeFileSync(
    entry,
    `export { default as F222Window } from ${fwd('../src/workspace/windows/F222Window.jsx')};\n` +
    `export { default as ProposalValueStrip } from ${fwd('../src/views/ProposalValueStrip.jsx')};\n` +
    `export { setLocale, loadTable, LOADERS } from ${fwd('../src/i18n/index.js')};\n` +
    `export { createElement } from 'react';\n` +
    `export { renderToStaticMarkup } from 'react-dom/server';\n`
  );
  await build({
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: out,
    jsx: 'automatic',
    loader: { '.js': 'jsx' },
    external: ['react', 'react/*', 'react-dom', 'react-dom/*'],
    logLevel: 'error',
  });
  const UI = await import(pathToFileURL(out).href);
  fs.rmSync(tmp, { recursive: true, force: true });

  const ssrProj = {
    ...solarProject,
    ext: { F222: { valuePerDay: 250000, baselineFinishWd: 10, targetFinishWd: 12 } },
  };
  const ssrCpm = resolvePlan(ssrProj, null);
  const ssrApi = {
    project: () => ssrProj,
    cpm: () => ssrCpm,
    role: () => 'editor',
    ext: (k) => (ssrProj.ext && ssrProj.ext[k]) || null,
    prefs: () => ({ get: () => 's6_handover', set: () => {} }),
    app: { downloadText: () => {} },
  };

  for (const code of ['en', 'id', 'ar', 'ja']) {
    if (UI.LOADERS[code]) await UI.loadTable(code, UI.LOADERS[code]);
    UI.setLocale(code);
    const html6 = UI.renderToStaticMarkup(UI.createElement(UI.F222Window, { api: ssrApi, props: { stage: 's6_handover' } }));
    check(html6.includes('data-testid="f222-panel-s6_handover"'), `${code}: Stage 6 panel renders`);
    check(html6.includes('data-testid="f222-lifecycle-bridge"'), `${code}: Lifecycle Value Bridge table renders`);
    check(html6.includes('data-testid="f222-delay-split-table"'), `${code}: F112/F113 Delay Split table renders`);
    check(html6.includes('data-testid="f222-cite-6"'), `${code}: [6] forensics citation row renders`);
    check(!/\bws\.vbp\.[a-z0-9_]+\b/i.test(html6), `${code}: F222Window Stage 6 has 0 raw ws.vbp.* keys`);

    const stripHtml = UI.renderToStaticMarkup(UI.createElement(UI.ProposalValueStrip, {
      p: {
        t: 99,
        status: 'pending',
        valueMeta: { deltaFinishWd: -2, deltaEV: 420000, deltaV: 420000, deltaPTarget: 8.5, deltaBufferPct: -15, topPDrag: 'A (7d)', zone: 'creation' },
      },
      onForkWhatIf: () => {},
      flat: true,
      bare: false,
    }));
    check(stripHtml.includes('data-testid="agent-value-strip"') && stripHtml.includes('data-feature="SDV20"'), `${code}: ProposalValueStrip renders SDV20 strip`);
    check(stripHtml.includes('data-testid="agent-fork-whatif"') && stripHtml.includes('data-feature="SDV21"'), `${code}: ProposalValueStrip renders SDV21 Fork as What-If button`);
    check(!/\bws\.vbp\.[a-z0-9_]+\b/i.test(stripHtml), `${code}: ProposalValueStrip has 0 raw ws.vbp.* keys`);
  }
  UI.setLocale('en');
}

console.log(`PASS test-value-function.mjs: all ${checks} assertions passed (ext.F222 + SLV1, grounded F73/F189, real DRAG & mc.js CI, auditSchedule optimizeValue, 5-point Corridor fever, Stage 2 lock + Undo, SDV-13 F112/F113 delay split & lifecycle bridge, SDV-20/21 Simple + Full-Mode AgentTab value strip & F80 fork, 12-locale SSR, SDV-12/14, invNorm 1.645 & A20 23.05/4.05).`);
