import assert from 'node:assert/strict';
import { explainLevelling } from '../src/analysis/explain/levellingExplain.js';
import { explainLevelling as reExported } from '../src/analysis/explain/scheduleExplain.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

const fmtDate = (d) => `2026-03-${String(1 + d).padStart(2, '0')}`;

test('re-exported from scheduleExplain.js', () => {
  assert.strictEqual(reExported, explainLevelling);
});

test('returns clean prompt when no levelling has run', () => {
  const res = explainLevelling({ project: { activities: [] }, baseline: null, leveled: null });
  assert.equal(res.hasLevelling, false);
  assert.equal(res.movedCount, 0);
  assert.match(res.headline, /Ctrl\+F9|Level/i);
});

test('handles zero moved activities when resources are within limits', () => {
  const project = {
    resources: [{ id: 'R1', name: 'Welding Crew', cap: 4 }],
    activities: [
      { id: 'A1', name: 'Fab', dur: 3, req: { R1: 2 }, preds: [] },
      { id: 'A2', name: 'Coat', dur: 2, req: { R1: 2 }, preds: [] },
    ],
  };
  const baseline = { S: { A1: 0, A2: 0 }, F: { A1: 3, A2: 2 }, makespan: 3, makespanWd: 3 };
  const leveled = { S: { A1: 0, A2: 0 }, F: { A1: 3, A2: 2 }, makespan: 3, makespanWd: 3 };
  const res = explainLevelling({ project, baseline, leveled, fmtDate });
  assert.equal(res.hasLevelling, true);
  assert.equal(res.movedCount, 0);
  assert.equal(res.finishDelay, 0);
  assert.equal(res.topMoved.length, 0);
  assert.match(res.headline, /moved 0 activities/i);
  assert.match(res.suggestedFix, /No resource bottlenecks/i);
});

test('explains resource over-allocation with exact resource, dates, limit, demand, and suggested fix', () => {
  const project = {
    resources: [{ id: 'CRANE', name: 'Crane Crew', cap: 2 }],
    activities: [
      { id: 'A1', name: 'Lift Module 1', dur: 4, req: { CRANE: 2 }, preds: [] },
      { id: 'A2', name: 'Lift Module 2', dur: 3, req: { CRANE: 2 }, preds: [] },
      { id: 'A3', name: 'Hook-up', dur: 2, req: {}, preds: [{ id: 'A2', type: 'FS', lag: 0 }] },
    ],
  };
  const baseline = {
    S: { A1: 0, A2: 0, A3: 3 },
    F: { A1: 4, A2: 3, A3: 5 },
    makespan: 5,
    makespanWd: 5,
  };
  const leveled = {
    S: { A1: 0, A2: 4, A3: 7 },
    F: { A1: 4, A2: 7, A3: 9 },
    makespan: 9,
    makespanWd: 9,
  };
  const res = explainLevelling({ project, baseline, leveled, fmtDate });
  assert.equal(res.movedCount, 2);
  assert.equal(res.finishDelay, 4);
  assert.equal(res.topMoved.length, 2);
  assert.match(res.headline, /moved 2 activities/i);
  assert.match(res.headline, /4 days/);

  const a2 = res.topMoved.find(x => x.id === 'A2');
  assert.ok(a2);
  assert.equal(a2.movedDays, 4);
  assert.equal(a2.resourceName, 'Crane Crew');
  assert.equal(a2.limit, 2);
  assert.equal(a2.peakDemand, 4);
  assert.equal(
    a2.summary,
    'moved 4 days because resource Crane Crew was over-allocated on 2026-03-01 to 2026-03-04 (limit 2, demand 4)'
  );

  const a3 = res.topMoved.find(x => x.id === 'A3');
  assert.ok(a3);
  assert.equal(a3.reasonType, 'predecessor');
  assert.match(a3.summary, /moved 4 days because predecessor A2/);

  assert.equal(res.bottlenecks.length, 1);
  assert.equal(res.bottlenecks[0].name, 'Crane Crew');
  assert.match(res.suggestedFix, /Increase Crane Crew capacity by \+2.*F17/);
});

test('caps topMoved to 10 items and is deterministic', () => {
  const activities = [];
  const baseS = {};
  const baseF = {};
  const levS = {};
  const levF = {};
  activities.push({ id: 'A0', name: 'Anchor', dur: 15, req: { R1: 1 }, preds: [] });
  baseS.A0 = 0; baseF.A0 = 15; levS.A0 = 0; levF.A0 = 15;
  for (let i = 1; i <= 14; i++) {
    const id = `A${i}`;
    activities.push({ id, name: `Task ${i}`, dur: 2, req: { R1: 1 }, preds: [] });
    baseS[id] = 0; baseF[id] = 2;
    levS[id] = i; levF[id] = i + 2;
  }
  const project = { resources: [{ id: 'R1', name: 'Crew A', cap: 1 }], activities };
  const baseline = { S: baseS, F: baseF, makespan: 15, makespanWd: 15 };
  const leveled = { S: levS, F: levF, makespan: 16, makespanWd: 16 };

  const r1 = explainLevelling({ project, baseline, leveled, fmtDate });
  const r2 = explainLevelling({ project, baseline, leveled, fmtDate });
  assert.equal(r1.movedCount, 14);
  assert.equal(r1.topMoved.length, 10);
  assert.equal(r1.topMoved[0].id, 'A14');
  assert.equal(r1.topMoved[9].id, 'A5');
  assert.deepEqual(r1, r2);
});

console.log(`All ${passed} levelling explain tests passed.`);
