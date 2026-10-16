// Composable Dashboard (help wave C): pages, elements (Diagram / Histogram / Pie / Tornado / Text / Picture) with name, tag, size, decimals and
// colour, saved layouts, zoom, picture safety. Hand-computed on five activities. The wiring checks read the source of the view and the values.
import fs from 'node:fs';
import * as D from '../src/workspace/logic/dashboardCompose.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));

const project = { name: 'Demo', resources: [{ id: 'R1' }, { id: 'R2' }], ext: {}, activities: [
  { id: 'A', dur: 3, wbs: 'P1', status: 'Complete' }, { id: 'B', dur: 7, wbs: 'P1 / S', status: 'Active' }, { id: 'C', dur: 12, wbs: 'P2' }, { id: 'D', dur: 0, wbs: 'P2' }, { id: 'E', dur: 5 }] };
const ctx = { project, TF: { A: 0, B: 3, C: 7, D: 12, E: 1 }, usage: [{ label: 'R1', util: 66.666 }, { label: 'R2', util: 10 }], tornado: [{ name: 'B', value: 3.14159 }, { name: 'C', value: 1.5 }] };

console.log('state');
eq(D.stateOf(project), { pages: [], layouts: [], zoom: 100 }, 'a project without ext.DASH: no pages (the overview is the default), zoom 100');
let st = D.addPage(D.stateOf(project), 'Risks');
eq(st.pages.map(p => [p.id, p.name, p.elements.length]), [['P1', 'Risks', 0]], 'add page');
for (const ty of D.TYPES) st = D.addElement(st, 'P1', ty);
eq(st.pages[0].elements.map(e => e.id + ':' + e.type), ['E1:diagram', 'E2:histogram', 'E3:pie', 'E4:tornado', 'E5:text', 'E6:picture'], 'all six element types can be added');
ok(D.addElement(st, 'P1', 'nope') === st, 'an unknown type is refused');
st = D.updateElement(st, 'P1', 'E1', { name: 'WBS', tag: 'wbs', w: 9, h: 10, decimals: 7, color: 'red', source: 'zzz' });
const e1 = st.pages[0].elements[0];
eq([e1.name, e1.tag, e1.w, e1.h, e1.decimals, e1.color, e1.source], ['WBS', 'wbs', 4, 120, 4, '#14332C', 'wbs'], 'name / tag kept; size and decimals clamped; a bad colour and source fall back');
st = D.updateElement(st, 'P1', 'E1', { color: '#AA3300', w: 2, h: 300, decimals: 0, source: 'status' });
eq([st.pages[0].elements[0].color, st.pages[0].elements[0].w, st.pages[0].elements[0].source], ['#AA3300', 2, 'status'], 'a good colour, width and source are kept');
st = D.removeElement(st, 'P1', 'E6');
eq(st.pages[0].elements.length, 5, 'remove element');
eq([D.setZoom(st, 10).zoom, D.setZoom(st, 999).zoom, D.setZoom(st, 130).zoom, D.setZoom(st, 'x').zoom], [50, 200, 130, 100], 'zoom clamps to 50..200');
const rt = D.stateOf({ ext: { DASH: JSON.parse(JSON.stringify(st)) } });
eq(rt, st, 'a saved state reads back unchanged');

console.log('layouts');
let ly = D.saveLayout(st, 'Weekly');
ly = D.addPage(ly, 'Extra');
eq(ly.pages.length, 2, 'a second page is added after saving');
ly = D.loadLayout(ly, 'Weekly');
eq([ly.pages.length, ly.layouts.length], [1, 1], 'Load puts the saved pages back (the Extra page is gone)');
eq(D.saveLayout(ly, 'Weekly').layouts.length, 1, 'saving an existing name replaces it');
eq(D.saveLayout(ly, '  ').layouts.length, 1, 'a blank name saves nothing');
eq(D.deleteLayout(ly, 'Weekly').layouts.length, 0, 'delete layout');
ok(D.loadLayout(ly, 'none') === ly, 'an unknown layout changes nothing');
eq(D.removePage(ly, 'P1').pages.length, 0, 'remove page');

console.log('element data');
const el = (type, o) => D.normalizeElement({ type, ...o });
const rowsOf = (type, o, c = ctx) => D.elementData(el(type, o), c).rows;
eq(rowsOf('diagram', { source: 'wbs' }), [{ label: 'P1', value: 2 }, { label: 'P2', value: 2 }, { label: '(no WBS)', value: 1 }], 'diagram by WBS phase: P1 (A, B), P2 (C, D), no WBS (E)');
eq(rowsOf('diagram', { source: 'status' }), [{ label: 'Complete', value: 1 }, { label: 'Active', value: 1 }, { label: 'Not started', value: 3 }], 'diagram by status: 1 complete, 1 active, 3 not started (order of first appearance)');
eq(rowsOf('diagram', { source: 'resources', decimals: 1 }), [{ label: 'R1', value: 66.7 }, { label: 'R2', value: 10 }], 'diagram of resource utilisation, one decimal');
eq(rowsOf('diagram', { source: 'resources', decimals: 0 }).map(r => r.value), [67, 10], 'decimals 0 rounds to whole numbers');
eq(rowsOf('histogram', { source: 'duration' }), [{ label: '0-4', value: 2 }, { label: '5-9', value: 2 }, { label: '10-14', value: 1 }], 'duration histogram, bins of 5 days: A and D, B and E, C');
eq(rowsOf('histogram', { source: 'float' }), [{ label: '0', value: 1 }, { label: '1-5', value: 2 }, { label: '6-10', value: 1 }, { label: '11+', value: 1 }], 'float histogram: 0 (A), 1-5 (B, E), 6-10 (C), 11+ (D)');
eq(D.elementData(el('histogram', { source: 'float' }), { ...ctx, TF: null }).kind, 'empty', 'a float histogram without float data is empty, not zeros');
eq(D.elementData(el('pie', { source: 'status' }), ctx).kind, 'pie', 'a pie keeps its raw counts');
eq(rowsOf('tornado', {}), [{ label: 'B', value: 3.1 }, { label: 'C', value: 1.5 }], 'tornado from the last Monte Carlo run, one decimal');
eq(D.elementData(el('tornado', {}), { ...ctx, tornado: null }), { kind: 'empty', note: 'norun' }, 'a tornado without a run says so');
eq(D.elementData(el('text', { text: '{{name}}: {{activities}} activities, {{resources}} resources, {{complete}} done, {{zzz}}' }), ctx).text, 'Demo: 5 activities, 2 resources, 1 done, {{zzz}}', 'text tokens; an unknown token stays as typed');

console.log('picture safety');
const png = 'data:image/png;base64,iVBORw0KGgo=';
ok(D.pictureOk(png) && D.pictureOk('https://example.com/a.png'), 'a data: image and an https URL are accepted');
ok(!D.pictureOk('javascript:alert(1)') && !D.pictureOk('http://example.com/a.png') && !D.pictureOk('data:text/html;base64,AAAA') && !D.pictureOk('data:image/svg+xml;base64,AAAA') && !D.pictureOk('https://x.com/a b'), 'javascript:, http:, data:text/html, svg and a URL with a space are refused');
ok(!D.pictureOk('data:image/png;base64,' + 'A'.repeat(D.MAX_PICTURE)), 'a picture over the size limit is refused');
eq(el('picture', { picture: 'javascript:1' }).picture, '', 'a refused picture is dropped when the element is normalised');
eq(D.elementData(el('picture', { picture: png }), ctx), { kind: 'picture', src: png }, 'a picture element returns its source');

console.log('wiring');
const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8'), tab = src('../src/views/DashboardTab.jsx'), view = tab + src('../src/views/DashCompose.jsx'), vals = src('../src/state/dashboard.js');
ok(/dash-compose-bar/.test(view) && /dash-page-overview/.test(view) && /dash-add-element/.test(view) && /dash-zoom/.test(view) && /dash-recalc/.test(view) && /dash-layout-save/.test(view), 'the view has the page bar, the overview page, Add element, zoom, Recalculate and Save layout');
ok(/compose/.test(vals) && /setExt\('DASH'/.test(vals), 'dashVals builds d.compose and saves through setExt(DASH)');
ok(/dash-overview/.test(view), 'the existing overview is kept as its own block (default page)');

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
