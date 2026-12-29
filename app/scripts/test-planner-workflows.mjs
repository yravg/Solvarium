import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import {
  WORKFLOW_BLUEPRINTS,
  applyBlueprintOverrides,
  evaluateLiveSignals,
  serializeBlueprintYaml,
  edgePathD,
  formatRunCount,
} from '../src/views/simple/plannerWorkflows.ts';
import {
  runBlueprint,
  resumeBlueprintFromGate,
  retryBlueprintStage,
  getReworkOptions,
  formatElapsedMs,
} from '../src/views/simple/workflowRunner.ts';
import {
  emptyWorkflowStore,
  loadLocalWorkflowStore,
  saveLocalWorkflowStore,
  loadWorkflowStore,
  persistWorkflowStore,
  sanitizeWorkflowStore,
  workflowRecordId,
} from '../src/views/simple/workflowStore.ts';

const cal = E.makeCalendar('wd5', '5-Day Standard', [1, 1, 1, 1, 1, 0, 0], 0, 360);
const sampleProject = {
  name: 'FPSO Atlantico Sul',
  startDate: '2025-01-06',
  dataDate: 8,
  defaultCal: 'wd5',
  horizon: 360,
  calendars: { wd5: cal },
  resources: [{ id: 'CR1', name: 'Crane', cap: 1, rate: 4000 }],
  activities: [
    { id: 'A1', name: 'Zone 1 Mobilize', wbs: 'W1', dur: 5, pct: 100, status: 'Complete', cal: 'wd5', preds: [], req: { CR1: 1 }, blFinish: 5 },
    { id: 'A2', name: 'Zone 1 Hull Undock', wbs: 'W1', dur: 10, pct: 40, status: 'Active', cal: 'wd5', preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: { CR1: 1 }, blFinish: 12 },
    { id: 'A3', name: 'Zone 1 Module Lift', wbs: 'W1', dur: 8, pct: 0, status: 'Not Started', cal: 'wd5', preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: { CR1: 1 }, blFinish: 14 },
    { id: 'A4', name: 'Zone 2 Commissioning', wbs: 'W2', dur: 12, pct: 0, status: 'Not Started', cal: 'wd5', preds: [{ id: 'A2', type: 'FS', lag: 0 }, { id: 'A3', type: 'FS', lag: 0 }], req: { CR1: 1 }, blFinish: 22 },
  ],
};

const sampleCpm = E.solveCPM(sampleProject);
assert.equal(sampleCpm.ok, true);

const sampleKpis = {
  total: 4,
  critical: 3,
  overloads: (sampleCpm.overloads || []).length,
  finishISO: '2025-02-18',
  varianceDays: 5,
  ddISO: '2025-01-14',
  dcmaPass: 11,
  dcmaTotal: 14,
  avgPct: 35,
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
assert.match(sigs['scenario-recovery'], /\+5d vs BL/);

const stageMap = Object.fromEntries(weekly.stages.map(s => [s.id, s]));
const fwdPath = edgePathD(weekly.transitions[0], stageMap);
assert.ok(fwdPath.startsWith('M272 74'));
const rwPath = edgePathD(weekly.transitions.find(t => t.rework), stageMap);
assert.ok(rwPath.includes('L36 '));

const baseCtx = {
  project: sampleProject,
  cpm: sampleCpm,
  kpis: sampleKpis,
  health: sampleHealth,
  startISO: sampleProject.startDate,
};

const streamedStatuses = [];
const run = await runBlueprint({
  bp: weekly,
  runNumber: 1,
  ctx: baseCtx,
  hooks: {
    onUpdate: snap => streamedStatuses.push(snap.status),
    tick: async () => {},
  },
});
assert.ok(streamedStatuses.includes('running'), 'runner streams live running state');
assert.equal(run.status, 'waiting_human');
assert.equal(run.currentStage, 'planner-review');
const dcmaStep = run.timeline.find(t => t.stage === 'logic-audit' && t.status === 'done');
assert.ok(dcmaStep, 'logic-audit executed');
assert.equal(dcmaStep.engine, 'dcma-14');
assert.equal(typeof dcmaStep.metrics.pass, 'number');
assert.match(dcmaStep.dur, /(ms|s)$/);
const levelStep = run.timeline.find(t => t.stage === 'crew-leveling' && t.status === 'done');
assert.ok(levelStep && levelStep.engine === 'wasm-leveler', 'crew-leveling ran real wasm-leveler');
const recStep = run.timeline.find(t => t.stage === 'scenario-recovery' && t.status === 'done');
assert.ok(recStep && recStep.engine === 'simple-whatif', 'scenario-recovery ran real simpleWhatIf');

const reworked = await resumeBlueprintFromGate({
  run,
  decision: { action: 'rework', targetStageId: 'scenario-recovery', note: 'Try 6-day shift on Hull' },
  bp: weekly,
  ctx: baseCtx,
  hooks: { tick: async () => {} },
});
assert.equal(reworked.reworkCount, 1);
assert.equal(reworked.currentStage, 'planner-review');
assert.equal(reworked.status, 'waiting_human');
assert.ok(reworked.timeline.some(t => t.status === 'rework' && t.note === 'Try 6-day shift on Hull'));
const reworkExec = [...reworked.timeline].reverse().find(t => t.stage === 'scenario-recovery' && t.status === 'done');
assert.ok(reworkExec && reworkExec.out.includes('Rework pass #1') && reworkExec.out.includes('Try 6-day shift on Hull'));

const approved = await resumeBlueprintFromGate({
  run: reworked,
  decision: { action: 'approve', note: 'Approved for weekly brief' },
  bp: weekly,
  ctx: baseCtx,
  hooks: { tick: async () => {} },
});
assert.equal(approved.status, 'waiting_human');
assert.equal(approved.currentStage, 'publish-gate');
assert.ok(approved.artifacts.some(a => a.kind === 'Brief'));

const finished = await resumeBlueprintFromGate({
  run: approved,
  decision: { action: 'approve', note: 'Issue to client' },
  bp: weekly,
  ctx: baseCtx,
  hooks: { tick: async () => {} },
});
assert.equal(finished.status, 'completed');
assert.equal(finished.currentStage, 'end');

const customGateBp = applyBlueprintOverrides('weekly', {
  weekly: { 'logic-audit': { humanGate: true, prompt: 'Verify all Hull links strictly' } },
});
const customRun = await runBlueprint({
  bp: customGateBp,
  runNumber: 2,
  ctx: baseCtx,
  hooks: { tick: async () => {} },
});
assert.equal(customRun.status, 'waiting_human', 'custom humanGate on logic-audit pauses execution');
assert.equal(customRun.currentStage, 'logic-audit');
const customReworkOpts = getReworkOptions(customGateBp, customRun, 'logic-audit');
assert.ok(customReworkOpts.some(o => o.stageId === 'logic-audit'), 'custom gate can rework itself');
assert.ok(customReworkOpts.some(o => o.stageId === 'contractor-sync'), 'custom gate discovers upstream rework target');

const customReworked = await resumeBlueprintFromGate({
  run: customRun,
  decision: { action: 'rework', targetStageId: 'logic-audit', note: 'Recheck open ends' },
  bp: customGateBp,
  ctx: baseCtx,
  hooks: { tick: async () => {} },
});
assert.equal(customReworked.status, 'waiting_human');
assert.equal(customReworked.currentStage, 'logic-audit');
assert.equal(customReworked.reworkCount, 1);
assert.ok(customReworked.timeline.some(t => t.stage === 'logic-audit' && t.out.includes('Recheck open ends')));

const customApproved = await resumeBlueprintFromGate({
  run: customReworked,
  decision: { action: 'approve', note: 'Logic verified' },
  bp: customGateBp,
  ctx: baseCtx,
  hooks: { tick: async () => {} },
});
assert.equal(customApproved.status, 'waiting_human');
assert.equal(customApproved.currentStage, 'planner-review');

const rejectedRun = await resumeBlueprintFromGate({
  run: customApproved,
  decision: { action: 'reject', note: 'Hold pending crane confirmation' },
  bp: customGateBp,
  ctx: baseCtx,
  hooks: { tick: async () => {} },
});
assert.equal(rejectedRun.status, 'rejected');
assert.ok(rejectedRun.timeline.some(t => t.status === 'rejected' && t.note === 'Hold pending crane confirmation'));

const llmCalls = [];
const llmBp = applyBlueprintOverrides('weekly', {
  weekly: {
    'logic-audit': {
      worker: '@skedy/brief-writer',
      prompt: 'Focus on top critical hull activity',
      humanGate: false,
    },
  },
});
const llmRun = await runBlueprint({
  bp: llmBp,
  runNumber: 3,
  ctx: {
    ...baseCtx,
    callLlm: async input => {
      llmCalls.push(input);
      return `LLM Brief for ${input.stage.worker}: ${input.prompt}`;
    },
  },
  hooks: { tick: async () => {} },
});
const auditCalls = llmCalls.filter(input => input.stage.id === 'logic-audit');
assert.equal(auditCalls.length, 1, 'runtime worker + prompt override invoked LLM stage');
assert.equal(auditCalls[0].prompt, 'Focus on top critical hull activity');
const llmStep = llmRun.timeline.find(t => t.stage === 'logic-audit' && t.status === 'done');
assert.equal(llmStep.engine, 'simple-playbooks+llm');
assert.ok(llmStep.out.includes('Focus on top critical hull activity'));

let failOnce = true;
const retryRun = await runBlueprint({
  bp: weekly,
  runNumber: 4,
  ctx: {
    ...baseCtx,
    stageExecutors: {
      'progress-update': async () => {
        if (failOnce) {
          failOnce = false;
          throw new Error('Transient progress engine timeout');
        }
        return { ok: true, engine: 'simple-progress', out: 'Recovered on attempt 2', metrics: { recovered: true } };
      },
    },
  },
  hooks: { tick: async () => {} },
});
assert.equal(retryRun.status, 'failed');
assert.equal(retryRun.currentStage, 'progress-update');
assert.match(retryRun.error, /Transient progress engine timeout/);

const recoveredRun = await retryBlueprintStage({
  run: retryRun,
  stageId: 'progress-update',
  bp: weekly,
  ctx: {
    ...baseCtx,
    stageExecutors: {
      'progress-update': async () => ({
        ok: true,
        engine: 'simple-progress',
        out: 'Recovered on attempt 2',
        metrics: { recovered: true },
      }),
    },
  },
  hooks: { tick: async () => {} },
});
assert.equal(recoveredRun.status, 'waiting_human');
assert.equal(recoveredRun.currentStage, 'planner-review');
assert.ok(recoveredRun.timeline.some(t => t.stage === 'progress-update' && t.attempt === 2 && t.status === 'done'));

const coordBp = applyBlueprintOverrides('coordination');
const coordRun = await runBlueprint({
  bp: coordBp,
  runNumber: 1,
  ctx: baseCtx,
  hooks: { tick: async () => {} },
});
assert.equal(coordRun.status, 'waiting_human');
assert.equal(coordRun.currentStage, 'coord-gate');
assert.ok(coordRun.timeline.some(t => t.stage === 'map-fronts' && t.engine === 'coordination'));
assert.ok(coordRun.timeline.some(t => t.stage === 'solve-seq' && t.engine === 'coordination'));

const monthlyBp = applyBlueprintOverrides('monthly');
const monthlyRun = await runBlueprint({
  bp: monthlyBp,
  runNumber: 1,
  ctx: baseCtx,
  hooks: { tick: async () => {} },
});
assert.equal(monthlyRun.status, 'waiting_human');
assert.equal(monthlyRun.currentStage, 'publish-gate');
assert.ok(monthlyRun.timeline.some(t => t.stage === 'monthly-risk' && t.engine === 'cadence-monthly'));

const memLocal = (() => {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
})();
const memSession = (() => {
  const m = new Map();
  m.set('solv.warpWorkflows.v1:proj-alpha', JSON.stringify({
    overrides: { weekly: { 'logic-audit': { humanGate: true } } },
    runs: [{ id: 'legacy-1', bpId: 'weekly', title: 'Legacy Run', status: 'running', currentStage: 'logic-audit', timeline: [{ stage: 'logic-audit', status: 'running', dur: 'Running…', out: '…' }], artifacts: [] }],
  }));
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
})();
const migrated = loadLocalWorkflowStore('proj-alpha', memLocal, memSession);
assert.equal(migrated.overrides.weekly['logic-audit'].humanGate, true);
assert.equal(migrated.runs[0].status, 'failed', 'interrupted running run sanitized to failed on reload');
saveLocalWorkflowStore('proj-alpha', { ...emptyWorkflowStore(), overrides: migrated.overrides, runs: [finished] }, memLocal);
const reloadedLocal = loadLocalWorkflowStore('proj-alpha', memLocal, null);
assert.equal(reloadedLocal.runs.length, 1);
assert.equal(reloadedLocal.runs[0].id, finished.id);

const remoteBag = new Map();
const fetchRequests = [];
const mockFetch = async (url, init = {}) => {
  fetchRequests.push({ method: init.method || 'GET', url });
  const cleanUrl = String(url).split('?')[0];
  if ((init.method || 'GET') === 'PUT') {
    const body = JSON.parse(init.body);
    const updatedAt = '2026-12-28T12:00:00Z';
    remoteBag.set(cleanUrl, { data: body.data, updatedAt });
    return { status: 200, json: async () => ({ updatedAt }) };
  }
  const hit = remoteBag.get(cleanUrl);
  if (!hit) return { status: 200, json: async () => ({ missing: true, data: null }) };
  return { status: 200, json: async () => hit };
};
const orgLocalA = (() => {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
})();
const orgLocalB = (() => {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
})();
const savedOrg = await persistWorkflowStore(
  { version: 1, overrides: { weekly: { 'progress-update': { humanGate: true, prompt: 'Org custom prompt' } } }, runs: [finished], updatedAt: '' },
  { scope: 'FPSO/Cut-01', org: 42, local: orgLocalA, fetchImpl: mockFetch },
);
assert.equal(savedOrg.sync, 'synced');
assert.ok(fetchRequests.some(r => r.method === 'PUT' && r.url.includes('/api/orgs/42/records/setting/workflow.' + workflowRecordId('FPSO/Cut-01'))));

const loadedOrg = await loadWorkflowStore({ scope: 'FPSO/Cut-01', org: 42, local: orgLocalB, fetchImpl: mockFetch });
assert.equal(loadedOrg.sync, 'synced');
assert.equal(loadedOrg.state.overrides.weekly['progress-update'].humanGate, true);
assert.equal(loadedOrg.state.overrides.weekly['progress-update'].prompt, 'Org custom prompt');
assert.equal(loadedOrg.state.runs.length, 1);
assert.equal(loadedOrg.state.runs[0].id, finished.id);

assert.equal(sanitizeWorkflowStore(null).runs.length, 0);
assert.equal(formatElapsedMs(42), '42ms');
assert.equal(formatElapsedMs(1450), '1.45s');
assert.equal(formatRunCount(0), '0 runs');
assert.equal(formatRunCount(1), '1 run');
assert.equal(formatRunCount(2), '2 runs');

console.log('PASS warp executable blueprint workflows engine, dynamic gates & persistence (36 checks)');
