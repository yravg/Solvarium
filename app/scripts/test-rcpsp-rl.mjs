import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { airl, auditSchedule, buildConstruction, buildFromSMText, buildJ30, makeCalendar, makeOrder, solveCPM } from '../src/engine/engine.js';
import { engineApi } from '../src/engine/engineApi.js';
import { solveRcpspRlJs } from '../src/engine/rcpspRl.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

function loadContinuousLevelFixture(relPath) {
  const raw = JSON.parse(fs.readFileSync(path.join(repoRoot, relPath), 'utf8'));
  const horizon = Math.max(250, raw.horizon || 250);
  const all7 = makeCalendar('all7', 'Continuous 7d', [1, 1, 1, 1, 1, 1, 1], 0, horizon);
  return {
    ...raw,
    horizon,
    defaultCal: 'all7',
    calendars: { all7 },
    activities: raw.activities.map((a) => ({ ...a, cal: 'all7' })),
  };
}

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`  ok  ${name}`);
}

console.log('test-rcpsp-rl');

check('j301_1 reaches proven optimal 43d, verified by auditSchedule, <= LFT/LST baselines', () => {
  const j30 = buildJ30();
  const lft = airl(j30, makeOrder(j30, 'LFT'));
  const lst = airl(j30, makeOrder(j30, 'LST'));
  const out = solveRcpspRlJs(j30, { seed: 12, schedules: 300 });
  assert.equal(out.ok, true);
  assert.equal(out.verified, true);
  assert.equal(out.engine, 'rcpsp-rl');
  assert.equal(out.makespan, 43);
  assert.ok(out.makespan <= lft.makespan && out.makespan <= lst.makespan);
  const replay = airl(j30, out.order);
  assert.equal(auditSchedule(j30, replay).ok, true);
});

check('committed PSPLIB j30 fixtures are feasible, verified, and <= LFT greedy baseline', () => {
  for (const fname of ['j301_2.sm', 'j305_1.sm', 'j3010_1.sm', 'j3021_1.sm']) {
    const smText = fs.readFileSync(path.join(repoRoot, 'app/public/uploads/j30.sm', fname), 'utf8');
    const proj = buildFromSMText(smText, fname);
    const lft = airl(proj, makeOrder(proj, 'LFT'));
    const out = solveRcpspRlJs(proj, { seed: 12, schedules: 250 });
    assert.equal(out.ok, true, fname);
    assert.equal(out.verified, true, fname);
    assert.ok(out.makespan <= lft.makespan, `${fname}: ${out.makespan} > LFT ${lft.makespan}`);
    assert.ok(out.makespan >= out.lowerBound, `${fname}: below LB`);
  }
});

check('level-60 fixture is verified, deterministic for fixed seed, and beats LFT greedy baseline', () => {
  const p60 = loadContinuousLevelFixture('app/bench/fixtures/level-60.json');
  const lft = airl(p60, makeOrder(p60, 'LFT'));
  const a = solveRcpspRlJs(p60, { seed: 12, schedules: 250 });
  const b = solveRcpspRlJs(p60, { seed: 12, schedules: 250 });
  assert.equal(a.ok, true);
  assert.equal(a.verified, true);
  assert.ok(a.makespan < lft.makespan, `expected ${a.makespan} < LFT ${lft.makespan}`);
  assert.deepEqual(a, b);
});

check('ADR 0003 option-gating (JS): default engineApi.rcpspAuto never invokes rcpsp-rl unless requested', () => {
  const prevFlag = engineApi.flag;
  try {
    engineApi.flag = false;
    const j30 = buildJ30();
    const defOut = engineApi.rcpspAuto(j30, { seed: 12, schedules: 150 });
    assert.equal(defOut.ok, true);
    assert.notEqual(defOut.engine, 'rcpsp-rl');

    const optOut = engineApi.rcpspAuto(j30, { engine: 'rcpsp-rl', seed: 12, schedules: 300 });
    assert.equal(optOut.ok, true);
    assert.equal(optOut.engine, 'rcpsp-rl');
    assert.equal(optOut.verified, true);
    assert.equal(optOut.makespan, 43);
  } finally {
    engineApi.flag = prevFlag;
  }
});

check('solveRcpspRlJs rejects schedules that fail auditSchedule instead of returning ok: true', () => {
  const horizon = 30;
  const all7 = makeCalendar('all7', 'Continuous 7d', [1, 1, 1, 1, 1, 1, 1], 0, horizon);
  const badCstrProj = {
    key: 'bad-cstr',
    name: 'Conflicting SNET + MSO audit test',
    unit: 'd',
    horizon,
    defaultCal: 'all7',
    calendars: { all7 },
    resources: [{ id: 'R1', name: 'Crew', cap: 2 }],
    activities: [
      { id: 'A1', name: 'Pinned Early', dur: 3, preds: [], req: { R1: 1 }, cal: 'all7', cstr: { type: 'SNET', day: 6 }, cstr2: { type: 'MSO', day: 2 } },
      { id: 'A2', name: 'Follow', dur: 2, preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: { R1: 1 }, cal: 'all7' },
    ],
  };
  assert.equal(solveCPM(badCstrProj).ok, true);
  const out = solveRcpspRlJs(badCstrProj, { seed: 12, schedules: 20 });
  assert.equal(out.ok, false);
  assert.equal(out.verified, false);
  assert.ok(Array.isArray(out.problems) && out.problems.length > 0);
});

const pkgDir = path.join(__dirname, '..', 'src', 'engine', 'wasm', 'pkg');
if (!fs.existsSync(path.join(pkgDir, 'solvarium_wasm_bg.wasm'))) {
  spawnSync(process.execPath, [path.join(__dirname, 'build-engine-wasm.mjs')], { encoding: 'utf8' });
}

if (fs.existsSync(path.join(pkgDir, 'solvarium_wasm_bg.wasm'))) {
  const mod = await import(pathToFileURL(path.join(pkgDir, 'solvarium_wasm.js')).href);
  mod.initSync({ module: fs.readFileSync(path.join(pkgDir, 'solvarium_wasm_bg.wasm')) });
  await engineApi.load(mod);
  engineApi.flag = true;

  check('WASM engineApi.rcpspAuto({ engine: "rcpsp-rl" }) reaches j301_1 proven optimal 43d and passes auditSchedule', () => {
    const j30 = buildJ30();
    const defOut = engineApi.rcpspAuto(j30, { seed: 12, schedules: 400 });
    assert.equal(defOut.ok, true);
    assert.equal(defOut.engine, 'rcpsp-dbga');

    const rlOut = engineApi.rcpspAuto(j30, { engine: 'rcpsp-rl', seed: 12, schedules: 400 });
    assert.equal(engineApi.lastEngine, 'wasm');
    assert.equal(rlOut.ok, true);
    assert.equal(rlOut.engine, 'rcpsp-rl');
    assert.equal(rlOut.verified, true);
    assert.equal(rlOut.makespan, 43);
    if (Array.isArray(rlOut.order) && rlOut.order.length === j30.activities.length) {
      assert.equal(auditSchedule(j30, airl(j30, rlOut.order)).ok, true);
    }
  });

  check('WASM engineApi.rcpspAuto({ engine: "rcpsp-rl" }) is deterministic and beats LFT on level-60 & level-200', () => {
    const p60 = loadContinuousLevelFixture('app/bench/fixtures/level-60.json');
    const lft60 = airl(p60, makeOrder(p60, 'LFT'));
    const r60a = engineApi.rcpspAuto(p60, { engine: 'rcpsp-rl', seed: 12, schedules: 400 });
    const r60b = engineApi.rcpspAuto(p60, { engine: 'rcpsp-rl', seed: 12, schedules: 400 });
    assert.equal(engineApi.lastEngine, 'wasm');
    assert.equal(r60a.ok, true);
    assert.equal(r60a.verified, true);
    assert.equal(r60a.engine, 'rcpsp-rl');
    assert.ok(r60a.makespan < lft60.makespan, `WASM level-60 ${r60a.makespan} >= LFT ${lft60.makespan}`);
    assert.deepEqual(r60a, r60b);

    const p200 = loadContinuousLevelFixture('app/bench/fixtures/level-200.json');
    const lft200 = airl(p200, makeOrder(p200, 'LFT'));
    const r200 = engineApi.rcpspAuto(p200, { engine: 'rcpsp-rl', seed: 12, schedules: 400 });
    assert.equal(engineApi.lastEngine, 'wasm');
    assert.equal(r200.ok, true);
    assert.equal(r200.verified, true);
    assert.equal(r200.engine, 'rcpsp-rl');
    assert.ok(r200.makespan < lft200.makespan, `WASM level-200 ${r200.makespan} >= LFT ${lft200.makespan}`);
  });

  check('WASM engineApi.rcpspAuto({ engine: "rcpsp-rl" }) cleanly delegates non-continuous calendar projects to airl-opt', () => {
    const con = buildConstruction();
    const out = engineApi.rcpspAuto(con, { engine: 'rcpsp-rl', seed: 12, schedules: 200 });
    assert.equal(out.ok, true);
    assert.equal(out.verified, true);
    assert.equal(out.engine, 'airl-opt');
  });
} else {
  console.log('  skip  WASM rcpsp-rl checks (wasm32 toolchain or wasm-bindgen unavailable)');
}

console.log(`rcpsp-rl passed (${passed}/${passed})`);
