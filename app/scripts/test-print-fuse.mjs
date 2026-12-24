import assert from 'node:assert/strict';
import { fuseTemplates } from '../src/analysis/printLab/fuseReports.js';
import { printContext } from '../src/analysis/printLab/context.js';
import { buildEpciTiDemo } from '../src/data/demoEpciTi.js';
import { solveCPM } from '../src/engine/engine.js';

assert.equal(fuseTemplates.length, 5);
assert.equal(new Set(fuseTemplates.map(t => t.id)).size, 5);
function run(ctx) {
  const reports = {};
  for (const { id, title, description, build } of fuseTemplates) {
    assert.match(id, /^fuse-/);
    assert.ok(title && description);
    const data = build(ctx);
    assert.deepEqual(data, build(ctx));
    assert.ok(data.metrics.length && data.note && data.sections.length >= 2);
    const cells = [...data.metrics.flat()];
    for (const s of data.sections) {
      assert.ok(s.title && s.empty && s.headers.length <= 6);
      for (const row of s.rows) {
        assert.equal(row.length, s.headers.length);
        cells.push(...row);
      }
    }
    for (const cell of cells) {
      assert.ok(Number.isFinite(cell) || (typeof cell === 'string' && cell.trim()));
      assert.doesNotMatch(String(cell), /\[object Object\]|undefined|NaN|Infinity/);
    }
    reports[id.slice(5)] = { metrics: Object.fromEntries(data.metrics), rows: data.sections.find(s=>s.title!=='Schedule Quality checks').rows, checks: data.sections.find(s=>s.title==='Schedule Quality checks').rows };
  }
  return reports;
}
const project = buildEpciTiDemo(), cpm = solveCPM(project);
assert.ok(cpm.ok);
const demo = run(printContext({ project, cpm, startISO: '2026-01-05' }));
assert.equal(demo.quality.checks.length, 9);
assert.equal(demo.quality.metrics['Quality score'], '62%');
assert.equal(demo.quality.metrics.Flagged, 16);
assert.equal(demo.logic.metrics['Links per activity'], '2.48');
assert.equal(demo.offsets.metrics['With lags'], 11);
assert.equal(demo.offsets.rows.length, 12);
assert.equal(demo.pressure.metrics.Critical, 26);
assert.equal(demo.wbs.rows.reduce((n, r) => n + r[1], 0), project.activities.length);
assert.equal(demo.wbs.metrics['Project score'], demo.quality.metrics['Quality score']);

const rows = ['A', 'B', 'C', 'D', 'E'].map((id, i) => ({
  id, name: `Task ${id}`, start: `2026-01-0${i + 1}`, finish: `2026-02-0${i + 1}`,
  tf: i === 0 ? -5 : i === 3 ? -2 : 1, critical: i === 0 || i === 3,
  activity: { id, dur: 2, wbs: i < 3 ? 'East' : 'West', preds: i ? [{ id: String.fromCharCode(64 + i) }] : [] },
}));
rows[0].activity.status = 'Complete';
rows[3].activity.preds = [{ id: 'A', type: 'SS', lag: -2 }, { id: 'B', lag: 3 }, { id: 'C', lag: 1 }];
rows[3].activity.cstr2 = { type: 'MFO' };
const ctx = { rows, project: { activities: rows.map(r => r.activity) } };
const before = structuredClone(ctx);
const sample = run(ctx);
assert.deepEqual(ctx, before);
assert.deepEqual(sample.logic.rows.map(r => r[0]), ['A', 'D', 'E']);
assert.equal(sample.logic.metrics['Merge hotspots'], 1);
assert.deepEqual(sample.offsets.metrics, { 'With leads': 1, 'With lags': 1, 'Affected activities': 1, 'Offset links': 3 });
assert.deepEqual(sample.offsets.rows[0], ['A', 'D', 'Task D', 'SS', '-2', 'Overlap']);
assert.deepEqual(sample.pressure.rows, [['D', 'Task D', 'Planned', -2, 'Yes', 'Mandatory Finish']]);
assert.equal(sample.quality.metrics['Quality score'], '40%');
assert.deepEqual(sample.wbs.rows.map(r => r.slice(0, 4)), [['West', 2, '0%', 2], ['East', 3, '67%', 1]]);
const empty = run({ rows: [] });
assert.equal(empty.quality.metrics['Quality score'], 'N/A');
assert.equal(empty.wbs.rows.length, 0);
const partial = run({ rows: [{ ...rows[1], start: '', tf: null }] });
assert.equal(partial.quality.metrics['Quality score'], 'N/A');
assert.equal(partial.pressure.metrics['Negative float'], 'N/A');
assert.equal(partial.logic.metrics['Missing logic'], 'N/A');
console.log('PASS: 5 Fuse reports, solved EPCI demo, exceptions, WBS scores, missing inputs and immutability');
