// Spider Project exports of IMPORTED P6 schedules: why the engines used to differ from SP's stored dates.
//
// Part 1 (CI, synthetic, hand-computed; 2024-01-01 is a Monday): SP writes a week twice in `weeks` / its `days` rows when two calendars share it
// (the owner's CORP00103.json lists `week24` twice, so every Mon-Sun 00:00-24:00 row is there twice). The calendar model must read one
// working interval per (week, weekday), never the same hours twice: duplicated rows used to double the working time of the calendar, so
// every activity on it ran in half its duration.
// Part 2 (optional gate on the owner's SP exports of P6 files): AIRL_SPIDER_P6_DIR = the 'SP from P6' folder, keys spider-p6-* in AIRL_SPIDER_MAP.
// Missing = SKIP.
//
// Usage: npm run test:spider-p6-import
import { existsSync, readFileSync } from 'node:fs';
import * as NW from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import * as SP from '../src/io/spider.js';
import { spiderP6Fixture, SPIDER_P6_KEYS } from './fixtures.mjs';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const t = (name, fn) => {
  console.log(name);
  try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.message) || e).split('\n')[0]); }
};
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);
const iso = (ms) => (ms == null ? 'null' : new Date(ms).toISOString().slice(0, 16).replace('T', ' '));

// ---------------------------------------------------------------- part 1: duplicated week rows
const WK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const dup = (rows) => [...rows, ...rows];
const rows24 = [1, 2, 3, 4, 5, 6, 7].map(n => ({ WeekCode: 'W24', DayNumber: String(n), Start: '0:00', Fin: '24:00' }));
const rows8 = [2, 3, 4, 5, 6].map(n => ({ WeekCode: 'W8', DayNumber: String(n), Start: '8:00', Fin: '16:00' }));
const w24 = { Code: 'W24', Name: '24/7', MeanWorkDay: '24', ...Object.fromEntries([...WK, 'Sat', 'Sun'].map(d => [d, '24'])) };
const w8 = { Code: 'W8', Name: '8-16', MeanWorkDay: '8', ...Object.fromEntries(WK.map(d => [d, '8'])) };
const synth = (acts, duplicate) => ({
  project: { Code: 'DUP', Name: 'duplicated week rows', CurTime: String(Date.UTC(2024, 0, 1, 8) / 1000) },
  weeks: duplicate ? dup([w24, w8]) : [w24, w8],
  days: duplicate ? dup([...rows24, ...rows8]) : [...rows24, ...rows8],
  calendars: [{ Code: 'C24', Name: '24/7', MeanWorkDay: '24', WeekCode: 'W24', Main: 'Main' }, { Code: 'C8', Name: '8-16', MeanWorkDay: '8', WeekCode: 'W8' }],
  excepts: [], calendarsExcepts: [],
  resources: [{ Code: 'R8', Name: 'crew on 8-16', Calen: 'C8', Number: '1' }],
  assigns: acts.filter(a => a.res).map(a => ({ OperCode: a.Code, ResCode: 'R8', Number: '1' })),
  obsCont: [{ Calen: 'C24', AsapStart: '01/01/24  08:00:00' }],
  activities: acts.map(({ res, ...a }) => a), links: [],
});
const act = (code, cal, h, res) => ({ Code: code, Name: code, Calen: cal, DPH: 'Duration', DurPlan: String(h), Start: '01/01/24  08:00:00', res });
function solve(spj) {
  const net = NW.networkFromSpider(spj, { unit: 60000 }), res = solveTimeCpm(net);
  const ix = Object.fromEntries(net.tasks.map((tk, i) => [tk.code, i]));
  return (c) => [iso(res.ES[ix[c]]), iso(res.EF[ix[c]])];
}
t('a week listed twice with the same hours is read once', () => {
  const acts = [act('A24', 'C24', 60), act('B8', 'C8', 20), act('AR', 'C24', 20, true)];
  for (const dupl of [false, true]) {
    const g = solve(synth(acts, dupl));
    const tag = dupl ? 'duplicated rows' : 'single rows';
    eq(g('A24').join(' -> '), '2024-01-01 08:00 -> 2024-01-03 20:00', `${tag}: 60 h on the 24/7 calendar from Mon 08:00 finish Wed 20:00`);
    eq(g('B8').join(' -> '), '2024-01-01 08:00 -> 2024-01-03 12:00', `${tag}: 20 h on 8-16 from Mon 08:00 finish Wed 12:00`);
    eq(g('AR').join(' -> '), '2024-01-01 08:00 -> 2024-01-03 12:00', `${tag}: 20 h on 24/7 with a crew on 8-16 (intersection) finish Wed 12:00`);
  }
  const m = SP.readSpiderCalendarModel(synth([], true));
  eq(JSON.stringify(m.weeks.W24.days[0]), '[[0,1440]]', 'model: Monday of W24 is one interval');
  eq(JSON.stringify(m.weeks.W8.days[6]), '[]', 'model: Sunday of W8 stays closed');
});

// ---------------------------------------------------------------- part 2: optional gate
console.log('fixture gate (AIRL_SPIDER_P6_DIR)');
{
  const found = SPIDER_P6_KEYS.map(k => [k, spiderP6Fixture(k)]).filter(([, f]) => existsSync(f.json));
  if (!found.length) console.log('  - SKIP: no SP export of a P6 file (set AIRL_SPIDER_P6_DIR and map spider-p6-* in AIRL_SPIDER_MAP)');
  for (const [key, f] of found) {
    t(`${key}: the Spider CPM reproduces the dates SP stored`, () => {
      const spj = JSON.parse(readFileSync(f.json, 'utf8').replace(/^﻿/, ''));
      const net = NW.networkFromSpider(spj), res = solveTimeCpm(net);
      const tol = 0.5 * 3600000; let n = 0, es = 0, ef = 0; const miss = [];
      net.tasks.forEach((tk, i) => {
        const x = tk.spider; if (!x) return; n++;
        if (x.ES != null && Math.abs(res.ES[i] - x.ES) <= tol) es++; else miss.push(`${tk.code} ES ${iso(res.ES[i])} vs ${iso(x.ES)}`);
        if (x.EF != null && Math.abs(res.EF[i] - x.EF) <= tol) ef++; else miss.push(`${tk.code} EF ${iso(res.EF[i])} vs ${iso(x.EF)}`);
      });
      console.log(`      N=${n}  ES ${es}  EF ${ef}`);
      if (miss.length) console.log('      misses: ' + miss.slice(0, 6).join(' | '));
      ok(res.ok, `${key}: solved`);
      ok(es === n && ef === n, `${key}: ES ${es}/${n}, EF ${ef}/${n}`);
    });
  }
}

console.log(fails ? `\n✗ ${fails} failed, ${passes} passed` : `\n✓ spider-p6-import suite passed (${passes} checks)`);
process.exit(fails ? 1 : 0);
