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
const projInput = p => ({
  horizon: p.horizon, defaultCal: p.defaultCal,
  calendars: Object.values(p.calendars).map(c => ({
    id: c.id, name: c.name, week: c.week.map(w => (w ? 1 : 0)), day0: c.day0, horizon: c.horizon,
    nonWorkDays: c.exceptions ?? [], workDays: c.workExceptions ?? [],
  })),
  resources: p.resources.map(r => ({ id: r.id, cap: r.cap })),
  activities: p.activities.map(a => ({ id: a.id, dur: a.dur, ...(a.cal ? { cal: a.cal } : {}), preds: a.preds, req: a.req || {} })),
});
function cpmCase(label, p) {
  const input = projInput(p);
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

// ---- AIRL (slice RS-AIRL.1): makeOrder per rule and the airl serial placement (opts = {}) on plain projects. orders[name] is the
// makeOrder list ('RND:<seed>' for the random rule, whose key is drawn per comparison of V8's TimSort) or { error } when the
// CPM throws; runs[k] = { priority (a name in orders or an explicit id list), out }. Events are [id, orderIdx, precStart, start,
// finish, delayed]; res.order is checked equal to the priority here and in the Rust test, so it is not stored.
const RULES = ['LST', 'LFT', 'SLK', 'ES', 'MTS'];
const AIRL_KEYS = 'ok,mode,S,F,makespan,makespanWd,usage,overloads,events,order', EVENT_KEYS = 'id,orderIdx,precStart,start,finish,delayed';
function airlOut(label, p, priority) {
  const res = E.airl(p, priority);
  if (!res.ok) {
    const keys = Object.keys(res).join(',');
    if (keys !== 'ok,error,activity' && keys !== 'ok,error,cycle') throw new Error(`${label}: airl failed with keys ${keys}`);
    return { ok: false, error: res.error, ...('activity' in res ? { activity: res.activity } : { cycle: res.cycle ?? null }) };
  }
  if (Object.keys(res).join(',') !== AIRL_KEYS) throw new Error(`${label}: airl returned keys ${Object.keys(res)}, the Rust port covers ${AIRL_KEYS}`);
  if (res.mode !== 'airl' || res.order.join('\u0000') !== priority.join('\u0000')) throw new Error(`${label}: airl mode / order is not the priority`);
  for (const e of res.events) if (Object.keys(e).join(',') !== EVENT_KEYS) throw new Error(`${label}: event keys ${Object.keys(e)}`);
  return {
    ok: true, S: p.activities.map(a => res.S[a.id]), F: p.activities.map(a => res.F[a.id]), makespan: res.makespan, makespanWd: res.makespanWd,
    usage: p.resources.map(r => [...res.usage[r.id]]), overloads: res.overloads,
    events: res.events.map(e => [e.id, e.orderIdx, e.precStart, e.start, e.finish, e.delayed]),
  };
}
function airlCase(label, p, { seeds = [1], runs = ['LST', `RND:${seeds[0]}`], input = projInput(p) } = {}) {
  const orders = {};
  for (const name of [...RULES, ...seeds.map(sd => `RND:${sd}`)]) {
    const [rule, seed] = name.split(':');
    try { orders[name] = E.makeOrder(p, rule, seed === undefined ? 1 : +seed); } catch (e) { orders[name] = { error: e.message }; }
  }
  return { label, input, orders, runs: runs.filter(r => typeof r !== 'string' || Array.isArray(orders[r]))
    .map(priority => ({ priority, out: airlOut(label, p, typeof priority === 'string' ? orders[priority] : priority) })) };
}
const airlCases = [];
for (const [key, build] of Object.entries({ construction: E.buildConstruction, j30: E.buildJ30, j120: E.buildJ120,
  dragFig1: E.buildDragFig1, dragReverse: E.buildDragReverse, dragCalendar: E.buildDragCalendar })) airlCases.push(airlCase(key, build(), { seeds: [1, 42] }));
{
  const p = E.buildFromSMText(readFileSync(smPath, 'utf8'), 'j12051_2.sm');
  const best = JSON.parse(readFileSync(join(dirname(smPath), '..', 'best-order-227.json'), 'utf8'));
  const c = airlCase('j12051_2', p, { seeds: [1, 227], runs: ['LST', 'RND:227', best.order] });
  if (c.runs[2].out.makespan !== 227 || best.mk !== 227) throw new Error('j12051_2: the stored best order no longer replays to 227 d');
  airlCases.push(c);
}
{ const p = E.buildDragFig1(); p.activities[0].preds = [{ id: 'C', type: 'FS', lag: 0 }]; airlCases.push(airlCase('cycle/A-B-C', p, { runs: [['A', 'B', 'C', 'D']] })); }
// grid edges: a calendar longer than the project horizon (last working day exactly H + 1 fits, one more does not), and usage
// past 32767 (Int16Array wraps and the fit check reads the wrapped value)
const edge = (H, ch, resources, activities) => ({ horizon: H, defaultCal: 'c0', calendars: { c0: E.makeCalendar('c0', 'All days', [1, 1, 1, 1, 1, 1, 1], 0, ch) }, resources, activities });
airlCases.push(airlCase('edge/last-day-H+1', edge(5, 8, [], [{ id: 'A', dur: 7, preds: [], req: {} }])));
airlCases.push(airlCase('edge/past-H+1', edge(5, 8, [], [{ id: 'A', dur: 8, preds: [], req: {} }])));
airlCases.push(airlCase('edge/int16-wrap', edge(10, 10, [{ id: 'R', cap: 100000 }], ['A', 'B', 'C'].map((id, k) => ({ id, dur: 3 - (k >> 1), preds: [], req: { R: k < 2 ? 20000 : 30000 } })))));
// sort coverage: n independent one-day activities, makeOrder only (the Rust test rebuilds the project from sortN)
const sortProject = n => ({ horizon: n + 2, defaultCal: 'c0', calendars: { c0: E.makeCalendar('c0', 'Cal', [1, 1, 1, 1, 1, 1, 1], 0, n + 2) },
  resources: [], activities: Array.from({ length: n }, (_, k) => ({ id: 'X' + k, dur: 1, preds: [], req: {} })) });
for (const n of [0, 1, 2, 63, 64, 65, 128, 300, 1000, 2500]) airlCases.push(airlCase(`sort/${n}`, sortProject(n), { seeds: [1, 7], runs: [], input: { sortN: n } }));
// differential fuzz: seeded random resource-constrained networks (four link types, lags, milestones, unknown predecessors, mixed
// calendars with exceptions, tight capacities, a demand above capacity now and then, short horizons, cycles); priorities: LST,
// RND, a shuffled list (not topological), and now and then a list without one activity (deadlock).
const ar = E.mulberry32(20261019);
const ai = (lo, hi) => lo + Math.floor(ar() * (hi - lo + 1));
for (let i = 0; i < 40; i++) {
  const n = i % 10 === 9 ? ai(60, 220) : ai(1, 30), nc = ai(1, 3), nr = ai(0, 3), calendars = {};
  const resources = Array.from({ length: nr }, (_, k) => ({ id: 'R' + k, cap: ai(1, 8) }));
  const ids = Array.from({ length: n }, (_, k) => 'X' + k), acts = [];
  let work = 0;
  for (let k = 0; k < n; k++) {
    const preds = [];
    for (let m = ai(0, Math.min(3, k)); m > 0; m--) { const l = { id: ids[ai(0, k - 1)], type: LT[ai(0, 3)], lag: ar() < 0.6 ? 0 : ai(-3, 5) }; if (ar() < 0.1) { delete l.type; delete l.lag; } preds.push(l); }
    if (ar() < 0.04) preds.push({ id: 'ghost', type: 'FS', lag: 0 });
    const req = {};
    for (const r of resources) if (ar() < 0.6) req[r.id] = ar() < 0.03 ? r.cap + 1 : ai(0, r.cap);
    const a = { id: ids[k], dur: ar() < 0.12 ? 0 : ai(1, 8), preds, req };
    work += a.dur;
    if (ar() < 0.6) a.cal = 'c' + ai(0, nc - 1);
    acts.push(a);
  }
  const H = ar() < 0.15 ? ai(3, 20) : 2 * work + 20;
  for (let c = 0; c < nc; c++) {
    const week = Array.from({ length: 7 }, () => (ar() < 0.8 ? 1 : 0)); week[ai(0, 6)] = 1;
    const ch = ar() < 0.15 ? ai(H, H + 10) : H, pick = k => Array.from({ length: k }, () => ai(-2, ch + 2));
    calendars['c' + c] = ar() < 0.5 ? E.makeCalendar('c' + c, 'Cal ' + c, week, ai(0, 6), ch)
      : E.makeCalendarWithExceptions('c' + c, 'Cal ' + c, week, ai(0, 6), ch, pick(ai(0, 6)), pick(ai(0, 4)));
  }
  if (n > 2 && ar() < 0.1) acts[ai(0, n - 2)].preds.push({ id: ids[n - 1], type: 'FS', lag: 0 });
  for (let k = n - 1; k > 0; k--) { const j = ai(0, k); [acts[k], acts[j]] = [acts[j], acts[k]]; }
  const shuffled = ids.slice();
  for (let k = n - 1; k > 0; k--) { const j = ai(0, k); [shuffled[k], shuffled[j]] = [shuffled[j], shuffled[k]]; }
  const seed = ai(1, 1e6), runs = ['LST', `RND:${seed}`, shuffled];
  if (n > 1 && ar() < 0.1) runs.push(shuffled.slice(1));
  airlCases.push(airlCase(`fuzz/${i}`, { horizon: H, defaultCal: 'c0', calendars, resources, activities: acts }, { seeds: [seed], runs }));
}

// V8 sort beyond random keys: a mostly consistent comparator on runs of ascending values, so merges gallop and min_gallop
// falls to 1; the Rust timsort unit test rebuilds the data and the comparator from n and seed.
const v8sort = [];
for (const n of [500, 2000]) for (let seed = 1; seed <= 6; seed++) {
  const g = E.mulberry32(seed), xs = [];
  while (xs.length < n) { const len = 1 + Math.floor(g() * 200), base = Math.floor(g() * 1000); for (let k = 0; k < len; k++) xs.push(base + k); }
  xs.length = n;
  const r = E.mulberry32(seed);
  v8sort.push({ n, seed, out: xs.map((_, i) => i).sort((a, b) => (r() < 0.02 ? r() - 0.5 : xs[a] - xs[b])) });
}

const files = { 'rng.json': rng, 'calendar.json': { cases }, 'cpm.json': { cases: cpmCases }, 'airl.json': { cases: airlCases, v8sort } };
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
