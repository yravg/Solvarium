// EVA BCWS / ACWP the Spider way (analysis/gantt/spiderPanes.js spiderEvaPanel): the Expenses cost center of the file (costCenters / activitiesCenters /
// performanceCenters) is the budget and the actual cost, so a cost outside the resource assignments is in and the Contract cost center is out.
// Synthetic hand-computed project, then the gate on the shipped 1km road #5 (app/public/uploads/spider-demo, a demo file, not client data).
// Usage: node scripts/test-spider-eva-bcws.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spiderEvaPanel } from '../src/analysis/gantt/spiderPanes.js';
import { spiderToProject, reduceSpiderSource } from '../src/io/spider.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const day0 = Date.UTC(2020, 0, 1), last = (q, tag) => { const s = q.series.find(x => x.name.includes(tag)); return s && s.pts[s.pts.length - 1].v; };
const at = (q, tag, t) => q.series.find(x => x.name.includes(tag)).pts[t].v;

console.log('synthetic: A 100 Expenses (60 of it External services, outside the assignments) + 500 Contract, B 50 Expenses');
{
  const P = (fileRows) => ({ activities: [{ id: 'A' }, { id: 'B' }], spiderSource: { activities: [{ Code: 'A', VolPlan: '10' }, { Code: 'B', VolPlan: '10' }], fileRows } });
  const S = { A: 0, B: 4 }, F = { A: 4, B: 8 };
  const row = (op, c, total) => ({ OperCode: op, CentCode: c, Total: String(total) });
  const withC = P({ costCenters: [{ Code: 'C', Name: 'Contract Cost' }, { Code: 'E', Name: 'Expenses' }],
    activitiesCenters: [row('A', 'E', 100), row('A', 'C', 500), row('B', 'E', 50)],
    performance: [{ OperCode: 'A', Type: 'A', Start: '01/01/20 00:00:00', Fin: '01/05/20 00:00:00', Vol: '5', CostFact: '999' }],
    performanceCenters: [{ OperCode: 'A', CentCode: 'E', Start: '01/01/20 00:00:00', Fin: '01/05/20 00:00:00', Total: '30' }, { OperCode: 'A', CentCode: 'C', Start: '01/01/20 00:00:00', Fin: '01/05/20 00:00:00', Total: '400' }] });
  const q = spiderEvaPanel(withC, S, F, day0);
  eq(last(q, 'BCWS'), 150, 'BCWS ends at the Expenses center total (100 + 50), Contract cost out');
  eq([at(q, 'BCWS', 4), at(q, 'BCWS', 6)], [100 + 0, 100 + 25], 'BCWS spreads linearly: A done at day 4, B half at day 6');
  eq(last(q, 'ACWP'), 30, 'ACWP is the Expenses center of the input period, not CostFact');
  eq(last(q, 'BCWP'), 50, 'BCWP = 100 x 5/10');
  const noC = P({ activitiesCosts: [], performance: withC.spiderSource.fileRows.performance });
  eq(spiderEvaPanel(noC, S, F, day0), { note: 'cost not set up (F42)' }, 'a file without cost centers keeps the old path (no assignments here: a note)');
}

console.log('1km road #5 (optional official corpus via SOLVARIUM_PROJECT_DIR)');
{
  const { officialDemoFile } = await import('./fixtures.mjs');
  const f = officialDemoFile('spider/1km_road_json/1km_road_5.json');
  if (!f || !existsSync(f)) console.log('  skipped (SOLVARIUM_PROJECT_DIR not set)');
  else {
    const text = readFileSync(f, 'utf8'), p = spiderToProject(text).project || spiderToProject(text);
    p.spiderSource = reduceSpiderSource(text);
    const S = {}, F = {}; for (const a of p.activities) { S[a.id] = 0; F[a.id] = 400; }
    const q = spiderEvaPanel(p, S, F, Date.UTC(2020, 0, 1));
    ok(Math.abs(last(q, 'BCWS') - 2795219.12457833) < 0.01, 'BCWS ends at 2,795,219.12 = Spider root Expenses (' + last(q, 'BCWS') + ')');
    ok(Math.abs(last(q, 'ACWP') - 1355312.69827833) < 0.01, 'ACWP = the Expenses center Fact 1,355,312.70 (' + last(q, 'ACWP') + ')');
  }
}
console.log('test-spider-eva-bcws: ' + n + ' checks passed');
