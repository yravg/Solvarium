// Probe-pack parity, group cpmB (CPM26..CPM50 and cpm_v2_check): regression cases for the causes found there.
//   * CPM27  a double link is ONE constraint: succ start >= P1 - lag2 (FS / SS), not the larger of two lags; an absent f_LagUnit2 reads as the first unit
//   * CPM40  the lag of a link runs BACK in the link calendar to the latest instant that still meets the successor (a 6-day activity may run on to Saturday
//            while the 5-day lag calendar has stood still since Friday)
//   * CPM49  a shift that crosses midnight is split at midnight as Spider exports it (Mon 20:00-24:00 + Tue 00:00-04:00), so the mean work day is 4 h, not 24/5
// The first block is hand-computed on synthetic Spider JSON (2024-01-01 is a Monday). The second block reads Spider's own probe files and SKIPs
// without the pack (env PROBE_PACK = the pack folder). No client data.
//
// Usage: node scripts/test-probe-cpmB.mjs
import { existsSync, readFileSync } from 'node:fs';
import * as NW from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import * as SP from '../src/io/spider.js';
import { sprjToSpiderJSON } from '../src/io/sprj.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')); } };

const p2 = (n) => String(n).padStart(2, '0');
const sd = (y, m, d, h = 0) => `${p2(m)}/${p2(d)}/${p2(y % 100)}  ${p2(h)}:00:00`;
const iso = (ms) => (ms == null ? 'null' : new Date(ms).toISOString().slice(0, 16).replace('T', ' '));
const WK5 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], WK6 = [...WK5, 'Sat'];
const hoursCols = (days, h) => Object.fromEntries(days.map(d => [d, String(h)]));
const dayRows = (week, nums, s, f) => nums.flatMap(n => [].concat(s).map((st, i) => ({ WeekCode: week, DayNumber: String(n), Start: st, Fin: [].concat(f)[i] })));
const BASE = () => ({
  weeks: [{ Code: 'W5', Name: 'Mon-Fri 8-12 13-17', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...hoursCols(WK5, 8) }, { Code: 'W6', Name: 'Mon-Sat 8-12 13-17', MeanWorkDay: '8', WorkDays: '6', WorkHours: '48', ...hoursCols(WK6, 8) }],
  days: [...dayRows('W5', [2, 3, 4, 5, 6], ['8:00', '13:00'], ['12:00', '17:00']), ...dayRows('W6', [2, 3, 4, 5, 6, 7], ['8:00', '13:00'], ['12:00', '17:00'])],
  calendars: [{ Code: 'CAL', Name: '5 day', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'W5', ...hoursCols(WK5, 8) }, { Code: 'C6', Name: '6 day', MeanWorkDay: '8', WorkDays: '6', WorkHours: '48', WeekCode: 'W6', ...hoursCols(WK6, 8) }],
  excepts: [], calendarsExcepts: [], resources: [], assigns: [],
});
const act = (code, h, x = {}) => ({ Code: code, Name: code, Calen: 'CAL', DPH: 'Duration', DurPlan: String(h), ...x });
const link = (pred, succ, x = {}) => ({ PredCode: pred, SuccCode: succ, TypeSF: 'Finish-Start', LagType: 'Time', LagUnit: 'Day', Calen: 'CAL', f_UseInSched: 'Yes', f_ResourLink: 'No', ...x });
const run = (acts, links) => {
  const start = sd(2024, 1, 1, 8), d = SP.parseSpiderDate(start);
  const spj = { ...BASE(), project: { Code: 'SYN', Name: 'Synthetic', CurTime: String(Math.floor(d.getTime() / 1000)) }, obsCont: [{ Calen: 'CAL', AsapStart: start }], activities: acts, links };
  const net = NW.networkFromSpider(spj, { unit: 1000 }), res = solveTimeCpm(net), ix = Object.fromEntries(net.tasks.map((x, i) => [x.code, i]));
  return (c) => ({ ES: iso(res.ES[ix[c]]), EF: iso(res.EF[ix[c]]), LS: iso(res.LS[ix[c]]), LF: iso(res.LF[ix[c]]) });
};

t('CPM27: a double link is one constraint, B start >= end of A - lag2 (not the larger of two lags)', () => {
  const g = run([act('A', 24), act('B', 16)], [link('A', 'B', { f_Double: 'Yes', f_LagType2: 'Time', f_Lag2: '1', f_LagUnit2: 'Day', f_Calen2: 'CAL' })]);
  eq(g('A').EF, '2024-01-03 17:00', 'A 24 h ends Wed 17:00');
  eq(g('B').ES, '2024-01-03 08:00', 'B starts a day before the end of A: Wed 08:00');
  eq(g('B').EF, '2024-01-04 17:00', 'B 16 h ends Thu 17:00');
  const g0 = run([act('A', 24), act('B', 16)], [link('A', 'B')]);
  eq(g0('B').ES, '2024-01-04 08:00', 'the same link without the second lag: B starts Thu 08:00');
});

t('CPM40: the lag runs back in the link calendar to the latest instant (6-day activity, 5-day lag calendar)', () => {
  const g = run([act('A', 48, { Calen: 'C6' }), act('B', 8)], [link('A', 'B', { Lag: '1' })]);
  eq(g('A').EF, '2024-01-06 17:00', 'A 48 h on Mon-Sat ends Sat 17:00');
  eq(g('B').ES, '2024-01-09 08:00', 'B: one day of lag in the 5-day calendar from Saturday ends Mon 17:00, B starts Tue 08:00');
  eq(g('A').LF, '2024-01-06 17:00', 'A late finish stays Sat 17:00 (the early finish): the critical chain has no float');
  eq(g('A').LS, '2024-01-01 08:00', 'A late start Mon 08:00');
});

t('1km_road ct1: a Productivity activity runs on DurPlanD x MeanWorkDay (3.24325 d), not on the DurPlan hours Spider writes a few seconds short', () => {
  const g = run([act('P', 7.99972222222222, { DPH: 'Productivity', DurPlanD: '1' }), act('D', 8, { DurPlanD: '1.25' })], []);
  eq(g('P').EF, '2024-01-01 17:00', 'Productivity: 1 d x 8 h = 8 h (DurPlan 1 s short), ends Mon 17:00 (16:59 on DurPlan)');
  eq(g('D').EF, '2024-01-01 17:00', 'Duration: DurPlan 8 h stays the input, ends Mon 17:00');
});

const PACK = (process.env.PROBE_PACK || 'E:/devReference/Spider Import/Grok files/Spider-Probes-Pack/Spider-Probes-Pack').replace(/\\/g, '/').replace(/\/?$/, '/');
const sprj = (f) => sprjToSpiderJSON(new Uint8Array(readFileSync(PACK + f)), { name: f });
const gate = (name, file, fn) => { if (!existsSync(PACK + file)) { console.log(name + '\n  SKIP (no probe pack at ' + PACK + ')'); return; } t(name, () => fn(sprj(file))); };

gate('CPM27 sprj: the second lag unit of a double link is read (absent f_LagUnit2 = unit of the first lag)', 'sprj/academy23/CPM27_double_lag.001.sprj', (j) => {
  const l = j.links[0];
  eq(l.f_Double, 'Yes', 'the link is a double link'); eq(l.f_LagUnit2, 'Day', 'f_LagUnit2 = Day'); eq(String(l.f_Lag2), '1', 'f_Lag2 = 1');
});

gate('CPM49 sprj: a night shift is split at midnight and every working weekday holds 4 h', 'sprj/academy23/CPM49_night_cal.001.sprj', (j) => {
  const w = j.weeks.find(x => x.Code === 'wnt');
  eq(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(k => w[k]).join(','), '4,4,4,4,4,4', 'week hours Mon..Sat 4 each');
  const d = j.days.filter(x => x.WeekCode === 'wnt').map(x => `${x.DayNumber} ${x.Start}-${x.Fin}`).join('; ');
  eq(d, '2 20:00-24:00; 3 0:00-4:00; 4 0:00-4:00; 5 0:00-4:00; 6 0:00-4:00; 7 0:00-4:00', 'day rows as Spider exports them');
  eq(SP.readSpiderCalendarModel(j).calendars.nt.meanWorkDay, 4, 'mean work day 4 h (Spider MeanWorkDay 4)');
});

console.log(`\n${fails ? '✗' : '✓'} probe-cpmB suite ${fails ? 'FAILED' : 'passed'} (${passes} checks${fails ? ', ' + fails + ' failed' : ''})`);
process.exit(fails ? 1 : 0);
