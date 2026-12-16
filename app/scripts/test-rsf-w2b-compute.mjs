import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

import { engineApi } from '../src/engine/engineApi.js';
import * as E from '../src/engine/engine.js';
import { scheduleOf } from '../src/analysis/quality/schedule.js';
import { runDcma14 } from '../src/analysis/quality/dcma14.js';
import { addBaselineCopy, previewUpdateBaseline } from '../src/analysis/baselines/baselines.js';
import { evaluateGlobalChange, DEFAULT_GC_SPECS } from '../src/analysis/globalChange/globalChange.js';
import { curveWeights, prorateCurve21 } from '../src/workspace/logic/curves.js';
import { engineAsync, serve } from '../src/workspace/logic/engineJob.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG = join(HERE, '..', 'src', 'engine', 'wasm', 'pkg', 'solvarium_wasm.js');
const WASM = join(HERE, '..', 'src', 'engine', 'wasm', 'pkg', 'solvarium_wasm_bg.wasm');

if (!existsSync(PKG) || !existsSync(WASM)) {
  console.log('SKIP test-rsf-w2b-compute: wasm pkg not built');
  process.exit(0);
}

const mod = await import(PKG);
await mod.default(readFileSync(WASM));
await engineApi.load(mod);

let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed++;
  console.log(`PASS  ${name}`);
};

const wk5 = [true, true, true, true, true, false, false];
const cal = E.makeCalendar('std', '5-day', wk5, 0, 120);
const plainProj = {
  horizon: 120,
  defaultCal: 'std',
  dataDate: 0,
  dayCost: 1000,
  deadlineWd: 15,
  penaltyPerDay: 500,
  calendars: { std: cal },
  resources: [{ id: 'R1', cap: 2, rate: 250 }],
  activities: [
    { id: 'A1', name: 'Start', dur: 4, cal: 'std', preds: [], req: { R1: 2 } },
    { id: 'A2', name: 'Mid A', dur: 6, cal: 'std', preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: { R1: 1 } },
    { id: 'A3', name: 'Mid B', dur: 5, cal: 'std', preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: { R1: 2 } },
    { id: 'A4', name: 'Finish', dur: 3, cal: 'std', preds: [{ id: 'A2', type: 'FS', lag: 0 }, { id: 'A3', type: 'FS', lag: 0 }], req: { R1: 1 } },
  ],
};

await check('AIRL, computeCosts, and dragTable (CPM + AIRL) WASM == JS oracle', () => {
  const order = E.makeOrder(plainProj, 'LST');
  const jsAirl = E.airl(plainProj, order);
  engineApi.flag = true;
  const rsAirl = engineApi.airl(plainProj, order);
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.equal(rsAirl.makespan, jsAirl.makespan);
  assert.equal(rsAirl.makespanWd, jsAirl.makespanWd);
  assert.deepEqual(rsAirl.S, jsAirl.S);
  assert.deepEqual(rsAirl.F, jsAirl.F);
  assert.deepEqual(Array.from(rsAirl.usage.R1), Array.from(jsAirl.usage.R1));

  const jsCosts = E.computeCosts(plainProj, jsAirl);
  const rsCosts = engineApi.computeCosts(plainProj, rsAirl, E.computeCosts);
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.deepEqual(rsCosts, jsCosts);

  for (const mode of ['cpm', 'airl']) {
    const jsDragRaw = E.computeDragTable(plainProj, { mode, order });
    const jsDrag = Array.isArray(jsDragRaw) ? jsDragRaw : jsDragRaw.rows;
    const rsDrag = engineApi.dragTable(plainProj, { mode, order }, E.computeDragTable);
    assert.equal(engineApi.lastEngine, 'wasm');
    assert.equal(rsDrag.length, jsDrag.length);
    for (let i = 0; i < jsDrag.length; i++) {
      assert.equal(rsDrag[i].id, jsDrag[i].id);
      assert.equal(rsDrag[i].drag, jsDrag[i].drag);
      assert.equal(rsDrag[i].dragWd, jsDrag[i].dragWd);
      assert.equal(rsDrag[i].dragCost, jsDrag[i].dragCost);
      assert.equal(rsDrag[i].critical, jsDrag[i].critical);
      assert.equal(rsDrag[i].float, jsDrag[i].float);
    }
  }
});

await check('DCMA-14 check_schedule WASM == runDcma14 JS oracle', () => {
  const cpm = E.solveCPM(plainProj);
  const s = scheduleOf(plainProj, cpm);
  const jsDcma = runDcma14(s, {});
  const cptRow = jsDcma.rows.find(r => r.no === 12);
  const input = {
    acts: s.acts.map(({ cal: _c, cstr: _k, ...rest }) => rest),
    links: s.links,
    DD: s.DD,
    hasCpm: !!s.cpm,
    hasResources: s.hasResources,
    hasBaseline: s.hasBaseline,
    cpt: cptRow.cpt || null,
    cpli: null,
    thresholds: {},
  };
  engineApi.flag = true;
  const rsDcma = engineApi.dcma14(input, () => jsDcma);
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.equal(rsDcma.rows.length, 14);
  assert.deepEqual(rsDcma.counts, jsDcma.counts);
  assert.equal(rsDcma.denomNote, jsDcma.denomNote);
  for (let i = 0; i < 14; i++) {
    assert.equal(rsDcma.rows[i].no, jsDcma.rows[i].no);
    assert.equal(rsDcma.rows[i].result, jsDcma.rows[i].result);
    assert.equal(rsDcma.rows[i].fmt, jsDcma.rows[i].fmt);
    assert.deepEqual(rsDcma.rows[i].ids, jsDcma.rows[i].ids);
  }
});

await check('Baseline diff WASM == previewUpdateBaseline JS oracle', () => {
  const { project: withBl, baseline } = addBaselineCopy(plainProj, { name: 'BL1' });
  const modified = {
    ...withBl,
    activities: [
      { ...withBl.activities[0], dur: 7 },
      ...withBl.activities.slice(1, 3),
      { id: 'A5', name: 'New Scope', dur: 5, cal: 'std', preds: [], req: {} },
    ],
  };
  const opts = { addNew: true, deleteRemoved: true, updateDates: true, updateAssignments: true };
  const jsDiff = previewUpdateBaseline(modified, baseline.id, opts);
  const curSnaps = modified.activities.map(a => ({
    id: a.id, name: a.name || a.id, wbs: a.wbs || '1.0', dur: a.dur, remDur: a.dur,
    start: 0, finish: a.dur, cost: Math.round(a.dur * Math.max(1, Object.values(a.req || {}).reduce((x, y) => x + y, 0)) * 100), asg: [],
  }));
  engineApi.flag = true;
  const rsDiff = engineApi.baselineDiff(baseline.activities, curSnaps, opts, () => jsDiff);
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.deepEqual(rsDiff.counts, jsDiff.counts);
  assert.equal(rsDiff.rows.length, jsDiff.rows.length);
  for (let i = 0; i < jsDiff.rows.length; i++) {
    assert.equal(rsDiff.rows[i].id, jsDiff.rows[i].id);
    assert.equal(rsDiff.rows[i].action, jsDiff.rows[i].action);
    assert.equal(rsDiff.rows[i].before, jsDiff.rows[i].before);
    assert.equal(rsDiff.rows[i].after, jsDiff.rows[i].after);
  }
});

await check('Global Change AST evaluator WASM == JS oracle', () => {
  const cpm = E.solveCPM(plainProj);
  const spec = DEFAULT_GC_SPECS[2];
  engineApi.flag = false;
  const jsRes = evaluateGlobalChange(plainProj, spec, { cpm, dataDate: 0 });
  assert.equal(engineApi.lastEngine, 'js');

  engineApi.flag = true;
  const rsRes = evaluateGlobalChange(plainProj, spec, { cpm, dataDate: 0 });
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.equal(rsRes.okCount, jsRes.okCount);
  assert.equal(rsRes.warnCount, jsRes.warnCount);
  assert.equal(rsRes.errCount, jsRes.errCount);
  assert.equal(rsRes.diffs.length, jsRes.diffs.length);
  for (let i = 0; i < jsRes.diffs.length; i++) {
    assert.equal(rsRes.diffs[i].itemId, jsRes.diffs[i].itemId);
    assert.equal(rsRes.diffs[i].newVal, jsRes.diffs[i].newVal);
    assert.equal(rsRes.diffs[i].status, jsRes.diffs[i].status);
  }
});

await check('21-point resource curves (weights, prorate, spread) WASM == JS oracle', () => {
  engineApi.flag = true;
  for (const name of ['uniform', 'front', 'back', 'bell']) {
    const jsW = curveWeights(name, 7);
    const rsW = engineApi.spreadCurves({ op: 'weights', curve: name, n: 7 }, () => ({ weights: jsW })).weights;
    assert.equal(engineApi.lastEngine, 'wasm');
    assert.equal(rsW.length, jsW.length);
    for (let i = 0; i < jsW.length; i++) assert.ok(Math.abs(rsW[i] - jsW[i]) < 1e-12);
  }
  const raw = Array.from({ length: 21 }, (_, i) => i + 1);
  const jsP = prorateCurve21(raw);
  const rsP = engineApi.spreadCurves({ op: 'prorate', points: raw }, () => ({ points: jsP })).points;
  assert.deepEqual(rsP, jsP);
});

await check('solvarium-field and solvarium-xlg family dispatchers run in WASM', () => {
  engineApi.flag = true;
  const day = engineApi.field('dayNo', { iso: '2026-12-16' }, () => 0);
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.equal(typeof day, 'number');

  const km = engineApi.xlgFamily('rates', 'kmFromJoints', { joints: 100, jointM: 12.2 }, () => 0);
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.ok(Math.abs((km.km ?? km) - 1.22) < 1e-9);
});

await check('Dedicated WASM Web Worker harness supports progress and AbortController cancellation', async () => {
  const progress = [];
  const fakeSpawn = () => {
    let terminated = false;
    const w = {
      onmessage: null,
      onerror: null,
      terminate() { terminated = true; },
      postMessage(msg) {
        const handler = serve((out) => {
          if (!terminated && w.onmessage) w.onmessage({ data: out });
        });
        handler(msg);
      },
    };
    return w;
  };
  const res = await engineAsync({ op: 'cpm', project: plainProj }, fakeSpawn, {
    onProgress: (p) => progress.push(p.stage),
  });
  assert.equal(res.ok, true);
  assert.ok(progress.includes('running') && progress.includes('done'));

  const ac = new AbortController();
  ac.abort();
  await assert.rejects(() => engineAsync({ op: 'cpm', project: plainProj }, fakeSpawn, { signal: ac.signal }), /cancelled/);
});

console.log(`test-rsf-w2b-compute: ${passed} passed, 0 failed`);
