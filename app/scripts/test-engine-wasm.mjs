// RS-WASM.1: the Rust CPM in WASM (engine-rs/crates/solvarium-wasm) through src/engine/engineApi.js against the JS solveCPM.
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

const here = dirname(fileURLToPath(import.meta.url));
let fails = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('FAIL  ' + msg); } };

// before the package is loaded: flag on, JS answers and says why
engineApi.flag = true;
const fig1 = E.buildDragFig1();
deepStrictEqual(engineApi.cpm(fig1), E.solveCPM(fig1));
ok(engineApi.lastEngine === 'js' && engineApi.lastFallbackReason === 'wasm still loading', `not loaded: ${engineApi.lastFallbackReason}`);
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
engineApi.flag = false;
engineApi.cpm(E.buildConstruction());
ok(engineApi.lastEngine === 'js' && engineApi.lastFallbackReason === null, 'flag off: JS');

console.log(`\nengine-wasm: ${n - fails}/${n} checks, ${golden.length} golden cases + construction, j30, j12051_2 equal to solveCPM`);
process.exit(fails ? 1 : 0);
