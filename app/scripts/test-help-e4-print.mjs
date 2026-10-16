// Help wave E4 / print (Spider help: Print setup, Print Templates Table): Right table part, Last vertical column of pages, Diagrams on pages.
// Hand-computed on A3 landscape (1587 x 1122 px), margins 10 mm (37 px), no header or footer text: the sheet inside the margins is 1511 x 1046 px.
// Usage: node scripts/test-help-e4-print.mjs   (npm run test:help-e4-print)
import * as PS from '../src/workspace/logic/printSetup.js';
import * as PM from '../src/workspace/logic/printModel.js';
import { printView } from '../src/workspace/logic/printView.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const base = { header: { left: '', center: '', right: '' }, footer: { left: '', center: '', right: '' } };
const setup = (more) => PS.normalizeSetup({ ...base, ...(more ? { more } : {}) });
const rows = (n) => new Array(n).fill(20), kinds = (n) => new Array(n).fill('act');
const plan = (more, c) => PS.planPages(setup(more), { tableW: 320, chartW: 3000, headH: 46, rows: rows(10), kinds: kinds(10), ...c });

console.log('sheet');
eq([PS.printable(setup()).w, PS.printable(setup()).h], [1511, 1046], 'printable 1511 x 1046');

console.log('normalize: new fields');
eq(setup({ rightCols: ['tf', 'zz', 'sd', 'tf'] }).more.rightCols, ['tf', 'sd'], 'rightCols: known keys, once each, in order');
eq(setup({ rightCols: [] }).more, undefined, 'an empty list is the default: no more block');
eq(setup().more, undefined, 'plain setup has no more');

console.log('right table part');
let p = plan({});
eq(p.across, [{ from: 0, to: 1191 }, { from: 1191, to: 2382 }, { from: 2382, to: 3000 }], 'no right part: room 1511 - 320 = 1191, 3 page columns');
ok(p.pages.every(x => !x.right), 'no page carries a right part');
p = plan({ rightCols: ['tf'] }, { rightW: 100 });
eq(p.across, [{ from: 0, to: 1091 }, { from: 1091, to: 2182 }, { from: 2182, to: 3000 }], 'right part 100 px on every page column: room 1091');
ok(p.pages.every(x => x.right), 'every page has the right part');
p = plan({ rightCols: ['tf'], print: { right: false } }, { rightW: 100 });
eq(p.across.length, 3, 'Right table part off: room is 1191 again');
ok(p.pages.every(x => !x.right), 'and no page has it');

console.log('last vertical column of pages');
p = plan({ rightCols: ['tf'], print: { lastColumn: true } }, { rightW: 100 });
eq(p.across, [{ from: 0, to: 1191 }, { from: 1191, to: 2382 }, { from: 2382, to: 3000 }], 'only the last column reserves 100 px: the first two keep 1191');
eq(p.pages.map(x => !!x.right), [false, false, true], 'the right part is on the last page column only');
p = plan({ rightCols: ['tf'], print: { lastColumn: true } }, { rightW: 100, chartW: 2300 });
eq(p.across, [{ from: 0, to: 1191 }, { from: 1191, to: 2300 }, { from: 2300, to: 2300 }], '1109 left does not fit with 100 px beside it (1091): a page with the right part alone follows');
eq(p.pages.map(x => !!x.right), [false, false, true], 'right part on the extra page only');

console.log('diagrams on pages');
const K = 49, dp = (pages, c) => plan({ diagrams: { print: true, pages } }, { rows: rows(K), kinds: kinds(K), chartW: 1000, panelsH: 120, ...c });
eq(dp('every').down.map(d => [d.r0, d.r1]), [[0, 44], [44, 49]], 'every page: 120 px off the 1000 px band, 44 rows (880) per band');
ok(dp('every').pages.every(x => x.panels), 'every page shows the diagrams');
eq(dp('first').down.map(d => [d.r0, d.r1]), [[0, 44], [44, 49]], 'first page: band 1 holds 44 rows');
eq(dp('first').pages.map(x => !!x.panels), [true, false], 'diagrams on page 1 only');
eq(dp('last').down.map(d => [d.r0, d.r1]), [[0, 49], [49, 49]], 'last page: 980 + 120 > 1000, so a page of diagrams follows the 49 rows');
eq(dp('last').pages.map(x => !!x.panels), [false, true], 'diagrams on the last page only');
eq(dp('new').down.map(d => [d.r0, d.r1]), [[0, 49], [49, 49]], 'new page: diagrams after the table');
eq(dp('last', { rows: rows(10), kinds: kinds(10) }).pages.length, 1, 'last, with room: the diagrams share the last page with the rows');
ok(dp('last', { rows: rows(10), kinds: kinds(10) }).pages[0].panels, 'and that page shows them');
eq(plan({ diagrams: { print: false, pages: 'every' } }, { panelsH: 120, rows: rows(K), kinds: kinds(K) }).down.length, 1, 'Print diagrams off: no space taken');
eq(plan({ diagrams: { print: true } }, { rows: rows(K), kinds: kinds(K) }).down.length, 1, 'no diagrams in the model: nothing reserved');

console.log('the model and the page');
const proj = { activities: [{ id: 'A', name: 'A', dur: 3, wbs: 'W1' }, { id: 'B', name: 'B', dur: 2, wbs: 'W1', preds: [{ id: 'A', type: 'FS', lag: 0 }] }] };
const cpm = { S: { A: 0, B: 3 }, F: { A: 3, B: 5 }, TF: { A: 0, B: 2 }, makespan: 5 };
const v = printView(proj, cpm, setup({ rightCols: ['tf', 'fd'] }), { layouts: [], day0: 19919 });
eq(v.right.map(c => c.key), ['tf', 'fd'], 'printView resolves the right columns');
const m = PM.ganttModel(proj, cpm, { day0: 19919, title: 'P', ppd: 6, right: v.right, panels: [{ title: 'Cost', h: 60, paths: [{ d: 'M0,10L30,20', color: '#123456' }] }] });
eq(m.rightCols.map(c => c.label), ['TF', 'Finish'], 'model: right column headings');
eq(m.rows[1].rcells, ['0', '2024-07-18'], 'model: activity A has float 0 and finishes on day 3 = 2024-07-18');
eq(m.rows[0].rcells, ['', ''], 'model: group row has blank right cells');
eq(PM.plan(m, setup({ rightCols: ['tf', 'fd'], diagrams: { print: true } })).pages.map(x => [!!x.right, !!x.panels]), [[true, true]], 'plan reserves both and flags the one page');
const svg = PM.renderPage(m, PM.plan(m, setup({ rightCols: ['tf', 'fd'], diagrams: { print: true } })), PM.plan(m, setup({ rightCols: ['tf', 'fd'], diagrams: { print: true } })).pages[0], setup({ rightCols: ['tf', 'fd'], diagrams: { print: true } }));
ok(/>Finish</.test(svg) && />TF</.test(svg), 'svg: right headings drawn');
ok(/stroke="#123456"/.test(svg), 'svg: the diagram is drawn');
const plainSvg = PM.renderPage(PM.ganttModel(proj, cpm, { day0: 19919, title: 'P', ppd: 6 }), PM.plan(PM.ganttModel(proj, cpm, { day0: 19919, title: 'P', ppd: 6 }), setup()), { n: 1, from: 0, to: 30, r0: 0, r1: 3, legend: true }, setup());
ok(!/>Finish</.test(plainSvg), 'a plain setup draws no right part');

console.log(fails ? 'FAIL ' + fails : 'all green');
process.exit(fails ? 1 : 0);
