// Audit v2 F5: the Benchmark table (analysis/parity/benchmarkTable.js). Stored values (Spider export / P6 dates) against this app's values for
// start, finish, total float and cost, with the difference and pass / fail at dates +-1 min, float +-0.01 h, cost +-0.01. Synthetic, hand-computed:
// A (16 h) -> B (8 h) on CAL (08:00-17:00 Mon-Fri, 2024-01-01 is a Monday), A costs 10 / h = 160.
// Usage: node scripts/test-benchmark-table.mjs
import * as SP from '../src/io/spider.js';
import { benchmarkTable, BENCH_TOL } from '../src/analysis/parity/benchmarkTable.js';
import { buildP6Exact } from '../src/analysis/p6dates/p6dates.js';
import { act, link, build, sd } from './spider-synth.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);

const file = (over = {}) => SP.spiderToProject(build({
  acts: [act('A', 16, { AsapStart: sd(2024, 1, 1, 8), AsapFin: sd(2024, 1, 2, 17), AlapStart: sd(2024, 1, 1, 8), AlapFin: sd(2024, 1, 2, 17), Reserv: '0', f_Critical: '1', CostTotal: '160', ...over.A }),
    act('B', 8, { AsapStart: sd(2024, 1, 3, 8), AsapFin: sd(2024, 1, 3, 17), AlapStart: sd(2024, 1, 3, 8), AlapFin: sd(2024, 1, 3, 17), Reserv: '0', f_Critical: '1', CostTotal: '0', ...over.B })],
  links: [link('A', 'B')],
  over: { costs: [{ Code: 'C1', Name: 'Cost', Cost: '1' }], activitiesCosts: [{ OperCode: 'A', CostCode: 'C1', Hour: '10' }] },
})).project;

console.log('Spider: the export against the live minute CPM and cost tables');
{
  eq(JSON.stringify(BENCH_TOL), '{"dateMs":60000,"floatH":0.01,"cost":0.01}', 'tolerances: dates 1 min, float 0.01 h, cost 0.01');
  const t = benchmarkTable(file());
  eq(t && t.source, 'spider', 'a Spider project is scored against its export');
  eq(t.rows.map(r => r.code).join(), 'A,B', 'one row per activity');
  const a = t.rows.find(r => r.code === 'A');
  ok(a.cells.start.ok && a.cells.start.diff === 0 && a.cells.finish.ok, 'A start and finish match to the minute');
  ok(a.cells.tf.ok && a.cells.tf.stored === 0 && a.cells.tf.app === 0, 'A total float 0 h both sides');
  ok(!!a.cells.cost && a.cells.cost.stored === 160 && Math.abs(a.cells.cost.app - 160) < 1e-9 && a.cells.cost.ok, 'A cost 160 stored and computed (16 h x 10)');
  eq(`${t.pass}/${t.fail}`, '2/0', 'both activities pass');
}
{
  const t = benchmarkTable(file({ B: { AsapFin: sd(2024, 1, 3, 17, 2) }, A: { CostTotal: '160.02' } }));
  const a = t.rows.find(r => r.code === 'A'), b = t.rows.find(r => r.code === 'B');
  ok(!b.cells.finish.ok && b.cells.finish.diff === -120000 && b.ok === false, 'a stored finish 2 min off fails (diff -2 min)');
  ok(!a.cells.cost.ok && Math.abs(a.cells.cost.diff + 0.02) < 1e-9, 'a stored cost 0.02 off fails');
  eq(`${t.pass}/${t.fail}`, '0/2', 'pass / fail counted per activity');
}
{
  const t = benchmarkTable(file({ B: { AsapFin: sd(2024, 1, 3, 17, 1) } }));
  ok(t.rows.find(r => r.code === 'B').cells.finish.ok, '1 min off is within the tolerance');
}

console.log('P6: the dates of the XER against the engine dates of the screen');
{
  const D = (h, mi = 0) => new Date(Date.UTC(2024, 0, 1, h, mi));
  const p = { activities: [{ id: 'X', name: 'X', dur: 1 }, { id: 'Y', name: 'Y', dur: 1 }, { id: 'Z', name: 'Z', dur: 1 }],
    p6Exact: buildP6Exact('2024-01-01', { X: { ES: D(8), EF: D(17) }, Y: { ES: D(8), EF: D(17, 5) } }) };
  const eng = { X: { s: { ms: +D(8), minute: true }, f: { ms: +D(17), minute: true } }, Y: { s: { ms: +D(8), minute: true }, f: { ms: +D(17), minute: true } } };
  const t = benchmarkTable(p, { engineOf: (id) => eng[id] || null });
  eq(t && t.source, 'p6', 'an XER project is scored against its P6 dates');
  eq(t.rows.map(r => r.code).join(), 'X,Y', 'only activities with stored dates');
  ok(t.rows[0].cells.finish.stored === +D(17) && t.rows[0].cells.finish.app === +D(17), 'stored and app values are moments (ms)');
  ok(t.rows[0].ok && t.rows[0].cells.tf === null && t.rows[0].cells.cost === null, 'X matches; total float and cost are not in the file');
  ok(!t.rows[1].ok && t.rows[1].cells.finish.diff === 300000, 'Y finish 5 min later in P6 fails');
  const day = benchmarkTable(p, { engineOf: () => ({ s: { ms: +Date.UTC(2024, 0, 1) }, f: { ms: +Date.UTC(2024, 0, 1) }, finishDay: true }) });
  ok(day.rows.every(r => r.ok && r.cells.start.unit === 'd'), 'on the day grid the dates compare by day');
}
eq(benchmarkTable({ activities: [] }), null, 'nothing stored: no table');

console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
