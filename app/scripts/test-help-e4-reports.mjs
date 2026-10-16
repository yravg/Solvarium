// Help wave E4 / reports (Spider help: Report Template properties, Report Template Table, Standard Report Templates).
// Period modes (whole / dates / start to data date / shift from data date / data date to the end), blank rows and columns removed, Total and Intermediate
// columns, total-only report, the Standard flag and the standard templates. Hand-computed. Usage: node scripts/test-help-e4-reports.mjs
import * as RG from '../src/workspace/logic/reportGrid.js';
import * as RT from '../src/workspace/logic/reportTemplates.js';
import * as SP from '../src/workspace/logic/reportSpan.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));

console.log('period modes: project 2024-07-15..2024-08-30, data date 2024-07-22');
const ctx = { projStart: '2024-07-15', projEnd: '2024-08-30', dataDate: '2024-07-22' };
eq(SP.MODES, ['whole', 'dates', 'toDataDate', 'shift', 'fromDataDate'], 'five modes of the help');
eq(SP.resolveSpan({ mode: 'whole' }, ctx), { start: '2024-07-15', end: '2024-08-30' }, 'No (whole project)');
eq(SP.resolveSpan({ mode: 'dates', start: '2024-07-20', end: '2024-07-31' }, ctx), { start: '2024-07-20', end: '2024-07-31' }, 'Yes: the typed dates');
eq(SP.resolveSpan({ mode: 'dates' }, ctx), { start: '2024-07-15', end: '2024-08-30' }, 'Yes with no dates: whole project');
eq(SP.resolveSpan({ mode: 'toDataDate' }, ctx), { start: '2024-07-15', end: '2024-07-22' }, 'From start to data date');
eq(SP.resolveSpan({ mode: 'fromDataDate' }, ctx), { start: '2024-07-22', end: '2024-08-30' }, 'From data date to the end');
eq(SP.resolveSpan({ mode: 'shift', unit: 'week', shiftStart: -1, shiftEnd: 2 }, ctx), { start: '2024-07-15', end: '2024-08-05' }, 'shift -1 week .. +2 weeks from the data date');
eq(SP.resolveSpan({ mode: 'shift', unit: 'month', shiftStart: 0, shiftEnd: 1 }, ctx), { start: '2024-07-22', end: '2024-08-22' }, 'shift 0 .. +1 month');
eq(SP.resolveSpan({ mode: 'shift', unit: 'day', shiftStart: 2, shiftEnd: 5 }, ctx), { start: '2024-07-24', end: '2024-07-27' }, 'shift in days');
eq(SP.resolveSpan({ mode: 'bogus' }, ctx), { start: '2024-07-15', end: '2024-08-30' }, 'unknown mode: whole project');
eq(SP.resolveSpan({ mode: 'toDataDate' }, { projStart: '2024-07-15', projEnd: '2024-08-30' }), { start: '2024-07-15', end: '2024-08-30' }, 'no data date: whole project');

console.log('blank rows and columns, Total and Intermediate columns');
const grid = RG.periodGrid({ start: '2024-07-15', end: '2024-07-28', unit: 'week' }); // 2 weeks
eq(grid.periods.length, 2, 'two week periods');
const it = (act, series) => ({ act, name: act, wbs: 'W1', res: 'R', resName: 'R', ro: 0, value: series.reduce((a, b) => a + b, 0), series, dur: 5, s: null, f: null });
const def = (o) => RT.normalizeDef({ object: 'activities', groupBy: 'none', unit: 'week', fields: ['id'], ...o });
const run = (placed, o) => { const d = def(o); return RG.report(d, placed, grid.periods); };
const A = it('A', [10, 0]), B = it('B', [0, 0]), C = it('C', [0, 5]);
let r = run([A, B, C], {});
eq(r.lines.filter(l => l.kind === 'row').map(l => l.key.split('\u0000')[0]), ['A', 'B', 'C'], 'default keeps the blank row B');
r = run([A, B, C], { deleteBlankRows: true });
eq(r.lines.filter(l => l.kind === 'row').map(l => l.key.split('\u0000')[0]), ['A', 'C'], 'Delete blank rows drops B');
eq(r.labels.length, 2, 'both columns still have data');
r = run([A, B], { deleteBlankRows: true, deleteBlankCols: true });
eq(r.labels.length, 1, 'Delete blank columns drops week 2');
eq(r.lines.find(l => l.kind === 'row').cells, [10], 'row A has one cell');
eq(r.lines.find(l => l.kind === 'grand').cells, [10], 'grand total line cut the same');
eq(r.lines.find(l => l.kind === 'grand').total, 10, 'total unchanged');
r = run([A, C], { showIntermediate: false });
eq(r.labels, [], 'Intermediate off: no period columns');
eq(r.lines.find(l => l.kind === 'grand').cells, [], 'Intermediate off: no cells');
eq(r.lines.find(l => l.kind === 'grand').total, 15, 'Intermediate off: the total stays 15');
r = run([A, C], { showTotal: false });
ok(r.lines.every(l => l.cells === null || l.total === undefined), 'Total off: no total on any line');
eq(RG.tableRows(r, def({ showTotal: false }))[0], ['id', ...r.labels], 'Total off: no Total heading');
eq(RG.tableRows(run([A, C], { showIntermediate: false }), def({ showIntermediate: false }))[0], ['id', 'Total'], 'Intermediate off: id and Total only');
const n = RT.normalizeDef({ showTotal: false, showIntermediate: false });
eq([n.showTotal, n.showIntermediate], [true, false], 'both off is refused: Total comes back on');
r = run([A, B, C], { totalOnly: true });
eq(r.lines.map(l => l.kind), ['grand'], 'Total only: one grand line');
eq(r.lines[0].total, 15, 'grand 15');

console.log('definition fields');
const d0 = RT.normalizeDef({});
eq([d0.span.mode, d0.version, d0.askSpan, d0.deleteBlankRows, d0.deleteBlankCols, d0.showTotal, d0.showIntermediate, d0.totalOnly], ['whole', 'current', false, false, false, true, true, false], 'defaults leave a report as it was');
const d1 = RT.normalizeDef({ span: { mode: 'shift', shiftStart: '-2', shiftEnd: 900 }, version: 'compared', askSpan: 1 });
eq([d1.span.mode, d1.span.shiftStart, d1.span.shiftEnd, d1.version, d1.askSpan], ['shift', -2, 400, 'compared', true], 'shift clamped to +-400, version and prompt kept');
eq(RT.normalizeDef({ version: 'zz', span: { mode: 'x' } }).version, 'current', 'unknown version -> current');

console.log('standard templates');
const std = RT.STARTERS.filter(t => t.standard);
eq(std.map(t => t.name), ['Total Cost', 'All Cost Components', 'All Materials', 'All Resources - Quantity', 'All Resources - Resource-Hours', 'Resources - Overloads'], 'the six standard templates of the help');
ok(std.every(t => t.kind === 'report' && t.builtin), 'standard ones are built-in report templates');
eq(std[0].def.totalOnly, true, 'Total Cost is a total only');
eq(std[2].def.measure, 'hours', 'Resource-Hours uses hours');
eq(std[2].def.object, 'resources', 'Resource-Hours is by resource');
ok(!RT.STARTERS.filter(t => !t.standard).some(t => t.standard), 'the older starters are not standard');

console.log(fails ? `FAIL ${fails}` : 'all green');
process.exit(fails ? 1 : 0);
