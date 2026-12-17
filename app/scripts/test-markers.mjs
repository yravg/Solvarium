// Wave C step 2: Gantt markers (Spider help "Markers", "Marker Table", "Marker properties"): a dated vertical line, or a hatched bar when a finish
// date-time is set, optionally recurring, with line type, hatching, thickness, density, colour and a display switch. Pure logic, hand-computed.
// Usage: node scripts/test-markers.mjs
import assert from 'node:assert/strict';
import * as M from '../src/analysis/gantt/markers.js';
import { normalizeSettings } from '../src/analysis/gantt/settings.js';
import wc from '../src/i18n/ws/wc.json' with { type: 'json' };

let n = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m + ` [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`); n++; };
const ok = (c, m) => { assert.ok(c, m); n++; };
const D0 = Date.UTC(2024, 6, 15); // Monday 15 Jul 2024, 00:00 UTC = day 0
const mk = (o) => M.normalizeMarker({ code: 'M1', start: '2024-07-17T12:00', ...o });

// defaults
const d = M.normalizeMarker({});
eq([d.line, d.hatch, d.thickness, d.density, d.display, d.repeat], ['solid', 'none', 1, 5, true, null], 'defaults: solid line, no hatching, thickness 1, density 5, shown, no recurrence');
eq(M.normalizeMarker({ line: 'zigzag', hatch: 'x', thickness: 99, density: 0, repeat: { every: 0, unit: 'fortnight' } }).repeat, null, 'a repeat with an unknown unit or every < 1 is dropped');
eq([M.normalizeMarker({ line: 'zigzag' }).line, M.normalizeMarker({ thickness: 99 }).thickness, M.normalizeMarker({ density: 0 }).density], ['solid', 6, 1], 'unknown line -> solid; thickness clamped 1..6; density clamped 1..10');

// a line: x = day * ppd, width 0
let o = M.occurrences(mk({}), D0, 0, 30);
eq(o, [{ from: 2.5, to: 2.5, n: 0 }], 'one line at 17 Jul 12:00 = day 2.5');
eq(M.shapes([mk({})], D0, 0, 30, 10).map(s => [s.x, s.w, s.bar]), [[25, 0, false]], 'at 10 px a day the line sits at x 25');
// a bar
o = M.occurrences(mk({ start: '2024-07-16T00:00', finish: '2024-07-19T00:00' }), D0, 0, 30);
eq(o, [{ from: 1, to: 4, n: 0 }], 'finish set: a bar from day 1 to day 4');
eq(M.shapes([mk({ start: '2024-07-16T00:00', finish: '2024-07-19T00:00' })], D0, 0, 30, 10).map(s => [s.x, s.w, s.bar]), [[10, 30, true]], 'bar 30 px wide');
// not displayed / outside the range
eq(M.occurrences(mk({ display: false }), D0, 0, 30), [], 'display off draws nothing');
eq(M.occurrences(mk({ start: '2024-09-01T00:00' }), D0, 0, 30), [], 'after the range: nothing');
eq(M.occurrences(mk({ start: '2024-07-10T00:00', finish: '2024-07-16T00:00' }), D0, 0, 30), [{ from: -5, to: 1, n: 0 }], 'a bar that starts before the range and reaches into it is kept');
// recurrence
o = M.occurrences(mk({ start: '2024-07-16T00:00', repeat: { every: 1, unit: 'week' } }), D0, 0, 30);
eq(o.map(x => x.from), [1, 8, 15, 22, 29], 'every week from Tue 16 Jul: days 1, 8, 15, 22, 29');
o = M.occurrences(mk({ start: '2024-07-15T06:00', repeat: { every: 6, unit: 'hour' } }), D0, 0, 1);
eq(o.map(x => x.from), [0.25, 0.5, 0.75, 1], 'every 6 hours inside day 0..1');
o = M.occurrences(mk({ start: '2024-01-31T00:00', repeat: { every: 1, unit: 'month' } }), Date.UTC(2024, 0, 1), 0, 91);
eq(o.map(x => x.from), [30, 59, 90], 'monthly from 31 Jan clamps to 29 Feb (day 59) and 31 Mar (day 90)');
o = M.occurrences(mk({ start: '2024-07-16T00:00', finish: '2024-07-17T00:00', repeat: { every: 2, unit: 'day' } }), D0, 0, 6);
eq(o.map(x => [x.from, x.to]), [[1, 2], [3, 4], [5, 6]], 'a recurring bar keeps its length');
ok(M.occurrences(mk({ start: '2024-07-15T00:00', repeat: { every: 1, unit: 'hour' } }), D0, 0, 4000).length <= M.MAX_OCCURRENCES, 'the number of occurrences is capped');

// validation (Marker properties)
eq(M.validate(mk({ finish: '2024-07-17T11:00' }), []), ['finish'], 'finish before start');
eq(M.validate(mk({ start: '' }), []), ['start'], 'start is required');
eq(M.validate(mk({}), [mk({})]), ['code'], 'codes are unique');
eq(M.validate(mk({}), []), [], 'a good marker has no error');

// css of the colour display
ok(/dashed/.test(M.css(mk({ line: 'dashed', thickness: 3 })).borderLeft) && /3px/.test(M.css(mk({ line: 'dashed', thickness: 3 })).borderLeft), 'dashed 3 px line');
const bar = M.css(mk({ finish: '2024-07-18T00:00', hatch: 'diag', density: 10, color: '#112233' }));
ok(/repeating-linear-gradient/.test(bar.background) && /#112233/.test(bar.background), 'diagonal hatching is a repeating gradient in the marker colour');
ok(M.css(mk({ finish: '2024-07-18T00:00', hatch: 'solid', color: '#112233' })).background.includes('#112233'), 'solid bar fills with the colour');
ok(M.css(mk({ finish: '2024-07-18T00:00', hatch: 'diag', density: 10 })).background !== M.css(mk({ finish: '2024-07-18T00:00', hatch: 'diag', density: 1 })).background, 'density changes the hatching');

// table rows: id grows with creation, rows sort by start
const t0 = M.addMarker([], { code: 'A', name: 'Kick-off', start: '2024-07-20T00:00' });
const t1 = M.addMarker(t0, { code: 'B', name: 'Audit', start: '2024-07-18T00:00' });
eq(t1.map(m => m.id), [1, 2], 'identifier increases with each new marker');
eq(M.sorted(t1, 'start').map(m => m.code), ['B', 'A'], 'sort by Date-time Start');
eq(M.removeMarker(t1, 1).map(m => m.code), ['B'], 'delete by identifier');

// settings key + strings
eq(normalizeSettings({}).showMarkers, true, 'the layer is on by default');
eq(normalizeSettings({ showMarkers: false }).showMarkers, false, 'and can be switched off per layout');
for (const k of ['mk_title', 'mk_new', 'mk_start', 'mk_finish', 'mk_line', 'mk_hatch', 'mk_repeat', 'mk_density']) ok(wc.en['ws.wc.' + k] && wc.id['ws.wc.' + k], 'i18n ' + k);
console.log('markers: ' + n + ' checks passed');
