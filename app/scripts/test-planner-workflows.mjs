import assert from 'node:assert/strict';
import {
  WORKFLOW_BLUEPRINTS,
  applyBlueprintOverrides,
  evaluateLiveSignals,
  serializeBlueprintYaml,
  edgePathD,
  formatRunCount,
  createRunRecord,
  applyGateDecision,
} from '../src/views/simple/plannerWorkflows.js';

const sampleProject = {
  name: 'FPSO Atlantico Sul',
  activities: [
    { id: 'A1', name: 'Mobilize', dur: 5, pct: 100 },
    { id: 'A2', name: 'Hull Undock', dur: 10, pct: 40 },
    { id: 'A3', name: 'Commissioning', dur: 12, pct: 0 },
  ],
  resources: [{ id: 'CR1', name: 'Crane' }],
};

const sampleKpis = {
  total: 3,
  critical: 2,
  overloads: 2,
  finishISO: '2025-01-18',
  varianceDays: 4,
  ddISO: '2024-08-06',
  dcmaPass: 11,
  dcmaTotal: 14,
  avgPct: 47,
  spi: 0.94,
};

const sampleHealth = [
  { id: 'h1', status: 'fail', title: 'Missing links', text: '2 open ends', ids: ['A2', 'A3'] },
  { id: 'h2', status: 'warn', title: 'High float', text: '1 task', ids: ['A3'] },
];

assert.equal(WORKFLOW_BLUEPRINTS.length, 3);

const weekly = applyBlueprintOverrides('weekly');
assert.equal(weekly.stages.length, 11);
assert.equal(weekly.transitions.length, 14);
assert.equal(weekly.groups.length, 1);
assert.equal(weekly.transitions.filter(t => t.rework).length, 3);

const overridden = applyBlueprintOverrides('weekly', {
  weekly: { 'logic-audit': { worker: '@skedy/brief-writer', humanGate: true, prompt: 'Custom audit rule' } },
});
const editedStage = overridden.stages.find(s => s.id === 'logic-audit');
assert.equal(editedStage.worker, '@skedy/brief-writer');
assert.equal(editedStage.humanGate, true);
assert.equal(editedStage.prompt, 'Custom audit rule');

const yaml = serializeBlueprintYaml(overridden);
assert.match(yaml, /blueprint: weekly/);
assert.match(yaml, /worker: "@skedy\/brief-writer"/);
assert.match(yaml, /# rework loop/);

const hidden = applyBlueprintOverrides('weekly', {}, { hideAi: true, hideRep: true, hideRes: true });
assert.equal(hidden.stages.some(s => s.openTarget === 'res' || s.chatPlaybook), false);
assert.equal(hidden.transitions.some(t => !hidden.stages.some(s => s.id === t.from) || !hidden.stages.some(s => s.id === t.to)), false);

const sigs = evaluateLiveSignals({ project: sampleProject, kpis: sampleKpis, health: sampleHealth });
assert.match(sigs['logic-audit'], /2 checks flagged · DCMA 11\/14/);
assert.match(sigs['crew-leveling'], /2 crew overloads/);
assert.match(sigs['scenario-recovery'], /\+4d vs BL/);

const stageMap = Object.fromEntries(weekly.stages.map(s => [s.id, s]));
const fwdPath = edgePathD(weekly.transitions[0], stageMap);
assert.ok(fwdPath.startsWith('M272 74'));
const rwPath = edgePathD(weekly.transitions.find(t => t.rework), stageMap);
assert.ok(rwPath.includes('L36 '));

const run = createRunRecord({
  bp: weekly,
  runNumber: 1,
  project: sampleProject,
  kpis: sampleKpis,
  health: sampleHealth,
  blOut: { summary: 'Forecast +4d vs BL', sources: ['A2'] },
});
assert.equal(run.status, 'waiting_human');
assert.equal(run.currentStage, 'planner-review');
assert.ok(run.timeline.some(t => t.stage === 'scenario-recovery'));

const reworked = applyGateDecision(run, 'rework_recovery', { bp: weekly, kpis: sampleKpis, blOut: { summary: 'Re-checked recovery' } });
assert.equal(reworked.reworkCount, 1);
assert.equal(reworked.currentStage, 'planner-review');
assert.ok(reworked.timeline.some(t => t.status === 'rework'));

const approved = applyGateDecision(reworked, 'approve_review', { bp: weekly, kpis: sampleKpis, briefOut: { summary: 'Weekly Brief 2025-01-18' } });
assert.equal(approved.currentStage, 'publish-gate');
assert.ok(approved.artifacts.some(a => a.kind === 'Brief'));

const finished = applyGateDecision(approved, 'approve_publish', { bp: weekly, kpis: sampleKpis });
assert.equal(finished.status, 'completed');
assert.equal(finished.currentStage, 'end');

assert.equal(formatRunCount(0), '0 runs');
assert.equal(formatRunCount(1), '1 run');
assert.equal(formatRunCount(2), '2 runs');

console.log('PASS warp blueprint workflows model (14 checks)');
