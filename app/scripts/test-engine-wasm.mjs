// RS-WASM.1 / RS-WASM.2: the Rust CPM and memetic search in WASM (engine-rs/crates/solvarium-wasm) through src/engine/engineApi.js against the JS solveCPM.
// Seeded fuzz: 16 generated projects (up to 800 activities) for the CPM, the 8 fast ones for the search, step for step.
// Builds the package (scripts/build-engine-wasm.mjs), loads it under Node, then every golden/cpm.json case plus construction, j30 and
// j12051_2 must give solveCPM's result exactly (values, Sets, Int16Arrays and key order); non-plain projects, solver options and a
// missing package fall back to JS with the reason recorded. SKIPS (exit 0) when cargo, the wasm32 target or wasm-bindgen is missing.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { deepStrictEqual } from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { engineApi } from '../src/engine/engineApi.js';
import { checkFields } from './engine-wasm-fields.mjs';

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

const b = spawnSync(process.execPath, [join(here, 'build-engine-wasm.mjs')], { encoding: 'utf8' });
if (b.status === 2) { console.log(`SKIP  ${b.stdout.trim()}`); process.exit(fails ? 1 : 0); }
if (b.status !== 0) { console.log(b.stdout, b.stderr); console.log('FAIL  build-engine-wasm.mjs'); process.exit(1); }
const pkg = join(here, '..', 'src', 'engine', 'wasm', 'pkg');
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

engineApi.flag = false;
engineApi.cpm(E.buildConstruction());
ok(engineApi.lastEngine === 'js' && engineApi.lastFallbackReason === null, 'flag off: JS');
const off = engineApi.createOptimizer(E.buildJ30(), { objective: 'time', seed: 1, iters: 20 });
ok(engineApi.lastEngine === 'js' && engineApi.lastFallbackReason === null && off.fast && off.engine === undefined, 'flag off: JS optimizer');

console.log(`\nengine-wasm: ${n - fails}/${n} checks, ${golden.length} golden cases + construction, j30, j12051_2 + 16 fuzz projects equal to solveCPM; ${steps} search steps equal to createOptimizer`);
process.exit(fails ? 1 : 0);
