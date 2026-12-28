import assert from 'node:assert/strict';
import {
  WORKFLOW_BLUEPRINTS,
  evaluateWorkflow,
  buildLocalStepCheck,
  edgePath,
  formatRunCount,
} from '../src/views/simple/plannerWorkflows.js';

const sampleProject = {
  name: 'Riverside Depot',
  activities: [
    { id: 'A1', name: 'Mobilize', dur: 5, pct: 100 },
    { id: 'A2', name: 'Piling', dur: 10, pct: 40 },
    { id: 'A3', name: 'Superstructure', dur: 12, pct: 0 },
  ],
  resources: [{ id: 'CR1', name: 'Crane' }],
};

const sampleKpis = {
  total: 3,
  critical: 2,
  overloads: 2,
  finishISO: '2026-08-14',
  varianceDays: 4,
  ddISO: '2026-06-29',
  dcmaPass: 11,
  dcmaTotal: 14,
  avgPct: 47,
  spi: 0.94,
};

const sampleHealth = [
  { id: 'h1', status: 'fail', title: 'Missing links', text: '2 open ends', ids: ['A2', 'A3'] },
  { id: 'h2', status: 'warn', title: 'High float', text: '1 task', ids: ['A3'] },
  { id: 'h3', status: 'pass', title: 'Negative lag', text: '0 tasks', ids: [] },
];

assert.equal(WORKFLOW_BLUEPRINTS.length, 5);

const weekly = evaluateWorkflow({
  blueprintId: 'weekly',
  project: sampleProject,
  kpis: sampleKpis,
  health: sampleHealth,
});
assert.equal(weekly.steps.length, 9);
assert.ok(weekly.edges.length >= 8);
assert.equal(weekly.steps.find(s => s.id === 'checks').status, 'attention');
assert.match(weekly.steps.find(s => s.id === 'checks').metric, /2 checks need review/);
assert.equal(weekly.steps.find(s => s.id === 'res').status, 'attention');
assert.match(weekly.steps.find(s => s.id === 'res').metric, /2 crew overloads/);
assert.equal(weekly.steps.find(s => s.id === 'pb-bl').status, 'attention');
assert.match(weekly.steps.find(s => s.id === 'pb-bl').metric, /\+4d vs baseline/);
assert.ok(weekly.counts.attention >= 3);

const hidden = evaluateWorkflow({
  blueprintId: 'weekly',
  project: sampleProject,
  kpis: sampleKpis,
  health: sampleHealth,
  hideAi: true,
  hideRep: true,
  hideRes: true,
});
assert.equal(hidden.steps.some(s => s.id === 'reports' || s.id === 'res' || s.id.startsWith('pb-')), false);
assert.equal(hidden.edges.some(([a, b]) => !hidden.steps.some(s => s.id === a) || !hidden.steps.some(s => s.id === b)), false);

const checkOut = buildLocalStepCheck('checks', { project: sampleProject, kpis: sampleKpis, health: sampleHealth });
assert.equal(checkOut.ok, true);
assert.match(checkOut.summary, /2 schedule check/);
assert.deepEqual(checkOut.sources, ['A2', 'A3', 'A3']);

const resOut = buildLocalStepCheck('res', { project: sampleProject, kpis: sampleKpis, health: sampleHealth });
assert.equal(resOut.ok, true);
assert.match(resOut.summary, /2 crew overload/);

const afterRun = evaluateWorkflow({
  blueprintId: 'weekly',
  project: sampleProject,
  kpis: { ...sampleKpis, overloads: 0, varianceDays: 0 },
  health: [],
  runs: { 'pb-brief': { count: 1, ok: true, at: '10:00', summary: 'Weekly brief ready' } },
});
assert.equal(afterRun.steps.find(s => s.id === 'checks').status, 'done');
assert.equal(afterRun.steps.find(s => s.id === 'res').status, 'done');
assert.equal(afterRun.steps.find(s => s.id === 'pb-brief').status, 'done');
assert.equal(afterRun.steps.find(s => s.id === 'pb-brief').runCount, 1);

assert.equal(formatRunCount(0), '0 runs');
assert.equal(formatRunCount(1), '1 run');
assert.equal(formatRunCount(3), '3 runs');

const pRight = edgePath({ x: 24, y: 24 }, { x: 392, y: 24 });
assert.ok(pRight.startsWith('M328 118'));
const pDown = edgePath({ x: 24, y: 24 }, { x: 24, y: 266 });
assert.ok(pDown.startsWith('M176 212'));

console.log('PASS planner workflows model (9 checks)');
