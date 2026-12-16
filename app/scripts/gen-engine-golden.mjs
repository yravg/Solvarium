// Golden files for the Rust engine port (engine-rs/): the JS engine (src/engine/engine.js) is the oracle and the
// Rust crates must reproduce these numbers exactly: RNG, calendars, CPM, AIRL / makeOrder, costs and drag, the memetic ordering search (see engine-rs/CHANGELOG.md, RS-GATE),
// the Spider float set (RS-FLD.7).
//   node scripts/gen-engine-golden.mjs           write engine-rs/golden/*.json
//   node scripts/gen-engine-golden.mjs --check   exit 1 when a committed golden file differs from what the engine gives now
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as E from '../src/engine/engine.js';
import { attrsGolden } from './golden-fields-attrs.mjs';
import * as NW from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import * as SPF from '../src/analysis/parity/spiderFloats.js';
import { floatNetInput, floatBaseInput, wbsInput } from '../src/engine/engineApi.js';
import { build, act, link, sd } from './spider-synth.mjs';
import { assignGolden } from './golden-fields-assign.mjs';
import { costFinanceGolden } from './golden-fields-cost.mjs';
import { riskGolden } from './golden-fields-risk.mjs';
import { fuseGolden } from './golden-fuse.mjs';
import { xlgGolden } from './golden-xlg.mjs';
import { xlgTracksGolden } from './golden-xlg-tracks.mjs';
import { xlgVesselsGolden } from './golden-xlg-vessels.mjs';
import { xlgCdGolden } from './golden-xlg-cd.mjs';
import { xlgFieldGolden } from './golden-xlg-field.mjs';
import { xlgContractGolden } from './golden-xlg-contract.mjs';
import { xlgDsvGolden } from './golden-xlg-dsv.mjs';
import { xlgStdGolden } from './golden-xlg-std.mjs';
import { xlgRatesGolden } from './golden-xlg-rates.mjs';
import { xlgRulesGolden } from './golden-xlg-rules.mjs';
import { xlgRulesApplyGolden } from './golden-xlg-rules-apply.mjs';
import { rulePriorityGolden } from './golden-rule-priority.mjs';
import { xlgHlvGolden } from './golden-xlg-hlv.mjs';
import { xlgPlvGolden } from './golden-xlg-plv.mjs';
import { xlgBookGolden } from './golden-xlg-book.mjs';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'engine-rs', 'golden');
const check = process.argv.includes('--check');
if (process.versions.node.split('.')[0] !== '24') { console.error(`gen-engine-golden: the golden files are made on Node 24 (.nvmrc, as CI), this is Node ${process.versions.node}; run nvm use or npx -y node@24`); process.exit(2); }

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

// ---- Costs and drag (slice RS-OPT.1): computeCosts + scoreOf on the CPM and the AIRL (LST) plan, and computeDragTable in both
// modes on plain projects. The input adds the money fields to projInput. A drag row is [id, dur, withDur, withoutDur, withWd,
// withoutWd, drag, dragWd, dragCost, critical, float]; `refuse` marks what the Rust port hands back to JS (an id outside its
// localeCompare characters, an AIRL re-solve that fails: JS writes NaN into that row).
const DRAG_KEYS = 'base,rows,mode', ROW_KEYS = 'id,name,dur,withDur,withoutDur,withWd,withoutWd,drag,dragWd,dragCost,critical,float';
const COST_KEYS = 'timeCost,idleCost,penalty,total,idleByRes,lateWd', IDLE_KEYS = 'peak,idleUnitDays,cost';
const optInput = p => ({ ...projInput(p), resources: p.resources.map(r => ({ id: r.id, cap: r.cap, rate: r.rate ?? null })),
  dayCost: p.dayCost ?? null, deadlineWd: p.deadlineWd ?? null, penaltyPerDay: p.penaltyPerDay ?? null });
function costsOut(label, p, res) {
  if (!res.ok) return null;
  const c = E.computeCosts(p, res);
  if (Object.keys(c).join(',') !== COST_KEYS) throw new Error(`${label}: computeCosts returned keys ${Object.keys(c)}, the Rust port covers ${COST_KEYS}`);
  for (const v of Object.values(c.idleByRes)) if (Object.keys(v).join(',') !== IDLE_KEYS) throw new Error(`${label}: idleByRes keys ${Object.keys(v)}`);
  return { timeCost: c.timeCost, idleCost: c.idleCost, penalty: c.penalty, total: c.total, lateWd: c.lateWd,
    idleByRes: p.resources.map(r => [c.idleByRes[r.id].peak, c.idleByRes[r.id].idleUnitDays, c.idleByRes[r.id].cost]),
    scoreTime: E.scoreOf(p, res, 'time'), scoreCost: E.scoreOf(p, res, 'cost') };
}
function dragOut(label, p, opts) {
  let t;
  try { t = E.computeDragTable(p, opts); } catch (e) { return { error: e.message }; }
  if (Object.keys(t).join(',') !== DRAG_KEYS) throw new Error(`${label}: computeDragTable returned keys ${Object.keys(t)}, the Rust port covers ${DRAG_KEYS}`);
  for (const r of t.rows) if (Object.keys(r).join(',') !== ROW_KEYS) throw new Error(`${label}: drag row keys ${Object.keys(r)}`);
  const refuse = t.rows.some(r => !/^[A-Za-z0-9 _.-]*$/.test(r.id)) ? 'id' : t.rows.some(r => Number.isNaN(r.drag)) ? 'zero' : null;
  return { base: [t.base.makespan, t.base.makespanWd], refuse,
    rows: refuse ? [] : t.rows.map(r => [r.id, r.dur, r.withDur, r.withoutDur, r.withWd, r.withoutWd, r.drag, r.dragWd, r.dragCost, r.critical, r.float]) };
}
function optCase(label, p, order = null) {
  const lst = (() => { try { return E.makeOrder(p, 'LST'); } catch { return null; } })();
  return { label, input: optInput(p), ...(order ? { order } : {}),
    costs: { cpm: costsOut(label, p, E.solveCPM(p)), airl: lst ? costsOut(label, p, E.airl(p, order || lst)) : null },
    drag: { cpm: dragOut(label, p, { mode: 'cpm', ...(order ? { order } : {}) }), airl: dragOut(label, p, { mode: 'airl', ...(order ? { order } : {}) }) } };
}
const optCases = [];
for (const [key, build] of Object.entries({ construction: E.buildConstruction, j30: E.buildJ30, j120: E.buildJ120,
  dragFig1: E.buildDragFig1, dragReverse: E.buildDragReverse, dragCalendar: E.buildDragCalendar })) optCases.push(optCase(key, build()));
{
  const p = E.buildFromSMText(readFileSync(smPath, 'utf8'), 'j12051_2.sm');
  const best = JSON.parse(readFileSync(join(dirname(smPath), '..', 'best-order-227.json'), 'utf8'));
  optCases.push(optCase('j12051_2', p, best.order));
}
{ const p = E.buildDragFig1(); p.activities[0].preds = [{ id: 'C', type: 'FS', lag: 0 }]; optCases.push(optCase('cycle/A-B-C', p)); }
{ const p = E.buildDragFig1(); p.activities[2].id = 'C#'; p.activities[2].name = 'C#'; optCases.push(optCase('refuse/id', p)); }
{ // a resource anomaly: without A2 or A3 the AIRL plan finishes later, past a grid that ends on the plan's last day
  const acts = [['A0', 2, [], 1], ['A1', 3, ['A0'], 1], ['A2', 1, ['A0', 'A0'], 2], ['A3', 2, ['A1', 'A0'], 3], ['A4', 4, [], 3], ['A5', 3, ['A0'], 3], ['A6', 4, [], 2]]
    .map(([id, dur, ps, u]) => ({ id, dur, preds: ps.map(q => ({ id: q, type: 'FS', lag: 0 })), req: { R: u } }));
  const at = H => ({ horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'All days', [1, 1, 1, 1, 1, 1, 1], 0, H) }, resources: [{ id: 'R', cap: 3, rate: 10 }], activities: acts, dayCost: 100 });
  const p = at(E.airl(at(100), E.makeOrder(at(100), 'LST')).makespan - 1), c = optCase('refuse/zero', p);
  if (c.drag.airl.refuse !== 'zero') throw new Error('refuse/zero: no AIRL re-solve fails any more');
  optCases.push(c);
}
// differential fuzz: seeded random resource-constrained networks as in the AIRL fuzz, with ids in mixed case and with ' ', '_',
// '-', '.' (drag ties sort by localeCompare), fractional money fields, deadlines met and missed, now and then a shuffled priority
// list, and in three cases of ten a horizon at the AIRL plan's end (some plans and re-solves without an activity run off the grid).
const orr = E.mulberry32(20261020);
const oi = (lo, hi) => lo + Math.floor(orr() * (hi - lo + 1));
const money = () => (orr() < 0.15 ? null : orr() < 0.2 ? 0 : Math.round(orr() * 1e6) / 100);
for (let i = 0; i < 40; i++) {
  const n = i % 10 === 9 ? oi(40, 120) : oi(1, 24), nc = oi(1, 3), nr = oi(0, 3);
  const resources = Array.from({ length: nr }, (_, k) => ({ id: 'R' + k, cap: oi(1, 8), rate: money() }));
  const CH = 'aAbB_- .', ids = Array.from({ length: n }, (_, k) => (orr() < 0.5 ? 'X' + k : CH[oi(0, 7)] + k + CH[oi(0, 7)] + (orr() < 0.3 ? 'z' : '')));
  const acts = [];
  let work = 0;
  for (let k = 0; k < n; k++) {
    const preds = [];
    for (let m = oi(0, Math.min(3, k)); m > 0; m--) preds.push({ id: ids[oi(0, k - 1)], type: LT[oi(0, 3)], lag: orr() < 0.6 ? 0 : oi(-3, 5) });
    const req = {};
    for (const r of resources) if (orr() < 0.6) req[r.id] = oi(0, r.cap);
    const a = { id: ids[k], dur: orr() < 0.12 ? 0 : oi(1, 8), preds, req };
    work += a.dur;
    if (orr() < 0.5) a.cal = 'c' + oi(0, nc - 1);
    acts.push(a);
  }
  const tight = orr() < 0.3, cals = [];
  for (let c = 0; c < nc; c++) {
    const week = Array.from({ length: 7 }, () => (orr() < 0.8 ? 1 : 0)); week[oi(0, 6)] = 1;
    const x = orr() < 0.5 ? null : [oi(0, 6), oi(0, 4)].map(k => Array.from({ length: k }, () => oi(-2, 2 * work + 22)));
    cals.push([week, oi(0, 6), x]);
  }
  const build = H => Object.fromEntries(cals.map(([week, d0, x], c) => ['c' + c, x ? E.makeCalendarWithExceptions('c' + c, 'Cal ' + c, week, d0, H, ...x) : E.makeCalendar('c' + c, 'Cal ' + c, week, d0, H)]));
  for (let k = n - 1; k > 0; k--) { const j = oi(0, k); [acts[k], acts[j]] = [acts[j], acts[k]]; }
  const p = { horizon: 2 * work + 20, defaultCal: 'c0', calendars: build(2 * work + 20), resources, activities: acts, dayCost: money(),
    deadlineWd: orr() < 0.4 ? null : oi(0, work + 5) + (orr() < 0.3 ? 0.5 : 0), penaltyPerDay: money() };
  let order = null;
  if (orr() < 0.25) { order = acts.map(a => a.id); for (let k = n - 1; k > 0; k--) { const j = oi(0, k); [order[k], order[j]] = [order[j], order[k]]; } }
  if (tight) { // the grid ends on the AIRL plan's last day (a re-solve that finishes later runs off it) or one day before it
    let mk = null; try { const r = E.airl(p, order || E.makeOrder(p, 'LST')); if (r.ok) mk = r.makespan; } catch {}
    if (mk != null) { p.horizon = Math.max(0, mk - oi(1, 2)); p.calendars = build(p.horizon); }
  }
  optCases.push(optCase(`fuzz/${i}`, p, order));
}
// localeCompare on the characters the Rust port sorts: random pairs and their sign
const lr = E.mulberry32(20261021), LC = ' _-.09azAZ';
const lid = () => Array.from({ length: Math.floor(lr() * 5) }, () => LC[Math.floor(lr() * LC.length)]).join('');
const localeCompare = Array.from({ length: 400 }, () => { const a = lid(), b = lid(); return [a, b, Math.sign(a.localeCompare(b))]; });

// ---- Memetic ordering search (slice RS-OPT.3): createOptimizer's fast path (createFastOptimizer) run to opt.total. A run
// stores the options, the final state, the best order and the sum of every step's makespan; runs with trace: true also keep
// every step as [iter, T, moveType, a, makespan, accepted, isBest, bestMakespan, acceptRate]. fast: false marks a project
// the fast path does not take (the Rust port refuses it); error: the optimiser throws (a cycle).
function searchRun(label, p, opts, trace) {
  let opt;
  try { opt = E.createOptimizer(p, { objective: 'time', ...opts }); } catch (e) { return { opts, error: e.message }; }
  if (!opt.fast) return { opts, fast: false };
  const steps = [];
  let mkSum = 0;
  while (opt.iter < opt.total) {
    const s = opt.step();
    mkSum += s.makespan;
    if (trace) steps.push([s.iter, s.T, s.moveType, s.a, s.makespan, s.accepted, s.isBest, s.bestMakespan, s.acceptRate]);
  }
  const best = opt.best;
  if (best.res.ok) {
    const r = E.airl(p, best.order);
    if (!r.ok || r.makespan !== best.score) throw new Error(`${label}: the best order does not replay through airl`);
  }
  return { opts, fast: true, total: opt.total, evals: opt.iter, gen: opt.gen, T: opt.T, phase: opt.phase,
    best: { makespan: best.score, order: best.order }, cur: opt.cur.order, mkSum, ...(trace ? { steps } : {}) };
}
const searchCase = (label, p, runs) => ({ label, input: projInput(p), runs: runs.map(([opts, trace]) => searchRun(label, p, opts, trace)) });
const searchCases = [];
searchCases.push(searchCase('j30', E.buildJ30(), [[{ seed: 12, iters: 200 }, true], [{ seed: 1, iters: 3000 }], [{ seed: 12, iters: 3000 }],
  [{ seed: 42, iters: 1200, samples: 10 }], [{ seed: 7, iters: 0 }, true], [{ seed: 3, iters: 50, samples: 500 }, true]]));
const upl = join(dirname(smPath));
for (const f of ['j30.sm/j301_10.sm', 'j30.sm/j3010_1.sm', 'j60.sm/j601_2.sm', 'j60.sm/j6013_5.sm', 'j1201_j12050/j1201_10.sm']) {
  const p = E.buildFromSMText(readFileSync(join(upl, f), 'utf8'), f.split('/')[1]);
  searchCases.push(searchCase(`psplib/${f}`, p, [[{ seed: 12, iters: 800 }], [{ seed: 5, iters: 60 }, true]]));
}
{
  const p = E.buildFromSMText(readFileSync(smPath, 'utf8'), 'j12051_2.sm');
  const best = JSON.parse(readFileSync(join(dirname(smPath), '..', 'best-order-227.json'), 'utf8'));
  const c = searchCase('j12051_2', p, [[{ seed: 12, iters: 1500 }], [{ seed: 12, iters: 300, warmStarts: [best.order] }],
    [{ seed: 9, iters: 40, warmStarts: [best.order.slice(1), best.order.map((id, k) => (k ? id : 'nope')), best.order.slice().reverse()] }, true]]);
  if (c.runs[1].best.makespan > 227) throw new Error('j12051_2: a warm start from the 227-day order ended above 227');
  searchCases.push(c);
}
{ const p = E.buildJ30(); p.activities[1].preds.push({ id: p.activities[p.activities.length - 2].id, type: 'FS', lag: 0 }); if (!E.isFastProject(p)) throw new Error('cycle: j30 is not on the fast path'); searchCases.push(searchCase('cycle/j30', p, [[{ seed: 1, iters: 10 }]])); }
// projects the fast path leaves to the legacy optimiser: an SS link, a lag, a 5-day week, an exception, another calendar
{
  const base = () => E.buildJ30();
  const ss = base(); ss.activities[5].preds = ss.activities[5].preds.map(l => ({ ...l, type: 'SS' }));
  const lag = base(); lag.activities[5].preds = lag.activities[5].preds.map(l => ({ ...l, lag: 1 }));
  const wk = base(); wk.calendars = { [wk.defaultCal]: E.makeCalendar(wk.defaultCal, 'Week', [1, 1, 1, 1, 1, 0, 0], 0, wk.horizon) };
  const x = base(); x.calendars = { [x.defaultCal]: E.makeCalendarWithExceptions(x.defaultCal, 'X', [1, 1, 1, 1, 1, 1, 1], 0, x.horizon, [3], []) };
  const other = base(); other.calendars.o = E.makeCalendar('o', 'Other', [1, 1, 1, 1, 1, 1, 1], 0, other.horizon); other.activities[3].cal = 'o';
  for (const [k, p] of Object.entries({ ss, lag, week5: wk, exception: x, otherCal: other })) searchCases.push(searchCase(`legacy/${k}`, p, [[{ seed: 1, iters: 5 }]]));
}
// differential fuzz: seeded random resource-constrained FS networks on one all-week calendar (some activities name it), milestones,
// unknown predecessors, duplicate links, a demand above capacity now and then, tight horizons (plans past the usage grid), and
// option edges: samples below 3 / above iters, iters 0, warm starts (one wrong length, one unknown id, a shuffled valid one).
const sr = E.mulberry32(20261022);
const si = (lo, hi) => lo + Math.floor(sr() * (hi - lo + 1));
for (let i = 0; i < 30; i++) {
  const n = i % 10 === 9 ? si(40, 90) : si(1, 25), nr = si(0, 3);
  const resources = Array.from({ length: nr }, (_, k) => ({ id: 'R' + k, cap: si(1, 8) }));
  const ids = Array.from({ length: n }, (_, k) => 'X' + k), acts = [];
  let work = 0;
  for (let k = 0; k < n; k++) {
    const preds = [];
    for (let m = si(0, Math.min(3, k)); m > 0; m--) preds.push(sr() < 0.2 ? { id: ids[si(0, k - 1)] } : { id: ids[si(0, k - 1)], type: 'FS', lag: 0 });
    if (sr() < 0.05) preds.push({ id: 'ghost', type: 'FS', lag: 0 });
    const req = {};
    for (const r of resources) if (sr() < 0.6) req[r.id] = sr() < 0.03 ? r.cap + 1 : si(0, r.cap);
    const a = { id: ids[k], dur: sr() < 0.12 ? 0 : si(1, 8), preds, req };
    if (sr() < 0.3) a.cal = 'c0';
    work += a.dur;
    acts.push(a);
  }
  for (let k = n - 1; k > 0; k--) { const j = si(0, k); [acts[k], acts[j]] = [acts[j], acts[k]]; }
  const H = sr() < 0.2 ? si(1, Math.max(1, work >> 1)) : 2 * work + 20;
  const p = { horizon: H, defaultCal: 'c0', calendars: { c0: E.makeCalendar('c0', 'All days', [1, 1, 1, 1, 1, 1, 1], 0, H) }, resources, activities: acts };
  const shuffled = ids.slice();
  for (let k = n - 1; k > 0; k--) { const j = si(0, k); [shuffled[k], shuffled[j]] = [shuffled[j], shuffled[k]]; }
  const seed = si(0, 0xFFFFFFFF), iters = [0, 1, 7, 40, 150][si(0, 4)];
  const runs = [[{ seed, iters }, true], [{ seed: seed ^ 1, iters: 400 }]];
  if (sr() < 0.5) runs.push([{ seed, iters: 60, samples: [0, 2, 5, 100][si(0, 3)] }, true]);
  if (sr() < 0.5) runs.push([{ seed, iters: 30, warmStarts: [shuffled.slice(1), [...shuffled.slice(1), 'nope'], shuffled] }, true]);
  searchCases.push(searchCase(`fuzz/${i}`, p, runs));
}

// ---- RS-FLD.7 Spider float set (analysis/parity/spiderFloats.js) on synthetic Spider networks (scripts/spider-synth.mjs, no client data):
// the calendars engineApi adds to the solvarium-wasm FloatCals store, the request it sends, and the JS answer. The calendars are cut to the weeks the dates use (the JS answer
// is computed on the cut calendars too, so the file stays small and both sides read the same segments).
function cutCal(c, lo, hi) {
  const t = Object.create(Object.getPrototypeOf(c));
  Object.assign(t, { starts: [], ends: [], cum: [], unit: c.unit });
  let total = 0;
  for (let k = 0; k < c.starts.length; k++) {
    if (!(c.ends[k] > lo && c.starts[k] < hi)) continue;
    t.starts.push(c.starts[k]); t.ends.push(c.ends[k]); t.cum.push(total); total += Math.floor((c.ends[k] - c.starts[k]) / c.unit);
  }
  if (!t.starts.length) { t.starts.push(c.starts[0]); t.ends.push(c.ends[0]); t.cum.push(0); }
  t.total = total;
  return t;
}
const floatCases = [];
function floatCase(label, spj, tweak = {}) {
  const net = NW.networkFromSpider(spj, { unit: tweak.unit || 60000 });
  Object.assign(net.options, tweak.options || {});
  const res = solveTimeCpm(net);
  if (!res.ok) throw new Error(`${label}: ${res.error}`);
  const base = { ES: res.ES, EF: res.EF, LS: res.LS, LF: res.LF, finish: res.finish, es0: res.es0, ...(tweak.dur ? { dur: tweak.dur } : {}) };
  const all = [...res.ES, ...res.LF, ...res.LS, ...res.EF, net.dataDate, ...(res.es0 || [])].filter(v => v != null);
  const lo = Math.min(...all) - 21 * 86400000, hi = Math.max(...all, res.finish) + 60 * 86400000;
  const cals = Object.fromEntries(Object.entries(net.cals).map(([k, c]) => [k, cutCal(c, lo, hi)]));
  const cut = { ...net, cals };
  const set = SPF.spiderFloatSet(cut, base), rt = (x) => JSON.parse(JSON.stringify(x));
  const calendars = [], at = new Map(), ref = (c) => { if (!at.has(c)) { at.set(c, calendars.length); calendars.push({ starts: c.starts, ends: c.ends, unit: c.unit }); } return at.get(c); };
  const netIn = floatNetInput(cut, base, ref), baseIn = floatBaseInput(base);
  floatCases.push({ label, input: { calendars, request: { op: 'set', net: netIn, base: baseIn } }, out: rt({ rows: set.rows, finish: set.finish, slf: set.st ? set.st.SLF : null, nlf: set.st ? set.st.NLF : null, project: SPF.spiderSummary(cut, base) }) });
  const rows = rt(set.rows), flagged = (k) => rows.map(r => (r ? { ...r, [k]: true } : r));
  for (const [tag, rs] of [['', rows], ['/backward', flagged('backward')], ['/withoutFloat', flagged('withoutFloat')]]) {
    floatCases.push({ label: `${label}/export${tag}`, input: { calendars: [], request: { op: 'export', rows: rs } }, out: rt({ fields: rs.map(SPF.spiderExportFields) }) });
  }
  if (spj.wbsCont) floatCases.push({ label: `${label}/wbs`, input: { calendars, request: { op: 'wbs', net: netIn, base: baseIn, wbs: wbsInput(cut, spj) } }, out: rt({ wbs: SPF.wbsSummaries(cut, base, spj) }) });
}
const wbsOf = (codes, bsc) => ({
  wbsCont: [{ StructCode: 'S', Code: 'ROOT', Name: 'Project', Level: '1', ...(bsc ? { BSC: '0' } : {}) }, { StructCode: 'S', Code: 'N1', Name: 'First', Level: '2', ...(bsc ? { BSC: '1' } : {}) },
    { StructCode: 'S', Code: 'N11', Name: '', Level: '3', ...(bsc ? { BSC: '1.1' } : {}) }, { StructCode: 'S', Code: 'N2', Name: 'Second', Level: '2', ...(bsc ? { BSC: '2' } : {}) }, { StructCode: 'S', Code: 'E', Name: 'Empty', Level: '2', ...(bsc ? { BSC: '3' } : {}) }],
  wbsObjects: codes.map((c, k) => ({ StructCode: 'S', ObjCode: c, ParentCode: ['N1', 'N11', 'N2', 'N1'][k % 4] })),
});
const R1 = (code) => ({ OperCode: code, ResCode: 'R1' });
floatCase('stretch SS+FF', build({ acts: [act('A', 16), act('B', 40)], links: [link('A', 'B', 'SS', 8), link('A', 'B', 'FF', 8)] }));
floatCase('chain SS+FF', build({ acts: [act('A', 16), act('B', 16), act('C', 40)], links: [link('A', 'B', 'SS', 8), link('A', 'B', 'FF', 8), link('B', 'C', 'SS', 8), link('B', 'C', 'FF', 8)] }));
floatCase('milestones', build({ acts: [act('A', 8), act('M', 0), act('L', 40), act('ISO', 0), act('D0', 0, { DPH: 'Duration', DurPlan: '0' })], links: [link('A', 'M'), link('A', 'D0', 'SS', 4)] }));
floatCase('hammock', build({ acts: [act('A', 8), act('B', 8), act('LONG', 40), act('H2', 100, { DPH: 'Hammock' })], links: [link('A', 'B'), link('A', 'H2', 'SS'), link('B', 'H2', 'FF')], over: { assigns: [R1('H2')] } }));
floatCase('hammock not critical (v26)', build({ acts: [act('A', 8), act('H', 100, { DPH: 'Hammock' })], links: [link('A', 'H', 'SS'), link('A', 'H', 'FF')] }), { options: { hammockCritical: false } });
floatCase('FinDir negative float', build({ acts: [act('A', 16, { FinDir: sd(2024, 1, 1, 17) }), act('L', 40), act('B', 8, { FinDir: sd(2024, 1, 3, 12) })], links: [link('A', 'B', 'FF', 2)] }));
floatCase('SF and FF predecessors only', build({ acts: [act('A', 16), act('B', 8), act('C', 24), act('D', 4)], links: [link('A', 'B', 'SF', 4), link('A', 'C', 'FF', 8), link('C', 'D', 'SF', -2)] }));
floatCase('resource calendars', build({ acts: [act('A', 16), act('B', 24), act('C', 8, { Calen: 'C24' }), act('D', 40)], links: [link('A', 'B'), link('B', 'C', 'FS', 6, 'Hour', 'C24'), link('A', 'D', 'SS', 1, 'Day')], over: { assigns: [R1('A'), R1('C'), { OperCode: 'B', ResCode: 'R2' }] } }));
floatCase('volume SS lag', build({ acts: [act('A', 20, { VolPlan: '10' }), act('B', 10), act('C', 30)], links: [{ ...link('A', 'B', 'SS', 50), LagType: 'Volume', LagUnit: '% of volume' }, link('A', 'C', 'FS', 0)] }));
floatCase('ALAP and StartDir', build({ acts: [act('A', 8), act('B', 8, { Alap: 'ALAP' }), act('C', 40), act('S', 8, { StartDir: sd(2024, 1, 3, 8) })], links: [link('A', 'B'), link('A', 'C'), link('S', 'C', 'SS', 2)] }));
floatCase('without floats', build({ acts: [act('A', 16), act('B', 8), act('M', 0), act('H', 10, { DPH: 'Hammock' })], links: [link('A', 'B', 'SS', 4), link('A', 'M'), link('A', 'H')] }), { options: { withoutFloat: true } });
floatCase('duration override and critical units', build({ acts: [act('A', 16), act('B', 8), act('C', 32)], links: [link('A', 'B'), link('A', 'C', 'SS')] }), { dur: { 1: 0 }, options: { criticalUnits: 120 } });
floatCase('wbs by BSC', build({ acts: [act('P', 16), act('Q', 8), act('R', 24), act('M', 0)], links: [link('P', 'Q'), link('Q', 'R', 'SS', 3)], over: wbsOf(['P', 'Q', 'R', 'M'], true) }));
floatCase('wbs by Level', build({ acts: [act('P', 16), act('Q', 8), act('R', 24)], links: [link('P', 'R')], over: wbsOf(['P', 'Q', 'R'], false) }));
floatCase('seconds unit', build({ acts: [act('A', 7.5), act('B', 3.25, { Calen: 'RC' })], links: [link('A', 'B', 'FS', 1.5)] }), { unit: 1000 });
// fuzz: random synthetic networks (DAG by construction; every link type, lags +/-, three calendars, resource calendars, hammocks, FinDir)
{
  const rnd = E.mulberry32(20261017), ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick = (xs) => xs[ri(0, xs.length - 1)];
  for (let c = 0; c < 30; c++) {
    const n = ri(3, 14), acts = [], links = [], assigns = [];
    for (let i = 0; i < n; i++) {
      const code = 'T' + i, kind = rnd();
      const x = { Calen: pick(['CAL', 'CAL', 'RC', 'C24']) };
      if (kind < 0.1) x.DPH = 'Hammock';
      if (rnd() < 0.15) x.FinDir = sd(2024, 1, ri(1, 12), ri(8, 17));
      if (rnd() < 0.1) x.StartDir = sd(2024, 1, ri(1, 8), ri(8, 16));
      if (rnd() < 0.08) x.Alap = 'ALAP';
      if (rnd() < 0.25) assigns.push({ OperCode: code, ResCode: pick(['R1', 'R2', 'R3']) });
      acts.push(act(code, kind < 0.25 && kind >= 0.1 ? 0 : ri(1, 48), x));
    }
    for (let i = 1; i < n; i++) for (let k = 0; k < ri(0, 2); k++) {
      const j = ri(0, i - 1), type = pick(['FS', 'FS', 'SS', 'FF', 'SF']);
      links.push(link('T' + j, 'T' + i, type, rnd() < 0.5 ? 0 : ri(-6, 16), pick(['Hour', 'Hour', 'Day']), pick(['CAL', 'RC', 'C24'])));
    }
    const over = { assigns, ...(rnd() < 0.3 ? wbsOf(acts.map(a => a.Code), rnd() < 0.5) : {}) };
    floatCase(`fuzz/${c}`, build({ acts, links, over }), rnd() < 0.15 ? { options: { withoutFloat: true } } : {});
  }
}

const files = { 'rng.json': rng, 'calendar.json': { cases }, 'cpm.json': { cases: cpmCases }, 'airl.json': { cases: airlCases, v8sort }, 'opt.json': { cases: optCases, localeCompare }, 'search.json': { cases: searchCases }, 'fields-floats.json': { cases: floatCases } };
files['fields-attrs.json'] = attrsGolden(); // RS-FLD.6
files['fields-assign.json'] = assignGolden(); // RS-FLD.8
Object.assign(files, costFinanceGolden()); // RS-FLD.4 cost / finance / EVA
files['fields-risk.json'] = riskGolden(); // RS-FLD.10
files['fuse.json'] = fuseGolden(); // RS-FUSE.1
files['xlg.json'] = xlgGolden(); // RS-XLG.1-3
files['xlg-tracks.json'] = xlgTracksGolden(); // RS-XLG.4
files['xlg-cd.json'] = xlgCdGolden(); // RS-XLG.8
files['xlg-field.json'] = xlgFieldGolden(); // RS-XLG.9
files['xlg-contract.json'] = xlgContractGolden(); // RS-XLG.10
files['xlg-dsv.json'] = xlgDsvGolden(); // RS-XLG.11-16
files['xlg-std.json'] = xlgStdGolden(); // RS-XLG.19
files['xlg-rates.json'] = xlgRatesGolden(); // RS-XLG.20
files['xlg-rules.json'] = xlgRulesGolden(); // RS-XLG.18
files['xlg-rules-apply.json'] = xlgRulesApplyGolden(); // RS-XLG.23
files['xlg-hlv.json'] = xlgHlvGolden(); // RS-XLG.21
files['xlg-plv.json'] = xlgPlvGolden(); // RS-XLG.22
files['xlg-book.json'] = xlgBookGolden(); // RS-XLG.24
files['xlg-vessels.json'] = xlgVesselsGolden(); // RS-XLG.25 (XLG-234)
files['rule-priority.json'] = rulePriorityGolden(); // PLG-062 WebAssembly priority.rule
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
