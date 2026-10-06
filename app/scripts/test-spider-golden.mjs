// Spider golden gate: the Spider minute CPM against Spider Project itself (roadmap steps 4 and 5).
//
// Part 1 (always runs, CI): SYNTHETIC Spider-shaped networks with hand-computed activity DRAG and project duration. They pin the rules
//   that were settled on the owner's real Spider exports (see HANDOFF.md, 'Spider golden gate and drag'):
//     * drag = removal drag: set the activity's duration to 0, re-run the CPM, drag = how much the project FINISH moves earlier, in working
//       hours of the drag calendar (default: the activity's own calendar; project / 24 h are options); signed (a removal can finish later);
//       NOT capped at the activity's duration (a 16 h activity on a 7 h/day effective calendar drags 18 project hours, Spider's own number);
//     * a volume lag ('% of volume' / 'Unit of volume') scales with the CURRENT duration of its reference activity, so removing the
//       reference removes the lag (1km road: 17/17 only with this);
//     * an activity flagged f_Adjusted with both a start-side (FS / SS) and a finish-side (FF / SF) predecessor stretches between them
//       (Duration Adjustment export: drag 8 h for activities 1 and 3, none for 2);
//     * hammocks and milestones have no drag; the project finish ignores hammocks;
//     * project duration (obsCont.DurPlan) = the working time during which at least one activity is executing: the union of every
//       activity's working segments (its effective calendar) between its early start and early finish, hammocks included.
// Part 2 (optional, never in CI): the same checks against every Spider export of the owner. Set AIRL_SPIDER_DIR to the folder and map
//   spider-client-a ... f (the CPM export) and optionally spider-client-a-cpd ... (the withCPD export, carries f_DRAGH) in
//   scripts/fixtures.local.json or the JSON file AIRL_SPIDER_MAP. Per activity: ES EF LS LF TF FF critical finish-float and DRAG
//   (tolerance 0.5 h, drag 0.05 h) and per project: duration, finish and cost roll-up. Below 100 % on a CPM export FAILS the suite.
//
// Usage: npm run test:spider-golden
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import * as NW from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import { computeSpiderDrag, solveSpiderAdjusted } from '../src/analysis/parity/spiderDrag.js';
import { spiderProjectDuration, spiderFinishFloat, spiderCostRollup } from '../src/analysis/parity/spiderProject.js';
import * as SP from '../src/io/spider.js';
import * as E from '../src/engine/engine.js';
import { spiderFixture, SPIDER_KEYS } from './fixtures.mjs';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const t = (name, fn) => {
  console.log(name);
  try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')); }
};
const near = (a, b, m, tol = 1e-6) => ok(a != null && Math.abs(a - b) <= tol, `${m}${a != null && Math.abs(a - b) <= tol ? '' : `  [got ${a}, want ${b}]`}`);

// ---------------------------------------------------------------- synthetic Spider JSON (2024-01-01 is a Monday)
const p2 = (n) => String(n).padStart(2, '0');
const sd = (y, m, d, h = 0, mi = 0) => `${p2(m)}/${p2(d)}/${p2(y % 100)}  ${p2(h)}:${p2(mi)}:00`;
const WK5 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], WK7 = [...WK5, 'Sat', 'Sun'];
const hoursCols = (days, h) => Object.fromEntries(days.map(d => [d, String(h)]));
const dayRows = (week, nums, s, f) => nums.flatMap(n => [].concat(s).map((st, i) => ({ WeekCode: week, DayNumber: String(n), Start: st, Fin: [].concat(f)[i] })));
const BASE = () => ({
  weeks: [
    { Code: '0', Name: 'Blank week' },
    { Code: 'W5', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...hoursCols(WK5, 8) },
    { Code: 'WR', Name: 'Mon-Fri 8-16', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...hoursCols(WK5, 8) },
    { Code: 'W24', Name: 'Round the clock', MeanWorkDay: '24', WorkDays: '7', WorkHours: '168', ...hoursCols(WK7, 24) },
    { Code: 'W7', Name: 'Every day 8-16', MeanWorkDay: '8', WorkDays: '7', WorkHours: '56', ...hoursCols(WK7, 8) },
  ],
  days: [
    ...dayRows('W5', [2, 3, 4, 5, 6], ['8:00', '13:00'], ['12:00', '17:00']),
    ...dayRows('WR', [2, 3, 4, 5, 6], '8:00', '16:00'),
    ...dayRows('W24', [1, 2, 3, 4, 5, 6, 7], '0:00', '24:00'),
    ...dayRows('W7', [1, 2, 3, 4, 5, 6, 7], '8:00', '16:00'),
  ],
  calendars: [
    { Code: 'CAL', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'W5', ...hoursCols(WK5, 8) },
    { Code: 'RC', Name: 'Resource 8-16', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', WeekCode: 'WR', ...hoursCols(WK5, 8) },
    { Code: 'C24', Name: 'Round the clock', MeanWorkDay: '24', WorkDays: '7', WorkHours: '168', WeekCode: 'W24', ...hoursCols(WK7, 24) },
    { Code: 'C7', Name: 'Every day 8-16', MeanWorkDay: '8', WorkDays: '7', WorkHours: '56', WeekCode: 'W7', ...hoursCols(WK7, 8) },
  ],
  excepts: [], calendarsExcepts: [],
  resources: [{ Code: 'R1', Name: 'Crew on 8-16', Calen: 'RC', Number: '1' }],
  assigns: [],
});
const act = (code, h, x = {}) => ({ Code: code, Name: code, Calen: 'CAL', DPH: h ? 'Duration' : 'Milestone', ...(h ? { DurPlan: String(h), VolPlan: '100' } : {}), ...x });
const link = (pred, succ, type = 'FS', lag = 0, unit = 'Hour', cal = 'CAL', lagType = 'Time') => ({ PredCode: pred, SuccCode: succ, TypeSF: { FS: 'Finish-Start', SS: 'Start-Start', FF: 'Finish-Finish', SF: 'Start-Finish' }[type], LagType: lagType, ...(lag ? { Lag: String(lag) } : {}), LagUnit: unit, Calen: cal, f_UseInSched: 'Yes', f_ResourLink: 'No' });
function build({ start = sd(2024, 1, 1, 8), proj = 'CAL', acts, links = [], over = {} }) {
  const d = SP.parseSpiderDate(start);
  return { ...BASE(), project: { Code: 'SYN', Name: 'Synthetic', CurTime: d ? String(Math.floor(d.getTime() / 1000)) : '1704096000' }, obsCont: [{ Calen: proj, AsapStart: start }], activities: acts, links, ...over };
}
const dragOf = (spj, o) => {
  const net = NW.networkFromSpider(spj);
  const d = computeSpiderDrag(net, o);
  const ix = {}; net.tasks.forEach((tk, i) => { ix[tk.code] = i; });
  return { net, d, h: (code) => d.hours[ix[code]], days: (code) => d.days[ix[code]], ix };
};
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);

// ---------------------------------------------------------------- 1. plain removal drag
t('drag: removal drag on FS logic = how much the project finish moves earlier (parallel path float limits it)', () => {
  // A 16 -> {B 24, D 8} -> C 8 on Mon-Fri 8 h/day from Mon 8:00: finish Mon 8 Jan 17:00 (48 working h), B critical, D float 16
  const { h, d } = dragOf(build({ acts: [act('A', 16), act('B', 24), act('D', 8), act('C', 8)], links: [link('A', 'B'), link('A', 'D'), link('B', 'C'), link('D', 'C')] }));
  ok(d.ok, 'solved');
  near(h('A'), 16, 'A drags its full 16 h'); near(h('B'), 16, 'B drags 16 h, not its 24 h: the parallel path D has 16 h of float');
  near(h('C'), 8, 'C drags its 8 h'); near(h('D'), 0, 'D is not critical: no drag');
});
t('drag: SS link, removing the driver lets the SS successor become the finish', () => {
  // P 40 critical, Q 16 starts 8 h after P starts (Tue 08:00), ends Wed 17:00: removing P brings the finish from Fri 17:00 to Wed 17:00 = 16 h
  const { h } = dragOf(build({ acts: [act('P', 40), act('Q', 16)], links: [link('P', 'Q', 'SS', 8)] }));
  near(h('P'), 16, 'P drags 16 h (not 40): Q, tied to its start by an SS lag, finishes 16 h before P'); near(h('Q'), 0, 'Q has 16 h of float: no drag');
});
t('drag: FF link, removing the driver pulls its FF successor forward', () => {
  // R 40, S 8 finishes with R (FF lag 0): both critical. R removed: S runs Mon, the finish moves 32 h. S removed: S sits at R finish, nothing moves
  const { h } = dragOf(build({ acts: [act('R', 40), act('S', 8)], links: [link('R', 'S', 'FF')] }));
  near(h('R'), 32, 'R drags 32 h (S still needs its own 8 h)'); near(h('S'), 0, 'S drags 0: R alone sets the finish');
});
t('drag: a negative drag is possible and kept (removing X lets its FF bound place a milestone later, its SS successor starts later)', () => {
  // Y 40; X 8 finishes with Y (Fri 08:00-17:00); Z 8 starts with X. Removing X: milestone at Y finish (Fri 17:00), Z rolls to Mon 08:00 -> finish +8 h
  const { h } = dragOf(build({ acts: [act('Y', 40), act('X', 8), act('Z', 8)], links: [link('Y', 'X', 'FF'), link('X', 'Z', 'SS')] }));
  near(h('X'), -8, 'X drags -8 h (the finish moves later, like snb on the 1 km road: -19.67 h in the Spider export)');
  near(h('Y'), 32, 'Y drags 32 h'); near(h('Z'), 0, 'Z drags 0');
});
t('drag: not capped at the activity duration (a calendar jump can drag more than the duration)', () => {
  // E 14 h on 7 h/day (resource calendar 8-16 AND 8-12 + 13-17): ends Tue 16:00; alone, removal moves the finish 15 own-calendar hours (8 + 4 + 3)
  const spj = build({ acts: [act('E', 14)], over: { assigns: [{ OperCode: 'E', ResCode: 'R1' }] } });
  const { h, days } = dragOf(spj);
  near(h('E'), 15, 'E drags 15 working hours of its own calendar although it lasts 14 h (Spider: 18 h for a 16 h activity, 91 h for 80 h)');
  near(days('E'), 15 / 8, 'drag days = hours / MeanWorkDay of the drag calendar (8 h)');
});
t('drag: the drag calendar option (activity / project / 24 h) and days = hours / MeanWorkDay', () => {
  const spj = build({ acts: [act('T', 24, { Calen: 'C24' })] }); // 24 h on a round-the-clock calendar, project calendar CAL (8 h/day)
  const a = dragOf(spj), p = dragOf(spj, { calendar: 'project' }), c = dragOf(spj, { calendar: '24h' });
  near(a.h('T'), 24, 'activity calendar (default): 24 h'); near(a.days('T'), 1, 'activity calendar: 1 day (24 / 24 h)');
  near(p.h('T'), 8, 'project calendar CAL: the 24 h of clock time are 8 working hours'); near(p.days('T'), 1, 'project calendar: 1 day (8 / 8 h)');
  near(c.h('T'), 24, '24 h calendar: 24 h'); near(c.days('T'), 1, '24 h calendar: 1 day');
  const e = dragOf(build({ acts: [act('E', 14)], over: { assigns: [{ OperCode: 'E', ResCode: 'R1' }] } }), { calendar: '24h' });
  near(e.h('E'), 32, '24 h calendar: Mon 08:00 to Tue 16:00 = 32 clock hours'); near(e.days('E'), 32 / 24, '24 h calendar: 32 / 24 days');
});
t('drag: volume lags scale with the current duration of the reference activity', () => {
  // P 40, Q 40 starts after 50 % of P (20 h): finish 60 h. Removing P removes the lag (Q starts at once, finish 40 h): drag 20; static lag would give 0
  const { h } = dragOf(build({ acts: [act('P', 40), act('Q', 40)], links: [link('P', 'Q', 'SS', 50, '% of volume', 'CAL', 'Volume')] }));
  near(h('P'), 20, 'P drags 20 h: the 50 % volume lag disappears with P'); near(h('Q'), 20, 'Q drags 20 h');
  const u = dragOf(build({ acts: [act('P', 40, { VolPlan: '200' }), act('Q', 40)], links: [link('P', 'Q', 'SS', 80, 'Unit of volume', 'CAL', 'Volume')] }));
  near(u.h('P'), 16, "'Unit of volume': 80 of 200 units = 40 % of 40 h = 16 h of lag; removing P gives 16 h of drag");
  const net = NW.networkFromSpider(build({ acts: [act('P', 40), act('Q', 40)], links: [link('P', 'Q', 'SS', 50, '% of volume', 'CAL', 'Volume')] }));
  eq(net.links[0].lag, 20 * 60, 'the net still carries the fixed lag of the plan (20 h) for the base CPM');
});
t('drag: hammocks and milestones never drag and a hammock never moves the finish', () => {
  const { h, d } = dragOf(build({
    acts: [act('A', 8), act('B', 8), act('L', 40), act('H', 100, { DPH: 'Hammock' }), act('M', 0)],
    links: [link('A', 'B'), link('A', 'H', 'SS'), link('B', 'H', 'FF'), link('B', 'M')],
  }));
  near(h('L'), 24, 'L drags 24 h (the A-B path ends 24 h before it; the 100 h hammock does not hold the finish)');
  for (const c of ['A', 'B', 'H', 'M']) near(h(c), 0, `${c} drags 0`);
  ok(d.ok, 'ok');
});
t('drag: duration adjustment (f_Adjusted with SS and FF predecessors) - the Duration Adjustment export, hand-checked', () => {
  // Spider exported drag 8 h for activities 1 and 3, none for 2 and 4 (calendar A: every day 8-16). Activity 2 (DurPlan 64, workload 24 h at 37.5 %)
  // is stretched between its SS bound (activity 1 start + 2 days) and its FF bound (activity 3 finish): without that stretch removal gives 0 / -56 / 0.
  const adj = { f_Adjusted: 'Yes', Calen: 'C7' };
  const spj = build({
    start: sd(2020, 1, 20, 8), proj: 'C7',
    acts: [act('1', 40, adj), act('2', 64, adj), act('3', 40, adj), act('4', 40, adj), act('5', 0, { Calen: 'C7' })],
    links: [link('1', '2', 'SS', 2, 'Day', 'C7'), link('2', '4', 'SS', 2, 'Day', 'C7'), link('1', '3', 'FS', 0, 'Hour', 'C7'), link('3', '2', 'FF', 0, 'Hour', 'C7'), link('2', '5', 'FS', 0, 'Hour', 'C7'), link('4', '5', 'FS', 0, 'Hour', 'C7')],
    over: { assigns: [{ OperCode: '2', ResCode: 'RA', Number: '1', Load: '37.5', LoadMin: '100', WorkLoadPlan: '24', DurPlan: '64' }, { OperCode: '1', ResCode: 'RA', Number: '1', Load: '100', LoadMin: '100', WorkLoadPlan: '40', DurPlan: '40' }], resources: [{ Code: 'RA', Name: 'Resource A', Calen: 'C7', Number: '1' }] },
  });
  const net = NW.networkFromSpider(spj);
  const res = solveTimeCpm(net);
  const iso = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
  eq(iso(res.EF[net.tasks.findIndex(x => x.code === '2')]), '2020-01-29 16:00', 'base CPM: activity 2 ends 29 Jan 16:00 (as exported)');
  const a = dragOf(spj), n = dragOf(spj, { adjust: false });
  near(a.h('1'), 8, 'activity 1 drags 8 h (Spider: f_DRAGH 8)'); near(a.h('3'), 8, 'activity 3 drags 8 h (Spider: 8)');
  near(a.h('2'), 0, 'activity 2 drags 0 (Spider: none)'); near(a.h('4'), 0, 'activity 4 drags 0 (Spider: none)'); near(a.days('1'), 1, 'activity 1: 1 day');
  near(n.h('1'), 0, 'adjust:false (plain removal): activity 1 drags 0 - that is the mismatch the stretch rule removes'); near(n.h('2'), -56, 'adjust:false: activity 2 drags -56');
  const s = solveSpiderAdjusted(net, {});
  eq(iso(s.EF[net.tasks.findIndex(x => x.code === '2')]), '2020-01-29 16:00', 'solveSpiderAdjusted on the plan reproduces the CPM (the stretch equals the window)');
});

// ---------------------------------------------------------------- 2. project duration, finish float, cost
t('project duration: working time with at least one activity executing (gaps and parallel work counted once)', () => {
  const lag = build({ acts: [act('A', 8), act('B', 8)], links: [link('A', 'B', 'FS', 16)] });
  const n1 = NW.networkFromSpider(lag), r1 = solveTimeCpm(n1);
  near(spiderProjectDuration(n1, r1), 16, 'A 8 h, 16 h lag, B 8 h: 16 h executing, not the 32 working hours between start and finish');
  const par = build({ acts: [act('E', 14), act('F', 8)], over: { assigns: [{ OperCode: 'E', ResCode: 'R1' }] } });
  const n2 = NW.networkFromSpider(par), r2 = solveTimeCpm(n2);
  near(spiderProjectDuration(n2, r2), 15, 'E on 7 h/day (Mon-Tue 16:00) beside F (8 h Monday): Mon 8 h + Tue 7 h = 15 h, each instant counted once');
  const ser = build({ acts: [act('A', 16), act('B', 24)], links: [link('A', 'B')] });
  const n3 = NW.networkFromSpider(ser), r3 = solveTimeCpm(n3);
  near(spiderProjectDuration(n3, r3), 40, 'plain chain: duration = finish - start in working hours (40)');
});
t('finish float: working units between early and late finish in the effective calendar', () => {
  const spj = build({ acts: [act('A', 8), act('B', 8), act('L', 40)], links: [link('A', 'B')] });
  const net = NW.networkFromSpider(spj), res = solveTimeCpm(net);
  const ff = spiderFinishFloat(net, res);
  const U = 3600000 / net.unit, i = (c) => net.tasks.findIndex(x => x.code === c);
  near(ff[i('A')] / U, 24, 'A finish float 24 h'); near(ff[i('B')] / U, 24, 'B finish float 24 h'); near(ff[i('L')] / U, 0, 'L finish float 0');
});
t('cost roll-up: the project cost is the sum of the assignment plan costs', () => {
  const sp = { obsCont: [{ CostPlan: '350.5' }], assignsCosts: [{ OperCode: 'a', ResCode: 'r', CostCode: 'x', Plan: '100.25' }, { OperCode: 'b', ResCode: 'r', CostCode: 'x', Plan: '250.25' }], activities: [] };
  const c = spiderCostRollup(sp);
  near(c.sum, 350.5, 'sum of assignsCosts.Plan'); near(c.exported, 350.5, 'obsCont.CostPlan'); ok(c.match, 'roll-up matches');
  ok(spiderCostRollup({ obsCont: [{}], assignsCosts: [] }).exported == null, 'no exported cost: nothing to compare');
});

// ---------------------------------------------------------------- 3. housekeeping
t('housekeeping: loop -> not ok, only: subset, milestone / zero duration drag 0', () => {
  const loop = build({ acts: [act('A', 8), act('B', 8)], links: [link('A', 'B'), link('B', 'A')] });
  ok(computeSpiderDrag(NW.networkFromSpider(loop)).ok === false, 'a loop in the logic is an error, no drag');
  const spj = build({ acts: [act('A', 16), act('B', 24), act('M', 0)], links: [link('A', 'B'), link('B', 'M')] });
  const net = NW.networkFromSpider(spj);
  const d = computeSpiderDrag(net, { only: [net.tasks.findIndex(x => x.code === 'A')] });
  near(d.hours[net.tasks.findIndex(x => x.code === 'A')], 16, 'only: A computed'); ok(d.hours[net.tasks.findIndex(x => x.code === 'B')] == null, 'only: B skipped (null)');
  const par = build({ acts: [act('A', 16), act('B', 24), act('D', 8), act('C', 8)], links: [link('A', 'B'), link('A', 'D'), link('B', 'C'), link('D', 'C')] });
  const full = dragOf(par), fast = dragOf(par, { criticalOnly: true });
  ok(['A', 'B', 'C', 'D'].every(c => fast.h(c) === full.h(c)), 'criticalOnly (a speed option for big networks: float > 0 is not re-solved) gives the same drag here');
});

t('LOE: a level-of-effort activity (P6-profile net) never drags and does not change the others', () => {
  const H = 60, cal = E.makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], 0, H);
  const FS = (id) => ({ id, type: 'FS', lag: 0 });
  const project = {
    key: 'custom', name: 't', unit: 'd', horizon: H, defaultCal: 'all7', calendars: { all7: cal }, resources: [], dayCost: 0, currency: '£',
    activities: [{ id: 'A', dur: 3 }, { id: 'B', dur: 4, preds: [FS('A')] }, { id: 'C', dur: 2, preds: [FS('B')] },
      { id: 'L', dur: 1, kind: 'LOE', preds: [{ id: 'A', type: 'SS', lag: 0 }, { id: 'C', type: 'FF', lag: 0 }] }].map(a => ({ preds: [], req: {}, crash: null, cal: 'all7', name: a.id, ...a })),
  };
  const net = NW.networkFromProject(project, '2024-01-01');
  const d = computeSpiderDrag(net), ix = (c) => net.tasks.findIndex(x => x.code === c);
  near(d.hours[ix('A')], 24, 'A (3 days x 8 h) drags 24 h'); near(d.hours[ix('B')], 32, 'B drags 32 h'); near(d.hours[ix('C')], 16, 'C drags 16 h'); near(d.hours[ix('L')], 0, 'the LOE drags 0');
});

// ---------------------------------------------------------------- 4. optional gate on the owner's exports
const TOL_H = 0.5, TOL_DRAG = 0.05, TOL_DUR = 0.01;
const msOf = (s) => { const d = SP.parseSpiderDate(s); return d ? d.getTime() : null; };
const num = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : 0; };
const iso = (ms) => (ms == null ? 'null' : new Date(ms).toISOString().slice(0, 16).replace('T', ' '));
export function scoreGolden(spj, cpd = false) {
  const net = NW.networkFromSpider(spj, { unit: 1000 }); // seconds: Spider's own resolution (15:37:09)
  const res = solveTimeCpm(net), U = 3600000 / net.unit;
  const ref = new Map(spj.activities.map(a => [String(a.Code), a]));
  // a withCPD export has the drag column switched on (an activity without f_DRAGH drags 0); a plain export is checked only when it carries drag rows
  const hasDrag = cpd || spj.activities.some(a => a.f_DRAGH != null && a.f_DRAGH !== '');
  const cnt = { ES: 0, EF: 0, LS: 0, LF: 0, TF: 0, FF: 0, crit: 0, finF: 0, drag: 0, dragD: 0 }, tot = { n: 0, nFF: 0, nDrag: 0 }, miss = [], maxDev = { date: 0, float: 0, drag: 0 };
  const ffin = spiderFinishFloat(net, res);
  const dr = hasDrag ? computeSpiderDrag(net, { calendar: 'activity' }) : null;
  net.tasks.forEach((tk, i) => {
    const x = tk.spider, a = ref.get(tk.code); if (!x) return; tot.n++;
    const date = (k, got, exp) => { if (exp == null) return; const dv = got == null ? Infinity : Math.abs(got - exp) / 3600000; if (dv <= TOL_H) { cnt[k]++; maxDev.date = Math.max(maxDev.date, dv); } else miss.push(`${tk.code} ${k} ${iso(got)} vs ${iso(exp)}`); };
    date('ES', res.ES[i], x.ES); date('EF', res.EF[i], x.EF); date('LS', res.LS[i], x.LS); date('LF', res.LF[i], x.LF);
    const flt = (k, got, exp) => { const dv = Math.abs(got - exp); if (dv <= TOL_H) { cnt[k]++; maxDev.float = Math.max(maxDev.float, dv); } else miss.push(`${tk.code} ${k} ${got.toFixed(2)} vs ${exp}`); };
    flt('TF', Math.max(0, (res.TF[i] || 0) / U), x.TFh);
    if (x.FFh != null) { tot.nFF++; flt('FF', (res.FF[i] || 0) / U, x.FFh); }
    flt('finF', Math.max(0, (ffin[i] || 0) / U), num(a.ReservFinH));
    if (!!res.critical[i] === !!x.critical) cnt.crit++; else miss.push(`${tk.code} critical ${!!res.critical[i]} vs ${!!x.critical}`);
    if (dr) {
      tot.nDrag++;
      const got = dr.hours[i] == null ? 0 : dr.hours[i], exp = num(a.f_DRAGH), dv = Math.abs(got - exp);
      if (dv <= TOL_DRAG) { cnt.drag++; maxDev.drag = Math.max(maxDev.drag, dv); } else miss.push(`${tk.code} DRAG ${got.toFixed(3)} vs ${exp}`);
      const gotD = dr.days[i] == null ? 0 : dr.days[i], expD = num(a.f_DRAGD); // days = hours / MeanWorkDay of the drag calendar
      if (Math.abs(gotD - expD) <= TOL_DRAG / 8) cnt.dragD++; else miss.push(`${tk.code} DRAGD ${gotD.toFixed(4)} vs ${expD}`);
    }
  });
  const obs = (spj.obsCont || [])[0] || {};
  const proj = { dur: null, finish: null };
  if (obs.DurPlan != null && obs.DurPlan !== '') proj.dur = [spiderProjectDuration(net, res), num(obs.DurPlan)];
  if (obs.AsapFin) proj.finish = [res.finish, msOf(obs.AsapFin)];
  return { net, n: tot.n, nFF: tot.nFF, nDrag: tot.nDrag, hasDrag, cnt, miss, maxDev, proj, cost: spiderCostRollup(spj), ok: res.ok };
}
console.log('golden gate (AIRL_SPIDER_DIR)');
{
  const files = [];
  for (const k of SPIDER_KEYS) {
    const cpd = spiderFixture(k + '-cpd'), base = spiderFixture(k);
    if (existsSync(cpd)) files.push([k, cpd, true]); else if (existsSync(base)) files.push([k, base, false]);
  }
  if (!files.length) console.log('  - SKIP: no Spider exports (set AIRL_SPIDER_DIR and map spider-client-a ... in scripts/fixtures.local.json or AIRL_SPIDER_MAP)');
  const rows = [];
  for (const [key, file, cpd] of files) {
    t(`${key}${cpd ? ' (withCPD)' : ''}: Spider CPM, float, drag, duration and cost reproduced`, () => {
      const r = scoreGolden(JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/, '')), cpd);
      const c = r.cnt;
      rows.push({ key, r });
      if (r.miss.length) console.log('      misses: ' + r.miss.slice(0, 8).join(' | ') + (r.miss.length > 8 ? ' ...' : ''));
      ok(r.ok, `${key}: solved`);
      for (const k of ['ES', 'EF', 'LS', 'LF', 'TF', 'crit', 'finF']) ok(c[k] >= r.n, `${key}: ${k} ${c[k]}/${r.n}`);
      ok(c.FF >= r.nFF, `${key}: FF ${c.FF}/${r.nFF}`);
      if (r.hasDrag) { ok(c.drag >= r.nDrag, `${key}: DRAG ${c.drag}/${r.nDrag}`); ok(c.dragD >= r.nDrag, `${key}: DRAG days ${c.dragD}/${r.nDrag}`); } else console.log(`  - ${key}: DRAG not checked, the export carries no drag column (calculateDrag was off)`);
      // the tolerance above is the contract (0.5 h); at second resolution every export is in fact reproduced to within 0.05 h
      ok(Math.max(r.maxDev.date, r.maxDev.float, r.maxDev.drag) <= 0.05, `${key}: largest deviation ${Math.max(r.maxDev.date, r.maxDev.float, r.maxDev.drag).toFixed(4)} h (within 0.05 h)`);
      if (r.proj.dur) ok(Math.abs(r.proj.dur[0] - r.proj.dur[1]) <= TOL_DUR, `${key}: project duration ${r.proj.dur[0].toFixed(4)} h vs Spider ${r.proj.dur[1]} h`);
      if (r.proj.finish) ok(Math.abs(r.proj.finish[0] - r.proj.finish[1]) <= TOL_H * 3600000, `${key}: project finish ${iso(r.proj.finish[0])} vs Spider ${iso(r.proj.finish[1])}`);
      if (r.cost.exported != null) ok(r.cost.match, `${key}: project cost ${r.cost.exported} = sum of assignment plan costs ${r.cost.sum.toFixed(3)}`);
    });
  }
  if (rows.length) {
    console.log('\n  match table (matched / checked)');
    console.log('  key                N   ES     EF     LS     LF     TF     FF     crit   finF   DRAG   duration cost');
    for (const { key, r } of rows) {
      const c = r.cnt, f = (a, b) => `${a}/${b}`.padEnd(7);
      console.log(`  ${key.padEnd(18)} ${String(r.n).padEnd(3)} ${f(c.ES, r.n)}${f(c.EF, r.n)}${f(c.LS, r.n)}${f(c.LF, r.n)}${f(c.TF, r.n)}${f(c.FF, r.nFF)}${f(c.crit, r.n)}${f(c.finF, r.n)}${(r.hasDrag ? f(c.drag, r.nDrag) : 'n/a').padEnd(7)}${(r.proj.dur ? (Math.abs(r.proj.dur[0] - r.proj.dur[1]) <= TOL_DUR ? 'ok' : 'MISS') : 'n/a').padEnd(10)}${r.cost.exported == null ? 'n/a' : r.cost.match ? 'ok' : 'MISS'}`);
    }
    console.log(`  max deviation: dates ${Math.max(...rows.map(x => x.r.maxDev.date)).toFixed(4)} h, float ${Math.max(...rows.map(x => x.r.maxDev.float)).toFixed(4)} h, drag ${Math.max(...rows.map(x => x.r.maxDev.drag)).toFixed(4)} h`);
    // the CPM part of the parity record the benchmark page renders (app/bench/spider-parity.json; test-spider-rsc.mjs writes the RSC part and keeps this one)
    try {
      const file = new URL('../bench/spider-parity.json', import.meta.url), prev = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
      const maxDev = Math.max(...rows.map(x => Math.max(x.r.maxDev.date, x.r.maxDev.float, x.r.maxDev.drag)));
      prev.cpm = { date: new Date().toISOString().slice(0, 10), exports: rows.length, checks: passes + fails, failed: fails, maxDevH: +maxDev.toFixed(4), rows: rows.map(({ key, r }) => ({ key, n: r.n, es: r.cnt.ES, ef: r.cnt.EF, ls: r.cnt.LS, lf: r.cnt.LF, tf: r.cnt.TF, ff: r.cnt.FF, nFF: r.nFF, crit: r.cnt.crit, finF: r.cnt.finF, drag: r.hasDrag ? r.cnt.drag : null, nDrag: r.hasDrag ? r.nDrag : null, duration: r.proj.dur ? Math.abs(r.proj.dur[0] - r.proj.dur[1]) <= TOL_DUR : null, cost: r.cost.exported == null ? null : r.cost.match })) };
      writeFileSync(file, JSON.stringify(prev, null, 1) + '\n'); console.log('  wrote bench/spider-parity.json (cpm)');
    } catch (e) { console.log('  (bench/spider-parity.json not written: ' + e.message + ')'); }
  }
}

console.log(fails ? `\n✗ ${fails} failed, ${passes} passed` : `\n✓ spider-golden suite passed (${passes} checks)`);
process.exit(fails ? 1 : 0);
