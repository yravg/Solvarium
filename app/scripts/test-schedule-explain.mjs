import assert from 'node:assert/strict';
import {
  explainActivity,
  explainConstraint,
  explainOutOfSequence,
  explainScheduleLogItem,
} from '../src/analysis/explain/scheduleExplain.js';
import { ABORT_RULES, WARNING_RULES } from '../src/workspace/logic/calcReport.js';
import { makeCalendar } from '../src/engine/engine.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ok  ${name}`);
}

const cal = makeCalendar('std', 'Standard 5d', [0, 1, 1, 1, 1, 1, 0], 1, 200);
const baseProject = {
  defaultCal: 'std',
  calendars: { std: cal },
  dataDate: 10,
  activities: [
    { id: 'A1', name: 'Site Mobilisation', dur: 5, status: 'Active', actStart: 0, preds: [] },
    { id: 'A2', name: 'Excavation', dur: 6, status: 'Active', actStart: 2, preds: [{ id: 'A1', type: 'FS', lag: 0 }] },
    { id: 'A3', name: 'Foundation Pour', dur: 4, status: 'NotStart', preds: [{ id: 'A2', type: 'FS', lag: 2 }], cstr: { type: 'SNET', day: 20 } },
    { id: 'A4', name: 'Steel Delivery', dur: 3, status: 'NotStart', preds: [], cstr: { type: 'FNLT', day: 15 } },
    { id: 'A5', name: 'Painting', dur: 5, status: 'NotStart', preds: [{ id: 'A3', type: 'SS', lag: 1 }], cstr: { type: 'ALAP' } },
  ],
};

test('explains critical path activity with driving predecessor', () => {
  const ex = explainActivity({
    project: baseProject,
    cpm: { TF: { A3: 0 } },
    activityId: 'A3',
    whyModel: {
      reason: 'link',
      links: [{ id: 'A2', name: 'Excavation', type: 'FS', lag: 2, drives: true }],
      constraints: [{ type: 'SNET', day: 20, binding: false }],
    },
    totalFloat: 0,
    freeFloat: 0,
    critical: true,
    fmtDate: (d) => `Day ${d}`,
  });
  assert.ok(ex.criticality.includes('critical path'), ex.criticality);
  assert.ok(ex.floatText.includes('Total Float is 0d'), ex.floatText);
  assert.ok(ex.freeFloatText.includes('Free Float is 0d'), ex.freeFloatText);
  assert.ok(ex.driverText.includes('A2') && ex.driverText.includes('Finish-to-Start') && ex.driverText.includes('+2d lag'), ex.driverText);
  assert.equal(ex.constraints.length, 1);
  assert.ok(ex.constraints[0].summary.includes('Day 20'), ex.constraints[0].summary);
  assert.ok(ex.hoverSummary.includes('Critical path') && ex.hoverSummary.includes('Driven by A2'), ex.hoverSummary);
});

test('explains positive float and non-critical activity', () => {
  const ex = explainActivity({
    project: baseProject,
    cpm: { TF: { A5: 7 } },
    activityId: 'A5',
    totalFloat: '7d',
    freeFloat: '3d',
    critical: false,
  });
  assert.ok(ex.criticality.includes('Not critical') && ex.criticality.includes('7 working days'), ex.criticality);
  assert.ok(ex.freeFloatText.includes('3 working days'), ex.freeFloatText);
  assert.equal(ex.constraints[0].type, 'ALAP');
  assert.ok(ex.constraints[0].summary.includes('As late as possible'.toLowerCase()) || ex.constraints[0].summary.includes('as late as possible'));
});

test('explains negative float behind deadline', () => {
  const ex = explainActivity({
    project: baseProject,
    cpm: { TF: { A4: -4 } },
    activityId: 'A4',
    totalFloat: -4,
    freeFloat: 0,
    critical: true,
    fmtDate: (d) => `2026-07-${String(d).padStart(2, '0')}`,
  });
  assert.ok(ex.criticality.includes('Behind target by 4 working days'), ex.criticality);
  assert.ok(ex.floatText.includes('-4d'), ex.floatText);
  assert.ok(ex.constraints[0].summary.includes('2026-07-15') && ex.constraints[0].summary.includes('negative float'));
});

test('explains binding SNET, MSO, MFO, SNLT constraints', () => {
  const c1 = explainConstraint({
    activity: { cstr: { type: 'SNET', day: 12 }, cstr2: { type: 'MSO', day: 14 } },
    whyConstraints: [{ type: 'SNET', day: 12, binding: true }],
    fmtDate: (d) => `D${d}`,
  });
  assert.equal(c1.length, 2);
  assert.ok(c1[0].binding && c1[0].summary.includes('pushing it later'), c1[0].summary);
  assert.ok(c1[1].summary.includes('Hard-locks the start date to D14'), c1[1].summary);
});

test('detects and explains out-of-sequence progress with suggested fix', () => {
  const oos = explainOutOfSequence({ project: baseProject, activityId: 'A2', fmtDate: (d) => `D${d}` });
  assert.equal(oos.length, 1);
  assert.equal(oos[0].from, 'A1');
  assert.equal(oos[0].to, 'A2');
  assert.ok(oos[0].summary.includes('A2') && oos[0].summary.includes('A1'), oos[0].summary);
  assert.ok(oos[0].fix.includes('Retained Logic vs Progress Override'), oos[0].fix);

  const ex = explainActivity({ project: baseProject, cpm: { TF: { A2: 0 } }, activityId: 'A2', totalFloat: 0, critical: true });
  assert.equal(ex.oosWarnings.length, 1);
  assert.ok(ex.hoverSummary.includes('Out-of-sequence (1)'), ex.hoverSummary);
});

test('rewrites every F9 abort and warning rule in plain words with a suggested fix', () => {
  const allRules = [...ABORT_RULES, ...WARNING_RULES, 'outOfSequence'];
  for (const r of allRules) {
    const out = explainScheduleLogItem(r, {
      id: 'A1', name: 'Test', dur: -2, unit: 'd', what: 'vol', value: -5, why: 'volume',
      calendars: 'C1 AND C2', skill: 'SK1', path: 'A1 → A2 → A1', res: 'R1', days: 4,
      peak: 6, cap: 4, need: 5, msg: 'FNLT missed', n: 3, worst: -5, activity: 'A1',
      resource: 'R1', limit: 'Concrete', used: 120, from: '2026-07-01', to: '2026-07-10',
      workload: 140, vol: 500, hours: 40, text: 'Calendar shift differs from source file',
    });
    assert.ok(out.title && out.title.length > 5, `missing title for ${r}`);
    assert.ok(out.plain && out.plain.length > 15, `missing plain text for ${r}`);
    assert.ok(out.fix && out.fix.length > 15, `missing suggested fix for ${r}`);
  }
});

console.log(`\nPASS: ${passed} schedule-explain tests`);
