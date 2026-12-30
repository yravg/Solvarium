// RS-WASM.1 / RS-WASM.2 / RS-FLD.7: the Rust CPM, the Spider float set and memetic search in WASM (engine-rs/crates/solvarium-wasm) through src/engine/engineApi.js against the JS solveCPM.
// Seeded fuzz: 16 generated projects (up to 800 activities) for the CPM, the 8 fast ones for the search, step for step.
// Builds the package (scripts/build-engine-wasm.mjs), loads it under Node, then every golden/cpm.json case plus construction, j30 and
// j12051_2 must give solveCPM's result exactly (values, Sets, Int16Arrays and key order); non-plain projects, solver options and a
// missing package fall back to JS with the reason recorded. SKIPS (exit 0) when cargo, the wasm32 target or wasm-bindgen is missing.
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { deepStrictEqual } from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { engineApi } from '../src/engine/engineApi.js';
import { checkFields } from './engine-wasm-fields.mjs';
import { evalMetrics } from '../src/analysis/quality/fuse.js';
import { sequenceCheck } from '../src/analysis/xlg/sequence.ts';
import { remapNames } from '../src/io/xlsxNames.ts';
import { evalNtp } from '../src/io/xlsxNtp.ts';
import { vesselTracks } from '../src/analysis/xlg/tracks.ts';
import * as NW from '../src/analysis/parity/network.ts';
import { solveTimeCpm, solveTimeCpmFrom, WorkCalendar, levelP6Resources } from '../src/analysis/parity/timeCpm.ts';
import { projectToXER } from '../src/io/xer.js';
import { cpmWithCalc } from '../src/workspace/logic/calcEngine.ts';
import { p6LevelProject } from '../src/workspace/logic/p6LiveEngine.ts';
import * as SPF from '../src/analysis/parity/spiderFloats.ts';
import { build, act, link, sd } from './spider-synth.mjs';
import { spiderFixture } from './fixtures.mjs';

const here = dirname(fileURLToPath(import.meta.url));
let fails = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('FAIL  ' + msg); } };

// before the package is loaded: flag on, JS answers and says why
engineApi.flag = true;
const fig1 = E.buildDragFig1();
deepStrictEqual(engineApi.cpm(fig1), E.solveCPM(fig1));
ok(engineApi.lastEngine === 'js' && engineApi.lastFallbackReason === 'wasm still loading', `not loaded: ${engineApi.lastFallbackReason}`);
ok(engineApi.createOptimizer(E.buildJ30(), { seed: 1, iters: 5 }).fast && engineApi.lastFallbackReason === 'wasm still loading', 'search not loaded: JS');
await engineApi.load();
engineApi.cpm(fig1);
ok(/^wasm load failed: package not built/.test(engineApi.lastFallbackReason), `no package: ${engineApi.lastFallbackReason}`);

const sharedPkg = join(here, '..', 'src', 'engine', 'wasm', 'pkg');
const scratch = mkdtempSync(join(tmpdir(), 'solvarium-engine-wasm-'));
process.on('exit', () => rmSync(scratch, { recursive: true, force: true }));
const pkg = join(scratch, 'pkg');
const args = process.execArgv.filter(arg => arg === '--experimental-strip-types' || arg === '--experimental-transform-types');
const checkOverlap = ['solvarium_wasm.js', 'solvarium_wasm_bg.wasm'].every(file => existsSync(join(sharedPkg, file)));
if (checkOverlap) {
  args.push('--import', new URL('./engine-wasm-overlap.ts', import.meta.url).href);
}
const b = spawnSync(process.execPath, [...args, join(here, 'build-engine-wasm.mjs'), '--out-dir', pkg], { encoding: 'utf8' });
if (b.status === 2) { console.log(`SKIP  ${b.stdout.trim()}`); process.exit(fails ? 1 : 0); }
if (b.status !== 0) { console.log(b.stdout, b.stderr); console.log('FAIL  build-engine-wasm.mjs'); process.exit(1); }
if (checkOverlap) ok(/^Extension CLI rejected the random fixture during the isolated rebuild$/m.test(b.stdout), 'fresh CLI reads shared WASM during the rebuild');
const mod = await import(pathToFileURL(join(pkg, 'solvarium_wasm.js')).href);
mod.initSync({ module: readFileSync(join(pkg, 'solvarium_wasm_bg.wasm')) });
await engineApi.load(mod);

// the JS project of a golden input (calendars back from their constructor arguments)
const project = (i) => ({
  horizon: i.horizon, defaultCal: i.defaultCal, resources: i.resources, activities: i.activities,
  calendars: Object.fromEntries(i.calendars.map(c => [c.id, E.makeCalendarWithExceptions(c.id, c.name, c.week, c.day0, c.horizon, c.nonWorkDays, c.workDays)])),
});
const keys = (x) => (Array.isArray(x) ? x.map(keys) : x && typeof x === 'object' && !(x instanceof Set) && !ArrayBuffer.isView(x)
  ? Object.keys(x).map(k => [k, keys(x[k])]) : null);
const same = (label, p) => {
  const want = E.solveCPM(p), got = engineApi.cpm(p);
  ok(engineApi.lastEngine === 'wasm', `${label}: ran ${engineApi.lastEngine} (${engineApi.lastFallbackReason})`);
  try { deepStrictEqual(got, want); deepStrictEqual(keys(got), keys(want)); } catch (e) { ok(false, `${label}: ${e.message.split('\n').slice(0, 6).join(' ')}`); return; }
  ok(true, label);
};
const golden = JSON.parse(readFileSync(join(here, '..', '..', 'engine-rs', 'golden', 'cpm.json'), 'utf8')).cases;
for (const c of golden) same(`golden ${c.label}`, project(c.input));
same('construction', E.buildConstruction());
const j30 = E.buildJ30();
same('j30', j30);
ok(engineApi.cpm(j30).makespan === 38, 'j30 CPM 38');
same('j12051_2', E.buildFromSMText(readFileSync(join(here, '..', 'public', 'uploads', 'j12051_2.sm'), 'utf8'), 'j12051_2.sm'));

// fallbacks: a constraint (Rust refuses), solver options, a calendar Rust cannot rebuild; JS answers each time
const back = (label, p, opts, re) => {
  const run = (f) => { try { return f(); } catch (e) { return `throw ${e.message}`; } };
  const got = run(() => engineApi.cpm(p, opts));
  ok(engineApi.lastEngine === 'js' && re.test(engineApi.lastFallbackReason || ''), `${label}: ${engineApi.lastEngine} ${engineApi.lastFallbackReason}`);
  deepStrictEqual(got, run(() => E.solveCPM(p, opts)));
};
const cons = E.buildConstruction();
cons.activities[3] = { ...cons.activities[3], cstr: { type: 'SNET', day: 20 } };
back('constraint', cons, undefined, /date constraint.*JS engine/);
back('options', E.buildConstruction(), { durOverride: { [cons.activities[2].id]: 9 } }, /^solver options$/);
const odd = E.buildDragFig1(), k = Object.keys(odd.calendars)[0];
odd.calendars[k] = { ...odd.calendars[k], isWork: odd.calendars[k].isWork.map((w, t) => (t === 1 ? 1 - w : w)) };
back('calendar', odd, undefined, /not rebuildable/);
const one = (a, horizon = 40) => ({ ...E.buildDragFig1(), horizon, resources: [{ id: 'R', cap: 1 }], activities: [{ id: 'X', dur: 3, preds: [], req: { R: 1 }, ...a }] });
back('no preds', one({ preds: undefined }), undefined, /preds is not a list/);
back('demand past 2^53', one({ req: { R: 2 ** 60 + 256 } }), undefined, /not a safe integer/);
const huge = one({}, 300000000);
back('huge horizon', huge, undefined, /horizon too large.*JS engine/);
same('after a refusal', E.buildConstruction());
// RS-WASM.2: engineApi.createOptimizer steps in Rust on the fast path, step record for step record, and ends on the JS best
let steps = 0;
const search = (label, p, opts) => {
  const want = E.createOptimizer(p, opts), got = engineApi.createOptimizer(p, opts);
  ok(engineApi.lastEngine === 'wasm' && got.engine === 'wasm', `${label}: ran ${engineApi.lastEngine} (${engineApi.lastFallbackReason})`);
  try {
    deepStrictEqual([got.total, got.iter, got.phase, got.gen, got.T, got.cur.order], [want.total, want.iter, want.phase, want.gen, want.T, want.cur.order]);
    while (want.iter < want.total) { deepStrictEqual(got.step(), want.step()); steps++; }
    deepStrictEqual([got.iter, got.phase, got.gen, got.T], [want.iter, want.phase, want.gen, want.T]);
    deepStrictEqual(got.best, want.best); deepStrictEqual(got.cur, want.cur);
  } catch (e) { ok(false, `${label}: ${e.message.split('\n').slice(0, 8).join(' ')}`); return null; }
  ok(true, label);
  return got;
};
for (const seed of [1, 7, 12]) search(`search j30 seed ${seed}`, E.buildJ30(), { objective: 'time', seed, iters: 1500 });
const j30opt = search('search j30 seed 12 20000', E.buildJ30(), { objective: 'time', seed: 12, iters: 20000 });
ok(j30opt?.best.score === 43, `j30 search reaches the optimum 43 (${j30opt?.best.score})`);
const j12 = E.buildFromSMText(readFileSync(join(here, '..', 'public', 'uploads', 'j12051_2.sm'), 'utf8'), 'j12051_2.sm');
const warm = JSON.parse(readFileSync(join(here, '..', 'public', 'best-order-227.json'), 'utf8'));
const j12opt = search('search j12051_2 warm 227', j12, { objective: 'time', seed: 12, iters: 400, warmStarts: [warm.order] });
ok(j12opt && j12opt.best.score <= 227 && E.airl(j12, j12opt.best.order).makespan === j12opt.best.score, `j12051_2 warm start never above 227 (${j12opt?.best.score})`);
const sg = JSON.parse(readFileSync(join(here, '..', '..', 'engine-rs', 'golden', 'search.json'), 'utf8')).cases;
for (const c of sg.filter(c => /^(psplib|fuzz)\//.test(c.label)).slice(0, 6)) {
  const r = c.runs.find(r => r.fast);
  if (r) search(`search golden ${c.label}`, project(c.input), { objective: 'time', ...r.opts });
}
// seeded fuzz on larger generated projects than the golden files hold: CPM (four link types, lags, two calendars with holidays, up to
// 800 activities) and the search (fast path, up to 300 activities), and the search's best replays through plain airl()
{
  const g = E.mulberry32(20261017), ri = (a, b) => a + Math.floor(g() * (b - a + 1)), TYPES = ['FS', 'SS', 'FF', 'SF'];
  for (let c = 0; c < 16; c++) {
    const fast = c % 2 === 0, n = ri(50, fast ? 300 : 800), H = ri(n * 4, n * 10);
    const resources = Array.from({ length: ri(1, 5) }, (_, k) => ({ id: 'R' + k, cap: ri(3, 15) }));
    const hol = fast ? [] : [...new Set(Array.from({ length: ri(0, 10) }, () => ri(0, H)))].sort((a, b) => a - b);
    const calendars = { c0: E.makeCalendarWithExceptions('c0', 'c0', fast ? [1, 1, 1, 1, 1, 1, 1] : [0, 1, 1, 1, 1, 1, 0], ri(0, 6), H, hol, []) };
    if (!fast) calendars.c1 = E.makeCalendarWithExceptions('c1', 'c1', [1, 1, 1, 1, 1, 1, 1], 0, H, [], []);
    const acts = [];
    for (let i = 0; i < n; i++) {
      const preds = []; for (let j = Math.max(0, i - 30); j < i; j++) if (g() < 0.08) preds.push({ id: 'A' + j, type: fast ? 'FS' : TYPES[ri(0, 3)], lag: fast ? 0 : ri(-3, 6) });
      const req = {}; for (const r of resources) if (g() < 0.5) req[r.id] = ri(0, r.cap);
      acts.push({ id: 'A' + i, dur: g() < 0.05 ? 0 : ri(1, 15), preds, req, ...(!fast && g() < 0.2 ? { cal: 'c1' } : {}) });
    }
    for (let i = acts.length - 1; i > 0; i--) { const j = ri(0, i); [acts[i], acts[j]] = [acts[j], acts[i]]; }
    const p = { horizon: H, defaultCal: 'c0', calendars, resources, activities: acts };
    same(`fuzz ${c} CPM (${n} activities)`, p);
    if (fast) {
      const o = search(`fuzz ${c} search (${n} activities)`, p, { objective: 'time', seed: ri(1, 1e6), iters: ri(50, 200) });
      ok(o && o.best.score === E.airl(p, o.best.order).makespan, `fuzz ${c}: the best order replays through plain airl`);
    }
  }
}
// fallbacks: the JS optimizer itself
const jsOpt = (label, p, opts, re) => {
  const run = (f) => { try { const o = f(); return [o.fast, o.total, o.step().makespan]; } catch (e) { return `throw ${e.message}`; } };
  const got = run(() => engineApi.createOptimizer(p, opts));
  ok(engineApi.lastEngine === 'js' && re.test(engineApi.lastFallbackReason || ''), `${label}: ${engineApi.lastEngine} ${engineApi.lastFallbackReason}`);
  deepStrictEqual(got, run(() => E.createOptimizer(p, opts)));
};
jsOpt('search construction (not fast)', E.buildConstruction(), { objective: 'time', seed: 1, iters: 20 }, /^not the fast search path$/);
jsOpt('search cost objective', E.buildJ30(), { objective: 'cost', seed: 1, iters: 20 }, /^not the fast search path$/);
jsOpt('search domain dataset', { ...E.buildJ30(), domain: 'surgery' }, { objective: 'time', seed: 1, iters: 20 }, /^not the fast search path$/);
jsOpt('search fractional seed', E.buildJ30(), { objective: 'time', seed: 1.5, iters: 20 }, /^search options$/);
const cyc = E.buildJ30(); cyc.activities[1].preds.push({ id: cyc.activities[cyc.activities.length - 2].id, type: 'FS', lag: 0 });
jsOpt('search cycle', cyc, { objective: 'time', seed: 1, iters: 10 }, /^wasm error: .*cycle/i);
const rep = E.buildJ30(), ro = E.makeOrder(rep, 'LST'); ro[1] = ro[0];
jsOpt('search warm start repeats an id', rep, { objective: 'time', seed: 1, iters: 10, warmStarts: [ro] }, /repeats/);
const t0 = performance.now(); { const o = E.createOptimizer(j12, { objective: 'time', seed: 12, iters: 8000 }); while (o.iter < o.total) o.step(); }
const t1 = performance.now(); { const o = engineApi.createOptimizer(j12, { objective: 'time', seed: 12, iters: 8000 }); while (o.iter < o.total) o.step(); }
const t2 = performance.now();
console.log(`timing  j12051_2 8000 iters: JS ${Math.round(t1 - t0)} ms, wasm ${Math.round(t2 - t1)} ms`);

// RS-FLD.6: the Spider field families in Rust equal their JS rules (golden cases, the owner's exports when set)
await checkFields({ ok, engineApi, goldenDir: join(here, '..', '..', 'engine-rs', 'golden') });
// RS-FUSE.2: Acumen Fuse metrics (solvarium-fuse) through engineApi.fuseMetrics equal fuse.js evalMetrics on every golden/fuse.json set (live objects,
// not JSON); a row value that is undefined falls back to JS
{
  const fg = JSON.parse(readFileSync(join(here, '..', '..', 'engine-rs', 'golden', 'fuse.json'), 'utf8'));
  const metrics = [...new Map(fg.metrics.map(c => [JSON.stringify(c.metric), c.metric])).values()];
  for (const s of fg.sets) {
    const input = { metrics, rows: s.rows, project: s.project, vars: s.vars }, want = evalMetrics(input), got = engineApi.fuseMetrics(input, evalMetrics);
    ok(engineApi.lastEngine === 'wasm', `fuse ${s.label}: ran ${engineApi.lastEngine} (${engineApi.lastFallbackReason})`);
    try { deepStrictEqual(got, want); ok(true, `fuse ${s.label}: ${metrics.length} metrics`); } catch (e) { ok(false, `fuse ${s.label}: ${e.message.split('\n').slice(0, 8).join(' ')}`); }
  }
  const s = fg.sets[0], rows = s.rows.map((r, i) => (i ? r : { ...r, area: undefined }));
  engineApi.fuseMetrics({ metrics, rows, project: s.project, vars: s.vars }, evalMetrics);
  ok(engineApi.lastEngine === 'js' && /undefined/.test(engineApi.lastFallbackReason), `fuse undefined value: JS (${engineApi.lastFallbackReason})`);
}
// RS-XLG.5: the Excel Gantt Studio cores (solvarium-xlg) through engineApi.xlg equal the JS on every golden/xlg.json case; a refused input
// (bad rule) falls back to JS, which throws its own error
{
  const xg = JSON.parse(readFileSync(join(here, '..', '..', 'engine-rs', 'golden', 'xlg.json'), 'utf8'));
  for (const [key, name, js] of [['sequence', 'sequenceCheck', sequenceCheck], ['names', 'remapNames', remapNames], ['ntp', 'evalNtp', evalNtp]]) {
    let n = 0;
    for (const c of xg[key].filter(c => !c.error)) {
      const got = engineApi.xlg(name, c.input, js);
      ok(engineApi.lastEngine === 'wasm', `xlg ${c.name}: ran ${engineApi.lastEngine} (${engineApi.lastFallbackReason})`);
      try { deepStrictEqual(got, js(c.input)); n++; } catch (e) { ok(false, `xlg ${c.name}: ${e.message.split('\n').slice(0, 8).join(' ')}`); }
    }
    ok(n === xg[key].filter(c => !c.error).length, `xlg ${name}: ${n} cases equal`);
  }
  const bad = xg.sequence.find(c => c.error);
  let thrown = null;
  try { engineApi.xlg('sequenceCheck', bad.input, sequenceCheck); } catch (e) { thrown = e.message; }
  ok(thrown === bad.error && engineApi.lastEngine === 'js', `xlg refusal: JS throws (${thrown})`);
}
// RS-XLG.4: vessel tracks (solvarium-xlg) through engineApi.xlgTracks equal tracks.js vesselTracks on every golden/xlg-tracks.json case (as JSON
// text, so key order and -0 count); a refusal falls back to JS, which throws the same text
{
  const xg = JSON.parse(readFileSync(join(here, '..', '..', 'engine-rs', 'golden', 'xlg-tracks.json'), 'utf8')).cases;
  let runs = 0;
  for (const c of xg) {
    let got; try { got = engineApi.xlgTracks(c.input, vesselTracks); } catch (e) { got = { error: e.message }; }
    if (!c.output.error) { ok(engineApi.lastEngine === 'wasm', `xlg tracks ${c.label}: ran ${engineApi.lastEngine} (${engineApi.lastFallbackReason})`); runs++; }
    ok(JSON.stringify(got) === JSON.stringify(c.output), `xlg tracks ${c.label}`);
  }
  console.log(`xlg tracks  ${runs} golden runs equal to tracks.js`);
}
// RS-FLD.7: the Spider float set (solvarium-fields floats.rs) through engineApi. Every golden/fields-floats.json case through FloatCals.run equals the
// JS answer (values and key order); solveTimeCpm, the export fields and the WBS summaries on synthetic Spider networks are the same with the wasm
// float set as with spiderFloats.js; with AIRL_SPIDER_DIR + AIRL_SPIDER_MAP the same on every owner export (cells compared, 0 mismatches).
const fg = JSON.parse(readFileSync(join(here, '..', '..', 'engine-rs', 'golden', 'fields-floats.json'), 'utf8')).cases;
let floatCells = 0;
const cells = (x) => (Array.isArray(x) ? x.reduce((s, v) => s + cells(v), 0) : x && typeof x === 'object' ? Object.values(x).reduce((s, v) => s + cells(v), 0) : 1);
for (const c of fg) {
  const store = new mod.FloatCals();
  for (const cal of c.input.calendars) store.add(cal.starts, cal.ends, cal.unit);
  const got = JSON.parse(store.run(JSON.stringify(c.input.request)));
  store.free();
  try { deepStrictEqual(got, c.out); deepStrictEqual(keys(got), keys(c.out)); ok(true, c.label); floatCells += cells(c.out); } catch (e) { ok(false, `floats golden ${c.label}: ${e.message.split('\n').slice(0, 6).join(' ')}`); }
}
// JS spiderFloatSet/spiderExportFields/wbsSummaries vs wasm FloatCals on one network (flag stays true so retired JS helpers like orderOf still resolve via WASM)
const floatsBoth = (label, net, source) => {
  engineApi.flag = true;
  const got = solveTimeCpm(net);
  const ran = engineApi.lastEngine;
  const base = { ES: got.ES, EF: got.EF, LS: got.LS, LF: got.LF, finish: got.finish };
  const wantFloats = SPF.spiderFloatSet(net, base).rows;
  const wantX = wantFloats ? wantFloats.map(SPF.spiderExportFields) : null;
  const wantW = SPF.wbsSummaries(net, { ...got, floats: wantFloats }, source);
  const gotX = got.floats ? engineApi.spiderExportFields(got.floats) : null, ranX = engineApi.lastEngine, gotW = engineApi.spiderWbs(net, got, source), ranW = engineApi.lastEngine;
  ok(ran === 'wasm' && ranX === 'wasm' && (!wantW.length || ranW === 'wasm'), `${label}: ran ${ran} / ${ranX} / ${ranW} (${engineApi.lastFallbackReason})`);
  try {
    deepStrictEqual(got.floats, wantFloats); deepStrictEqual(keys(got.floats), keys(wantFloats));
    deepStrictEqual(gotX, wantX); deepStrictEqual(keys(gotX), keys(wantX)); deepStrictEqual(gotW, wantW);
  } catch (e) { ok(false, `${label}: ${e.message.split('\n').slice(0, 6).join(' ')}`); return 0; }
  ok(true, label);
  return cells(wantFloats) + cells(got.project) + cells(wantX) + cells(wantW);
};
const SYN = [
  build({ acts: [act('A', 16), act('B', 40), act('M', 0), act('H', 30, { DPH: 'Hammock' }), act('F', 8, { FinDir: sd(2024, 1, 1, 12) })], links: [link('A', 'B', 'SS', 8), link('A', 'B', 'FF', 8), link('A', 'M'), link('A', 'H', 'SS'), link('B', 'H', 'FF'), link('F', 'B', 'SF', 2)], over: { assigns: [{ OperCode: 'B', ResCode: 'R1' }] } }),
  build({ acts: [act('P', 16), act('Q', 8, { Alap: 'ALAP' }), act('R', 24, { Calen: 'C24' })], links: [link('P', 'Q'), link('P', 'R', 'FF', 3, 'Day')],
    over: { wbsCont: [{ StructCode: 'S', Code: 'ROOT', Name: 'Project', Level: '1', BSC: '0' }, { StructCode: 'S', Code: 'N1', Name: 'First', Level: '2', BSC: '1' }], wbsObjects: [{ StructCode: 'S', ObjCode: 'P', ParentCode: 'N1' }, { StructCode: 'S', ObjCode: 'R', ParentCode: 'ROOT' }] } }),
];
SYN.forEach((spj, k) => { floatCells += floatsBoth(`floats synthetic ${k}`, NW.networkFromSpider(spj, { unit: 1000 }), spj); });
{ // the incremental float set stays JS; a refusal (a non-finite date) answers with spiderFloatSet
  engineApi.flag = true;
  const net = NW.networkFromSpider(SYN[0], { unit: 60000 }), res = solveTimeCpm(net);
  const base = { ES: res.ES.slice(), EF: res.EF, LS: res.LS, LF: res.LF, finish: res.finish };
  engineApi.spiderFloats(net, base, { rows: res.floats });
  ok(engineApi.lastEngine === 'js' && engineApi.lastFallbackReason === 'incremental float set', `inc: ${engineApi.lastFallbackReason}`);
  base.ES[0] = NaN;
  const r = engineApi.spiderFloats(net, base);
  ok(engineApi.lastEngine === 'js' && /ES is not a finite number/.test(engineApi.lastFallbackReason), `NaN date: ${engineApi.lastFallbackReason}`);
  deepStrictEqual(r.set.rows, SPF.spiderFloatSet(net, base).rows);
  // the incremental solve continues a wasm float set (its st) as it continues a JS one
  const net2 = { ...net, tasks: net.tasks.map((t, i) => (i === 1 ? { ...t, dur: t.dur + 120 } : t)) }, inc = solveTimeCpmFrom(res, net2);
  try { deepStrictEqual(inc.floats, solveTimeCpm(net2).floats); ok(inc.incremental === true, 'incremental path ran'); } catch (e) { ok(false, `incremental after wasm: ${e.message.split('\n')[0]}`); }
}
{ // every owner export (skips without AIRL_SPIDER_DIR / AIRL_SPIDER_MAP): never written to a file, only counted
  const map = process.env.AIRL_SPIDER_DIR && process.env.AIRL_SPIDER_MAP && existsSync(process.env.AIRL_SPIDER_MAP) ? JSON.parse(readFileSync(process.env.AIRL_SPIDER_MAP, 'utf8')) : null;
  if (!map) console.log('SKIP  floats on the owner exports (AIRL_SPIDER_DIR / AIRL_SPIDER_MAP unset)');
  else {
    const files = [...new Set(Object.keys(map).map(spiderFixture))].filter(f => /\.json$/i.test(f) && existsSync(f));
    let exportCells = 0, done = 0, before = fails;
    for (const f of files) {
      let spj, net; try { spj = JSON.parse(readFileSync(f, 'utf8')); net = NW.networkFromSpider(spj, { unit: 1000, cpmPools: true }); } catch { continue; }
      engineApi.flag = false; if (!solveTimeCpm(net).ok) continue;
      exportCells += floatsBoth(`floats export #${++done}`, net, spj);
    }
    console.log(`floats  owner exports: ${done} files, ${exportCells} cells JS vs Rust, ${fails - before} mismatching files`);
  }
}
engineApi.flag = true;
console.log(`floats  ${fg.length} golden cases, ${floatCells} cells equal to spiderFloats.js`);

// RS-WASM.3: on by default; ?engine=js or localStorage 'airl.engine' = 'js' opts out (JS, no reason); the URL wins over localStorage
engineApi.flag = null;
const stub = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
const via = (search, stored) => {
  stub('location', { search }); stub('localStorage', { getItem: (key) => (key === 'airl.engine' ? stored : null) });
  engineApi.cpm(E.buildConstruction());
  return `${engineApi.lastEngine} ${engineApi.lastFallbackReason}`;
};
for (const [search, stored, want] of [['', null, 'wasm null'], ['?engine=js', null, 'js null'], ['', 'js', 'js null'], ['?engine=wasm', null, 'wasm null'],
  ['?engine=wasm', 'js', 'wasm null'], ['?engine=js', 'wasm', 'js null'], ['?engine=other', 'other', 'wasm null']]) {
  const got = via(search, stored);
  ok(got === want, `default flag, URL '${search}' localStorage ${stored}: ${got} (want ${want})`);
}
via('', null);
ok(engineApi.createOptimizer(E.buildJ30(), { objective: 'time', seed: 1, iters: 20 }).engine === 'wasm', 'default flag: Rust search');
via('?engine=js', null);
ok(engineApi.createOptimizer(E.buildJ30(), { objective: 'time', seed: 1, iters: 20 }).engine === undefined && engineApi.lastFallbackReason === null, 'opted out: JS search');
delete globalThis.location; delete globalThis.localStorage;
ok(engineApi.enabled(), 'Node default (no location, no localStorage): on');

engineApi.flag = true;
{
  const jspProj = {
    calendars: {},
    resources: [{ id: 'M0', cap: 1 }, { id: 'M1', cap: 1 }],
    activities: [
      { id: 'A1', dur: 3, preds: [], req: { M0: 1 } },
      { id: 'A2', dur: 2, preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: { M1: 1 } },
      { id: 'B1', dur: 2, preds: [], req: { M1: 1 } },
      { id: 'B2', dur: 3, preds: [{ id: 'B1', type: 'FS', lag: 0 }], req: { M0: 1 } },
    ],
  };
  const rJsp = engineApi.rcpspAuto(jspProj, { schedules: 200, seed: 12 });
  ok(rJsp.ok && rJsp.engine === 'jsp-tabu' && rJsp.verified && rJsp.makespan === 6, `rcpspAuto disjunctive -> jsp-tabu (got ${rJsp.engine} mk=${rJsp.makespan})`);
  const rCum = engineApi.rcpspAuto(E.buildJ30(), { schedules: 2000, seed: 12 });
  ok(rCum.ok && rCum.engine === 'rcpsp-dbga' && rCum.verified && rCum.makespan === 43, `rcpspAuto j30 -> rcpsp-dbga optimum 43 (got ${rCum.engine} mk=${rCum.makespan})`);
  const rCal = engineApi.rcpspAuto(E.buildConstruction(), { schedules: 500, seed: 12 });
  ok(rCal.ok && rCal.engine === 'airl-opt' && rCal.verified && rCal.makespan > 0, `rcpspAuto calendar project -> airl-opt (got ${rCal.engine} mk=${rCal.makespan})`);
}

{
  const DAY = 86400000, MIN = 60000, MON = Date.UTC(2026, 0, 5);
  const at = (d, h, m = 0) => MON + d * DAY + (h * 60 + m) * MIN;
  const stdCal = new WorkCalendar((d) => { const wd = new Date(d).getUTCDay(); return wd >= 1 && wd <= 5 ? [[8 * 60, 16 * 60]] : []; }, MON - DAY, MON + 21 * DAY);
  const cal7 = new WorkCalendar(() => [[8 * 60, 16 * 60]], MON - DAY, MON + 21 * DAY);

  const con = E.buildConstruction(), conCpm = E.solveCPM(con);
  const xerText = projectToXER(con, conCpm, { start: '2024-07-15' });
  const xerNet = NW.networkFromXer(xerText, { unit: MIN });
  const jsXer = solveTimeCpm(xerNet);
  const wasmXer = engineApi.p6Cpm(xerNet, {}, solveTimeCpm);
  ok(engineApi.lastEngine === 'wasm' && wasmXer.ok && wasmXer.finish === jsXer.finish, `p6Cpm XER ran ${engineApi.lastEngine} finish=${wasmXer.finish} vs ${jsXer.finish}`);
  deepStrictEqual(wasmXer.ES, jsXer.ES);
  deepStrictEqual(wasmXer.EF, jsXer.EF);
  deepStrictEqual(wasmXer.TF, jsXer.TF);

  const mfpNet = {
    unit: MIN, dataDate: at(0, 8), cals: { c: stdCal },
    tasks: [
      { code: 'A', type: 'task', status: 'NotStart', cal: 'c', dur: 1440 },
      { code: 'B', type: 'task', status: 'NotStart', cal: 'c', dur: 960 },
      { code: 'C', type: 'task', status: 'NotStart', cal: 'c', dur: 480 },
      { code: 'D', type: 'task', status: 'NotStart', cal: 'c', dur: 480 },
    ],
    links: [{ from: 0, to: 3, type: 'FS', lag: 0 }, { from: 1, to: 3, type: 'FS', lag: 0 }, { from: 2, to: 3, type: 'FS', lag: 0 }],
    options: { multiPath: true, floatPathCount: 5 },
  };
  const jsMfp = solveTimeCpm(mfpNet);
  const wasmMfp = engineApi.p6Cpm(mfpNet, {}, solveTimeCpm);
  ok(engineApi.lastEngine === 'wasm' && wasmMfp.ok && wasmMfp.floatPaths.length === jsMfp.floatPaths.length, `p6Cpm multiPath ran ${engineApi.lastEngine}`);
  deepStrictEqual(wasmMfp.linkDriving, jsMfp.linkDriving);
  deepStrictEqual(wasmMfp.floatPaths, jsMfp.floatPaths);

  const adNet = {
    unit: MIN, dataDate: at(2, 8), cals: { c: stdCal },
    tasks: [
      { code: 'C', type: 'task', status: 'Complete', cal: 'c', dur: 480, actStart: at(0, 8), actEnd: at(2, 16) },
      { code: 'D', type: 'task', status: 'NotStart', cal: 'c', dur: 480 },
    ],
    links: [{ from: 0, to: 1, type: 'FS', lag: 960 }],
    options: { progress: 'Actual dates' },
  };
  const jsAd = solveTimeCpm(adNet);
  const wasmAd = engineApi.p6Cpm(adNet, {}, solveTimeCpm);
  ok(engineApi.lastEngine === 'wasm' && wasmAd.ok && wasmAd.ES[1] === jsAd.ES[1], `p6Cpm Actual dates ran ${engineApi.lastEngine}`);

  const lvlIn = {
    net: {
      unit: MIN, dataDate: at(0, 8), cals: { c5: stdCal, c7: cal7 },
      tasks: [
        { code: 'A', type: 'task', status: 'NotStart', cal: 'c5', priority: 1, dur: 480 },
        { code: 'B', type: 'task', status: 'NotStart', cal: 'c5', priority: 5, dur: 480 },
        { code: 'R', type: 'rsrc', status: 'NotStart', cal: 'c5', priority: 3, dur: 2880 },
      ],
      links: [], options: {},
    },
    resources: [
      { id: 'CREW', name: 'Crew', cal: 'c5', maxUnitsPerHour: 1 },
      { id: 'R7', name: '7-day', cal: 'c7', maxUnitsPerHour: 2 },
    ],
    curves: [{ id: 'FRONT', name: 'Front', points: [0, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2] }],
    assignments: [
      { task: 0, resource: 0, unitsPerHour: 1, budgetedUnits: 8, remainingUnits: 8 },
      { task: 1, resource: 0, unitsPerHour: 1, budgetedUnits: 8, remainingUnits: 8 },
      { task: 2, resource: 1, unitsPerHour: 1, budgetedUnits: 100, remainingUnits: 100, curve: 0 },
    ],
    levelOptions: {},
  };
  const jsLvl = levelP6Resources(lvlIn.net, lvlIn.resources, lvlIn.curves, lvlIn.assignments, lvlIn.levelOptions);
  const wasmLvl = engineApi.p6Level(lvlIn, (inp) => levelP6Resources(inp.net, inp.resources, inp.curves, inp.assignments, inp.levelOptions));
  ok(engineApi.lastEngine === 'wasm' && wasmLvl.ok && wasmLvl.overloads.length === 0, `p6Level ran ${engineApi.lastEngine} (${engineApi.lastFallbackReason})`);
  deepStrictEqual(wasmLvl.leveledES, jsLvl.leveledES);
  deepStrictEqual(wasmLvl.leveledEF, jsLvl.leveledEF);
  ok(wasmLvl.log.length === jsLvl.log.length && wasmLvl.log[0].code === 'B', 'p6Level log matches JS');

  const baseXer = 'ERMHDR\t20.12\n%T\tCUSTOMTBL\n%F\tid\tval\n%R\t1\tkeepme\n%T\tTASK\n%F\ttask_id\ttask_code\n%R\t1\tA1\n%E\n';
  const expXer = 'ERMHDR\t20.12\n%T\tTASK\n%F\ttask_id\ttask_code\n%R\t1\tA1\n%E\n';
  const merged = engineApi.preserveXerTables(baseXer, expXer);
  ok(engineApi.lastEngine === 'wasm' && merged.includes('%T\tCUSTOMTBL') && merged.includes('keepme'), `preserveXerTables ran ${engineApi.lastEngine}`);

  const liveCpm = cpmWithCalc({ ...con, ext: { F19: { p6: { multiPath: true } } } }, (p, o) => engineApi.cpm(p, o), { p6Mode: true, startDate: '2024-07-15' });
  ok(engineApi.lastEngine === 'wasm' && liveCpm.ok && liveCpm.p6Minute && liveCpm.p6Minute.engine === 'wasm' && liveCpm.floatPaths.length > 0 && liveCpm.drivingLinks.size > 0, 'live P6 cpmWithCalc ran WASM with floatPaths + drivingLinks');

  const liveLvl = p6LevelProject(con, { startDate: '2024-07-15', levelOptions: { withinTotalFloat: false } });
  ok(engineApi.lastEngine === 'wasm' && liveLvl.ok && liveLvl.p6Level && liveLvl.p6Level.engine === 'wasm', 'live P6 p6LevelProject ran WASM');
}

engineApi.flag = false;
engineApi.cpm(E.buildConstruction());
ok(engineApi.lastEngine === 'js' && engineApi.lastFallbackReason === null, 'flag off: JS');
const off = engineApi.createOptimizer(E.buildJ30(), { objective: 'time', seed: 1, iters: 20 });
ok(engineApi.lastEngine === 'js' && engineApi.lastFallbackReason === null && off.fast && off.engine === undefined, 'flag off: JS optimizer');

console.log(`\nengine-wasm: ${n - fails}/${n} checks, ${golden.length} golden cases + construction, j30, j12051_2 + 16 fuzz projects equal to solveCPM; ${steps} search steps equal to createOptimizer`);
process.exit(fails ? 1 : 0);
