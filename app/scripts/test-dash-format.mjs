// DFS-001..008: the Format block contract (src/dashboard/format.js) and its place in normalizeDescription. Run: npm run test:dash-format
import assert from 'node:assert/strict';
import { normalizeFormat, seriesLook, sortTop, ruleColor, fmtNumber, axisRange, passes, mergeFormat, paintable, dateLabel, tileVars, shapeLabelled, ruleHit, ruleText } from '../src/dashboard/format.js';
import { normalizeDescription } from '../src/dashboard/describe.js';

let n = 0; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; }; const ok = (c, m) => { assert.ok(c, m); n++; };

// trust boundary
eq(normalizeFormat(null), {}, 'null -> {}');
eq(normalizeFormat({ junk: 1, series: { Late: { color: 'red', type: 'pie', width: 99, markers: true } } }), { series: { Late: { width: 6, markers: true } } }, 'bad colour / type dropped, width clamped, unknown key dropped');
eq(normalizeFormat({ series: { Late: { color: '#DC2626', type: 'column' } } }).series.Late, { color: '#DC2626', type: 'column' }, 'series kept');
eq(normalizeFormat({ axes: { y: { min: 0, max: 500, step: -2, number: 'k', title: 'x'.repeat(200) } } }).axes.y, { min: 0, max: 500, number: 'k', title: 'x'.repeat(64) }, 'axis: bad step dropped, title capped');
eq(normalizeFormat({ axes: { y2: { series: ['Late'], max: 10 } } }).axes.y2, { max: 10, series: ['Late'] }, 'second axis');
eq(normalizeFormat({ legend: { position: 'hidden' }, title: { subtitle: 'S', align: 'center' } }), { legend: { position: 'hidden' }, title: { subtitle: 'S', align: 'center' } }, 'legend + title');
eq(normalizeFormat({ rules: [{ when: 'below', at: 5, color: '#DC2626' }, { when: 'between', at: 1, color: '#000000' }, { when: 'x', at: 1, color: '#000000' }] }).rules, [{ when: 'below', at: 5, color: '#DC2626' }], 'rules: between needs to, unknown when refused');
eq(normalizeFormat({ rules: Array.from({ length: 20 }, () => ({ when: 'above', at: 1, color: '#000000' })) }).rules.length, 8, 'rules capped at 8');
eq(normalizeFormat({ sort: { by: 'value' }, top: { n: 5 } }), { sort: { by: 'value', dir: 'desc' }, top: { n: 5, from: 'top', other: true } }, 'sort / top defaults');
eq(normalizeFormat({ top: { n: 999, from: 'bottom', other: false } }).top, { n: 50, from: 'bottom', other: false }, 'top clamped');
eq(normalizeFormat({ tile: { bg: '#FFFFFF', radius: 40, density: 'roomy', shadow: 'yes' } }).tile, { bg: '#FFFFFF', radius: 24, density: 'roomy' }, 'tile look');
eq(normalizeFormat({ interact: { crossFilter: false }, filter: [{ field: 'wbs', op: 'eq', value: '1.2' }, { field: 'x', op: 'like', value: 1 }] }), { interact: { crossFilter: false }, filter: [{ field: 'wbs', op: 'eq', value: '1.2' }] }, 'interaction + filters');
eq(normalizeFormat({ series: {}, axes: {}, legend: {} }), {}, 'empty parts pruned');

// normalizeDescription carries it
const d = normalizeDescription({ id: 't1', form: 'banana', query: { source: 'cost', period: 'week' }, format: { legend: { position: 'bottom' }, bad: 1 } });
ok(d.ok, 'description ok'); eq(d.value.format, { legend: { position: 'bottom' } }, 'description.format normalized');
const d2 = normalizeDescription({ id: 't2', form: 'banana', query: { source: 'cost', period: 'week' } });
ok(d2.ok && !('format' in d2.value), 'no format key when none set');

// helpers
const f = normalizeFormat({ series: { Late: { color: '#DC2626' } }, labels: { show: true }, axes: { y2: { series: ['Cum'] } } });
eq(seriesLook(f, 'Late', 0).color, '#DC2626', 'series colour'); eq(seriesLook(f, 'Early', 1).color, 'var(--c2)', 'palette fallback');
ok(seriesLook(f, 'Early', 1).labels && seriesLook(f, 'Cum', 2).axis === 'y2', 'labels on, y2 series');
const rows = [{ label: 'A', value: 3 }, { label: 'B', value: 9 }, { label: 'C', value: 1 }, { label: 'D', value: 7 }];
eq(sortTop(rows, normalizeFormat({ sort: { by: 'value' }, top: { n: 2 } })).map(r => [r.label, r.value]), [['B', 9], ['D', 7], ['Other', 4]], 'top 2 + Other');
eq(sortTop(rows, normalizeFormat({ sort: { by: 'name', dir: 'desc' } })).map(r => r.label), ['D', 'C', 'B', 'A'], 'sort by name desc');
eq(sortTop(rows, normalizeFormat({ top: { n: 1, from: 'bottom', other: false } })).map(r => r.label), ['C'], 'bottom 1, no Other, order kept');
eq(ruleColor(normalizeFormat({ rules: [{ when: 'below', at: 5, color: '#DC2626' }] }), 3), '#DC2626', 'rule hit'); eq(ruleColor(normalizeFormat({ rules: [{ when: 'below', at: 5, color: '#DC2626' }] }), 6), null, 'rule miss');
const s3 = normalizeFormat({ scale3: { low: '#000000', mid: '#808080', high: '#FFFFFF' } });
eq([ruleColor(s3, 0, 0, 10), ruleColor(s3, 5, 0, 10), ruleColor(s3, 10, 0, 10)], ['#000000', '#808080', '#ffffff'], '3-colour scale');
// F03: the middle colour sits at a value of its own (a number, or the median the editor fills in), not only half way
const s3at = normalizeFormat({ scale3: { low: '#000000', mid: '#808080', high: '#FFFFFF', at: 2 } });
eq([ruleColor(s3at, 2, 0, 10), ruleColor(s3at, 1, 0, 10), ruleColor(s3at, 6, 0, 10), ruleColor(s3at, 10, 0, 10)], ['#808080', '#404040', '#c0c0c0', '#ffffff'], '3-colour scale: mid colour at its own value (2 of 0-10)');
eq(normalizeFormat({ scale3: { low: '#000000', mid: '#808080', high: '#FFFFFF', at: 'x' } }).scale3, { low: '#000000', mid: '#808080', high: '#FFFFFF' }, 'a non-number mid value is dropped');
eq(ruleColor(s3at, 5, 3, 10), ruleColor(s3, 5, 3, 10), 'a mid value outside the data range falls back to half way');
eq(mergeFormat(s3at, { scale3: { at: null } }).scale3, { low: '#000000', mid: '#808080', high: '#FFFFFF' }, 'a null mid value goes back to half way');
eq([fmtNumber(12345, 'k', 1), fmtNumber(2.5e6, 'm'), fmtNumber(0.314, 'pct'), fmtNumber(1234.5, 'auto', 1)], ['12.3k', '2.5m', '31%', '1,234.5'], 'number formats');
eq(axisRange(3, 241), { min: 0, max: 250, step: 50 }, 'nice auto range'); eq(axisRange(3, 241, { min: 0, max: 500 }), { min: 0, max: 500, step: 100 }, 'fixed min/max');
const rf = normalizeFormat({ rules: [{ when: 'below', at: 5, color: '#DC2626' }, { when: 'between', at: 5, to: 10, color: '#D97706' }] });
eq([ruleHit(rf, 3).color, ruleHit(rf, 7).color, ruleHit(rf, 12), ruleText(ruleHit(rf, 7))], ['#DC2626', '#D97706', null, 'between 5 and 10'], 'rule hit and its words');
// options the canvas draws (F01 label position per series, F02 right align and Mmm-yy, F04 border width and shadow kinds)
eq(normalizeFormat({ series: { Late: { pos: 'above', labels: true } }, labels: { position: 'below' }, title: { align: 'right' }, axes: { x: { date: 'mmm-yy' } } }),
  { series: { Late: { labels: true, pos: 'above' } }, labels: { position: 'below' }, axes: { x: { date: 'mmm-yy' } }, title: { align: 'right' } }, 'label positions, right align, Mmm-yy');
eq(seriesLook(normalizeFormat({ series: { Late: { pos: 'above' } }, labels: { position: 'end' } }), 'Late').labelPos, 'above', 'a series position beats the global one');
eq([true, false, 'offset', 'glow'].map(s => normalizeFormat({ tile: { shadow: s } }).tile), [{ shadow: 'soft' }, { shadow: 'none' }, { shadow: 'offset' }, undefined], 'shadow kinds (true = soft)');
eq(normalizeFormat({ tile: { borderWidth: 7, border: '#0A7473' } }).tile, { border: '#0A7473', borderWidth: 2 }, 'border width clamped 0-2');
eq(tileVars({ bg: '#F6FAF9', borderWidth: 2, border: '#0A7473', radius: 12, shadow: 'soft', density: 'roomy' }), { '--surface': '#F6FAF9', '--bd': '2px solid #0A7473', '--sh': '0 10px 24px -14px rgba(0,0,0,.4)', '--r': '12px', '--pad': '14px 18px', '--hd-h': '38px', '--hd-fs': '13.5px', '--fs': '13.5px' }, 'tile tokens');
eq([tileVars({ borderWidth: 0 })['--bd'], tileVars({ border: '#000000' })['--bd'], Object.keys(tileVars(null)).length], ['none', '1px solid #000000', 0], 'no border, colour only, nothing');
const D0 = Date.UTC(2024, 6, 15);
eq([dateLabel(46, 'dd/mm', D0), dateLabel(46, 'mmm', D0), dateLabel(46, 'week', D0), dateLabel(46, 'mmm-yy', D0), dateLabel(0, 'week', D0)], ['30/08', '30-Aug', 'Wk 35', 'Aug-24', 'Wk 29'], 'date formats (ISO week)');
eq(mergeFormat({ series: { Late: { color: '#DC2626' } }, legend: { position: 'top' } }, { series: { Late: { labels: true }, Early: { color: '#000000' } }, legend: null, junk: 1 }),
  { series: { Late: { color: '#DC2626', labels: true }, Early: { color: '#000000' } } }, 'merge: per key, null removes, unknown dropped');
eq(paintable({ legend: { position: 'right' }, filter: [{ field: 'wbs', op: 'eq', value: 'A' }] }), { legend: { position: 'right' } }, 'the painter copies look, not the tile filter');
const lres = { series: [{ name: 'Cost', pts: rows.map((r, i) => ({ t: i, v: r.value, label: r.label })) }, { name: 'BL', pts: rows.map((r, i) => ({ t: i, v: 1, label: r.label })) }] };
const sh = shapeLabelled(lres, normalizeFormat({ sort: { by: 'value' }, top: { n: 2 } }));
eq(sh.series[0].pts.map(p => [p.t, p.label, p.v]), [[0, 'B', 9], [1, 'D', 7], [2, 'Other (2)', 4]], 'top 2 + Other (2) on a result');
eq(sh.series[1].pts.map(p => [p.label, p.v]), [['B', 1], ['D', 1], ['Other (2)', 2]], 'the other series follow the labels');
ok(shapeLabelled(lres, {}) === lres && shapeLabelled({ series: [{ name: 'T', pts: [{ t: 0, v: 1 }] }] }, normalizeFormat({ top: { n: 1 } })).series[0].pts.length === 1, 'no sort: unchanged; a time series keeps its order');
ok(passes({ wbs: '1.2', v: 4 }, [{ field: 'wbs', op: 'eq', value: '1.2' }, { field: 'v', op: 'gt', value: 3 }]) && !passes({ wbs: '1.3' }, [{ field: 'wbs', op: 'in', value: ['1.2'] }]), 'filters');

console.log(`test:dash-format ${n} passed`);
