// Wave D / print (Spider help: Print, Print preview, Print setup, Print Templates Table): print scale 50-1000 %, title / subtitle, 1-5 header and footer lines with
// the pages they show on, pagination styles, left table part / graphic part / left part on the first column only, logo corner and pages, legend pages, page note,
// and the Print Templates Table row. Hand-computed: A3 landscape = 1587 x 1122 px at 96 dpi with 0 margins (floor(420 x 96 / 25.4), floor(297 x 96 / 25.4)).
// Every default keeps today's output byte for byte. Usage: node scripts/test-print-setup.mjs   (npm run test:print-setup)
import * as PS from '../src/workspace/logic/printSetup.js';
import * as PM from '../src/workspace/logic/printModel.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const blank = { left: '', center: '', right: '' };
const base = { ...PS.DEFAULT_SETUP, margins: { top: 0, right: 0, bottom: 0, left: 0 }, header: blank, footer: blank, paper: 'A3', orientation: 'landscape', legendLast: false };
const content = { tableW: 320, chartW: 3000, headH: 46, rows: Array(10).fill(20), kinds: Array(10).fill('act'), legendH: 0 };

console.log('defaults are untouched');
{
  const n = PS.normalizeSetup(base);
  ok(!('more' in n), 'no new key in a plain setup');
  eq(PS.printable(base), { w: 1587, h: 1122 }, 'A3 landscape, no margins, no bands');
  eq(PS.planPages(base, content).count, 3, 'scale 100 %: room 1267, 3 columns');
}

console.log('print scale 50-1000 %');
eq(PS.normalizeSetup({ more: { scalePct: 10 } }).more.scalePct, 50, 'below 50 -> 50');
eq(PS.normalizeSetup({ more: { scalePct: 5000 } }).more.scalePct, 1000, 'above 1000 -> 1000');
ok(!('more' in PS.normalizeSetup({ more: { scalePct: 'x' } })), 'junk -> default 100, nothing stored');
ok(!('more' in PS.normalizeSetup({ more: { scalePct: 100 } })), '100 is the default, nothing stored');
{
  const p2 = PS.planPages({ ...base, more: { scalePct: 200 } }, content);
  eq([p2.scale, p2.room, p2.across.length], [2, 473.5, 7], '200 %: room 1587/2 - 320 = 473.5, 7 columns');
  const p5 = PS.planPages({ ...base, more: { scalePct: 50 } }, content);
  eq([p5.scale, p5.room, p5.across.length], [0.5, 2854, 2], '50 %: room 2854, 2 columns');
  eq(PS.planPages({ ...base, fit: { mode: 'pages', n: 1 }, more: { scalePct: 200 } }, content).scale, PS.planPages({ ...base, fit: { mode: 'pages', n: 1 } }, content).scale, 'Fit to pages wins over a stored scale');
}

{
  const tall = { ...content, rows: Array(100).fill(20), kinds: Array(100).fill('act') };
  const v1 = PS.planPages({ ...base, fit: { mode: 'pages', n: 9 }, more: { fitV: 1 } }, tall);
  ok(Math.abs(v1.scale - 1122 / 2046) < 1e-9, 'fit to 1 page high: scale 1122 / (46 + 2000)');
  eq(PS.planPages({ ...base, fit: { mode: 'pages', n: 9 }, more: { fitV: 1 } }, content).scale, 1, 'a short sheet is never enlarged');
  ok(!('more' in PS.normalizeSetup({ more: { fitV: 0 } })), 'fitV 0 = free, nothing stored');
}

console.log('title, subtitle, header and footer lines');
{
  const hdr = { left: 'a', center: '', right: '' };
  eq(PS.printable({ ...base, header: hdr }).h, 1092, 'one header line = 8 mm (unchanged): 289 mm');
  eq(PS.printable({ ...base, header: hdr, more: { headerMore: [blank, blank] } }).h, 1031, 'three header lines = 24 mm: 273 mm');
  eq(PS.printable({ ...base, more: { title: 'T' } }).h, 1092, 'a title takes 8 mm');
  eq(PS.printable({ ...base, more: { title: 'T', subtitle: 'S' } }).h, 1062, 'title + subtitle 16 mm: 281 mm');
  eq(PS.normalizeSetup({ more: { headerMore: [blank, blank, blank, blank, blank, blank] } }).more.headerMore.length, 4, 'at most 5 lines: 4 more');
  eq(PS.hfCount(PS.normalizeSetup({ header: { left: 'x' }, more: { headerMore: [blank] } }), 'header'), 2, 'line count');
  eq([PS.showOn('all', 3, 5), PS.showOn('first', 1, 5), PS.showOn('first', 2, 5), PS.showOn('firstlast', 5, 5), PS.showOn('firstlast', 3, 5), PS.showOn('firstlast', 1, 1)], [true, true, false, true, false, true], 'Show on pages');
  const s = PS.normalizeSetup({ header: { left: 'L1', center: '', right: '' }, more: { headerMore: [{ left: 'L2', center: 'C2', right: 'R2' }], headerPages: 'first' } });
  eq(PS.hfLines(s, 'header', 1, 4).map(l => l.left), ['L1', 'L2'], 'both lines on the first page');
  eq(PS.hfLines(s, 'header', 2, 4), [], 'none on page 2');
  eq(PS.titleLines(PS.normalizeSetup({ more: { title: 'T', subtitle: 'S', titleFirstOnly: true } }), 1), ['T', 'S'], 'titles on page 1');
  eq(PS.titleLines(PS.normalizeSetup({ more: { title: 'T', subtitle: 'S', titleFirstOnly: true } }), 2), [], 'first page only');
  eq(PS.titleLines(PS.normalizeSetup({ more: { title: 'T' } }), 7), ['T'], 'every page by default');
}

console.log('pagination styles');
{
  const pg = (o) => PS.normalizeSetup({ more: { pagination: o } });
  const page = { n: 6, ri: 1, ci: 2 };
  eq(PS.pageLabel(pg({ throughout: true }), page, 9), '6', 'throughout');
  eq(PS.pageLabel(pg({ matrix: true }), page, 9), '2 - 3', 'matrix: row 2, column 3');
  eq(PS.pageLabel(pg({ matrix: true, throughout: true }), page, 9), '2 - 3 (6)', 'both, the way the help writes it');
  eq(PS.pageLabel(pg({ matrix: true, throughout: true, total: true }), page, 9), '2 - 3 (6) of 9', 'and the total');
  eq(PS.pageLabel(pg({ total: true }), page, 9), 'of 9', 'total alone');
  eq(PS.pageLabel(PS.normalizeSetup({}), page, 9), '', 'off by default');
}

console.log('left table part, graphic part, left part on the first column only');
{
  const noLeft = PS.planPages({ ...base, more: { print: { left: false } } }, content);
  eq([noLeft.room, noLeft.across.length], [1587, 2], 'no left part: room 1587, 2 columns');
  const noG = PS.planPages({ ...base, more: { print: { graphic: false } } }, content);
  eq([noG.across, noG.count], [[{ from: 0, to: 0 }], 1], 'no graphic part: one column, nothing to cut');
  const c2 = { ...content, chartW: 2800 };
  eq(PS.planPages(base, c2).across.length, 3, 'default 2800 px: 3 columns');
  const lf = PS.planPages({ ...base, more: { print: { leftFirstOnly: true } } }, c2);
  eq(lf.across.map(a => [a.from, a.to]), [[0, 1267], [1267, 2800]], 'left part on the first column only: later columns hold 1587 px');
  eq(lf.pages.map(p => !!p.noTable), [false, true], 'the second page has no table');
  ok(PS.planPages(base, c2).pages.every(p => !('noTable' in p)), 'default pages carry no noTable key');
}

console.log('logo corner and pages, legend, note, diagrams');
{
  const m = PS.normalizeSetup({ more: { logoCorner: 'br', logoPages: 'first', legendPages: 'all', note: 'Draft', diagrams: { print: true, visibleOnly: false, pages: 'last' } } }).more;
  eq([m.logoCorner, m.logoPages, m.legendPages, m.note, m.diagrams], ['br', 'first', 'all', 'Draft', { print: true, visibleOnly: false, pages: 'last' }], 'stored');
  eq(PS.normalizeSetup({ more: { logoCorner: 'zz', logoPages: 'q', legendPages: 'x', diagrams: { pages: 'q' } } }).more, undefined, 'unknown choices fall back to the defaults, nothing stored');
  eq(PS.normalizeSetup({ more: { note: 'x'.repeat(500) } }).more.note.length, 200, 'note is cut at 200');
  eq(PS.normalizeSetup({ more: { legendMode: 'manual', legendItems: [{ text: 'Resources', color: '#ff8800' }, { text: 'bad', color: 'red' }, { text: '' }] } }).more.legendItems, [{ text: 'Resources', color: '#ff8800' }], 'manual legend: valid #rrggbb colours and a text only');
  eq(PS.legendFor(PS.normalizeSetup({}), [{ label: 'Critical', color: '#C2410C' }]), [{ label: 'Critical', color: '#C2410C' }], 'default legend is the standard one');
  eq(PS.legendFor(PS.normalizeSetup({ more: { legendMode: 'manual', legendItems: [{ text: 'Resources', color: '#ff8800' }] } }), [{ label: 'Critical', color: '#C2410C' }]), [{ label: 'Resources', color: '#ff8800' }], 'manual legend replaces it');
}

console.log('pages on the sheet (HTML)');
{
  const model = { title: 'M', cols: [{ label: 'ID', w: 60 }, { label: 'Activity', w: 220 }], rows: [{ kind: 'act', h: 20, cells: ['A', 'a'], bar: { x: 0, w: 10, color: '#000' } }], top: [], bottom: [], chartW: 100, headH: 46, legend: [{ label: 'Critical', color: '#C2410C' }] };
  const plain = PS.normalizeSetup(PS.DEFAULT_SETUP), pl = PM.plan(model, plain);
  const html = PM.printHtml(model, pl, plain, { project: 'T', date: 'd', datadate: 'dd' });
  ok(!/class="ti"|class="nt"|class="pn"/.test(html), 'default page has no title, note or page number element');
  const s2 = PS.normalizeSetup({ ...PS.DEFAULT_SETUP, more: { title: 'My title', subtitle: 'Sub', note: 'A note', pagination: { throughout: true } } });
  const h2 = PM.printHtml(model, PM.plan(model, s2), s2, { project: 'T', date: 'd', datadate: 'dd' });
  ok(h2.includes('class="ti"') && h2.includes('My title') && h2.includes('Sub'), 'title and subtitle band');
  ok(h2.includes('A note'), 'page note');
  ok(/class="pn"[^>]*>1</.test(h2), 'page number 1');
  const s3 = PS.normalizeSetup({ ...PS.DEFAULT_SETUP, more: { print: { left: false } } });
  const svg = PM.renderPage(model, PM.plan(model, s3), PM.plan(model, s3).pages[0]);
  ok(!svg.includes('>Activity<'), 'no left part: the table header is not drawn');
  const s4 = PS.normalizeSetup({ ...PS.DEFAULT_SETUP, more: { legendPages: 'first' }, legendLast: true });
  ok(PM.plan(model, s4).pages[0].legend === true, 'legend on the first page');
}

console.log('Print Templates Table row');
{
  const s = PS.normalizeSetup({ ...PS.DEFAULT_SETUP, more: { title: 'T', subtitle: 'S', scalePct: 150, pagination: { matrix: true }, print: { leftFirstOnly: true }, logoCorner: 'tr' } });
  const row = PS.templateRow(s);
  eq([row.title, row.subtitle, row.scale, row.matrixOff, row.throughOff, row.leftFirstOnly, row.logoCorner, row.printLeft, row.printGraphic], ['T', 'S', 150, false, true, true, 'tr', true, true], 'columns of the table');
  eq([row.upperLeft, row.upperRight, row.lowerLeft, row.lowerRight], ['{project}', '{date}', '', ''], 'corners = the first header and footer line');
  const back = PS.applyTemplateRow(s, { title: 'New', scale: 400, throughOff: false, upperLeft: 'X' });
  eq([back.more.title, back.more.scalePct, back.more.pagination.throughout, back.header.left], ['New', 400, true, 'X'], 'edit a cell, get the setup back');
  eq(PS.TEMPLATE_COLUMNS.length, 27, 'one column per column of the help table (without Code, Name, Notes, Identifier, user fields)');
}

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
