// Help wave E4, round 2 / report parameters (Spider help: Properties of Report parameters, Properties of Report formula parameter, Version Current / Baseline / Compared).
// Per-parameter name, measure, version, type, cumulative, summarize at the beginning, column width, and formula parameters. Hand-computed. Usage: node scripts/test-help-e4-params.mjs
import * as RG from '../src/workspace/logic/reportGrid.js';
import * as RP from '../src/workspace/logic/reportParams.js';
import * as RT from '../src/workspace/logic/reportTemplates.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const D = RG.epochDay;

// months Jul and Aug 2024; current: 100 over 4 July days + 60 over 30 Jul and 30 Aug => Jul 130, Aug 30
const cur = [{ value: 100, days: [D('2024-07-01'), D('2024-07-02'), D('2024-07-03'), D('2024-07-04')] }, { value: 60, days: [D('2024-07-30'), D('2024-08-30')] }];
// baseline: 90 on 10 Jul; 40 over 28 Jun and 2 Jul => Jul 110, before the report 20
const base = [{ value: 90, days: [D('2024-07-10')] }, { value: 40, days: [D('2024-06-28'), D('2024-07-02')] }];
const grid = RG.periodGrid({ start: '2024-07-01', end: '2024-08-31', unit: 'month' });
const itemsFor = (v) => (v === 'baseline' ? base : v === 'compared' ? [{ value: 7, days: [D('2024-08-05')] }] : cur);
const run = (params, def = {}) => RP.runParams({ ...RG.DEFAULT_DEF, ...def }, params, itemsFor, grid.periods);
const cells = (r, i) => r.lines[i].cells;

console.log('parameters: version, cumulative, summarize, type');
const r1 = run([{ name: 'Now', version: 'current' }, { name: 'Plan', version: 'baseline' }]);
eq(r1.labels.length, 2, 'two period columns');
eq(cells(r1, 0), [130, 30], 'current consumption');
eq(cells(r1, 1), [110, 0], 'baseline consumption (the 20 before the report start is not in the columns)');
eq(r1.lines.map(l => l.name), ['Now', 'Plan'], 'parameter names');
eq(r1.lines.map(l => l.total), [160, 110], 'totals');
eq(cells(run([{ version: 'compared' }]), 0), [0, 7], 'compared version');
eq(cells(run([{ version: 'baseline', cumulative: 'yes' }]), 0), [110, 110], 'cumulative yes');
eq(cells(run([{ version: 'baseline', cumulative: 'yes', summarize: 'yes' }]), 0), [130, 130], 'summarize at start adds the 20 before the report start');
eq(cells(run([{ version: 'baseline', cumulative: 'no' }], { cumulative: true }), 0), [110, 0], 'cumulative no beats the template');
eq(cells(run([{ version: 'baseline', cumulative: 'tpl' }], { cumulative: true }), 0), [110, 110], 'Use template follows the template cumulative');
eq(cells(run([{ version: 'baseline', cumulative: 'tpl', summarize: 'tpl' }], { cumulative: true, summarize: true }), 0), [130, 130], 'summarize Use template follows the template');
eq(cells(run([{ type: 'total' }]), 0), [130, 160], 'type Total is a running total');
eq(cells(run([{ type: 'consumption' }]), 0), [130, 30], 'type Consumption is the spend in the period');

console.log('formula parameters');
const f = run([{ version: 'current' }, { version: 'baseline' }, { kind: 'formula', name: 'Gap', formula: 'P1 - P2' }]);
eq(cells(f, 2), [20, 30], 'P1 - P2');
eq(f.lines[2].total, 50, 'formula total');
eq(cells(run([{ version: 'current' }, { kind: 'formula', formula: 'P1 / 2 + 1' }]), 1), [66, 16], 'precedence and decimals');
eq(cells(run([{ version: 'current' }, { kind: 'formula', formula: '-(P1 - 30) * 2' }]), 1), [-200, 0], 'unary minus and brackets');
eq(cells(run([{ version: 'current' }, { version: 'baseline' }, { kind: 'formula', formula: 'P1 / P2' }]), 2), [130 / 110, 0], 'division by zero gives 0');
eq(cells(run([{ version: 'baseline' }, { kind: 'formula', formula: 'P1', cumulative: 'yes', summarize: 'yes' }]), 1), [130, 130], 'a formula takes cumulative and summarize like a parameter');
ok(RP.checkFormula('P1 +', 2).error === 'syntax', 'trailing operator is a syntax error');
ok(RP.checkFormula('P3 + 1', 2).error === 'unknown', 'a reference to a parameter that is not there');
ok(RP.checkFormula('P1 * (P2', 2).error === 'syntax', 'unclosed bracket');
ok(RP.checkFormula('alert(1)', 2).error === 'syntax', 'no names other than P1..Pn');
ok(RP.checkFormula('', 2).error === 'empty', 'empty formula');
ok(RP.checkFormula('P1 + P2 * 2', 2).ok === true, 'valid formula');
const bad = run([{ version: 'current' }, { kind: 'formula', formula: 'P1 +' }]);
ok(bad.lines[1].error === 'syntax' && bad.lines[1].cells.every(c => c === 0), 'a bad formula shows its error and zeros, never a guess');
const self = run([{ kind: 'formula', formula: 'P1 + 1' }]);
ok(self.lines[0].error === 'unknown', 'a formula cannot read itself (P1 is itself: not yet there)');

console.log('normalize');
eq(RP.normalizeParam({ width: 5 }, 0).width, RP.MIN_WIDTH, 'width floor');
eq(RP.normalizeParam({ width: 9999 }, 0).width, RP.MAX_WIDTH, 'width ceiling');
eq(RP.normalizeParam({ version: 'x', type: 'y', cumulative: 'z' }, 0), { ...RP.normalizeParam({}, 0) }, 'unknown values fall back to the defaults');
eq(RP.normalizeParam({ name: '  ' }, 2).name, 'P3', 'a blank name falls back to P<n>');
eq(RP.normalizeParam({ kind: 'formula', formula: 'P1' }, 1).kind, 'formula', 'formula kind kept');
eq(RP.normalizeParams('nope'), [], 'not a list: empty');
eq(RP.normalizeParams(new Array(40).fill({})).length, RP.MAX_PARAMS, 'a cap on the list');

console.log('baseline version pick');
const cuts = [{ id: 11, ver: 1 }, { id: 12, ver: 2 }, { id: 13, ver: 3 }];
eq(RP.baselineCid(cuts, { version: '2' }), 12, 'the cutoff whose version is the baseline');
eq(RP.baselineCid(cuts, { version: '9' }), null, 'baseline version gone: null');
eq(RP.baselineCid(cuts, null), null, 'no baseline: null');

console.log('template carries the parameters');
const d = RT.normalizeDef({ version: 'baseline', params: [{ name: 'A', version: 'baseline' }, { kind: 'formula', formula: 'P1*2' }], resType: 'material' });
eq(d.version, 'baseline', 'report version Baseline accepted');
eq(d.params.map(p => p.kind || 'measure'), ['measure', 'formula'], 'parameters kept in the definition');
eq(d.resType, 'material', 'resource type filter kept');
eq(RT.normalizeDef({ resType: 'bogus' }).resType, '', 'unknown resource type dropped');
eq(RT.normalizeDef({}).params, [], 'no parameters by default');

console.log('standard templates');
const std = RT.STARTERS.filter(t => t.standard).map(t => t.name);
eq(std, ['Total Cost', 'All Cost Components', 'All Materials', 'All Resources - Quantity', 'All Resources - Resource-Hours', 'Resources - Overloads'], 'the six standard templates of the help, in the help order');
const ov = RT.STARTERS.find(t => t.name === 'Resources - Overloads');
ok(ov && ov.target && ov.target.tab === 'stats', 'Resources - Overloads is a table report from the Stats overload list (no diagram)');
eq(RT.STARTERS.find(t => t.name === 'All Materials').def.resType, 'material', 'All Materials lists the material resources');

const items = [
  { key: '1', act: 'A', name: 'a', wbs: '', res: 'M1', resName: 'Sand', rtype: 'material', ro: 0, value: 10, days: [D('2024-07-01')], at: D('2024-07-01') },
  { key: '2', act: 'A', name: 'a', wbs: '', res: 'L1', resName: 'Crew', rtype: 'labour', ro: 1, value: 5, days: [D('2024-07-01')], at: D('2024-07-01') },
];
const placed = RG.place(items, grid.periods);
const rep = RG.report({ ...RG.DEFAULT_DEF, object: 'resources', groupBy: 'none', resType: 'material', fields: ['id'] }, placed, grid.periods);
eq(rep.lines.filter(l => l.kind === 'row').map(l => l.id), ['M1'], 'resType material keeps only material resources');
eq(RG.report({ ...RG.DEFAULT_DEF, object: 'resources', groupBy: 'none', fields: ['id'] }, placed, grid.periods).lines.filter(l => l.kind === 'row').length, 2, 'no filter keeps all');

console.log('parameters wizard and sorting');
{
  const wz = RP.wizardParams([{ id: 'M1', name: 'Concrete' }, { id: 'M2', name: 'Cement' }], { measures: ['hours', 'cost'], type: 'total', version: 'baseline', labels: { hours: 'Quantity', cost: 'Cost' } });
  eq(wz.map(p => p.name), ['Concrete Quantity', 'Concrete Cost', 'Cement Quantity', 'Cement Cost'], 'one parameter per object and measure, object by object');
  eq([wz[0].res, wz[0].type, wz[0].version], [['M1'], 'total', 'baseline'], 'the wizard sets object, type and version');
  const run = RP.runParams({ cumulative: false }, wz.slice(0, 1), () => items, grid.periods);
  eq(run.lines[0].total, 10, 'a parameter limited to M1 counts only M1');
  const run2 = RP.runParams({ cumulative: false }, [{ measure: 'hours' }], () => items, grid.periods);
  eq(run2.lines[0].total, 15, 'no object limit counts all resources');
  const mixed = [{ name: 'b-cost', res: ['B'], measure: 'cost' }, { name: 'a-qty', res: ['A'], measure: 'hours' }, { name: 'b-qty', res: ['B'], measure: 'hours' }, { name: 'a-cost', res: ['A'], measure: 'cost' }];
  eq(RP.sortParams(mixed, ['object', 'measure']).params.map(p => p.name), ['a-cost', 'a-qty', 'b-cost', 'b-qty'], 'sorted by object, then measure (alphabetical)');
  eq(RP.sortParams(mixed, ['measure', 'object']).params.map(p => p.name), ['a-cost', 'b-cost', 'a-qty', 'b-qty'], 'the sequence of steps decides which attribute groups');
  eq(RP.sortParams(mixed, ['object', 'measure'], true).params.map(p => p.name), ['b-qty', 'b-cost', 'a-qty', 'a-cost'], 'Downward reverses the order');
  eq(RP.sortParams([...mixed, { kind: 'formula', formula: 'P1' }], ['object']).error, 'formula', 'sorting is refused with a formula parameter');
}

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
