import assert from 'node:assert/strict';
import { makeCalendar, solveCPM } from '../src/engine/engine.js';
import { printContext } from '../src/analysis/printLab/context.js';
import { riskTemplates } from '../src/analysis/printLab/riskReports.js';
import { simulate } from '../src/analysis/risk/mc.js';

const templates = new Map(riskTemplates.map((t) => [t.id, t]));
assert.equal(templates.size, 5);
const build = (id, c) => templates.get('risk-' + id).build(c);
const metrics = (id, c) => Object.fromEntries(build(id, c).metrics);
const activity = (id, dur) => ({ id, name: `Task ${id}`, dur, cal: 'all', req: {}, preds: [] });
const context = (risk, ext = {}) => {
  const project = {
    risk,
    ext,
    activities: [activity('A', 10), activity('B', 5)],
    resources: [],
    dataDate: 0,
    horizon: 365,
    defaultCal: 'all',
    calendars: { all: makeCalendar('all', 'All days', [1, 1, 1, 1, 1, 1, 1], 0, 365) },
  };
  return printContext({ project, cpm: solveCPM(project), startISO: '2026-01-01' });
};
const inputs = { B: { o: 2, ml: 5, p: 30, dist: 'pert' } };
const event = {
  id: 'R',
  title: 'Late supply',
  acts: ['A'],
  prob: 60,
  o: 8,
  ml: 8,
  p: 8,
  postProb: 0,
  status: 'accepted',
  owner: 'Buyer',
  mitigation: 'Order early',
  due: '2025-12-25',
};
const register = [event, { ...event, id: 'P', status: 'proposed' }, { ...event, id: 'X', acts: ['unknown'] }];
const c = context({ inputs, register });
const original = JSON.stringify(c.project);
for (const t of riskTemplates) {
  assert.ok(t.id.startsWith('risk-') && t.title && t.description);
  const report = t.build(c);
  assert.deepEqual(report, t.build(context({ inputs, register })));
  assert.ok(report.note && report.sections.length);
  for (const s of report.sections) {
    for (const row of s.rows) {
      assert.equal(row.length, s.headers.length);
      assert.ok(row.every((v) => typeof v === 'string' || Number.isFinite(v)));
    }
  }
  const empty = t.build(context());
  assert.ok(empty.sections.length && !empty.chart);
  assert.ok(!JSON.stringify(empty).match(/NaN|undefined|Infinity|P80/));
}
assert.equal(JSON.stringify(c.project), original);
const ref = simulate(
  c.project,
  { inputs, events: [{ ...event, prob: 0.6 }], tracked: ['A', 'B'] },
  { seed: 7123, iterations: 500 },
);
assert.ok(ref.ok);
const latest = ref.finish[0].map((v, i) => Math.max(v, ref.finish[1][i])).sort((a, b) => a - b);
const dates = metrics('confidence', c);
assert.equal(dates['CPM finish'], '2026-01-10');
for (const k of [50, 80, 90]) assert.equal(dates[`P${k}`], `2026-01-${latest[k * 5 - 1]}`);
const bins = build('distribution', c).sections[0].rows;
assert.equal(
  bins.reduce((s, b) => s + b[2], 0),
  500,
);
assert.equal(bins.at(-1).at(-1), '100%');
const drivers = build('drivers', c).sections;
assert.equal(drivers[0].rows[0][0], 'B');
assert.equal(drivers[1].rows[0][1], ref.events[0].fired);
assert.equal(metrics('register', c).Eligible, 1);
assert.equal(metrics('register', c).Overdue, 3);
assert.equal(build('register', c).sections[0].rows[0][4], 12);
const post = build('mitigation', c).sections[0].rows;
assert.ok(post[1][3] > 0);
assert.equal(post[1][2], metrics('confidence', context({ inputs })).P80);
assert.ok(post[1][2] > '2026-01-10');
assert.deepEqual(dates, metrics('confidence', context({}, { F31: { inputs, events: [{ ...event, prob: 0.6 }] } })));
assert.deepEqual(dates, metrics('confidence', { ...context(), risk: { inputs, register } }));
assert.equal(metrics('confidence', context({ threePoint: { B: { ...inputs.B, dist: 'PERT' } } })).P80, post[1][2]);
assert.match(build('mitigation', context({ inputs })).note, /No post/);
assert.match(build('mitigation', context({ register: [{ ...event, postProb: 110 }] })).note, /invalid post/);
assert.match(
  build('confidence', context({ inputs: { A: { o: null, ml: 3, p: 4 } }, register: register.slice(1) })).note,
  /No usable/,
);
assert.match(build('confidence', context({ threePoint: inputs })).note, /illustrative/);
const huge = context({ inputs });
huge.project.activities.push(...Array.from({ length: 999 }, (_, i) => activity(`X${i}`, 1)));
assert.match(build('confidence', huge).note, /limit exceeded/);
console.log(
  'PASS: five risk templates, seeded Monte Carlo parity, live finish switching, register and residual risk, missing inputs and limits',
);
