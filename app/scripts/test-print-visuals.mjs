import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { xerToProject } from '../src/io/xer.js';
import { solveCPM } from '../src/engine/engine.js';
import { printContext } from '../src/analysis/printLab/context.js';
import { visualTemplates } from '../src/analysis/printLab/visualReports.js';

const file = new URL('../public/uploads/demo-files/solvarium-p6/solvarium-fpso-epcic.xer', import.meta.url);
const { project, meta } = xerToProject(readFileSync(file, 'utf8'));
const cpm = solveCPM(project);
const ctx = printContext({ project, cpm, startISO: meta.day0 });
assert.equal(ctx.rows.length, 104);
assert.equal(visualTemplates.length, 6);
assert.equal(new Set(visualTemplates.map((t) => t.id)).size, 6);
const valid = (x) => typeof x === 'string' || Number.isFinite(x);
function check(context, empty = false) {
  const before = JSON.stringify(context);
  const reports = {};
  for (const t of visualTemplates) {
    assert(t.id.startsWith('visual-') && t.title && t.description);
    const report = t.build(context);
    reports[t.id.slice(7)] = report;
    assert.deepEqual(report, t.build(context));
    const { metrics, note, plot, sections } = report;
    assert(metrics.length && metrics.length <= 4 && note && sections.length);
    assert(metrics.every((m) => m.length === 2 && m.every(valid)));
    assert(
      sections.every(
        (s) =>
          s.title && s.headers.length && s.rows.every((row) => row.length === s.headers.length && row.every(valid)),
      ),
    );
    assert(['line', 'bar'].includes(plot.kind) && plot.title && typeof plot.unit === 'string');
    assert(
      plot.labels.length <= 24 && plot.labels.every((s) => typeof s === 'string' && s.length > 0 && s.length <= 14),
    );
    assert.equal(plot.labels.length === 0, empty, t.id + ': ' + note);
    assert.equal(plot.series.length === 0, empty);
    assert(plot.series.length <= 3);
    for (const s of plot.series)
      assert(
        s.name && s.values.length === plot.labels.length && s.values.every((x) => x === null || Number.isFinite(x)),
      );
  }
  assert.equal(JSON.stringify(context), before);
  return reports;
}
const r = check(ctx);
check({ project: { activities: [] }, rows: [], cpm: null }, true);
assert.deepEqual(r.float.plot.series[0].values, [0, 37, 7, 33, 27]);
assert.deepEqual(
  r.finishes.plot.series.map((s) => s.values.at(-1)),
  [104, 104],
);
for (const s of r.finishes.plot.series) assert(s.values.every((v, i) => !i || v >= s.values[i - 1]));
assert.equal(r.resources.metrics[0][1], 'FLO');
assert.equal(Math.max(...r.resources.plot.series[0].values), 3);
assert(r.resources.plot.series[1].values.every((x) => x === 1));
assert.equal(r.wbs.plot.labels.length, 19);
const total = (xs) => xs.reduce((a, b) => a + b, 0);
assert.equal(total(r.wbs.plot.series[1].values), 104);
assert.equal(r.spend.sections[0].rows.at(-1).at(-1), 117826890);
assert(Math.abs(total(r.spend.plot.series[0].values) - total(ctx.rows.map((x) => +x.values.cost))) < 0.13);
assert.equal(r.milestones.plot.labels.length, 10);
assert.equal(r.milestones.plot.series[0].name, 'Project day');
const build = (id, rows) => visualTemplates.find((t) => t.id === `visual-${id}`).build({ ...ctx, rows });
const many = Array.from({ length: 30 }, (_, i) => ({
  id: `long milestone identifier ${i}`,
  milestone: true,
  finish: '2026-02-06',
  baseFinish: ['2026-02-08', '2026-02-02'][i],
  activity: { wbs: `long work package ${i}`, status: i ? 'Active' : 'Complete' },
}));
assert.deepEqual(build('milestones', many).plot.series[0].values, [4, -2]);
for (const id of ['milestones', 'wbs']) {
  const result = build(
    id,
    many.map((x) => ({ ...x, baseFinish: '' })),
  );
  assert.equal(result.plot.labels.length, 24);
  assert.equal(result.sections[0].rows.length, 30);
  assert.deepEqual(
    result.plot.labels,
    result.sections[0].rows.slice(0, 24).map((r) => r[0]),
  );
}
assert.equal(build('wbs', many).plot.series[0].values[0], 1);
console.log('PASS: 6 visual reports, FPSO XER, empty inputs, partial baseline and long keys');
