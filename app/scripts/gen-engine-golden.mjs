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

// ---- CPM (slice RS-CPM.1): the full solveCPM result on plain projects (no progress, constraints, LOE, continuous work or
// solver options; calendar exceptions allowed: they change no cpmSolve branch). The input is the project with each calendar
// as its constructor arguments; per-activity maps become arrays in activity order (JS key order is not part of the contract).
const CPM_KEYS = 'ok,mode,S,F,ES,EF,LS,LF,TF,critical,makespan,makespanWd,usage,overloads,order,dataDate,RS,REM,loeDur,violations';
function cpmCase(label, p) {
  const input = {
    horizon: p.horizon, defaultCal: p.defaultCal,
    calendars: Object.values(p.calendars).map(c => ({
      id: c.id, name: c.name, week: c.week.map(w => (w ? 1 : 0)), day0: c.day0, horizon: c.horizon,
      nonWorkDays: c.exceptions ?? [], workDays: c.workExceptions ?? [],
    })),
    resources: p.resources.map(r => ({ id: r.id, cap: r.cap })),
    activities: p.activities.map(a => ({ id: a.id, dur: a.dur, ...(a.cal ? { cal: a.cal } : {}), preds: a.preds, req: a.req || {} })),
  };
  const res = E.solveCPM(p);
  if (!res.ok) return { label, input, out: { ok: false, error: res.error, cycle: res.cycle } };
  if (Object.keys(res).join(',') !== CPM_KEYS) throw new Error(`${label}: solveCPM returned keys ${Object.keys(res)}, the Rust port covers ${CPM_KEYS}`);
  if (Object.keys(res.loeDur).length || res.violations.length || res.dataDate !== 0) throw new Error(`${label}: not a plain project`);
  const per = k => p.activities.map(a => res[k][a.id]);
  return {
    label, input,
    out: {
      ok: true, order: res.order, ES: per('ES'), EF: per('EF'), S: per('S'), F: per('F'), LS: per('LS'), LF: per('LF'), TF: per('TF'),
      RS: per('RS'), REM: per('REM'), critical: [...res.critical], makespan: res.makespan, makespanWd: res.makespanWd,
      usage: p.resources.map(r => [...res.usage[r.id]]), overloads: res.overloads,
    },
  };
}
const cpmCases = [];
for (const [key, build] of Object.entries({ construction: E.buildConstruction, j30: E.buildJ30, j120: E.buildJ120,
  dragFig1: E.buildDragFig1, dragReverse: E.buildDragReverse, dragCalendar: E.buildDragCalendar })) cpmCases.push(cpmCase(key, build()));
const smPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'uploads', 'j12051_2.sm');
cpmCases.push(cpmCase('j12051_2', E.buildFromSMText(readFileSync(smPath, 'utf8'), 'j12051_2.sm')));
{ // a three-link loop behind an acyclic head
  const p = E.buildDragFig1();
  p.activities[0].preds = [{ id: 'C', type: 'FS', lag: 0 }];
  cpmCases.push(cpmCase('cycle/A-B-C', p));
}
// differential fuzz: seeded random plain networks. Activities in shuffled array order, all four link types, lags -4..6,
// links without type / lag (FS, 0), milestones, links to unknown ids, mixed calendars (exceptions, day0, horizons shorter or
// longer than the project's: work clipped at horizon + 1, usage days past the arrays),
// resources with overloads; one network in eight gets a back link, so some are cycles.
const fr = E.mulberry32(20261018);
const fi = (lo, hi) => lo + Math.floor(fr() * (hi - lo + 1));
const LT = ['FS', 'SS', 'FF', 'SF'];
for (let i = 0; i < 60; i++) {
  const n = fi(1, 24), H = fi(5, 90), nc = fi(1, 3), calendars = {};
  for (let c = 0; c < nc; c++) {
    const week = Array.from({ length: 7 }, () => (fr() < 0.75 ? 1 : 0)), u = fr(), ch = u < 0.2 ? fi(0, H) : u < 0.3 ? fi(H, H + 10) : H;
    const pick = k => Array.from({ length: k }, () => fi(-2, ch + 2));
    calendars['c' + c] = fr() < 0.5 ? E.makeCalendar('c' + c, 'Cal ' + c, week, fi(0, 6), ch)
      : E.makeCalendarWithExceptions('c' + c, 'Cal ' + c, week, fi(0, 6), ch, pick(fi(0, 6)), pick(fi(0, 4)));
  }
  const resources = Array.from({ length: fi(0, 3) }, (_, k) => ({ id: 'R' + k, cap: fi(1, 6) }));
  const ids = Array.from({ length: n }, (_, k) => 'X' + k), acts = [];
  for (let k = 0; k < n; k++) {
    const preds = [];
    for (let m = fi(0, Math.min(3, k)); m > 0; m--) { const l = { id: ids[fi(0, k - 1)], type: LT[fi(0, 3)], lag: fr() < 0.5 ? 0 : fi(-4, 6) }; if (fr() < 0.1) { delete l.type; delete l.lag; } preds.push(l); }
    if (fr() < 0.05) preds.push({ id: 'ghost', type: 'FS', lag: 1 });
    const req = {};
    for (const r of resources) if (fr() < 0.5) req[r.id] = fi(0, 4);
    const a = { id: ids[k], dur: fr() < 0.15 ? 0 : fi(1, 9), preds, req };
    if (fr() < 0.7) a.cal = 'c' + fi(0, nc - 1);
    acts.push(a);
  }
  if (n > 2 && fr() < 0.125) acts[fi(0, n - 2)].preds.push({ id: ids[n - 1], type: LT[fi(0, 3)], lag: 0 });
  for (let k = n - 1; k > 0; k--) { const j = fi(0, k); [acts[k], acts[j]] = [acts[j], acts[k]]; }
  cpmCases.push(cpmCase(`fuzz/${i}`, { horizon: H, defaultCal: 'c0', calendars, resources, activities: acts }));
}

const files = { 'rng.json': rng, 'calendar.json': { cases }, 'cpm.json': { cases: cpmCases } };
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
