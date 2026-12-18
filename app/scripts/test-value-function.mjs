import assert from 'node:assert/strict';
import {
  SOLAR_VBP_GOLDEN,
  hydrateValueSpec,
  evaluateProjectValue,
  diffProjectValue,
  computeActivityValueImpact,
  evaluateValueDistribution,
  optimizeValue,
  computeSdpmLifecycleState,
} from '../src/analysis/value/valueFunction.js';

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

const spec = hydrateValueSpec(solarProject, { valuePerDay: 250000, baselineFinishWd: 10, targetFinishWd: 12 });
const baseEval = evaluateProjectValue(solarProject, { ok: true, makespan: 10, makespanWd: 10, S: { A: 0, B: 0, C: 10 }, F: { A: 10, B: 5, C: 10 }, TF: { A: 0, B: 5, C: 0 }, overloads: [] }, spec);
const altEval = evaluateProjectValue(solarProject, { ok: true, makespan: 8, makespanWd: 8, S: { A: 0, B: 0, C: 8 }, F: { A: 8, B: 5, C: 8 }, TF: { A: 0, B: 3, C: 0 }, overloads: [] }, { ...spec, extraDirectCost: 60000 });
const diff = diffProjectValue(baseEval, altEval);
assert.equal(diff.reconciled, true, '6-bar value waterfall must reconcile exactly to deltaV');
assert.ok(diff.deltaV > 0, '2d COD acceleration with $60k crash spend must create positive net value');
assert.equal(diff.zone, 'creation');

const dist1 = evaluateValueDistribution(solarProject, null, spec, { seed: 42, iterations: 120 });
const dist2 = evaluateValueDistribution(solarProject, null, spec, { seed: 42, iterations: 120 });
assert.deepEqual(dist1, dist2, 'Value probability distribution must be bit-identical for fixed seed');
assert.equal(dist1.bins.length, 12);

const opt = optimizeValue(solarProject, spec, { generations: 6 });
assert.equal(opt.audit.ok, true, 'All optimized What-If branches must pass audit verification');
assert.ok(opt.branches.length >= 3, 'Optimizer must produce baseline, crash, and RL/shift branches');

const life = computeSdpmLifecycleState(solarProject, null, spec, { seed: 42, iterations: 100 });
assert.equal(life.stages.length, 6, 'SDPM lifecycle must expose all 6 stages (Tender -> Handover)');
assert.equal(life.handoverDossier.citations.length, 5, 'Handover dossier must provide 5 cited records');

console.log('PASS test-value-function.mjs: Solar VBP Golden ($1.75M/$250k), exact 6-bar waterfall, deterministic MC, rcpsp-rl opt, and 6-stage SDPM verified.');
