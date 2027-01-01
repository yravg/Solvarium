// Audit v2 F5: the Benchmark table (analysis/parity/benchmarkTable.js). Stored values (Spider export / P6 dates) against this app's values for
// start, finish, total float and cost, with the difference and pass / fail at dates +-1 min, float +-0.01 h, cost +-0.01. Synthetic, hand-computed:
// A (16 h) -> B (8 h) on CAL (08:00-17:00 Mon-Fri, 2024-01-01 is a Monday), A costs 10 / h = 160.
// Usage: node scripts/test-benchmark-table.mjs
import * as SP from '../src/io/spider.js';
import { readFileSync } from 'node:fs';
import { benchmarkTable, BENCH_TOL } from '../src/analysis/parity/benchmarkTable.ts';
import { decodeSlvDocument, encodeSlvDocument } from '../src/io/slvFormat.js';
import { spiderAnalysis } from '../src/analysis/parity/api.ts';
import { runSpiderLevel } from '../src/analysis/parity/spiderLevel.ts';
import { buildP6Exact } from '../src/analysis/p6dates/p6dates.ts';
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

{
  const t = benchmarkTable(file({ A: { CostTotal: undefined, Reserv: undefined } }));
  const a = t.rows.find(r => r.code === 'A');
  ok(a.cells.cost && a.cells.cost.why === 'not_stored', 'a file without CostTotal: the cost cell says it is not stored, it is not left silently blank');
  ok(a.cells.tf.stored === 0 && a.cells.tf.ok, 'a blank Reserv next to stored dates is a zero float, as Spider writes it (the parity card reads it the same way)');
  ok(a.ok === true, 'a value the file does not store neither passes nor fails the row');
}

{
  const monday = sd(2024, 1, 1, 8), mondayClose = sd(2024, 1, 1, 17);
  const tuesday = sd(2024, 1, 2, 8), tuesdayClose = sd(2024, 1, 2, 17);
  const raw = build({
    start: tuesday,
    acts: [
      act('DONE', 0, { DPH: 'Duration', DurPlan: '0', FactStart: monday, FactFin: mondayClose, AsapStart: monday, AsapFin: mondayClose, CostTotal: '80' }),
      act('TODO', 8, { AsapStart: tuesday, AsapFin: tuesdayClose, Reserv: '0', CostTotal: '83' }),
    ],
    links: [link('DONE', 'TODO')],
    over: {
      costs: [
        { Code: 'LAB', Cost: '1' },
        { Code: 'IND', Cost: '1', ByFormula: 'Yes', Formula: "'Cost:LAB' * 10%" },
        { Code: 'FIN', Cost: '-1' },
      ],
      activitiesCosts: [
        { OperCode: 'DONE', CostCode: 'LAB', Hour: '10' },
        { OperCode: 'TODO', CostCode: 'LAB', Hour: '10' },
        { OperCode: 'TODO', CostCode: 'FIN', Fix: '5' },
      ],
      performance: [{ OperCode: 'DONE', Type: 'A', Start: monday, Fin: mondayClose, Dur: '8', CostFact: '80' }],
    },
  });
  const t = benchmarkTable(SP.spiderToProject(raw).project);
  const done = t.rows.find(r => r.code === 'DONE'), todo = t.rows.find(r => r.code === 'TODO');
  eq(done.cells.cost.app, 80, 'completed work carries the 80 actual cost without charging its eight actual hours again');
  eq(todo.cells.cost.app, 83, 'eight remaining hours at 10, plus 8 indirect, less 5 financing');
  eq(`${t.pass}/${t.fail}`, '2/0', 'the completed and remaining costs pass the same all-row tolerances');
}

console.log('Generated Bridge export: stored direct budget and independent full Spider cost');
{
  const demo = (name) => readFileSync(new URL('../public/uploads/solvarium-demo/' + name, import.meta.url));
  const raw = JSON.parse(demo('corridor_5.json'));
  const json = benchmarkTable(SP.spiderToProject(raw).project);
  const slv = benchmarkTable(decodeSlvDocument(demo('corridor_5.slv')).project);
  for (const [format, table] of [['JSON', json], ['SLV', slv]]) {
    eq(table.bridgeCostBasis, true, format + ' retains the generated basis');
    eq(`${table.pass}/${table.fail}`, '84/0', format + ' passes both costs plus the original date and float checks for all 84 activities');
    eq(table.rows.filter(r => Math.abs(r.bridgeCost.net) > BENCH_TOL.cost).length, 34, format + ' preserves all 34 differences between the two measures');
    ok(table.rows.every(r => {
      const cost = r.bridgeCost;
      const sum = Object.values(cost.difference).reduce((a, b) => a + b, 0);
      return r.cells.cost.ok && cost.full.ok && Math.abs(sum - cost.net) <= BENCH_TOL.cost;
    }), format + ' explains every difference within the original cost tolerance');
  }
  const byCode = new Map(json.rows.map(r => [r.code, r]));
  const mobilisation = byCode.get('PRE-MOB').bridgeCost;
  ok(Math.abs(mobilisation.difference.stock + 15605862.5) < 0.01, 'mobilisation includes six signed stock deliveries');
  eq(byCode.get('PRE-NTP').bridgeCost.difference.financing, -4628189, 'the financing receipt retains its negative sign');
  eq(byCode.get('PRE-CWD').bridgeCost.full.app.toFixed(2), '664052.12', 'completed work carries actual cost and has no remainder');
  const column = byCode.get('FND-S08-COL').bridgeCost;
  eq(column.difference.allocation, -21825, 'the partial resource allocation is subtracted from the full booking');
  eq(column.difference.fuel, 5220, 'resource fuel is charged for its allocated hours');
  eq(column.full.app.toFixed(2), '483903.14', 'the full column cost includes the signed allocation adjustment and both material sources');

  const altered = structuredClone(raw);
  altered.activities.find(r => r.Code === 'PRE-CWD').CostTotal = '664052.15';
  const wrongBudget = benchmarkTable(SP.spiderToProject(altered).project).rows.find(r => r.code === 'PRE-CWD');
  ok(!wrongBudget.ok && !wrongBudget.cells.cost.ok && wrongBudget.bridgeCost.full.ok, 'an incorrect stored direct budget fails even when full cost matches');
  for (const version of [1, 2, 3, 4]) {
    const source = JSON.parse(demo(`corridor_${version}.json`));
    const project = SP.spiderToProject(source).project;
    const native = decodeSlvDocument(encodeSlvDocument(project, {}, { portable: true }).bytes).project;
    for (const [format, snapshot] of [['JSON', project], ['SLV', native]]) {
      const table = benchmarkTable(snapshot);
      eq(`${table.pass}/${table.fail}`, '84/0', `Bridge #${version} ${format} checks dates, float and both costs for all 84 rows`);
      if (version === 4) {
        const active = spiderAnalysis(snapshot).byCode.get('FND-S05-COL');
        eq(`${active.status}/${active.durH}`, 'Active/90', `Bridge #4 ${format} keeps the explicit 90 hours of remaining pier work`);
      }
    }
  }
  const earlier = JSON.parse(demo('corridor_4.json'));
  delete earlier.schedmate.remainingWorkIsExplicit;
  const wrongFull = benchmarkTable(SP.spiderToProject(earlier).project).rows.find(r => r.code === 'FND-S05-COL');
  ok(!wrongFull.ok && wrongFull.cells.cost.ok && !wrongFull.bridgeCost.full.ok, 'a wrong full recalculation fails even when the direct budget matches');
  eq(wrongFull.bridgeCost.full.diff.toFixed(2), '-117580.50', 'the full comparison retains the exact cost lost to mistaken completion');
  const { schedmate, ...unmarked } = raw;
  const imported = benchmarkTable(SP.spiderToProject(unmarked).project);
  ok(!imported.bridgeCostBasis && imported.fail === 34, 'without generated metadata the same name and data use standard Spider scoring');
}

console.log('Spider levelled export: the RSC plan, its resource-constrained float against Reserv');
{
  // R1 capacity 1 levels A after B (test-spider-app 'levelled export'): B Mon, A Tue-Wed, C Thu, D Tue; finish Thu 17:00.
  // Resource-constrained float, hand-computed: A, B, C 0 h (the R1 chain is the finish); D 16 h (Wed and Thu, nothing after it).
  const res = (code, n) => ({ Code: code, Name: 'Res ' + code, Number: String(n), Calen: 'CAL' }), asg = (op, rc) => ({ OperCode: op, ResCode: rc, Number: '1', Load: '100' });
  const lev = (D = {}) => SP.spiderToProject(build({
    acts: [act('A', 16, { AsapStart: sd(2024, 1, 2, 8), AsapFin: sd(2024, 1, 3, 17), Reserv: '0' }), act('B', 8, { AsapStart: sd(2024, 1, 1, 8), AsapFin: sd(2024, 1, 1, 17), Reserv: '0' }),
      act('C', 8, { AsapStart: sd(2024, 1, 4, 8), AsapFin: sd(2024, 1, 4, 17), Reserv: '0' }), act('D', 8, { AsapStart: sd(2024, 1, 2, 8), AsapFin: sd(2024, 1, 2, 17), Reserv: '16', ...D })],
    links: [link('A', 'C'), link('B', 'D')],
    over: { resources: [res('R1', 1)], assigns: [asg('A', 'R1'), asg('B', 'R1'), asg('C', 'R1')], obsCont: [{ Calen: 'CAL', AsapStart: sd(2024, 1, 1, 8), AsapFin: sd(2024, 1, 4, 17), DurPlan: '32' }] },
  })).project;
  const p = lev(), t = benchmarkTable(p);
  eq(t.mode, 'rsc', 'the CPM does not reproduce the file, the levelled plan does: judged on the RSC plan');
  eq(t.rows.map(r => r.code + ':' + (r.cells.tf && r.cells.tf.app)).join(), 'A:0,B:0,C:0,D:16', 'the run\'s resource-constrained float per activity (h)');
  eq(`${t.pass}/${t.fail}`, '4/0', 'start, finish and float of all four match');
  const t2 = benchmarkTable(lev({ Reserv: '8' }));
  ok(!t2.rows.find(r => r.code === 'D').cells.tf.ok && t2.rows.find(r => r.code === 'D').cells.tf.diff === 8, 'a stored Reserv 8 h against 16 h fails the float');
  // B finished Monday (actuals before the data date Tue 08:00): Spider leaves a completed activity's float blank, so the cell says so, it is not read as 0
  const raw = build({
    acts: [act('A', 16, { AsapStart: sd(2024, 1, 2, 8), AsapFin: sd(2024, 1, 3, 17), Reserv: '0' }), act('B', 8, { AsapStart: sd(2024, 1, 1, 8), AsapFin: sd(2024, 1, 1, 17), FactStart: sd(2024, 1, 1, 8), FactFin: sd(2024, 1, 1, 17) }),
      act('C', 8, { AsapStart: sd(2024, 1, 4, 8), AsapFin: sd(2024, 1, 4, 17), Reserv: '0' }), act('D', 8, { AsapStart: sd(2024, 1, 2, 8), AsapFin: sd(2024, 1, 2, 17), Reserv: '16' })],
    links: [link('A', 'C'), link('B', 'D')],
    over: { resources: [res('R1', 1)], assigns: [asg('A', 'R1'), asg('B', 'R1'), asg('C', 'R1')], obsCont: [{ Calen: 'CAL', AsapStart: sd(2024, 1, 1, 8), AsapFin: sd(2024, 1, 4, 17), DurPlan: '32' }] },
  });
  const td = benchmarkTable(SP.spiderToProject({ ...raw, project: { ...raw.project, CurTime: String(Date.UTC(2024, 0, 2, 8) / 1000) } }).project);
  const bRow = td && td.rows.find(r => r.code === 'B');
  eq(bRow && bRow.cells.tf && bRow.cells.tf.why, 'complete', 'a completed activity: the float cell says it is complete (Spider stores no float for it)');
  // the levelled run already on screen is reused (no new levelling): its values are what the table shows
  const run = runSpiderLevel(p, {}); run.rows.get('D').rcTfH = 15;
  const t4 = benchmarkTable(p, { run });
  eq(t4.rows.find(r => r.code === 'D').cells.tf.app, 15, 'the run handed in is the one judged');
  const other = runSpiderLevel(lev(), {}); other.rows.get('D').rcTfH = 15;
  eq(benchmarkTable(p, { run: other }).rows.find(r => r.code === 'D').cells.tf.app, 16, 'a run of another source is not reused');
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
  ok(t.rows[0].ok && t.rows[0].cells.tf.why === 'p6' && t.rows[0].cells.cost.why === 'p6', 'X matches; the cells say the XER float and cost are not kept');
  ok(!t.rows[1].ok && t.rows[1].cells.finish.diff === 300000, 'Y finish 5 min later in P6 fails');
  const day = benchmarkTable(p, { engineOf: () => ({ s: { ms: +Date.UTC(2024, 0, 1) }, f: { ms: +Date.UTC(2024, 0, 1) }, finishDay: true }) });
  ok(day.rows.every(r => r.ok && r.cells.start.unit === 'd'), 'on the day grid the dates compare by day');
}
eq(benchmarkTable({ activities: [] }), null, 'nothing stored: no table');

console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
