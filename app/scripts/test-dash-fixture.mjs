// DFS-041 (app half): the app's copy of the shared synthetic schedule (src/dashboard/forms/sample.js FIXTURE) equals
// docs/design/dfs-canvas/fixture/schedule-fixture.json, and the series the app builds from it (through the evaluator's own period cut,
// query.js bucketSeries) equal the fixture's numbers: banana, S-curve, histogram, flow, milestones, DCMA, labour, float heatmap, WBS rows, KPI trends.
// The uiux half is E:/dev/yravgUIUX src/tools/check-schedule-fixture.mjs (its inlined copies against the same file; compare the sha256).
// Usage: node scripts/test-dash-fixture.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { FIXTURE, sampleResult, wdBetween } from '../src/dashboard/forms/sample.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const near = (a, b, m) => { assert.equal(a.length, b.length, m + ' (length)'); a.forEach((x, i) => assert.ok(x === b[i] || Math.abs(x - b[i]) < 1e-9, m + ' [' + i + '] ' + x + ' vs ' + b[i])); n++; };
const raw = readFileSync(new URL('../../docs/design/dfs-canvas/fixture/schedule-fixture.json', import.meta.url)), fx = JSON.parse(raw);
const by = (form, name) => { const s = sampleResult(form).series.find(x => x.name === name); assert.ok(s, form + ' has a series ' + name); return s.pts.map(p => p.v); };
const cum = (a) => { let r = 0; return a.map(v => (r += v)); };

console.log('the inlined copy equals the shared file');
eq(FIXTURE, fx, 'forms/sample.js FIXTURE = schedule-fixture.json');
console.log('  schedule-fixture.json sha256 ' + createHash('sha256').update(raw).digest('hex'));

console.log('series built by the app equal the fixture');
near(by('banana', 'Early (ASAP) cumulative'), fx.cumulative.early, 'banana early = cumulative.early');
near(by('banana', 'Late (ALAP) cumulative'), fx.cumulative.late, 'banana late = cumulative.late');
near(by('scurve', 'Planned BL1'), fx.cumulative.baseline, 'S-curve planned = cumulative.baseline');
near(by('scurve', 'Actual'), fx.cumulative.actual, 'S-curve actual = cumulative.actual (to the data date)');
near(by('scurve', 'Forecast'), fx.cumulative.forecast.filter(v => v != null), 'S-curve forecast = cumulative.forecast');
ok(Math.abs(by('scurve', 'Forecast')[0] - fx.cumulative.actual.at(-1)) < 1e-9, 'the forecast starts where the actual stops');
near(by('histogram', 'Cost per week'), fx.cost.early, 'histogram = cost.early per week');
near(by('flow', 'Income'), fx.cost.income, 'flow income = cost.income');
near(by('flow', 'Expense'), fx.cost.early, 'flow expense = cost.early');
near(by('flow', 'Balance'), cum(fx.cost.income).map((v, i) => v - fx.cumulative.early[i]), 'flow balance = cumulative income - cumulative.early');
ok(Math.abs(fx.cumulative.early.at(-1) - fx.bac) < 1e-9 && Math.abs(fx.cumulative.late.at(-1) - fx.bac) < 1e-9, 'both banana curves end at BAC ' + fx.bac);
near(by('availability', 'Labour'), fx.labour.hours, 'availability demand = labour.hours');
ok(by('availability', 'Capacity').every(v => v === fx.labour.available), 'availability capacity = labour.available');
const ms = sampleResult('stepper');
eq(ms.series.find(s => s.name === 'Slip (wd)').pts.map(p => p.v), fx.milestones.map(m => m.varianceWd), 'milestone slip in working days = varianceWd');
eq(ms.series.find(s => s.name === 'Actual').pts.map(p => p.label), fx.milestones.filter(m => m.status.startsWith('done')).map(m => m.name), 'an actual for every done milestone');
ok(fx.milestones.every(m => wdBetween(m.baseline, m.actual || m.forecast) === m.varianceWd), 'working-day variance for each milestone');
const dc = Object.fromEntries(sampleResult('kpi').series.map(s => [s.name, s.pts[0].v])), pass = fx.dcma.filter(c => c.pass).length;
eq([dc.Pass, dc.Fail], [pass, fx.dcma.length - pass], 'DCMA pass / fail counts');
ok(Math.abs(dc['Pass share'] - (100 * pass) / fx.dcma.length) < 1e-9 && fx.kpis.find(k => k.id === 'dcma').value === pass + ' / ' + fx.dcma.length, 'DCMA pass share = ' + pass + ' / ' + fx.dcma.length);
eq(sampleResult('heatmap').series.map(s => [s.name, s.pts.map(p => p.v)]), fx.floatByWeek.rows.map(r => [r.name, r.values]), 'heatmap = floatByWeek (future weeks stay null)');
fx.wbs.forEach((w, i) => near(sampleResult('sparktable').series[i].pts.map(p => p.v), w.costPerWeek, 'sparkline table ' + w.name + ' = costPerWeek'));
eq(sampleResult('progress').series[0].pts.map(p => [p.label, p.v]), fx.wbs.map(w => [w.name, w.percentDone]), 'progress = wbs percentDone');
eq(sampleResult('bullet').series[0].pts.map(p => p.v), fx.wbs.map(w => w.percentDone), 'bullet actual = wbs percentDone');
eq(sampleResult('kpispark').series.map(s => [s.name, s.pts.map(p => p.v)]), fx.kpis.filter(k => k.trend).map(k => [k.label, k.trend]), 'KPI trends = kpis trend');
console.log('\n' + n + ' checks passed');
