import assert from 'node:assert/strict';
import { generalTemplates } from '../src/analysis/printLab/general.js';
import { buildEpciTiDemo } from '../src/data/demoEpciTi.js';
import { solveCPM } from '../src/engine/engine.js';
import { actStartDay, actFinishDay } from '../src/util/finishDay.js';
import { isoOf } from '../src/workspace/logic/projectProps.js';

const project = buildEpciTiDemo();
const cpm = solveCPM(project);
assert.ok(cpm.ok);
const startISO = '2026-01-05';
const date = (n) => isoOf(n, startISO);
const rows = project.activities.map((activity) => {
  const { id, name, milestone } = activity;
  const start = date(actStartDay(activity, cpm.S[id]));
  return {
    activity,
    id,
    name,
    milestone,
    start,
    finish: milestone ? start : date(actFinishDay(activity, cpm.F[id])),
    critical: cpm.critical.has(id),
    tf: cpm.TF[id],
    ff: null,
  };
});
const demo = {
  project,
  cpm,
  startISO,
  name: project.name,
  version: 'Demo',
  dataDate: date(project.dataDate),
  rows,
  cards: [],
};
const empty = { ...demo, project: { activities: [] }, rows: [] };
const sample = [
  { id: 'A', cost: 0, pct: 0, responsible: 'Yard', req: { CR: 2 } },
  { id: 'B', cost: null, phys: 50 },
  { id: 'C', budgetCost: 56, cost: 30 },
  { id: 'D', status: 'Complete' },
  { id: 'E', actFinish: 0 },
  { id: 'F', pctComplete: 10 },
];
const bounds = [
  [-1, 0],
  [20, 21],
  [21, 22],
  [1, 4],
  [2, 5],
  [-2, -1],
];
const custom = {
  ...empty,
  project: { activities: sample },
  dataDate: date(26),
  rows: sample.map((activity, i) => ({
    activity,
    id: activity.id,
    name: activity.id,
    start: date(26 + bounds[i][0]),
    finish: date(26 + bounds[i][1]),
  })),
  cards: [
    { title: 'Plan', end: '2026-10-10', probability: 0 },
    { title: 'Option', end: '2026-09-10', probability: 0.805 },
  ],
};
const ids = new Set(generalTemplates.map((t) => t.id));
assert.ok(ids.size >= 12 && ids.size <= 15);
assert.equal(ids.size, generalTemplates.length);
const cell = (v) => typeof v === 'string' || Number.isFinite(v);
for (const ctx of [demo, empty, custom]) {
  const before = JSON.stringify(ctx);
  for (const t of generalTemplates) {
    assert.match(t.id, /^general-[a-z-]+$/);
    assert.ok(t.title && t.description);
    const r = t.build(ctx);
    assert.deepEqual(r, t.build(ctx));
    assert.ok(r.note && r.metrics.length > 0 && r.metrics.length <= 4 && r.sections.length, t.id);
    assert.ok(
      r.metrics.every(([k, v]) => k && cell(v)),
      t.id,
    );
    if (r.chart)
      assert.ok(r.chart.title && r.chart.bars.every(([k, v]) => typeof k === 'string' && Number.isFinite(v)), t.id);
    for (const s of r.sections) {
      assert.ok(s.title && s.headers.length && s.headers.every((k) => typeof k === 'string'), t.id);
      assert.ok(
        s.rows.every((row) => row.length === s.headers.length && row.every(cell)),
        t.id,
      );
      if (!s.rows.length) assert.ok(s.empty, t.id);
    }
  }
  assert.equal(JSON.stringify(ctx), before);
}
const report = (id, ctx = demo) => generalTemplates.find((t) => t.id === `general-${id}`).build(ctx);
const metrics = (id, ctx) => Object.fromEntries(report(id, ctx).metrics);
const allRows = (id, ctx) => report(id, ctx).sections.flatMap((s) => s.rows);
assert.equal(metrics('executive').Activities, 42);
assert.equal(metrics('milestones').Achieved, 1);
assert.equal(allRows('milestones').length, 4);
assert.equal(allRows('wbs').length, 42);
assert.equal(allRows('progress').length, 42);
assert.equal(metrics('resources').Assignments, 39);
assert.equal(metrics('calendars').Defined, 2);
assert.equal(metrics('costs')['Recorded total'], '13,566,800');
assert.equal(metrics('monthly')['Dated finishes'], 42);
assert.equal(metrics('handoffs').Handoffs, 9);
assert.equal(metrics('duration').Longest, 22);
assert.deepEqual(
  allRows('lookahead', custom).map((row) => row[0]),
  ['A', 'B'],
);
assert.equal(metrics('team', custom).Assigned, 1);
assert.equal(metrics('progress', custom).Unreported, 1);
assert.equal(metrics('costs', custom).Priced, 2);
assert.equal(metrics('costs', custom)['Recorded total'], '56');
assert.equal(metrics('costs', empty)['Recorded total'], 'Not set');
assert.deepEqual(report('scenarios', custom).chart.bars, [
  ['Option', 80.5],
  ['Plan', 0],
]);
console.log(`PASS: ${ids.size} general reports, North Star Offshore demo, empty and boundary cases`);
