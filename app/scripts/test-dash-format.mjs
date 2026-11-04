// DFS-001..008: the Format block contract (src/dashboard/format.js) and its place in normalizeDescription. Run: npm run test:dash-format
import assert from 'node:assert/strict';
import { normalizeFormat, seriesLook, sortTop, ruleColor, fmtNumber, axisRange, passes } from '../src/dashboard/format.js';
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
eq([fmtNumber(12345, 'k', 1), fmtNumber(2.5e6, 'm'), fmtNumber(0.314, 'pct'), fmtNumber(1234.5, 'auto', 1)], ['12.3k', '2.5m', '31%', '1,234.5'], 'number formats');
eq(axisRange(3, 241), { min: 0, max: 250, step: 50 }, 'nice auto range'); eq(axisRange(3, 241, { min: 0, max: 500 }), { min: 0, max: 500, step: 100 }, 'fixed min/max');
ok(passes({ wbs: '1.2', v: 4 }, [{ field: 'wbs', op: 'eq', value: '1.2' }, { field: 'v', op: 'gt', value: 3 }]) && !passes({ wbs: '1.3' }, [{ field: 'wbs', op: 'in', value: ['1.2'] }]), 'filters');

console.log(`test:dash-format ${n} passed`);
