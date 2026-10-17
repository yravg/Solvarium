// RS-FLD.4 golden cases of the cost and finance activity fields (engine-rs/crates/solvarium-fields cost.rs, formula.rs, finance.rs, eva.rs), written by
// gen-engine-golden.mjs: synthetic tables and cash flows plus the construction demo, never client data. The JS functions are the oracle:
//   fields-cost.json     spiderCostRows (cost.js) on hand-made and seeded random Spider cost tables; parseFormula / evaluate (costFormula.js)
//   fields-finance.json  irrSolve / mirrSolve / paybackSolve / periodRate (npvIrr.js), periodFlows (finance.js), Math.pow, activityFinance (financeCommands.js)
//   fields-eva.json      evaActivities (eva.js) on hand-made inputs and the inputs evaCompute builds for the construction demo
import * as E from '../src/engine/engine.js';
import { spiderCostRows } from '../src/workspace/logic/spiderFields/cost.js';
import { parseFormula, evaluate } from '../src/workspace/logic/costFormula.js';
import { irrSolve, mirrSolve, paybackSolve, periodRate, dpow } from '../src/workspace/logic/npvIrr.js';
import { periodFlows } from '../src/workspace/logic/finance.js';
import { activityCashFlows, activityFinance } from '../src/workspace/logic/financeCommands.js';
import { evaCompute, evaActivities } from '../src/workspace/logic/eva.js';

// ---- cost formulas: the parse result and the value against fixed component totals and user fields
const FCOMPS = [{ id: 'A', code: 'A', name: 'Labour' }, { id: 'B', code: 'B', name: 'Plant hire' }, { id: '7', code: '7', name: 'Seven' }, { id: 'D', code: 'D', name: 'a' }];
const FTOT = { A: 100, B: 2.5, 7: 0, D: -4 }, FUF = { Rate: 1.5, ' Mixed Case ': 2 };
const FORMULAS = ["'Cost:A' * 2", "'Cost:labour' + 'Cost:PLANT HIRE'", "10% * 'Cost:A'", "50%% + 1", "-'Cost:A' + +3", "('Cost:A' + 1) * 2", "'Cost:A' / 'Cost:7'", "'Cost:A' / 0.5",
  "'Cost:Z'", "'User_Field:x'", "'Cost:'", "'Cost A'", "'UserField:rate' * 2", "'UserField:mixed case'", "'UserField:none'", '', '   ', '1 +', '(1 + 2', '1 2', '1 2.50', '1 $ 2',
  "'unterminated", '2..5', '.5 + 5.', '1e5', '1 / 0', '3 )', "'Cost:A' 'Cost:B'", 'é + 1', "'Coût:A'", '"Cost:B" * 4', '1/3', '0.1 + 0.2', "'Cost: a ' * 3", ')', '*2', '-', '((1))',
  '1' + '0'.repeat(200) + ' * 1' + '0'.repeat(200) + ' * 1' + '0'.repeat(200), "  'Cost:seven'%", "'Cost:d' - 'Cost:D'", '000.000001 * 3', '12345678901234567890123', "\t'Cost:B'\n* 2", "'Cost:A'/'Cost:B'/4"];
const formulas = FORMULAS.map(src => { const p = parseFormula(src); return { src, parse: p.ok ? { ok: true } : { ok: false, error: p.error, pos: p.pos }, eval: evaluate(src, FCOMPS, (id) => FTOT[id], FUF) }; });

// ---- cost tables
const hand = {
  costs: [{ Code: 'L', Name: 'Labour', Cost: '' }, { Code: 'M', Name: 'Materials', Cost: 1 }, { Code: 'I', Name: 'Income', Cost: -1 }, { Code: 'T', Name: 'Tax', ByFormula: 'Yes', Formula: "'Cost:Labour' * 10%" },
    { Code: 5, Name: '', Cost: '2' }, { Code: 'U', Name: 'Unit blank' }],
  materialsCosts: [{ MatCode: 'CEM', CostCode: 'M', Fix: 12.5 }, { MatCode: 'CEM', CostCode: 'L', Fix: '0.5' }, { MatCode: 'ST', CostCode: 'U', Fix: 3 }],
  resourcesCosts: [{ ResCode: 'W', CostCode: 'L', Hour: 20 }, { ResCode: 'EX', CostCode: 'L', Hour: '55.5' }, { ResCode: 'EX', CostCode: 5, Hour: 1 }],
  resourcesMaterials: [{ ResCode: 'EX', MatCode: 'CEM', Hour: 0.1 }],
  activitiesCosts: [{ OperCode: 'A', CostCode: 'L', Fix: 100, PerVolume: 2, Hour: 1.5 }, { OperCode: 'B', CostCode: 'I', Fix: 500 }, { OperCode: 'A', CostCode: 'ZZ', Fix: 7 }, { OperCode: 'D', CostCode: 'U', Fix: 4 }],
  activitiesMaterials: [{ OperCode: 'A', MatCode: 'CEM', Fix: 1, PerVolume: '0.2' }, { OperCode: 'D', MatCode: 'ST', Hour: 2 }],
  assigns: [{ OperCode: 'A', ResCode: 'W', Number: 2, Load: 50 }, { OperCode: 'A', ResCode: 'EX', Number: 1 }, { OperCode: 'B', ResCode: 'W', Number: 0 }, { OperCode: 'B', ResCode: 'EX', Number: '1.5', Load: '', LoadPlan: 0 },
    { OperCode: 'C', ResCode: 'W', Number: 3, LoadPlan: '0' }, { OperCode: 'C', ResCode: 'EX', Number: 1, VolPlan: 4 }],
  assignsCosts: [{ OperCode: 'C', ResCode: 'EX', CostCode: 'M', Fix: 10, PerVolume: 3, Hour: 0.25 }],
  assignsMaterials: [{ OperCode: 'C', ResCode: 'EX', MatCode: 'CEM', Fix: 2, Hour: 0.01 }],
  performance: [{ OperCode: 'C', CostFact: 25 }, { OperCode: 'C', ResCode: 'W', CostFact: 999 }, { OperCode: 'A', CostFact: '3.25abc' }, { OperCode: 'A', ResCode: '', CostFact: 1 }],
  activities: [{ Code: 'A', VolPlan: 10 }, { Code: 'B', VolPlan: 'x' }, { Code: 'C', VolPlan: 2 }, { Code: 'D' }],
};
const handActs = [['A', 16], ['B', 8.5], ['C', 24], ['D', 0], ['E', 5]].map(([code, hours]) => ({ code, hours }));
const formulaTables = {
  ...hand, costs: [{ Code: 'L', Name: 'Labour' }, { Code: 'X', ByFormula: 'Yes', Formula: "'Cost:nope' + 1" }, { Code: 'Y', ByFormula: 'Yes', Formula: "'Cost:L' / 'Cost:Z0'" },
    { Code: 'Z0', Name: 'zero' }, { Code: 'Q', ByFormula: 'yes', Formula: '99' }, { Code: 'R', ByFormula: 'Yes', Formula: '' }, { Code: 'S', ByFormula: 'Yes', Formula: 5, Cost: 3 },
    { Code: 'L', Name: 'Labour again', Cost: 2 }, { Code: 'W', ByFormula: 'Yes', Formula: "'Cost:X' + 'Cost:L' * 2" }],
};
// seeded random tables: codes, numbers and the text / blank / odd cells a file may hold
const rnd = E.mulberry32(20261017), pick = (xs) => xs[Math.floor(rnd() * xs.length)], int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const NUM = [0, 1, 2.5, -3, '', '4', ' 7.5', '1e2', 'abc', null, '12abc', true, '-0.5', 1e-7, 123456789.123, '.5', '5.', 'Infinity', 1 / 3];
const CODE = ['A', 'B', 'C', 1, 2, '1', null, 'a'];
const row = (keys) => { const r = {}; for (const [k, vals] of keys) if (rnd() < 0.85) r[k] = pick(vals); return r; };
function fuzzTables() {
  const comps = Array.from({ length: int(0, 4) }, () => ({ Code: pick(['L', 'M', 'N', 1, '2']), ...(rnd() < 0.6 ? { Name: pick(['Lab', '', 'Mat', 0]) } : {}), ...(rnd() < 0.7 ? { Cost: pick(NUM) } : {}),
    ...(rnd() < 0.25 ? { ByFormula: pick(['Yes', 'No']), Formula: pick(["'Cost:L' * 2", "'Cost:Lab' + 'Cost:M'", '1/0', "'Cost:2' - 3%", '', 7, null]) } : {}) }));
  const many = (n, keys) => Array.from({ length: int(0, n) }, () => row(keys));
  return {
    costs: comps,
    materialsCosts: many(4, [['MatCode', ['K', 'S', 1]], ['CostCode', ['L', 'M', 'N', 1, '2']], ['Fix', NUM]]),
    resourcesCosts: many(4, [['ResCode', ['R1', 'R2', 3]], ['CostCode', ['L', 'M', 1, '2']], ['Hour', NUM]]),
    resourcesMaterials: many(3, [['ResCode', ['R1', 'R2', 3]], ['MatCode', ['K', 'S', 1]], ['Hour', NUM]]),
    activitiesCosts: many(6, [['OperCode', CODE], ['CostCode', ['L', 'M', 'N', 1, '2']], ['Fix', NUM], ['PerVolume', NUM], ['Hour', NUM]]),
    activitiesMaterials: many(4, [['OperCode', CODE], ['MatCode', ['K', 'S', 1]], ['Fix', NUM], ['PerVolume', NUM], ['Hour', NUM]]),
    assigns: many(6, [['OperCode', CODE], ['ResCode', ['R1', 'R2', 3]], ['Number', NUM], ['Load', NUM], ['LoadPlan', NUM], ['VolPlan', NUM]]),
    assignsCosts: many(4, [['OperCode', CODE], ['ResCode', ['R1', 'R2', 3]], ['CostCode', ['L', 'M', 1]], ['Fix', NUM], ['PerVolume', NUM], ['Hour', NUM]]),
    assignsMaterials: many(3, [['OperCode', CODE], ['ResCode', ['R1', 'R2', 3]], ['MatCode', ['K', 'S']], ['Fix', NUM], ['PerVolume', NUM], ['Hour', NUM]]),
    performance: many(4, [['OperCode', CODE], ['ResCode', ['', 'R1', null, 0]], ['CostFact', NUM]]),
    activities: many(4, [['Code', CODE], ['VolPlan', NUM]]),
  };
}
const fuzzActs = () => ['A', 'B', 'C', '1', '2', 'a', 'null'].filter(() => rnd() < 0.8).map(code => ({ code, hours: pick([0, 1, 8, 7.5, 1 / 3, 100]) }));
const costCase = (label, input) => ({ label, input, output: spiderCostRows(input) });
const costCases = [costCase('hand', { tables: hand, acts: handActs }), costCase('formulas', { tables: formulaTables, acts: handActs }),
  costCase('no cost components', { tables: { ...hand, costs: [] }, acts: handActs }), costCase('no activities', { tables: hand, acts: [] }),
  ...Array.from({ length: 60 }, (_, i) => costCase(`fuzz/${i}`, { tables: fuzzTables(), acts: fuzzActs() }))];

// ---- DCF solvers
const FLOWS = [[-100, 110], [-100, 230, -132], [100, 50], [0, 0], [], [0, -5, 0], [-1000, 300, 400, 500], [-100, 0, 0, 0, 200], [100, -250, 155], [-50, 100, -60], [-1, 1e-9],
  [-100, 50, 50, 1e-12], [0, -200, 50, 60, 70, 80], [500, -100, -100, -100, -100, -100, -100], [-10, 25, -15.6], [-1e6, 2e5, 3e5, 4e5, 5e5, -1e5], [3, -1, -1, -1], [-5, 6]];
const DISC = [{ at: 'end', method: 'complex' }, { at: 'start', method: 'complex' }, { at: 'end', method: 'simple' }, { at: 'start', method: 'simple' }];
const irr = FLOWS.flatMap(flows => DISC.map(d => ({ flows, ...d, out: irrSolve(flows, d) })));
const mirr = FLOWS.flatMap(flows => [[10, 12], [0, 0], [8, 5.5], [-20, 300]].map(([fin, re]) => ({ flows, fin, re, rate: mirrSolve(flows, fin, re).rate })));
const payback = FLOWS.concat([[-10, 4, 4, 4, -20, 30], [-1, -1, 3, -2, 1]]).flatMap(flows => ['first', 'last'].map(which => ({ flows, which, at: paybackSolve(flows, { which }).at })));
const periodRates = [0, 8, 12.5, -3, 100].flatMap(a => ['month', 'quarter', 'year'].flatMap(period => ['complex', 'simple'].map(method => ({ a, period, method, rate: periodRate(a, period, method) }))));
const ITEMS = [{ date: '2024-01-31', amount: -100 }, { date: '2024-02-01', amount: 30 }, { date: '2024-12-31', amount: 50.5 }, { date: '2025-03-15', amount: -7 }, { date: '2024-13-02', amount: 1 }, { date: '2026-07-01', amount: 2 }];
const flowsOf = ['month', 'quarter', 'year', 'week'].flatMap(period => [null, '2023-11-05', '2024-02-10'].map(from => ({ items: ITEMS, period, from, out: periodFlows(ITEMS, period, from) })));
const powRnd = E.mulberry32(77), pows = [];
for (let i = 0; i < 2000; i++) { const x = [1 + (powRnd() * 2 - 0.99), powRnd() * 1e6, 1 + powRnd() * 1e-3][i % 3], y = [-Math.floor(powRnd() * 300), Math.floor(powRnd() * 60), 1 / [12, 4, 3, 7, 240][i % 5], powRnd() * 10 - 5][i % 4]; pows.push([x, y, dpow(x, y)]); }
for (const [x, y] of [[0, -1], [0, 0.5], [-2, 0.5], [-2, 3], [1, Infinity], [2, -Infinity], [0.5, Infinity], [NaN, 0], [1, NaN], [Infinity, -2], [-Infinity, 3]]) pows.push([x, y, dpow(x, y)]);
for (const p of pows) p.forEach((v, i) => { if (!Number.isFinite(v)) p[i] = String(v); }); // JSON has no NaN / Infinity

// ---- activityFinance: synthetic inputs and the construction demo with payment milestones
const base = { period: 'year', method: 'complex', at: 'end', payback: 'first', rateBasis: 'period', inv: { rate: 8, capitalise: false, capRate: null }, rec: { rate: 8, capitalise: false, capRate: null }, startIso: '2024-07-15', ddIso: '2024-09-01' };
const synAct = [['A', [{ date: '2024-07-15', amount: -1000, rec: false }, { date: '2024-08-20', amount: -500, rec: false }, { date: '2025-02-01', amount: 900, rec: true }, { date: '2026-01-10', amount: 900, rec: true }]],
  [7, [{ date: '2024-07-20', amount: -10, rec: false }]], ['rec only', [{ date: '2024-10-01', amount: 50, rec: true }, { date: '2024-10-01', amount: 25, rec: true }]],
  ['multi', [{ date: '2024-07-16', amount: -100, rec: false }, { date: '2025-07-16', amount: 230, rec: true }, { date: '2026-07-16', amount: -132, rec: false }]],
  ['late', [{ date: '2024-12-01', amount: -300, rec: false }, { date: '2024-11-01', amount: 400, rec: true }, { date: '2024-12-01', amount: -150, rec: false }]]];
const SETTINGS = [{}, { period: 'month' }, { period: 'quarter', method: 'simple' }, { at: 'start' }, { payback: 'last' }, { rateBasis: 'annual', period: 'month' }, { rateBasis: 'annual', period: 'quarter', method: 'simple' },
  { inv: { rate: 5, capitalise: true, capRate: 3 }, rec: { rate: 0, capitalise: false, capRate: null } }, { inv: { rate: 0, capitalise: false, capRate: null }, rec: { rate: 12, capitalise: true, capRate: null } },
  { ddIso: '2030-01-01' }, { ddIso: '2000-01-01', period: 'week' }, { method: 'other', at: 'other', payback: 'other' }, { rateBasis: 'annual', period: 'year', rec: { rate: 6, capitalise: true, capRate: 9 } }];
const finCase = (label, input) => ({ label, input, output: [...activityFinance(input).values()] });
const finCases = SETTINGS.map((s, i) => finCase(`synthetic/${i}`, { ...base, ...s, acts: synAct }));
{
  const p = E.buildConstruction(), cpm = E.solveCPM(p), ids = p.activities.filter(a => a.dur > 0).map(a => a.id);
  const gen = ids.filter((_, k) => k % 3 === 0).map((id, k) => ({ id, due: '', amount: 40000 + 5000 * k, label: 'M' + k, kind: 'milestone', source: 'generated' }));
  const day = (t) => new Date(Date.UTC(2024, 6, 15) + t * 86400000).toISOString().slice(0, 10);
  gen.forEach((g, k) => { g.due = day(cpm.F[g.id] + 7 * (k % 4)); });
  p.ext = { ...(p.ext || {}), F73: { src: 'project', generated: gen, comps: [{ name: 'Investment', code: 'INV', rate: 1.5 }, { name: 'Receipts', code: 'REC', rate: 2, capitalise: true, capRate: 4 }] } };
  for (const [k, dd, settings] of [['default', 20, undefined], ['monthly', 40, { period: 'month', method: 'complex', at: 'end', payback: 'last', useDiscount: true, rateBasis: 'period' }],
    ['no discount', 0, { period: 'quarter', method: 'simple', at: 'start', payback: 'first', useDiscount: false, rateBasis: 'annual' }]]) {
    p.dataDate = dd; finCases.push(finCase(`construction/${k}`, activityCashFlows(p, cpm, '2024-07-15', settings)));
  }
}

// ---- evaActivities
const ea = (o) => ({ id: 'X', name: 'x', phase: 'P', bac: 1000, earned: 0.4, acwp: 300, complete: false, active: true, es: 2, ef: 12, w0: 0, wEs: 2, wEf: 10, wDd: 6, wMin: 6, hpd: 8, ...o });
const evaHand = [
  { label: 'hand', input: { dd: 6, pf: null, hpd: 8, acts: [ea({}), ea({ id: 2, earned: 1, complete: true }), ea({ id: 3, earned: 0, active: false, acwp: 0 }), ea({ id: 4, earned: 0, active: true }),
    ea({ id: 5, es: 5, ef: 5, wEs: 4, wEf: 4, wMin: 4 }), ea({ id: 6, es: 8, ef: 9, wEs: 7, wEf: 7, wMin: 7 }), ea({ id: 7, acwp: null }), ea({ id: 8, bac: 1e-7, earned: 0.333333 }), ea({ id: 9, wDd: 0, w0: 0, wMin: 2 }),
    ea({ id: 10, earned: 0.5, acwp: 500, bac: 1000, hpd: 7.5 }), ea({ id: 11, earned: 0.2, acwp: 0.0000004 }), ea({ id: 12, es: 20, ef: 30, wEs: 18, wEf: 26, wMin: 6 })] } },
  { label: 'pf', input: { dd: 6, pf: 1.25, hpd: 7, acts: [ea({}), ea({ id: 2, acwp: 0 }), ea({ id: 3, earned: 0.3, acwp: 300, bac: 1000 })] } },
  { label: 'empty', input: { dd: 0, pf: null, hpd: 8, acts: [] } },
].map(c => ({ ...c, output: evaActivities(c.input) }));
{
  const p = E.buildConstruction(), acts = p.activities.filter(a => a.kind !== 'LOE' && a.kind !== 'WBS');
  p.dataDate = 30;
  acts.forEach((a, k) => { if (k < 4) a.status = 'Complete'; else if (k < 9) { a.status = 'Active'; a.remain = Math.max(0, a.dur - 1 - (k % 3)); if (k === 6) a.p6 = { phys: 37.5 }; } });
  p.ext = { ...(p.ext || {}), F34: { archive: [{ id: 1, rows: acts.slice(0, 7).map((a, k) => ({ id: a.id, actualCost: 1000 * (k + 1) + 0.25, resHours: 8 * k })) }] } };
  for (const [label, param] of [['construction/cost', { kind: 'cost' }], ['construction/hours', { kind: 'hours' }], ['construction/volume', { kind: 'volume' }]]) {
    let input = null; const r = evaCompute({ project: p, param, pf: label.endsWith('hours') ? 0.9 : undefined, activityRows: (x) => { input = x; return evaActivities(x); } });
    if (input) evaHand.push({ label, input: JSON.parse(JSON.stringify(input)), output: r.activities });
  }
}

export const costFinanceGolden = () => ({
  'fields-cost.json': { formulas, cases: costCases },
  'fields-finance.json': { irr, mirr, payback, periodRates, periodFlows: flowsOf, pows, cases: finCases },
  'fields-eva.json': { cases: evaHand },
});
