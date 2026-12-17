// Wave C step 1: the Resource overloads bar under the Gantt (red bars per overloaded period), the right-click report windows and the
// Resource peak workloads options (which resources skip the peak calculation). Pure logic, hand-computed on the construction demo.
// Usage: node scripts/test-overload-bar.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as RM from '../src/workspace/logic/resModel.js';
import * as LD from '../src/workspace/logic/loading.js';
import * as OB from '../src/analysis/gantt/overloadBar.js';
import { PANELS } from '../src/analysis/gantt/settings.js';
import en from '../src/i18n/ws/wc.json' with { type: 'json' };

let n = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m + ` [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`); n++; };
const ok = (c, m) => { assert.ok(c, m); n++; };

const p = E.buildConstruction(), R = RM.readResources(p);
// EXC cap 2: booked 3 on days 2-4 and 3 on day 7 (a weekend gap at 5-6 is 0); PIL cap 1: booked 2 on days 3-5. Everything else idle.
const z = () => new Array(12).fill(0);
const usage = Object.fromEntries(p.resources.map(r => [r.id, z()]));
[2, 3, 4, 7].forEach(d => { usage.EXC[d] = 3; }); [3, 4, 5].forEach(d => { usage.PIL[d] = 2; });
const model = (proj = p) => LD.loadingModel({ project: proj, resources: RM.readResources(proj), usage, S: {}, F: {}, makespan: 10, day0: 0 });

const m = model();
eq(m.windows.map(w => [w.res, w.from, w.to]), [['EXC', 2, 4], ['EXC', 7, 7], ['PIL', 3, 5]], 'three overload windows');
eq(OB.stripSegments(m), [[2, 5], [7, 7]], 'red segments merge overlapping windows (EXC 2-4 + PIL 3-5 = 2-5), day 7 stays apart');
eq(OB.barRects(m, 10).map(b => [b.x, b.w]), [[20, 40], [70, 10]], 'bars: x = from * ppd, width = days * ppd');
eq(OB.windowsAt(m, 4).map(w => w.res), ['EXC', 'PIL'], 'right-click on day 4 lists both resources');
eq(OB.windowsAt(m, 6), [], 'day 6 has none');
eq(OB.windowsAt(m, 2, 7).map(w => w.res), ['EXC', 'EXC', 'PIL'], 'a range lists every window it touches');

// report rows: code, name, period, remaining (peak), available, overload (deficit)
const rows = OB.reportRows(m);
eq(rows.map(r => [r.res, r.from, r.to, r.peak, r.cap, r.over]), [['EXC', 2, 4, 3, 2, 1], ['EXC', 7, 7, 3, 2, 1], ['PIL', 3, 5, 2, 1, 1]], 'report columns');

// peak options: exclude PIL -> peak flag off, its windows leave the bar; "all" restores
const o1 = OB.setPeakExclusion(p, ['PIL']);
eq(OB.peakExcluded(o1), ['PIL'], 'PIL excluded');
const m1 = model(o1);
eq(OB.stripSegments(m1), [[2, 4], [7, 7]], 'without PIL the bar is 2-4 and 7');
eq(m1.totals.resDays, 4, 'EXC 4 res-days only');
eq(OB.peakExcluded(OB.setPeakExclusion(o1, [])), [], 'calculate for all again');
eq(OB.setPeakExclusion(o1, []).ext.F17.res, {}, 'no per-resource leftovers after clearing');
eq(OB.peakExcluded(OB.setPeakExclusion(p, ['NOPE', 'EXC'])), ['EXC'], 'unknown ids ignored');
eq(R.length, 6, 'untouched project keeps six resources');

ok(PANELS.includes('overload'), 'overload is a Gantt diagram pane');
for (const k of ['ov_pane', 'ov_peakopt_title', 'ov_peakopt_all', 'ov_peakopt_show', 'ov_report_title']) ok(en.en['ws.wc.' + k] && en.id['ws.wc.' + k], 'i18n ' + k);
console.log('overload bar: ' + n + ' checks passed');
