// Spider Project minute CPM (engine roadmap steps 1 and 2).
//
// Spider's CPM (SPIDER_ALGO notes, section 1) is reproduced on the minute CPM of analysis/parity/timeCpm.js:
//   * calendars keep their intra-day shifts (`days`: DayNumber 1 = Sunday, lunch breaks), exceptions with repeat
//     (Year / Month / Week / Day / Hour), blank and part-day exception weeks, and ContentCodes;
//   * an activity is measured in the INTERSECTION of its own calendar and the calendars of every assigned resource;
//   * a link lag is counted in the LINK calendar (Day lag = MeanWorkDay of that calendar);
//   * a start rolls to the next shift, a finish stays at the end of its shift, a milestone stays at the constraining instant;
//   * a Hammock never drives (early dates from its SS / FF predecessors, late dates from theirs);
//   * StartDir is an early-start floor, FinDir a late-finish ceiling (soft: negative float, no change to early dates);
//   * total float = working hours between early and late start in the activity's effective calendar, SF free float uses the
//     successor's early finish.
//
// Part 1 builds SYNTHETIC Spider-shaped JSON in this file and checks hand-computed moments (2024-01-01 is a Monday).
// Part 2 (optional gate) scores the owner's real Spider exports: set AIRL_SPIDER_DIR to the folder holding them and map
// the fixture keys (spider-client-a ...) to file names in scripts/fixtures.local.json (or the JSON file AIRL_SPIDER_MAP). Missing files are skipped (CI).
//
// Usage: npm run test:spider-minute-cpm
import { existsSync, readFileSync } from 'node:fs';
import * as NW from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import { analysisDates } from '../src/analysis/parity/api.js';
import * as SP from '../src/io/spider.js';
import * as E from '../src/engine/engine.js';
import { spiderParity, spiderParityRsc } from '../src/analysis/parity/spiderParity.js';
import { spiderFixture, SPIDER_KEYS, SPIDER_PROGRESS_KEYS, SPIDER_PROGRESS_RSC_KEYS } from './fixtures.mjs';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const t = (name, fn) => {
  console.log(name);
  try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.message) || e).split('\n')[0]); }
};

// ---------------------------------------------------------------- synthetic Spider JSON
const p2 = (n) => String(n).padStart(2, '0');
const sd = (y, m, d, h = 0, mi = 0) => `${p2(m)}/${p2(d)}/${p2(y % 100)}  ${p2(h)}:${p2(mi)}:00`;
const iso = (ms) => (ms == null ? 'null' : new Date(ms).toISOString().slice(0, 16).replace('T', ' '));
const WK5 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const hoursCols = (days, h) => Object.fromEntries(days.map(d => [d, String(h)]));
const dayRows = (week, nums, s, f) => nums.flatMap(n => [].concat(s).map((st, i) => ({ WeekCode: week, DayNumber: String(n), Start: st, Fin: [].concat(f)[i] })));

const BASE = () => ({
  weeks: [
    { Code: '0', Name: 'Blank week' },
    { Code: 'W5', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...hoursCols(WK5, 8) },
    { Code: 'WR', Name: 'Mon-Fri 8-16', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...hoursCols(WK5, 8) },
    { Code: 'W24', Name: 'Round the clock', MeanWorkDay: '24', WorkDays: '7', WorkHours: '168', ...hoursCols([...WK5, 'Sat', 'Sun'], 24) },
    { Code: 'HALF', Name: 'Mornings only', MeanWorkDay: '4', WorkDays: '5', WorkHours: '20', ...hoursCols(WK5, 4) },
  ],
  days: [
    ...dayRows('W5', [2, 3, 4, 5, 6], ['8:00', '13:00'], ['12:00', '17:00']),
    ...dayRows('WR', [2, 3, 4, 5, 6], '8:00', '16:00'),
    ...dayRows('W24', [1, 2, 3, 4, 5, 6, 7], '0:00', '24:00'),
    ...dayRows('HALF', [2, 3, 4, 5, 6], '8:00', '12:00'),
  ],
  calendars: [
    { Code: 'CAL', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'W5', ...hoursCols(WK5, 8) },
    { Code: 'RC', Name: 'Resource 8-16', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', WeekCode: 'WR', ...hoursCols(WK5, 8) },
    { Code: 'C24', Name: 'Round the clock', MeanWorkDay: '24', WorkDays: '7', WorkHours: '168', WeekCode: 'W24', ...hoursCols([...WK5, 'Sat', 'Sun'], 24) },
  ],
  excepts: [], calendarsExcepts: [],
  resources: [{ Code: 'R1', Name: 'Crew on 8-16', Calen: 'RC', Number: '1' }, { Code: 'R2', Name: 'Crew on the site calendar', Calen: 'CAL', Number: '1' }, { Code: 'R3', Name: 'Crew without calendar', Number: '1' }],
  assigns: [],
});
// act: [code, hours, extra fields]; link: [pred, succ, type, lag, lagUnit, lagCal]
const act = (code, h, x = {}) => ({ Code: code, Name: code, Calen: 'CAL', DPH: h ? 'Duration' : 'Milestone', ...(h ? { DurPlan: String(h) } : {}), ...x });
const link = (pred, succ, type = 'FS', lag = 0, unit = 'Hour', cal = 'CAL') => ({ PredCode: pred, SuccCode: succ, TypeSF: { FS: 'Finish-Start', SS: 'Start-Start', FF: 'Finish-Finish', SF: 'Start-Finish' }[type], LagType: 'Time', ...(lag ? { Lag: String(lag) } : {}), LagUnit: unit, Calen: cal, f_UseInSched: 'Yes', f_ResourLink: 'No' });
function build({ start = sd(2024, 1, 1, 8), acts, links = [], over = {} }) {
  const d = SP.parseSpiderDate(start);
  return { ...BASE(), project: { Code: 'SYN', Name: 'Synthetic', CurTime: d ? String(Math.floor(d.getTime() / 1000)) : '1704096000' }, obsCont: [{ Calen: 'CAL', AsapStart: start }], activities: acts, links, ...over };
}
function run(spj, o) {
  const net = NW.networkFromSpider(spj, o);
  const res = solveTimeCpm(net);
  const ix = {}; net.tasks.forEach((tk, i) => { ix[tk.code] = i; });
  const U = 3600000 / net.unit;
  const get = (code) => { const i = ix[code]; return { ES: iso(res.ES[i]), EF: iso(res.EF[i]), LS: iso(res.LS[i]), LF: iso(res.LF[i]), TF: res.TF[i] / U, FF: res.FF ? res.FF[i] / U : null, crit: !!res.critical[i] }; };
  return { net, res, get, ix, U };
}
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);

// ---------------------------------------------------------------- 1. shifts (lunch) and boundary convention
t('shifts: a calendar keeps its lunch break; a start rolls to the next shift, a finish stays at the end of its shift', () => {
  const { get, net } = run(build({ acts: [act('A', 16), act('B', 4), act('C', 4), act('D', 5)], links: [link('B', 'C')] }));
  const A = get('A'); eq(A.ES, '2024-01-01 08:00', 'A 16 h: starts Mon 08:00'); eq(A.EF, '2024-01-02 17:00', 'A 16 h: ends Tue 17:00 (two days of 8-12 + 13-17)');
  const B = get('B'), C = get('C');
  eq(B.EF, '2024-01-01 12:00', 'B 4 h ends Mon 12:00, the end of the morning shift (a finish does not roll to 13:00)');
  eq(C.ES, '2024-01-01 13:00', 'C (FS after B) starts at the next shift, Mon 13:00'); eq(C.EF, '2024-01-01 17:00', 'C ends Mon 17:00');
  eq(get('D').EF, '2024-01-01 14:00', 'D 5 h: 4 h before lunch, 1 h after -> Mon 14:00');
  ok(net.source === 'Spider' && net.options.profile === 'spider', 'the net is marked as a Spider-profile network');
});
t('shifts: the same dates at second resolution', () => {
  const r = run(build({ acts: [act('A', 16), act('B', 4), act('C', 4)], links: [link('B', 'C')] }), { unit: 1000 });
  eq(r.get('A').EF, '2024-01-02 17:00', 'seconds: A ends Tue 17:00'); eq(r.get('C').ES, '2024-01-01 13:00', 'seconds: C starts Mon 13:00');
});

// ---------------------------------------------------------------- 2. effective calendar
t('effective calendar: activity calendar AND the calendars of its resources (8-12 + 13-17 with 8-16 = 7 h/day)', () => {
  const spj = build({
    acts: [act('A', 16), act('P', 16), act('Q', 16), act('L', 80), act('X', 14)],
    over: { assigns: [{ OperCode: 'A', ResCode: 'R1' }, { OperCode: 'A', ResCode: 'R2' }, { OperCode: 'A', ResCode: 'R3' }, { OperCode: 'X', ResCode: 'R1' }, { OperCode: 'P', ResCode: 'R2' }] },
  });
  const { get, net, ix } = run(spj);
  eq(get('A').ES, '2024-01-01 08:00', 'A starts Mon 08:00');
  eq(get('A').EF, '2024-01-03 10:00', 'A 16 h on 7 h/day: 7 + 7 + 2 h = Wed 10:00 (an 8 h/day calendar would end Tue 17:00)');
  eq(get('P').EF, '2024-01-02 17:00', 'P: a resource on the same calendar changes nothing (Tue 17:00)');
  eq(get('Q').EF, '2024-01-02 17:00', 'Q: no resource, Tue 17:00');
  eq(net.calMeta[net.tasks[ix.A].cal].hoursPerDay, 7, 'the effective calendar of A is 7 h per working day');
  eq(net.calMeta[net.tasks[ix.Q].cal].hoursPerDay, 8, 'the effective calendar of Q stays 8 h per day');
  eq(get('X').EF, '2024-01-02 16:00', 'X 14 h = exactly two effective days, ends Tue 16:00 (shift end of the intersection)');
});
t('effective calendar: float is counted in the effective calendar (hours)', () => {
  const spj = build({
    acts: [act('A', 14), act('B', 16), act('L', 80)], links: [link('A', 'B')],
    over: { assigns: [{ OperCode: 'A', ResCode: 'R1' }] },
  });
  const { get } = run(spj);
  eq(get('A').EF, '2024-01-02 16:00', 'A (7 h/day, 14 h) ends Tue 16:00');
  eq(get('B').ES, '2024-01-02 16:00', 'B starts at A finish, Tue 16:00 (mid-shift in the site calendar)');
  eq(get('B').EF, '2024-01-04 16:00', 'B 16 h ends Thu 16:00');
  eq(get('L').EF, '2024-01-12 17:00', 'L 80 h ends Fri 12 Jan 17:00 = project finish');
  eq(get('B').LS, '2024-01-11 08:00', 'B late start Thu 11 Jan 08:00 (16 h before the project finish)'); eq(get('B').TF, 49, 'B total float 49 h in its own 8 h calendar (64 - 15 working hours)');
  eq(get('A').LS, '2024-01-09 08:00', 'A late start Tue 9 Jan 08:00'); eq(get('A').LF, '2024-01-10 16:00', 'A late finish Wed 10 Jan 16:00 (B late start = 56 effective hours in)');
  eq(get('A').TF, 42, 'A total float 42 h = 6 effective days of 7 h (48 h if the 8 h calendar were used)');
  ok(get('L').crit && !get('A').crit && !get('B').crit, 'only L is critical');
});

// ---------------------------------------------------------------- 3. hammock
t('hammock: non-driving; early dates from its SS / FF predecessors, late dates from theirs', () => {
  const spj = build({
    acts: [act('A', 8), act('B', 8), act('LONG', 40), act('H', 100, { DPH: 'Hammock' })],
    links: [link('A', 'B'), link('A', 'H', 'SS'), link('B', 'H', 'FF')],
  });
  const { get, net, res, ix } = run(spj);
  eq(net.tasks[ix.H].type, 'hammock', 'the hammock is kept as a task of type hammock');
  eq(get('A').TF, 24, 'A float 24 h: the hammock (DurPlan 100 h) does not drive the backward pass');
  eq(get('B').TF, 24, 'B float 24 h'); eq(get('B').LF, '2024-01-05 17:00', 'B late finish = project finish Fri 17:00');
  const H = get('H');
  eq(H.ES, '2024-01-01 08:00', 'H early start = start of A (SS)'); eq(H.EF, '2024-01-02 17:00', 'H early finish = finish of B (FF)');
  eq(H.LS, '2024-01-04 08:00', 'H late start = late start of A'); eq(H.LF, '2024-01-05 17:00', 'H late finish = late finish of B');
  eq(H.TF, 24, 'H float 24 h'); ok(!H.crit, 'H is not critical');
  eq(iso(res.finish), '2024-01-05 17:00', 'the project finish ignores the hammock');
});
t('hammock: on the effective calendar of its resources, float 7 h/day; free float counted in the plain calendar and capped by the total float (settled: test-spider-floats.mjs)', () => {
  const spj = build({
    acts: [act('A', 8), act('B', 8), act('LONG', 40), act('H2', 100, { DPH: 'Hammock' })],
    links: [link('A', 'B'), link('A', 'H2', 'SS'), link('B', 'H2', 'FF')], over: { assigns: [{ OperCode: 'H2', ResCode: 'R1' }] },
  });
  const { get } = run(spj);
  eq(get('H2').EF, '2024-01-02 16:00', 'H2 finish snaps to the end of the 7 h shift, Tue 16:00');
  eq(get('H2').TF, 21, 'H2 total float 21 h = 3 effective days of 7 h'); eq(get('H2').FF, 21, 'H2 free float: the plain 8 h calendar gives 25 h (Tue 16:00 -> Fri 17:00), capped by the total float 21 h (the real exports have 91 h < 343 h: plain, not capped)');
  eq(get('A').TF, 24, 'A float unchanged by the hammock');
});

// ---------------------------------------------------------------- 4. StartDir / FinDir
t('StartDir: an early-start floor on the working time (soft, never earlier than logic)', () => {
  const spj = build({
    acts: [act('A', 8, { StartDir: sd(2024, 1, 3, 10) }), act('B', 8, { StartDir: sd(2024, 1, 6, 12) }), act('C', 8, { StartDir: sd(2024, 1, 1, 8) })],
    links: [link('A', 'C')],
  });
  const { get } = run(spj);
  eq(get('A').ES, '2024-01-03 10:00', 'A starts at StartDir Wed 10:00 (mid-shift stays)'); eq(get('A').EF, '2024-01-04 10:00', 'A 8 h: 6 h Wed + 2 h Thu -> Thu 10:00');
  eq(get('B').ES, '2024-01-08 08:00', 'B: StartDir on a Saturday rolls to Monday 08:00');
  eq(get('C').ES, '2024-01-04 10:00', 'C: an earlier StartDir does not pull it before its predecessor');
});
t('FinDir: a late-finish ceiling; soft (early dates unchanged), negative float, rolls back to a working instant', () => {
  const spj = build({
    start: sd(2024, 1, 8, 8),
    acts: [act('A', 16, { FinDir: sd(2024, 1, 8, 17) }), act('B', 16, { FinDir: sd(2024, 1, 10, 12) }), act('C', 8, { FinDir: sd(2024, 1, 14, 8) }), act('E', 16), act('L', 60)],
  });
  const { get } = run(spj);
  eq(get('A').EF, '2024-01-09 17:00', 'A early finish is not pulled by FinDir (soft)');
  eq(get('A').LF, '2024-01-08 17:00', 'A late finish = FinDir Mon 17:00'); eq(get('A').LS, '2024-01-05 08:00', 'A late start Fri 5 Jan 08:00');
  eq(get('A').TF, -8, 'A total float -8 h (negative, signed)'); ok(get('A').crit, 'A is critical (float <= 0)');
  eq(get('B').LF, '2024-01-10 12:00', 'B late finish = FinDir Wed 12:00 (project finish is later)'); eq(get('B').LS, '2024-01-08 13:00', 'B late start Mon 13:00'); eq(get('B').TF, 4, 'B float 4 h instead of the 44 h the project end would give');
  eq(get('C').LF, '2024-01-12 17:00', 'C: FinDir on a Sunday rolls back to the last working instant, Fri 17:00');
  eq(get('E').LF, '2024-01-17 12:00', 'E (no FinDir) late finish = project finish Wed 17 Jan 12:00');
});

// ---------------------------------------------------------------- 5. lags in the link calendar
t('lag: counted in the link calendar; a Day lag is Day x MeanWorkDay of that calendar', () => {
  const spj = build({
    acts: [act('A', 8), act('B', 8), act('B2', 8), act('B3', 8), act('B4', 8)],
    links: [link('A', 'B', 'FS', 16, 'Hour', 'C24'), link('A', 'B2', 'FS', 1, 'Day', 'CAL'), link('A', 'B3', 'FS', 1.5, 'Day', 'C24'), link('A', 'B4', 'FS', 12, 'Hour', 'CAL')],
  });
  const { get } = run(spj);
  eq(get('A').EF, '2024-01-01 17:00', 'A ends Mon 17:00');
  eq(get('B').ES, '2024-01-02 09:00', '16 h on the round-the-clock calendar: Tue 09:00'); eq(get('B').EF, '2024-01-03 09:00', 'B 8 h from Tue 09:00 (3 + 4 + 1 h) ends Wed 09:00');
  eq(get('B2').ES, '2024-01-03 08:00', '1 Day on the site calendar = 8 working h: B2 starts Wed 08:00');
  eq(get('B3').ES, '2024-01-03 08:00', '1.5 Day on the 24 h calendar = 36 clock h: Wed 05:00 -> next shift Wed 08:00');
  eq(get('B4').ES, '2024-01-03 13:00', '12 h on the site calendar from Mon 17:00: Wed 12:00 is a shift end, so the start is Wed 13:00');
});

// ---------------------------------------------------------------- 6. free float
t('free float: an SF link uses the successor EARLY finish', () => {
  const spj = build({ acts: [act('L', 48), act('S', 24), act('P', 8)], links: [link('P', 'S', 'SF')] });
  const { get } = run(spj);
  eq(get('S').EF, '2024-01-03 17:00', 'S ends Wed 17:00'); eq(get('L').EF, '2024-01-08 17:00', 'L (48 h) is the project finish, Mon 8 Jan 17:00');
  eq(get('P').FF, 24, 'P free float 24 h (successor early finish; the late finish would give 48 h)');
  eq(get('P').TF, 40, 'P total float 40 h (late finish capped at the project finish; the uncapped SF sum would be Tue 9 Jan, 48 h)');
  eq(get('P').LF, '2024-01-08 17:00', 'P late finish Mon 8 Jan 17:00, the project finish'); eq(get('P').LS, '2024-01-08 08:00', 'P late start Mon 8 Jan 08:00');
  eq(get('S').FF, 24, 'S (no successor) free float = project finish - its finish = 24 h'); eq(get('L').FF, 0, 'L free float 0');
});
t('free float: FS with a lag counts the slack beyond the lag', () => {
  const spj = build({ acts: [act('A', 8), act('B', 8), act('L', 40)], links: [link('A', 'B', 'FS', 8)] });
  const { get } = run(spj);
  eq(get('B').ES, '2024-01-03 08:00', 'B starts Wed 08:00 (A ends Mon 17:00 + 8 working h)');
  eq(get('A').FF, 0, 'A free float 0 (B starts exactly after the lag)'); eq(get('B').FF, 16, 'B free float 16 h up to the project finish'); eq(get('A').TF, 16, 'A total float 16 h');
});

// ---------------------------------------------------------------- 6b. SS / SF late finish is capped at the project finish
// Calendar is the suite helper: Mon-Fri 08:00-12:00 and 13:00-17:00 (8 working hours a day). 2024-01-01 is a Monday.
// An SS or SF successor limits the predecessor's late START, then the predecessor's duration is added. That sum can
// land after the project finish. Spider keeps the project finish as a ceiling on every late finish, so the predecessor
// that drives the project stays critical and the successor keeps the float up to that same finish.
t('SS+0: predecessor late finish is the project finish, not the successor late start plus the duration', () => {
  // P 16 h, S 8 h, SS+0 from P to S, no FS into S.
  // Forward: P Mon 08:00 -> Tue 17:00, S Mon 08:00 -> Mon 17:00. Project finish = P's early finish, Tue 17:00.
  // S has no successor, so its late finish is that project finish: late start Tue 08:00, total float 8 h
  // (Mon 08:00 -> Tue 08:00). The SS link then wants P's late start = S's late start (Tue 08:00) and P's late
  // finish = Tue 08:00 + 16 h = Wed 17:00. That ignores the project finish. Capped: P late start Mon 08:00,
  // late finish Tue 17:00, total float 0. S is not pulled back to P's late start; the lag is only a minimum.
  const spj = build({ acts: [act('P', 16), act('S', 8)], links: [link('P', 'S', 'SS')] });
  const { get } = run(spj);
  eq(get('P').ES, '2024-01-01 08:00', 'P early start Mon 08:00'); eq(get('P').EF, '2024-01-02 17:00', 'P early finish Tue 17:00');
  eq(get('S').ES, '2024-01-01 08:00', 'S early start = P early start (SS+0)'); eq(get('S').EF, '2024-01-01 17:00', 'S early finish Mon 17:00');
  eq(get('S').LF, '2024-01-02 17:00', 'S late finish = project finish Tue 17:00'); eq(get('S').LS, '2024-01-02 08:00', 'S late start Tue 08:00');
  eq(get('S').TF, 8, 'S total float 8 h');
  eq(get('P').LF, '2024-01-02 17:00', 'P late finish capped at the project finish Tue 17:00 (not Wed 17:00)');
  eq(get('P').LS, '2024-01-01 08:00', 'P late start Mon 08:00'); eq(get('P').TF, 0, 'P total float 0');
  ok(get('P').crit && !get('S').crit, 'P is critical; S is not');
});
t('SF+0: same ceiling. P 16 h drives the project; S 8 h keeps 8 h of total float', () => {
  // Forward: P Mon 08:00 -> Tue 17:00 (project finish). SF+0 requires S to finish at or after P's start;
  // S's own 8 h already ends Mon 17:00, so S is Mon 08:00 -> Mon 17:00.
  // Uncapped, S's late finish Tue 17:00 plus P's 16 h puts P's late finish on Thu 17:00. Capped, P finishes
  // Tue 17:00 (late start Mon 08:00, total float 0). S late start Tue 08:00, late finish Tue 17:00, total float 8 h.
  const spj = build({ acts: [act('P', 16), act('S', 8)], links: [link('P', 'S', 'SF')] });
  const { get } = run(spj);
  eq(get('P').EF, '2024-01-02 17:00', 'P early finish Tue 17:00'); eq(get('S').ES, '2024-01-01 08:00', 'S early start Mon 08:00'); eq(get('S').EF, '2024-01-01 17:00', 'S early finish Mon 17:00');
  eq(get('S').LS, '2024-01-02 08:00', 'S late start Tue 08:00'); eq(get('S').LF, '2024-01-02 17:00', 'S late finish Tue 17:00'); eq(get('S').TF, 8, 'S total float 8 h');
  eq(get('P').LS, '2024-01-01 08:00', 'P late start Mon 08:00'); eq(get('P').LF, '2024-01-02 17:00', 'P late finish Tue 17:00'); eq(get('P').TF, 0, 'P total float 0');
});
t('FS chain: late dates stay on the early dates (the project-finish ceiling does not move an FS link)', () => {
  // P 16 h FS+0 S 8 h. S starts Wed 08:00 and ends Wed 17:00, which is the project finish. Both are critical:
  // P late finish Tue 17:00 (S cannot start before that), S late finish Wed 17:00.
  const spj = build({ acts: [act('P', 16), act('S', 8)], links: [link('P', 'S', 'FS')] });
  const { get } = run(spj);
  eq(get('P').ES, '2024-01-01 08:00', 'P early start Mon 08:00'); eq(get('P').EF, '2024-01-02 17:00', 'P early finish Tue 17:00');
  eq(get('S').ES, '2024-01-03 08:00', 'S early start Wed 08:00'); eq(get('S').EF, '2024-01-03 17:00', 'S early finish Wed 17:00');
  eq(get('P').LS, '2024-01-01 08:00', 'P late start Mon 08:00'); eq(get('P').LF, '2024-01-02 17:00', 'P late finish Tue 17:00'); eq(get('P').TF, 0, 'P total float 0');
  eq(get('S').LS, '2024-01-03 08:00', 'S late start Wed 08:00'); eq(get('S').LF, '2024-01-03 17:00', 'S late finish Wed 17:00'); eq(get('S').TF, 0, 'S total float 0');
});

// ---------------------------------------------------------------- 7. exceptions
t('exceptions: yearly repeat, listed twice (calendarsExcepts + ContentCodes) counts once', () => {
  const spj = build({
    start: sd(2024, 12, 23, 8), acts: [act('A', 24)],
    over: {
      excepts: [{ Code: 'XM', Name: 'Christmas', Start: sd(2023, 12, 25), Fin: sd(2023, 12, 26), WeekCode: '0', f_ExPeriod: '1', f_ExPeriodUnit: 'Year', f_IsRisk: 'No' }],
      calendarsExcepts: [{ Except: 'XM', Calen: 'CAL' }],
    },
  });
  spj.calendars[0].ContentCodes = 'XM';
  const { get, net } = run(spj);
  eq(get('A').EF, '2024-12-26 17:00', '24 h from Mon 23 Dec 2024: Mon, Tue, (Wed 25 Dec holiday, repeated from 2023), Thu 26 Dec 17:00');
  eq(net.calMeta.CAL.exceptions, 1, 'the exception is counted once');
});
t('exceptions: weekly repeat and a part-day exception week', () => {
  const week = build({
    acts: [act('A', 48)],
    over: { excepts: [{ Code: 'FR', Name: 'Alternate Fridays', Start: sd(2024, 1, 5), Fin: sd(2024, 1, 6), WeekCode: '0', f_ExPeriod: '2', f_ExPeriodUnit: 'Week', f_IsRisk: 'No' }], calendarsExcepts: [{ Except: 'FR', Calen: 'CAL' }] },
  });
  eq(run(week).get('A').EF, '2024-01-09 17:00', 'Fri 5 Jan off: 32 h Mon-Thu, 16 h Mon-Tue -> Tue 9 Jan 17:00 (Mon 8 Jan without the holiday)');
  const half = build({
    acts: [act('A', 16)],
    over: { excepts: [{ Code: 'HD', Name: 'Half day', Start: sd(2024, 1, 2), Fin: sd(2024, 1, 3), WeekCode: 'HALF', f_IsRisk: 'No' }], calendarsExcepts: [{ Except: 'HD', Calen: 'CAL' }] },
  });
  eq(run(half).get('A').EF, '2024-01-03 12:00', 'Tue 2 Jan works 8-12 only: 8 + 4 + 4 h -> Wed 12:00');
  const risk = build({
    acts: [act('A', 16)],
    over: { excepts: [{ Code: 'RK', Name: 'Risk', Start: sd(2024, 1, 2), Fin: sd(2024, 1, 3), WeekCode: '0', f_IsRisk: 'Yes' }], calendarsExcepts: [{ Except: 'RK', Calen: 'CAL' }] },
  });
  eq(run(risk).get('A').EF, '2024-01-02 17:00', 'a risk exception (f_IsRisk = Yes) is ignored');
});

// ---------------------------------------------------------------- 8. milestones
t('milestones: stay at the constraining instant; only an instant inside non-working time rolls', () => {
  const spj = build({
    acts: [act('A', 8), act('M1', 0), act('M2', 0), act('M3', 0, { StartDir: sd(2024, 1, 1, 12, 30) }), act('M4', 0, { FinDir: sd(2024, 1, 1, 12, 30) }), act('L', 40)],
    links: [link('A', 'M1'), link('A', 'M2', 'SS', 3)],
  });
  const { get } = run(spj);
  eq(get('M1').ES, '2024-01-01 17:00', 'M1 after A (FS) stays at 17:00, not 08:00 next day'); eq(get('M1').EF, '2024-01-01 17:00', 'M1 ES = EF');
  eq(get('M1').LS, '2024-01-05 17:00', 'M1 (no successor) late date = project finish Fri 17:00'); eq(get('M1').TF, 32, 'M1 float 32 h');
  eq(get('A').LF, '2024-01-05 17:00', 'A late finish follows M1: Fri 17:00'); eq(get('A').TF, 32, 'A float 32 h');
  eq(get('M2').ES, '2024-01-01 11:00', 'M2 = start of A + 3 h (SS lag) = 11:00, mid-shift');
  eq(get('M3').ES, '2024-01-01 13:00', 'M3 at 12:30 (lunch) rolls forward to 13:00');
  eq(get('M4').LF, '2024-01-01 12:00', 'M4 FinDir at 12:30 (lunch) rolls back to 12:00'); eq(get('M4').TF, 4, 'M4 float 4 h');
});

// ---------------------------------------------------------------- 9. loop, id hygiene, analysisDates
t('loop and housekeeping', () => {
  const loop = build({ acts: [act('A', 8), act('B', 8)], links: [link('A', 'B'), link('B', 'A')] });
  const r = solveTimeCpm(NW.networkFromSpider(loop));
  ok(r.ok === false && /loop/.test(r.error), 'a loop in the logic is an error, no partial schedule');
  const spj = build({ acts: [act('00Str', 0), act('A', 8), act('00Fin', 0), act('N', 8)], links: [link('00Str', 'A'), link('A', 'N'), { ...link('A', 'N', 'SS'), f_UseInSched: 'No' }] });
  const { net } = run(spj);
  // Spider's automatic 00Str / 00Fin milestones are ordinary milestones (Thesis ALICE exports their dates, float, critical flag and delay reason like any milestone's)
  ok(['00Str', '00Fin'].every(c => net.tasks.some(x => x.code === c && x.dur === 0)), 'the automatic 00Str / 00Fin milestones are milestones of the network');
  eq(net.links.length, 2, 'the 00Str link is kept, the f_UseInSched = No link is dropped');
  const ad = analysisDates({ source: { spider: build({ acts: [act('A', 16)] }) }, startDate: '2024-01-01' });
  ok(ad.source === 'spider' && ad.byCode.get('A') && iso(ad.byCode.get('A').EF) === '2024-01-02 17:00', 'analysisDates reads a Spider source on the same minute CPM');
});

// ---------------------------------------------------------------- 9b. a calendar with no working time is named, never silent
t('a calendar without any working time (blank week) is a visible warning naming the activity and the calendar', () => {
  const dead = { Code: 'DEAD', Name: 'Never works', WeekCode: '0' };
  const mk = (z) => build({ acts: [act('A', 8), act('Z', 8, z), act('B', 8)], links: [link('A', 'Z'), link('Z', 'B')], over: { calendars: [...BASE().calendars, dead] } });
  const w = run(mk({ Calen: 'DEAD' })).net.warnings.filter(x => /Z/.test(x) && /DEAD/.test(x) && /no working time/.test(x));
  eq(w.length, 1, 'Z on the empty calendar DEAD: one warning naming activity Z and calendar DEAD');
  eq(run(mk({})).net.warnings.length, 0, 'valid calendars: no warning, numbers untouched');
});

// ---------------------------------------------------------------- 10. import keeps the full calendar data
t('import: spiderToProject keeps weeks / days / exceptions / resource calendars / assigns in meta', () => {
  const spj = build({
    acts: [act('A', 16, { Start: sd(2024, 1, 1, 8), StartDir: sd(2024, 1, 3, 10) }), act('B', 8, { Start: sd(2024, 1, 3, 8), FinDir: sd(2024, 1, 5, 17) }), act('H', 100, { DPH: 'Hammock', Start: sd(2024, 1, 1, 8) })],
    links: [link('A', 'B'), link('A', 'H', 'SS')],
    over: {
      excepts: [{ Code: 'XM', Name: 'Christmas', Start: sd(2023, 12, 25), Fin: sd(2023, 12, 26), WeekCode: '0', f_ExPeriod: '1', f_ExPeriodUnit: 'Year', f_IsRisk: 'No' }],
      calendarsExcepts: [{ Except: 'XM', Calen: 'CAL' }],
      assigns: [{ OperCode: 'A', ResCode: 'R1' }, { OperCode: 'A', ResCode: 'R2' }, { OperCode: 'A', ResCode: 'R1' }],
    },
  });
  const { project, meta } = SP.spiderToProject(spj);
  const m = meta.spiderCal;
  ok(!!m, 'meta.spiderCal exists');
  eq(JSON.stringify(m.weeks.W5.days[0]), '[[480,720],[780,1020]]', 'week W5 Monday: 08:00-12:00 and 13:00-17:00 (DayNumber 2 = Monday)');
  eq(JSON.stringify(m.weeks.W24.days[6]), '[[0,1440]]', 'week W24 Sunday (DayNumber 1): 00:00-24:00');
  eq(m.calendars.CAL.weekCode, 'W5', 'calendar CAL points at week W5'); eq(m.calendars.CAL.meanWorkDay, 8, 'calendar CAL mean work day 8');
  eq(JSON.stringify(m.calendars.CAL.exceptions.map(e => [e.code, e.weekCode, e.repeat && e.repeat.n, e.repeat && e.repeat.unit])), '[["XM","0",1,"Year"]]', 'CAL keeps its yearly exception with the repeat');
  eq(JSON.stringify(m.resources), '{"R1":"RC","R2":"CAL"}', 'resource calendars (a resource without Calen is not listed)');
  eq(JSON.stringify(m.assigns.A), '["R1","R2"]', 'assigned resources per activity, de-duplicated');
  eq(m.defaultCal, 'CAL', 'project calendar');
  eq(project.activities.find(a => a.id === 'A').spider.calen, 'CAL', 'the activity keeps its Spider calendar code');
  ok(!meta.skipped.some(s => s.code === 'H') && project.activities.find(a => a.id === 'H').kind === 'LOE', 'the hammock is kept in the day-grid project as a level-of-effort activity (SP-05-44: no longer skipped)');
});
t('import: StartDir / FinDir become engine date constraints, no synthetic anchor', () => {
  const spj = build({
    acts: [act('A', 8, { Start: sd(2024, 1, 1, 8), StartDir: sd(2024, 1, 3, 10) }), act('B', 8, { Start: sd(2024, 1, 1, 8), FinDir: sd(2024, 1, 5, 17) }), act('C', 8, { Start: sd(2024, 1, 1, 8), FinDir: sd(2024, 1, 5) })],
  });
  const { project, meta } = SP.spiderToProject(spj);
  ok(!project.activities.some(a => a.id === '__day0' || a.spider?.synthetic), 'no synthetic StartDir anchor activity');
  const a = project.activities.find(x => x.id === 'A'), b = project.activities.find(x => x.id === 'B'), c = project.activities.find(x => x.id === 'C');
  eq(JSON.stringify(a.cstr), '{"type":"SNET","day":2}', 'StartDir Wed 3 Jan -> SNET day 2'); eq(a.preds.length, 0, 'no lag link from an anchor');
  eq(JSON.stringify(b.cstr), '{"type":"FNLT","day":5}', 'FinDir Fri 17:00 (end of the grid shift) -> FNLT after day 4 (exclusive day 5)');
  eq(JSON.stringify(c.cstr), '{"type":"FNLT","day":4}', 'FinDir Fri 00:00 -> finish by the end of Thu (exclusive day 4)');
  const cpm = E.solveCPM(project);
  ok(cpm.ok && cpm.S.A === 2, 'solveCPM: A starts on day 2 (Wed)');
  ok(meta.warnings.every(w => !/synthetic/.test(w)), 'no warning about a synthetic anchor');
});

// ---------------------------------------------------------------- 11. progress: actual dates + data date (CurTime), hand-computed
// Data date Wed 2024-01-03 08:00 (project.CurTime). Rules read from the owner's in-progress exports (SP Demo 1km_road_CPM_2..5):
//   Complete = FactStart + FactFin <= data date, DPH Duration or Productivity: it keeps its actuals and leaves the project dates;
//   Active = FactStart only: DurPlan is the work REMAINING (DurSum = DurPlan + DurFact); it starts at the data date (AsapStart), FS / SS logic ignored;
//   a SS / SF successor anchors on the ACTUAL start, except a volume SS lag, which counts the volume still to do from the remaining start.
const progSpj = (acts, links) => { const s = build({ start: sd(2024, 1, 3, 8), acts, links }); s.project.CurTime = String(Math.floor(SP.parseSpiderDate(sd(2024, 1, 3, 8)).getTime() / 1000)); return s; };
t('progress: Complete keeps its actuals, Active (Productivity too) restarts at the data date, SS anchors on the actual start, project dates skip Complete work', () => {
  const spj = progSpj([
    act('A', 0, { DPH: 'Duration', DurPlan: '0', FactStart: sd(2024, 1, 1, 8), FactFin: sd(2024, 1, 2, 17) }),
    act('B', 8, { DPH: 'Productivity', FactStart: sd(2024, 1, 2, 13) }), // 8 h REMAINING
    act('C', 8),
  ], [link('A', 'B'), link('B', 'C', 'SS', 18)]);
  const { get, net, res, ix } = run(spj);
  eq(net.tasks[ix.A].status, 'Complete', 'A (FactStart + FactFin before the data date) is Complete');
  eq(net.tasks[ix.B].status, 'Active', 'B (DPH Productivity, FactStart only) is Active'); eq(net.tasks[ix.B].dur / (3600000 / net.unit), 8, 'B keeps DurPlan 8 h as the remaining work (nothing subtracted)');
  eq(get('A').ES, '2024-01-01 08:00', 'A early start = actual start'); eq(get('A').EF, '2024-01-02 17:00', 'A early finish = actual finish');
  eq(get('B').ES, '2024-01-03 08:00', 'B: the remaining work starts at the data date (FS from A ignored), not at the actual start Tue 13:00');
  eq(get('B').EF, '2024-01-03 17:00', 'B: 8 h remaining end Wed 17:00');
  eq(get('C').ES, '2024-01-04 15:00', 'C: SS + 18 h counts from the ACTUAL start of B (Tue 13:00: 4 + 8 + 6 h = Thu 15:00), not from its remaining start');
  eq(get('C').EF, '2024-01-05 15:00', 'C 8 h: 2 h Thu + 6 h Fri = Fri 15:00');
  eq(iso(res.project.ES), '2024-01-03 08:00', 'project start = first remaining work (Complete A left out, else Mon 08:00)'); eq(iso(res.project.EF), '2024-01-05 15:00', 'project finish');
  eq(res.project.durPlanH, 16, 'project duration 16 h = B 8 h + C 8 h, a completed A adds nothing');
});
t('progress: a volume SS lag from a started predecessor is the volume still to do, from where its remaining work starts (needs VolFact)', () => {
  // P: started Mon 08:00, 8 h and 8 units done (VolFact), 8 h / 8 units remaining. Q starts after 10 units of P: 10 - 8 = 2 units left = 2 h from the remaining start Wed 08:00
  const spj = progSpj([
    act('P', 8, { FactStart: sd(2024, 1, 1, 8), VolPlan: '8', VolFact: '8' }), act('Q', 8),
  ], [{ ...link('P', 'Q', 'SS', 10), LagType: 'Volume', LagUnit: 'Unit of volume' }]);
  const { get } = run(spj);
  eq(get('P').ES, '2024-01-03 08:00', 'P remaining work starts Wed 08:00');
  eq(get('Q').ES, '2024-01-03 10:00', 'Q starts Wed 10:00 (2 units left at 1 unit / h; a full 10 units from the actual start would say Tue 10:00)');
  eq(get('Q').EF, '2024-01-04 10:00', 'Q 8 h ends Thu 10:00');
  const net = NW.networkFromSpider(SP.spiderToProject(spj).project.spiderSource); const q = net.links.find(l => l.fromRem);
  ok(!!q && q.volK === 0.25, 'the reduced source kept VolFact: the link is rebuilt as 2 / 8 of the remaining duration (volK 0.25, fromRem)');
});

// ---------------------------------------------------------------- 12. optional fixture gate (the owner's real Spider exports)
const TOL_H = 0.5;
const msOf = (s) => { const d = SP.parseSpiderDate(s); return d ? d.getTime() : null; };
export function scoreSpider(spj) {
  const net = NW.networkFromSpider(spj), res = solveTimeCpm(net), U = 3600000 / net.unit;
  const cnt = { ES: 0, EF: 0, LS: 0, LF: 0, TF: 0, FF: 0, crit: 0 }; let n = 0, nFF = 0;
  const miss = [];
  net.tasks.forEach((tk, i) => {
    const x = tk.spider; if (!x) return; n++;
    const date = (k, got, exp) => { if (exp != null && got != null && Math.abs(got - exp) <= TOL_H * 3600000) cnt[k]++; else if (exp != null) miss.push(`${tk.code} ${k} ${iso(got)} vs ${iso(exp)}`); };
    date('ES', res.ES[i], x.ES); date('EF', res.EF[i], x.EF); date('LS', res.LS[i], x.LS); date('LF', res.LF[i], x.LF);
    if (x.TFh != null && res.TF[i] != null && Math.abs(Math.max(0, res.TF[i] / U) - x.TFh) <= TOL_H) cnt.TF++; else miss.push(`${tk.code} TF ${res.TF[i] == null ? null : (res.TF[i] / U).toFixed(2)} vs ${x.TFh}`);
    if (x.FFh != null) { nFF++; if (Math.abs((res.FF[i] || 0) / U - x.FFh) <= TOL_H) cnt.FF++; else miss.push(`${tk.code} FF ${((res.FF[i] || 0) / U).toFixed(2)} vs ${x.FFh}`); }
    if (!!res.critical[i] === !!x.critical) cnt.crit++; else miss.push(`${tk.code} critical ${!!res.critical[i]} vs ${!!x.critical}`);
  });
  return { n, nFF, cnt, miss, finish: res.finish, ok: res.ok };
}
// ---------------------------------------------------------------- 12. LNK-005 restore broken dependencies (opt-in, net.options.restoreBroken)
// ASSUMPTIONS (the Spider PRD names the option, 'Restore broken dependencies for progressed activities: All / Except in-progress / In-progress only / None',
// but gives no calculation rule): 'inProgress' = the In-progress-only mode: the REMAINING work of a started activity is also held back by its FS / SS
// logic (the predecessor's lag-shifted finish / start), so a successor that started before its predecessor finished is pushed after it. Complete work keeps
// its actuals. The lag counts as on any other link. 'none' (and the option absent) is the Spider default: the link stays broken. Data date Wed 2024-01-03 08:00.
const solveWith = (net, o, over) => { net.options = { ...net.options, ...o }; return solveTimeCpm(net, over); };
const at = (net, res, code) => { const i = net.tasks.findIndex(x => x.code === code); return { ES: iso(res.ES[i]), EF: iso(res.EF[i]), LS: iso(res.LS[i]), TF: res.TF[i] / (3600000 / net.unit), plES: res.placed ? iso(res.placed.ES[i]) : null, plEF: res.placed ? iso(res.placed.EF[i]) : null }; };
t('restore broken links: in progress successors started before their predecessor finished are pushed after it (FS and SS); none keeps the link broken', () => {
  const mk = () => NW.networkFromSpider(progSpj([
    act('A', 8),                                                        // not started: Wed 08:00 - 17:00
    act('B', 8, { FactStart: sd(2024, 1, 2, 8) }),                      // started Tue, before A even began: FS from A is broken
    act('D', 8, { FactStart: sd(2024, 1, 2, 8) }),                      // started Tue: SS + 4 h from A (A starts Wed 08:00) is broken
    act('F', 0, { DPH: 'Duration', DurPlan: '0', FactStart: sd(2024, 1, 1, 8), FactFin: sd(2024, 1, 2, 17) }),
    act('E', 8, { FactStart: sd(2024, 1, 3, 8) }),                      // FS from the completed F: not broken
  ], [link('A', 'B'), link('A', 'D', 'SS', 4), link('F', 'E')]));
  let net = mk(), res = solveWith(net, {});
  eq(at(net, res, 'B').ES, '2024-01-03 08:00', 'option absent: B restarts at the data date, A ignored'); eq(at(net, res, 'D').EF, '2024-01-03 17:00', 'option absent: D ends Wed 17:00');
  net = mk(); res = solveWith(net, { restoreBroken: 'none' });
  eq(at(net, res, 'B').ES, '2024-01-03 08:00', "'none': the link stays broken");
  net = mk(); res = solveWith(net, { restoreBroken: 'inProgress' });
  eq(at(net, res, 'B').ES, '2024-01-04 08:00', "'inProgress': B (FS A) waits for A's finish Wed 17:00 -> Thu 08:00"); eq(at(net, res, 'B').EF, '2024-01-04 17:00', 'B 8 h remaining end Thu 17:00');
  eq(at(net, res, 'D').ES, '2024-01-03 13:00', "'inProgress': D (SS A + 4 h) starts Wed 12:00 -> next shift 13:00"); eq(at(net, res, 'D').EF, '2024-01-04 12:00', 'D: 4 h Wed + 4 h Thu -> Thu 12:00');
  eq(at(net, res, 'E').ES, '2024-01-03 08:00', "'inProgress': E (FS from a completed F) is not broken, stays at the data date");
  eq(at(net, res, 'A').ES, '2024-01-03 08:00', 'A itself is untouched');
});

// ---------------------------------------------------------------- 13. backward scheduling from a target finish and ALAP placement (opt-in)
// SCH-002: 'direction forward or backward from target finish, and ASAP/ALAP placement'. The probe pack (MODE02_cpm_bwd, RSC33_rsc_backward/cpm_bwd) now evidences Spider's backward CPM
// and supersedes the earlier assumption that the ASAP dates stay the forward ones:
//  * options: net.options.direction 'backward' (+ targetFinish, the DirTime instant) or net.options.asap 'alap'; both absent = the forward CPM, byte for byte;
//  * backward: the target finish is the ceiling of the backward pass (soft: earlier than the forward finish = negative float); the project then STARTS at the earliest late start
//    of the not-started work and the forward pass runs from there, so ES / EF / floats follow the target and the parallel activity D sits at its ES (Spider AsapStart = Start);
//  * 'alap' (asap = alap): ES / EF / LS / LF / floats stay the ASAP network (Spider: float = ALAP start - ASAP start); res.placed = every not-started activity at its late dates;
//  * 'alap' without a target places against the forward finish; Complete and in-progress work is never moved; the per-activity Alap flag is not read.
// Chain A (8 h) -> B (8 h) -> C (4 h) FS plus D (4 h) FS after A, from Mon 2024-01-01 08:00: forward A Mon, B Tue, C Wed 08:00-12:00 (finish Wed 12:00), D Tue 08:00-12:00.
const chain = () => NW.networkFromSpider(build({ acts: [act('A', 8), act('B', 8), act('C', 4), act('D', 4)], links: [link('A', 'B'), link('B', 'C'), link('A', 'D')] }));
const T = (y, m, d, h) => Date.UTC(y, m - 1, d, h);
t('backward: a target finish equal to the forward finish gives late dates equal to the forward dates on the chain (float 0), D keeps its float', () => {
  const net = chain(), res = solveWith(net, { direction: 'backward', targetFinish: T(2024, 1, 3, 12) });
  for (const [c, es, ef] of [['A', '2024-01-01 08:00', '2024-01-01 17:00'], ['B', '2024-01-02 08:00', '2024-01-02 17:00'], ['C', '2024-01-03 08:00', '2024-01-03 12:00']]) {
    const x = at(net, res, c); eq(x.ES, es, `${c} early start`); eq(x.LS, es, `${c} late start = early start`); eq(x.plES, es, `${c} placed start = forward start`); eq(x.plEF, ef, `${c} placed finish = forward finish`); eq(x.TF, 0, `${c} float 0`);
  }
  const D = at(net, res, 'D'); eq(D.ES, '2024-01-02 08:00', 'D early start Tue'); eq(D.TF, 8, 'D float 8 h'); eq(D.plES, '2024-01-02 08:00', 'D placed at its early start Tue 08:00 (Spider backward: Start = AsapStart, not the late start)'); eq(D.plEF, '2024-01-02 12:00', 'D placed finish Tue 12:00');
});
t('backward: a later target finish moves every placed date by the slack, the plan dates are the placed ones', () => {
  const net = chain(), res = solveWith(net, { direction: 'backward', targetFinish: T(2024, 1, 5, 12) });
  const A = at(net, res, 'A'), B = at(net, res, 'B'), C = at(net, res, 'C');
  eq(A.ES, '2024-01-03 08:00', 'A early start = the project start moved to the earliest late start (Wed)'); eq(A.TF, 0, 'A float 0 (critical against the target Fri 12:00)'); eq(A.LS, '2024-01-03 08:00', 'A late start Wed 08:00');
  eq(A.plES, '2024-01-03 08:00', 'A placed Wed'); eq(B.plES, '2024-01-04 08:00', 'B placed Thu'); eq(B.plEF, '2024-01-04 17:00', 'B placed finish Thu 17:00'); eq(C.plES, '2024-01-05 08:00', 'C placed Fri 08:00'); eq(C.plEF, '2024-01-05 12:00', 'C placed finish = the target Fri 12:00');
  eq(res.finish, T(2024, 1, 5, 12), 'the project finish the floats use is the target');
});
t('backward: a target earlier than the forward finish gives negative float and the placed dates cannot break logic (they equal the forward dates)', () => {
  const net = chain(), res = solveWith(net, { direction: 'backward', targetFinish: T(2024, 1, 2, 17) });
  eq(at(net, res, 'C').TF, -4, 'C float -4 h (Wed 12:00 against Tue 17:00: one 4 h morning)'); eq(at(net, res, 'C').plES, '2024-01-03 08:00', 'C stays at its forward start'); eq(at(net, res, 'A').plES, '2024-01-01 08:00', 'A stays at Monday');
});
t('alap: placement without a target uses the forward finish; the critical chain stays, D slides to Wed; forward direction with a target ignores it', () => {
  let net = chain(), res = solveWith(net, { asap: 'alap' });
  eq(at(net, res, 'D').plES, '2024-01-03 08:00', 'D placed Wed 08:00'); eq(at(net, res, 'B').plES, '2024-01-02 08:00', 'B (critical) stays Tue'); eq(at(net, res, 'D').ES, '2024-01-02 08:00', 'D early start still Tue');
  net = chain(); res = solveWith(net, { targetFinish: T(2024, 1, 5, 12) });
  eq(res.placed, undefined, 'forward direction, ASAP: no placed dates'); eq(at(net, res, 'C').TF, 0, 'the target is ignored going forward');
});
t('backward / alap: in-progress and complete work is never moved; options absent give exactly the old result', () => {
  const spj = () => progSpj([act('A', 0, { DPH: 'Duration', DurPlan: '0', FactStart: sd(2024, 1, 1, 8), FactFin: sd(2024, 1, 2, 17) }), act('B', 8, { FactStart: sd(2024, 1, 2, 13) }), act('C', 4)], [link('A', 'B'), link('B', 'C')]);
  let net = NW.networkFromSpider(spj()); const base = solveTimeCpm(net);
  const res = solveWith(net, { direction: 'backward', targetFinish: T(2024, 1, 10, 12) });
  eq(at(net, res, 'A').plES, '2024-01-01 08:00', 'A (complete) keeps its actuals'); eq(at(net, res, 'B').plES, '2024-01-03 08:00', 'B (in progress) stays at the data date'); eq(at(net, res, 'C').plES, '2024-01-10 08:00', 'C (not started) placed at the target');
  net = NW.networkFromSpider(spj()); const off = solveTimeCpm(net);
  eq(JSON.stringify([off.ES, off.EF, off.LS, off.LF, off.TF, off.FF]), JSON.stringify([base.ES, base.EF, base.LS, base.LF, base.TF, base.FF]), 'a second run without options is identical'); eq(off.placed, undefined, 'no placed key');
});

console.log('fixture gate (AIRL_SPIDER_DIR)');
{
  const found = SPIDER_KEYS.map(k => [k, spiderFixture(k)]).filter(([, f]) => existsSync(f));
  if (!found.length) console.log('  - SKIP: no Spider exports (set AIRL_SPIDER_DIR and map spider-client-a ... in scripts/fixtures.local.json or AIRL_SPIDER_MAP)');
  for (const [key, file] of found) {
    t(`${key}: Spider CPM reproduced (tolerance ${TOL_H} h)`, () => {
      const r = scoreSpider(JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/, '')));
      const c = r.cnt;
      console.log(`      N=${r.n}  ES ${c.ES}  EF ${c.EF}  LS ${c.LS}  LF ${c.LF}  TF ${c.TF}  FF ${c.FF}/${r.nFF}  critical ${c.crit}`);
      if (r.miss.length) console.log('      misses: ' + r.miss.slice(0, 6).join(' | ') + (r.miss.length > 6 ? ' ...' : ''));
      ok(r.ok, `${key}: solved`);
      // every export is a CPM export of Spider itself: all seven quantities reproduce for every activity (the 99-activity sample has lunch shifts,
      // resource calendars, a hammock, StartDir and collective-vacation exceptions; before this CPM it matched 33 / 1 / 5 / 2 of 98 on ES / EF / LS / LF)
      const want = { ES: r.n, EF: r.n, LS: r.n, LF: r.n, TF: r.n, FF: r.nFF, crit: r.n };
      for (const [k, v] of Object.entries(want)) ok(c[k] >= v, `${key}: ${k} ${c[k]}/${v}`);
    });
  }
}
console.log('fixture gate, in-progress exports (SPIDER_PROGRESS_KEYS)');
{
  const found = SPIDER_PROGRESS_KEYS.map(k => [k, spiderFixture(k)]).filter(([, f]) => existsSync(f));
  if (!found.length) console.log('  - SKIP: no in-progress Spider exports (set AIRL_SPIDER_DIR and map spider-progress-cpm-1 ... in AIRL_SPIDER_MAP)');
  for (const [key, file] of found) {
    t(`${key}: the stored dates, floats and project dates of the in-progress export reproduce`, () => {
      const p = spiderParity(SP.spiderToProject(readFileSync(file, 'utf8').replace(/^﻿/, '')).project);
      ok(!!p && p.state === 'passed', `${key}: parity card passed (state ${p && p.state})`);
      for (const [k, [got, want]] of Object.entries(p.fields)) ok(got >= want, `${key}: ${k} ${got}/${want}`);
      for (const x of p.project || []) ok(x.ok, `${key}: project ${x.f}`);
    });
  }
  const foundRsc = SPIDER_PROGRESS_RSC_KEYS.map(k => [k, spiderFixture(k)]).filter(([, f]) => existsSync(f));
  for (const [key, file] of foundRsc) {
    t(`${key}: the levelled dates and project dates of the in-progress resource-constrained export reproduce (RSC card)`, () => {
      const p = spiderParityRsc(SP.spiderToProject(readFileSync(file, 'utf8').replace(/^﻿/, '')).project);
      ok(!!p && p.state === 'passed', `${key}: RSC parity card passed (state ${p && p.state})`);
      for (const [k, [got, want]] of Object.entries(p.fields)) ok(got >= want, `${key}: ${k} ${got}/${want}`);
      for (const x of p.project || []) ok(x.ok, `${key}: project ${x.f}`);
    });
  }
}

console.log(fails ? `\n✗ ${fails} failed, ${passes} passed` : `\n✓ spider-minute-cpm suite passed (${passes} checks)`);
process.exit(fails ? 1 : 0);
