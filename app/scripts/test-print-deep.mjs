import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deepTemplates } from '../src/analysis/printLab/deep.js';
import { makeCalendar, solveCPM } from '../src/engine/engine.js';
import { xerToProject } from '../src/io/xer.js';
import { actFinishDay } from '../src/util/finishDay.js';

const ctx = (project, startISO = '2026-01-05') => {
  const cpm = solveCPM(project);
  const iso = d => Number.isFinite(d) ? new Date(Date.parse(startISO) + d * 86400000).toISOString().slice(0, 10) : '';
  const rows = project.activities.map(activity => {
    const { id, name, dur } = activity;
    return { id, name, activity, start: iso(cpm.ES?.[id]), finish: iso(actFinishDay(activity, cpm.EF?.[id])), tf: cpm.TF?.[id] ?? null, ff: cpm.FF?.[id] ?? null, critical: !!cpm.critical?.has(id), milestone: dur === 0 };
  });
  return { project, cpm, rows, cards: [], startISO, dataDate: iso(project.dataDate) };
};
const byId = new Map(deepTemplates.map(t => [t.id, t]));
assert.equal(byId.size, 14);
const build = (key, c) => byId.get(`deep-${key}`).build(c);
const metric = (key, c, k) => Object.fromEntries(build(key, c).metrics)[k];
const valid = x => typeof x === 'string' || Number.isFinite(x);
function verify(c) {
  for (const t of deepTemplates) {
    assert(t.id.startsWith('deep-') && t.title && t.description);
    const result = t.build(c);
    assert.deepEqual(result, t.build(c), t.id);
    assert(result.note && result.metrics.length <= 4 && result.sections.length > 0, t.id);
    for (const pair of result.metrics) assert(pair.length === 2 && pair.every(valid), t.id);
    for (const s of result.sections) {
      assert(s.title && s.headers.length && s.headers.every(x => typeof x === 'string'), t.id);
      for (const row of s.rows) assert(row.length === s.headers.length && row.every(valid), t.id);
    }
  }
}
const file = new URL('../public/uploads/demo-files/solvarium-p6/solvarium-fpso-epcic.xer', import.meta.url);
const { project, meta } = xerToProject(readFileSync(file, 'utf8'));
const imported = ctx(project, meta.day0);
assert(imported.cpm.ok);
assert.equal(imported.rows.length, 104);
const before = JSON.stringify(imported);
verify(imported);
assert.equal(JSON.stringify(imported), before);
assert.equal(metric('driving', imported, 'Driving'), 37);
assert.equal(build('health', imported).sections[0].rows.length, 14);
assert.equal(metric('overload', imported, 'Windows'), imported.cpm.overloads.length);
assert.equal(metric('calendars', imported, 'Cross-calendar ties'), 14);
assert.equal(metric('merges', imported, 'Merges'), 43);
assert.equal(metric('lags', imported, 'Over 5 wd'), 37);
assert.equal(metric('sensitivity', imported, 'Finish moved later'), 10);

const act = (id, dur, from, extra = {}) => ({ id, name: id, dur, cal: 'all', req: {}, preds: from ? [{ id: from, type: 'FS', lag: 0 }] : [], ...extra });
const make = (activities, extra = {}) => ctx({ activities, dataDate: 0, horizon: 4000, resources: [], defaultCal: 'all', calendars: { all: makeCalendar('all', 'All days', [1, 1, 1, 1, 1, 1, 1], 0, 4000) }, ...extra });
const network = make([act('A', 8, null, { req: { R: 3 }, blFinish: 6 }), act('B', 4, null, { req: { R: 2 } }), act('C', 2, 'A', { preds: [{ id: 'A' }, { id: 'B' }] })], { resources: [{ id: 'R', name: 'Crew', cap: 4 }], risk: { inputs: { B: { o: 2, ml: 4, p: 10 } } } });
verify(network);
assert.equal(metric('float', network, 'Positive to 10'), 1);
assert.deepEqual(build('overload', network).sections[1].rows, [['R', '2026-01-05', '2026-01-08', 5, 1, 4]]);
assert.equal(build('baseline', network).sections[0].rows[0][5], 2);
network.rows[0].baseFinish = '2026-01-04';
assert.equal(build('baseline', network).sections[0].rows[0][5], 8);
assert.equal(build('sensitivity', network).sections[0].rows.find(r => r[0] === 'B')[5], 1);
assert.equal(build('risk', network).sections[0].rows[0][6], 2);
const constrained = make([act('A', 2), act('B', 3, 'A', { cstr: { type: 'FNLT', day: 4 } })]);
assert.equal(build('constraints', constrained).sections[0].rows[0][5], 1);
const actual = make([act('A', 5), act('B', 3, 'A', { status: 'Active', actStart: 1, remain: 2 }), act('C', 1, null, { status: 'Complete', actStart: 1, actFinish: 6 })], { dataDate: 3 });
assert.equal(metric('progress', actual, 'Affected'), 1);
assert.equal(metric('sequence', actual, 'Links'), 1);
const loop = make([act('A', 1, 'B'), act('B', 1, 'A')]);
assert.equal(metric('logic', loop, 'Cyclic groups'), 1);
verify(loop);
verify({ project: { activities: [] }, rows: [], cards: [], cpm: null });
const large = make(Array.from({ length: 1000 }, (_, i) => act(`T${i}`, 2, i ? `T${i - 1}` : null)));
assert(large.cpm.ok);
const start = performance.now();
const results = deepTemplates.map(t => t.build(large));
assert.equal(results[0].sections[0].rows.length, 1000);
console.log(`PASS: 14 analyses, 104-activity FPSO XER, controlled networks, 1000-row suite ${Math.round(performance.now() - start)} ms (${process.version})`);
