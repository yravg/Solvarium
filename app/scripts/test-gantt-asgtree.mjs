// The assignment rows under an Activity Gantt row (analysis/gantt/asgTree.js) on a SYNTHETIC Spider file; every number below is hand-computed.
// A (16 h, site calendar 8 h/day): crew CRW = 1 G + 2 W + pool BUL (members B1, B2); `assigns` lists G 1, W 2, B2 1 (the pool picked B2, not the first
// member) and X 1 (a resource of its own). Costs the file kept: crew 500, G 160, W 240, pool 100 (B2), X 50 (the crew figure is the file's own). Expenses = 500 + 100 + 50 = 650.
// B (8 h): G 1 and no costs in the file -> hours x rate = 8 x 10 = 80. F has no assignment.
import { spiderToProject } from '../src/io/spider.js';
import { build, act, link, sd } from './spider-synth.mjs';
import { asgTree, asgExpenses, asgVolume, isAsgOpen, fmtAmount } from '../src/analysis/gantt/asgTree.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : '  got ' + JSON.stringify(a) + '  want ' + JSON.stringify(b)));
const res = (code, name) => ({ Code: code, Name: name, Number: '2', Calen: 'CAL' });
const a = (op, rc, n, x = {}) => ({ OperCode: op, ResCode: rc, Number: String(n), Load: '100', ...x });
const at = (d, h, mi = 0) => Date.UTC(2024, 0, d, h, mi);
const spj = () => build({
  acts: [act('A', 16, { Name: 'Layout', VolPlan: '100', Unit: 'm' }), act('B', 8, { Name: 'Backfill' }), act('F', 8, { Name: 'Free' })],
  links: [link('A', 'B')],
  over: {
    resources: [res('G', 'Grader'), res('W', 'Worker'), res('B1', 'Bull one'), res('B2', 'Bull two'), res('X', 'Extra')],
    resourcesCosts: [['G', 10], ['W', 5], ['B1', 7], ['B2', 9], ['X', 3]].map(([r, h]) => ({ ResCode: r, CostCode: 'c', Hour: String(h) })),
    resourcesMults: [{ Code: 'CRW', Name: 'Crew', ContentCodes: '1 G R 100 |2 W R 100 |1 BUL P 100' }],
    resourcesSkills: [{ Code: 'BUL', Name: 'Bulldozer', ContentCodes: 'R B1 100 |R B2 100' }],
    assignsResourcesMults: [{ OperCode: 'A', Code: 'CRW', Number: '1', CostTotal: '500' }],
    assignsResourcesSkills: [{ OperCode: 'A', Code: 'BUL', Number: '1', CostTotal: '100', ResMultCode: '1' }],
    assigns: [a('A', 'G', 1, { Start: sd(2024, 1, 1, 8), Fin: sd(2024, 1, 2, 17), CostTotal: '160', Prod: '105' }), a('A', 'W', 2, { Start: sd(2024, 1, 1, 9), Fin: sd(2024, 1, 2, 12), CostTotal: '240' }),
      a('A', 'B2', 1, { Start: sd(2024, 1, 1, 8), Fin: sd(2024, 1, 2, 17), CostTotal: '100' }), a('A', 'X', 1, { Start: sd(2024, 1, 2, 8), Fin: sd(2024, 1, 2, 17), CostTotal: '50' }), a('B', 'G', 1)],
  },
});
const project = spiderToProject(JSON.stringify(spj())).project;

console.log('Spider file, costs kept');
const t = asgTree(project, 'A');
eq(t.map(r => [r.lvl, r.kind, r.code]), [[1, 'crew', 'CRW'], [2, 'res', 'G'], [2, 'res', 'W'], [1, 'pool', 'BUL'], [2, 'res', 'B2'], [1, 'res', 'X']], 'tree: crew with its resources, the pool with the member it picked (B2), then the resource of its own');
eq(t.map(r => r.cost), [500, 160, 240, 100, 100, 50], 'costs are the figures of the file');
eq(asgExpenses(t), 650, 'Expenses of the activity = crew 500 + pool 100 + X 50');
eq(t.map(r => r.number), [1, 1, 2, 1, 1, 1], 'number of units per row');
eq([t[0].start, t[0].fin], [at(1, 8), at(2, 17)], 'a crew spans its resources (Mon 8:00 to Tue 17:00)');
eq([t[1].start, t[1].fin, t[1].prod], [at(1, 8), at(2, 17), 105], 'a resource row keeps its own dates and productivity');
eq([t[2].start, t[2].fin, t[2].prod], [at(1, 9), at(2, 12), null], 'another resource, another start');
eq(new Set(t.map(r => r.key)).size, t.length, 'row keys are unique');
eq(t.map(r => r.tint), ['crew', 'crew', 'crew', 'pool', 'crew', 'crew'], 'pool rows take the pool tint, the rest the crew tint');

console.log('No costs in the file, and an activity without assignments');
const noCost = JSON.parse(JSON.stringify(project)); for (const k of ['assigns', 'assignsResourcesMults', 'assignsResourcesSkills']) noCost.spiderSource[k].forEach(r => { delete r.CostTotal; });
const tb = asgTree(noCost, 'B'), ta = asgTree(noCost, 'A');
eq(tb.map(r => [r.kind, r.code, r.cost]), [['res', 'G', 80]], 'B: hours x rate = 8 x 10 = 80');
eq(ta.filter(r => r.kind === 'res' && r.lvl === 2).slice(0, 2).map(r => r.cost), [160, 160], 'A without file costs: G 16 x 10, W 2 x 16 x 5');
eq(asgTree(project, 'F'), [], 'no assignment, no rows');

console.log('Day-grid project (no Spider source): resources of the activity');
const dg = { ...project, spiderSource: undefined };
const td = asgTree(dg, 'A');
eq(td.map(r => [r.lvl, r.kind, r.code, r.number]).sort().join('|'), [[1, 'res', 'B2', 1], [1, 'res', 'G', 1], [1, 'res', 'W', 2], [1, 'res', 'X', 1]].sort().join('|'), 'one flat row per resource');
eq(asgExpenses(td), 160 + 160 + 144 + 48, 'Expenses = G 160 + W 160 + B2 144 + X 48 = 512');

console.log('Volume, state and amount');
eq(asgVolume(project, 'A'), { vol: 100, unit: 'm' }, 'volume cell of A');
eq(asgVolume(project, 'B'), { vol: null, unit: '' }, 'no volume on B');
eq(fmtAmount(2795219.123, 'en'), '2,795,219.12', 'amount: two decimals');
ok(isAsgOpen({ asgOpen: { A: true } }, 'A') && !isAsgOpen({ asgOpen: { A: true } }, 'B'), 'open = in asgOpen');
ok(isAsgOpen({ asgRows: true, asgShut: {} }, 'B') && !isAsgOpen({ asgRows: true, asgShut: { B: true } }, 'B'), 'expand all = open unless in asgShut');

if (fails) { console.log('\n' + fails + ' failed'); process.exit(1); }
console.log('\nOK');
