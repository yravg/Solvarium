// Golden files for the Rust engine port (engine-rs/): the JS engine (src/engine/engine.js) is the oracle and the
// Rust crates must reproduce these numbers exactly. Slice 1: mulberry32 sequences and the day-grid calendar functions
// on the construction / j30 / drag-calendar datasets, hand-made exception cases and seeded random calendars.
//   node scripts/gen-engine-golden.mjs           write engine-rs/golden/*.json
//   node scripts/gen-engine-golden.mjs --check   exit 1 when a committed golden file differs from what the engine gives now
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as E from '../src/engine/engine.js';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'engine-rs', 'golden');
const check = process.argv.includes('--check');

// ---- RNG: first 64 outputs per seed (seeds outside u32 show JavaScript's `seed >>> 0`)
const SEEDS = [0, 1, 2, 7, 42, 227, 12345, 0x6D2B79F5, 0x7FFFFFFF, 0x80000000, 0xFFFFFFFF, -1, -12345];
const rng = {
  cases: SEEDS.map(seed => {
    const r = E.mulberry32(seed);
    return { seed, seedU32: seed >>> 0, values: Array.from({ length: 64 }, () => r()) };
  }),
};

// ---- Calendars: the constructor arguments, every array makeCalendar builds, and each function over a grid of inputs
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const uniq = xs => [...new Set(xs)].sort((a, b) => a - b);
function calCase(label, cal) {
  const H = cal.horizon;
  const t = uniq([-1000, -H - 10, ...range(-3, H + 3), 2 * H + 10, 1e6]); // the grid plus far-out days (data dates before the start, dates past the horizon)
  const d = uniq([-1000, -5, -1, 0, 1, 2, 3, 4, 5, 7, 10, 15, 25, H, H + 1, H + 5, 1e6]);
  const lag = uniq([...range(-12, 12), -25, 25, -H - 2, H + 2, -1e6, 1e6]);
  const tSample = t.filter((_, i) => i % 4 === 0);
  const grid = (xs, ys, f) => xs.map(x => ys.map(y => f(x, y)));
  return {
    label,
    args: {
      id: cal.id, name: cal.name, week: cal.week.map(w => (w ? 1 : 0)), day0: cal.day0, horizon: H,
      nonWorkDays: cal._nonWorkDays ?? null, workDays: cal._workDays ?? null,
    },
    cal: {
      id: cal.id, name: cal.name, week: cal.week.map(w => (w ? 1 : 0)), day0: cal.day0, horizon: cal.horizon,
      isWork: [...cal.isWork], workList: cal.workList, idxBefore: [...cal.idxBefore], firstIdxAtOrAfter: [...cal.firstIdxAtOrAfter],
      exceptions: cal.exceptions ?? null, workExceptions: cal.workExceptions ?? null, hasExceptions: E.calendarHasExceptions(cal),
    },
    t, d, lag, tSample,
    addWork: grid(t, d, (s, n) => E.addWork(cal, s, n)),
    snapStart: grid(t, d, (s, n) => E.snapStart(cal, s, n)),
    minStartForFinish: grid(t, d, (x, n) => E.minStartForFinish(cal, x, n)),
    maxStartForFinish: grid(t, d, (f, n) => E.maxStartForFinish(cal, f, n)),
    advanceWork: grid(t, lag, (s, l) => E.advanceWork(cal, s, l)),
    wdBefore: t.map(x => E.wdBefore(cal, x)),
    wdBetween: grid(tSample, tSample, (s, f) => E.wdBetween(cal, s, f)),
  };
}
// a calendar built with exceptions keeps the raw lists so the Rust test can rebuild it from the same input
function withX(id, name, week, day0, H, nonWorkDays, workDays) {
  const cal = E.makeCalendarWithExceptions(id, name, week, day0, H, nonWorkDays, workDays);
  return Object.assign(cal, { _nonWorkDays: nonWorkDays, _workDays: workDays });
}
const wk5 = [1, 1, 1, 1, 1, 0, 0], wk6 = [1, 1, 1, 1, 1, 1, 0], wk7 = [1, 1, 1, 1, 1, 1, 1], wk0 = [0, 0, 0, 0, 0, 0, 0];
const cases = [];
for (const [key, build] of [['construction', E.buildConstruction], ['j30', E.buildJ30], ['dragCalendar', E.buildDragCalendar]]) {
  const p = build();
  for (const [cid, cal] of Object.entries(p.calendars)) cases.push(calCase(`${key}/${cid}`, cal));
}
cases.push(calCase('exceptions/holidays+workdays', withX('hol', 'Holidays', wk5, 2, 60, [3, 4, 10, 10, -1, 61, 62, 70], [5, 6, 12, 4, 61, -2])));
cases.push(calCase('exceptions/out-of-grid-only', withX('oob', 'Out of grid', wk6, 6, 20, [-5, 999], [])));
cases.push(calCase('exceptions/empty-lists', withX('none', 'Empty lists', wk5, 0, 15, [], [])));
cases.push(calCase('edge/no-working-days', E.makeCalendar('zero', 'No work', wk0, 3, 10)));
cases.push(calCase('edge/only-work-exceptions', withX('wx', 'Weekends only', wk0, 0, 21, [], [5, 6, 12, 13, 19, 20])));
cases.push(calCase('edge/horizon-0', E.makeCalendar('h0', 'Horizon 0', wk7, 0, 0)));
cases.push(calCase('edge/horizon-1-weekend', E.makeCalendar('h1', 'Horizon 1', wk5, 5, 1)));
// differential fuzz: seeded random weeks, day0, horizons and exception lists
const r = E.mulberry32(20261017);
const ri = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
for (let i = 0; i < 30; i++) {
  const H = ri(0, 60), week = Array.from({ length: 7 }, () => (r() < 0.7 ? 1 : 0));
  const pick = n => Array.from({ length: n }, () => ri(-3, H + 4));
  cases.push(calCase(`fuzz/${i}`, withX(`f${i}`, `Fuzz ${i}`, week, ri(0, 6), H, pick(ri(0, 8)), pick(ri(0, 5)))));
}

const files = { 'rng.json': rng, 'calendar.json': { cases } };
mkdirSync(OUT, { recursive: true });
let stale = 0;
for (const [name, data] of Object.entries(files)) {
  const path = join(OUT, name), text = JSON.stringify(data) + '\n';
  if (check) {
    let old = null;
    try { old = readFileSync(path, 'utf8').replace(/\r\n/g, '\n'); } catch {} // a checkout may turn LF into CRLF
    if (old !== text) { stale++; console.log(`STALE  engine-rs/golden/${name}: the JS engine output changed, run node scripts/gen-engine-golden.mjs`); }
    else console.log(`ok     engine-rs/golden/${name}`);
  } else {
    writeFileSync(path, text);
    console.log(`wrote  engine-rs/golden/${name} (${text.length} bytes)`);
  }
}
if (stale) process.exit(1);
