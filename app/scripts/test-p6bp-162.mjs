// P6BP-162: the Remaining Labor Units date grid. The numbers come from the resource-levelled plan on screen (AIRL or Spider),
// never from plain CPM dates; the data date splits an in-progress activity; bands roll up their children; day / week / month agree.
// No browser. Usage: node scripts/test-p6bp-162.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import * as SP from '../src/io/spider.js';
import { runSpiderLevel, levelledForApp } from '../src/analysis/parity/spiderLevel.js';
import { remainingLaborGrid } from '../src/workspace/p6bp/remainingGrid.js';
import { SKIPPED, presetById } from '../src/workspace/p6bp/layouts.js';
import { DEFAULT_SETTINGS, normalizeSettings } from '../src/analysis/gantt/settings.js';
import strings from '../src/i18n/ws/p6bp162.json' with { type: 'json' };

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const here = fileURLToPath(new URL('.', import.meta.url));
const DAY0 = Date.UTC(2024, 0, 1); // a Monday

eq(Object.keys(strings.en).sort(), Object.keys(strings.id).sort(), 'English and Indonesian have the same ws.p6bp162 keys');

function project({ dataDate = 0, acts }) {
  const horizon = 60;
  return {
    key: 'custom', name: 'grid', unit: 'd', horizon, defaultCal: 'C', dataDate,
    calendars: { C: E.makeCalendar('C', 'Continuous', [1, 1, 1, 1, 1, 1, 1], 0, horizon) },
    resources: [{ id: 'R1', name: 'Crew 1', cap: 1, rate: 10 }, { id: 'R2', name: 'Crew 2', cap: 1, rate: 10 }],
    activities: acts,
  };
}
const act = (id, dur, req, wbs, extra = {}) => ({ id, name: id, dur, preds: [], req, wbs, ...extra });

// ---------- 1. the grid follows the LEVELLED dates, not CPM: two crews, capacity 1
const p1 = project({ acts: [act('A', 2, { R1: 1, R2: 1 }, 'W / A'), act('B', 2, { R1: 1, R2: 1 }, 'W / B')] });
const airl = E.airl(p1, ['A', 'B']);
eq([airl.S.A, airl.S.B], [0, 2], 'AIRL delays B behind A on the two crews');
const cpm = E.solveCPM(p1);
eq([cpm.S.A, cpm.S.B], [0, 0], 'plain CPM starts both');

const g1 = remainingLaborGrid(p1, airl, { unit: 'day', dataDay: 0, day0: DAY0 });
eq(g1.periods.map(p => [p.start, p.end]), [[0, 1], [1, 2], [2, 3], [3, 4]], 'one day per period up to the levelled finish');
eq(g1.rows.A, [2, 2, 0, 0], 'A books both crews on its two levelled days');
eq(g1.rows.B, [0, 0, 2, 2], 'B books its two crews after A, not on the CPM start');
const gc = remainingLaborGrid(p1, cpm, { unit: 'day', dataDay: 0, day0: DAY0 });
eq(gc.rows.B, [2, 2], 'the CPM plan would put B on days 0-1 (the grid must not read it)');
ok(JSON.stringify(g1.rows.B) !== JSON.stringify(gc.rows.B), 'levelled and CPM grids differ for B');

// ---------- 2. band totals = sum of the children (and of the nested WBS nodes)
eq(g1.bands['W / A'], [2, 2, 0, 0], 'a leaf band totals its one activity');
eq(g1.bands['W / B'], [0, 0, 2, 2], 'the other leaf band');
eq(g1.bands.W, [2, 2, 2, 2], 'the WBS parent band sums its children');
eq(g1.bands.W, g1.rows.A.map((v, i) => v + g1.rows.B[i]), 'band totals equal the sum of the activity rows');

// ---------- 3. the data date splits an in-progress activity: only the remaining part
const p2 = project({ dataDate: 2, acts: [act('C', 4, { R1: 1 }, 'W', { status: 'Active', remain: 2, actStart: 0 })] });
const airl2 = E.airl(p2, ['C']);
eq([airl2.S.C, airl2.F.C], [0, 4], 'the bar keeps the actual start, the remaining work finishes on day 4');
const g2 = remainingLaborGrid(p2, airl2, { unit: 'day', day0: DAY0 });
eq(g2.periods.map(p => p.start), [2, 3], 'the grid starts at the data date');
eq(g2.rows.C, [1, 1], 'only the remaining days carry units');
const g2b = remainingLaborGrid(p2, airl2, { unit: 'day', dataDay: 0, day0: DAY0 });
eq(g2b.rows.C, [0, 0, 1, 1], 'the worked days before the data date stay empty');

// ---------- 4. a completed activity shows nothing
const p3 = project({ acts: [act('A', 2, { R1: 1 }, 'W'), act('D', 2, { R1: 1 }, 'W', { status: 'Complete' })] });
const airl3 = E.airl(p3, ['A', 'D']);
const g3 = remainingLaborGrid(p3, airl3, { unit: 'day', dataDay: 0, day0: DAY0 });
ok(!('D' in g3.rows), 'a completed activity has no row');
eq(g3.rows.A, [1, 1], 'the open activity keeps its row');

// ---------- 5. week and month buckets add up to the day buckets
const sumOf = (row) => row.reduce((t, v) => t + v, 0);
const gw = remainingLaborGrid(p1, airl, { unit: 'week', dataDay: 0, day0: DAY0 });
const gm = remainingLaborGrid(p1, airl, { unit: 'month', dataDay: 0, day0: DAY0 });
eq(gw.periods.map(p => [p.start, p.end]), [[0, 7]], 'one calendar week holds the four-day plan');
eq(gm.periods.map(p => [p.start, p.end]), [[0, 31]], 'one January holds it');
eq([sumOf(gw.rows.A), sumOf(gw.rows.B), sumOf(gw.bands.W)], [sumOf(g1.rows.A), sumOf(g1.rows.B), sumOf(g1.bands.W)], 'week buckets add up to the day buckets');
eq([sumOf(gm.rows.A), sumOf(gm.rows.B), sumOf(gm.bands.W)], [sumOf(g1.rows.A), sumOf(g1.rows.B), sumOf(g1.bands.W)], 'month buckets add up to the day buckets');
eq([gw.rows.A, gw.rows.B], [[4], [4]], 'the week cells hold the four days');
eq([gm.rows.A[0], gm.rows.B[0]], [4, 4], 'the month cells hold them too');

// ---------- 6. the Spider plan is the source when the RSC levelling ran
const hoursCols = (days, h) => Object.fromEntries(days.map(d => [d, String(h)]));
const WK5 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const sd = '01/01/24  08:00:00';
const spj = {
  weeks: [{ Code: '0', Name: 'Blank' }, { Code: 'W5', Name: 'Mon-Fri', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...hoursCols(WK5, 8) }],
  days: [2, 3, 4, 5, 6].flatMap(d => [{ WeekCode: 'W5', DayNumber: String(d), Start: '8:00', Fin: '12:00' }, { WeekCode: 'W5', DayNumber: String(d), Start: '13:00', Fin: '17:00' }]),
  calendars: [{ Code: 'CAL', Name: 'Mon-Fri', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'W5', ...hoursCols(WK5, 8) }],
  excepts: [], calendarsExcepts: [],
  resources: [{ Code: 'RX', Name: 'Res RX', Number: '1', Calen: 'CAL' }],
  assigns: [{ OperCode: 'A', ResCode: 'RX', Number: '1', Load: '100' }, { OperCode: 'B', ResCode: 'RX', Number: '1', Load: '100' }],
  project: { Code: 'SYN', Name: 'Synthetic', CurTime: String(Math.floor(Date.parse('2024-01-01T08:00:00Z') / 1000)) },
  obsCont: [{ Calen: 'CAL', AsapStart: sd }],
  activities: [ { Code: 'A', Name: 'A', Calen: 'CAL', DPH: 'Duration', DurPlan: '16' }, { Code: 'B', Name: 'B', Calen: 'CAL', DPH: 'Duration', DurPlan: '8' } ],
  links: [],
};
const { project: ps } = SP.spiderToProject(spj);
const run = runSpiderLevel(ps);
ok(run.ok === true, 'the synthetic Spider project levels headless');
const spPlan = levelledForApp(ps, run, { day0: DAY0 });
const gs = remainingLaborGrid(ps, spPlan, { unit: 'day', dataDay: 0, day0: DAY0 });
const spCpm = remainingLaborGrid(ps, E.solveCPM(ps), { unit: 'day', dataDay: 0, day0: DAY0 });
eq(gs.rows.B, [1, 0, 0], 'the 8 h activity levels first, on Monday');
eq(gs.rows.A, [0, 1, 1], 'the 16 h activity follows it on Tuesday and Wednesday');
eq(spCpm.rows.A[0], 1, 'the Spider CPM plan would start A on Monday');
ok(gs.rows.A[0] !== spCpm.rows.A[0], 'the grid reads the Spider levelled plan, not its CPM');

// ---------- 7. the Classic Schedule preset shows the grid and the switch is in the Gantt options
eq(SKIPPED.map(s => s.id), [], 'P6BP-162 is no longer skipped');
eq(presetById('p6-schedule').gantt.remainGrid, true, 'Classic Schedule turns the date grid on');
eq(DEFAULT_SETTINGS.remainGrid, false, 'the grid stays off for any other layout');
eq(normalizeSettings({ remainGrid: true }).remainGrid, true, 'a layout carries the switch');
const tab = readFileSync(here + '../src/views/GanttTab.jsx', 'utf8');
const pane = readFileSync(here + '../src/workspace/p6bp/RemainingGrid.jsx', 'utf8');
ok(tab.includes("from '../workspace/p6bp/RemainingGrid.jsx'") && tab.includes('<RemainingGrid'), 'the Gantt mounts the pane');
ok(tab.includes("tg('remgrid'") && pane.includes('gt-remain-grid'), 'the Gantt options switch the grid');
ok(pane.includes('displayData') && pane.includes('safeLevel'), 'the pane reads the plan on screen and levels only when it must');
ok(!pane.includes('solveCPM'), 'the pane never reads plain CPM dates');

console.log('test-p6bp-162: ' + n + ' checks');
