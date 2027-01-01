import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  COMMAND_CATEGORIES,
  COMMAND_REGISTRY,
  buildCommandContext,
  clearRecentCommands,
  getRecentCommands,
  recordRecentCommand,
  searchCommands,
} from '../src/commands/registry.ts';
import {
  computeFloatPaths,
  computeFloatPathsFallback,
  registerFloatPathsWasm,
} from '../src/views/analysis/floatPathsEngine.ts';
import {
  fromSlvSplitSegments,
  getActivitySegments,
  hasSplitSegments,
  joinActivitySegments,
  splitActivityAt,
  toSlvSplitSegments,
  updateProjectActivitySplit,
} from '../src/views/gantt/taskSplit.ts';
import { decodeSlvDocument, encodeSlvDocument } from '../src/io/slvFormat.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let passed = 0;

function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS  ${name}`);
}

test('typed command registry has >= 100 unique commands across all 10 categories', () => {
  assert.ok(COMMAND_REGISTRY.length >= 100, `expected >= 100 commands, got ${COMMAND_REGISTRY.length}`);
  const ids = new Set();
  const seenCats = new Set();
  for (const cmd of COMMAND_REGISTRY) {
    assert.ok(cmd.id && !ids.has(cmd.id), `duplicate or empty id: ${cmd.id}`);
    ids.add(cmd.id);
    assert.ok(cmd.title.length > 0, `empty title on ${cmd.id}`);
    assert.ok(COMMAND_CATEGORIES.includes(cmd.category), `invalid category ${cmd.category} on ${cmd.id}`);
    assert.ok(Array.isArray(cmd.aliases) && cmd.aliases.length > 0, `missing aliases on ${cmd.id}`);
    assert.equal(typeof cmd.execute, 'function', `missing execute on ${cmd.id}`);
    seenCats.add(cmd.category);
  }
  for (const cat of COMMAND_CATEGORIES) {
    assert.ok(seenCats.has(cat), `no commands registered for category ${cat}`);
  }
});

test('fuzzy search matches Primavera P6, MS Project, and Spider Project aliases accurately', () => {
  const f17 = searchCommands('F17');
  assert.equal(f17[0]?.command.screenId, 'F17', `expected F17 first, got ${f17[0]?.command.id}`);

  const p6Baselines = searchCommands('Maintain Baselines');
  assert.ok(
    p6Baselines.slice(0, 2).some((m) => m.command.id === 'screen:F209' || m.command.id === 'sched:baselines'),
    'P6 Maintain Baselines alias resolves to Baselines',
  );

  const mspSplit = searchCommands('MSP Split Task');
  assert.equal(mspSplit[0]?.command.id, 'gantt:split-task', 'MSP Split Task resolves to gantt:split-task');
  assert.ok(mspSplit[0]?.matchedAlias, 'matchedAlias populated for alias hit');

  const spiderFloat = searchCommands('Spider Critical Structure');
  assert.equal(spiderFloat[0]?.command.id, 'analysis:float-paths', 'Spider Critical Structure resolves to Multiple Float Paths');

  const p6Actuals = searchCommands('Apply Actuals');
  assert.equal(p6Actuals[0]?.command.screenId, 'F34', 'P6 Apply Actuals resolves to F34');

  const f9 = searchCommands('Calculate Schedule');
  assert.equal(f9[0]?.command.id, 'sched:cpm', 'Calculate Schedule resolves to sched:cpm');

  assert.equal(searchCommands('Export XER')[0]?.command.screenId, 'F12', 'Export XER finds the Export screen');
  assert.equal(searchCommands('Import XER')[0]?.command.screenId, 'F16', 'Import XER finds the Import wizard');
});

test('command execution context routes actions cleanly', () => {
  let opened = null;
  let floatPathsOpened = false;
  const fakeApp = {
    state: { tab: 'gantt', selection: ['A2'] },
    wsOpen: (fid) => { opened = fid; },
  };
  const ctx = buildCommandContext(fakeApp, 'full');
  ctx.openFloatPaths = () => { floatPathsOpened = true; };

  const f209 = COMMAND_REGISTRY.find((c) => c.id === 'screen:F209');
  f209.execute(ctx);
  assert.equal(opened, 'F209');

  const fp = COMMAND_REGISTRY.find((c) => c.id === 'analysis:float-paths');
  fp.execute(ctx);
  assert.equal(floatPathsOpened, true);

  COMMAND_REGISTRY.find(c => c.id === 'file:import').execute(ctx);
  assert.equal(opened, 'F16');
  for (const id of ['file:export-xer', 'file:export-msp', 'file:export-slv', 'file:export-xlsx']) {
    opened = null;
    COMMAND_REGISTRY.find(c => c.id === id).execute(ctx);
    assert.equal(opened, 'F12', id + ' falls back to the Export screen');
  }

  clearRecentCommands();
  assert.deepEqual(getRecentCommands(), []);
  recordRecentCommand('sched:cpm');
  assert.ok(Array.isArray(getRecentCommands()));
});

test('Multiple Float Paths ranks Path 1, 2, 3 and respects targetId & maxPaths', () => {
  const project = {
    dataDate: 0,
    activities: [
      { id: 'START', name: 'Mobilize', dur: 2, preds: [] },
      { id: 'A', name: 'Critical Chain', dur: 10, preds: [{ id: 'START', type: 'FS', lag: 0 }] },
      { id: 'B', name: 'Near-Critical Chain', dur: 7, preds: [{ id: 'START', type: 'FS', lag: 0 }] },
      { id: 'C', name: 'Low-Priority Chain', dur: 4, preds: [{ id: 'START', type: 'FS', lag: 0 }] },
      { id: 'END', name: 'Handover', dur: 2, preds: [{ id: 'A', type: 'FS', lag: 0 }, { id: 'B', type: 'FS', lag: 0 }, { id: 'C', type: 'FS', lag: 0 }] },
    ],
  };

  const res = computeFloatPaths(project, null, { maxPaths: 5, orderBy: 'TotalFloat' });
  assert.equal(res.ok, true);
  assert.equal(res.projectFinish, 14);
  assert.equal(res.paths.length, 3);
  assert.deepEqual(res.paths[0].activityIds, ['START', 'A', 'END']);
  assert.equal(res.paths[0].totalFloat, 0);
  assert.equal(res.paths[0].critical, true);
  assert.deepEqual(res.paths[1].activityIds, ['B']);
  assert.equal(res.paths[1].totalFloat, 3);
  assert.deepEqual(res.paths[2].activityIds, ['C']);
  assert.equal(res.paths[2].totalFloat, 6);
  assert.equal(res.activityPathMap.A, 1);
  assert.equal(res.activityPathMap.B, 2);
  assert.equal(res.activityPathMap.C, 3);

  const limited = computeFloatPaths(project, null, { maxPaths: 2, orderBy: 'TotalFloat' });
  assert.equal(limited.paths.length, 2);

  const targeted = computeFloatPaths(project, null, { maxPaths: 5, targetId: 'B' });
  assert.equal(targeted.ok, true);
  assert.deepEqual(targeted.paths[0].activityIds, ['START', 'B']);
  assert.equal(targeted.activityPathMap.END, undefined);

  const ffRes = computeFloatPaths(project, null, { maxPaths: 5, orderBy: 'FreeFloat' });
  assert.equal(ffRes.ok, true);
  assert.equal(ffRes.paths.length, 3);

  const cycleRes = computeFloatPathsFallback({
    activities: [
      { id: 'X', dur: 3, preds: [{ id: 'Y', type: 'FS', lag: 0 }] },
      { id: 'Y', dur: 3, preds: [{ id: 'X', type: 'FS', lag: 0 }] },
    ],
    maxPaths: 3,
    orderBy: 'TotalFloat',
  });
  assert.equal(cycleRes.ok, false);
  assert.match(cycleRes.error || '', /Cycle/i);
});

const wasmPkgDir = path.join(here, '..', 'src', 'engine', 'wasm', 'pkg');
if (fs.existsSync(path.join(wasmPkgDir, 'solvarium_wasm_bg.wasm'))) {
  const mod = await import(pathToFileURL(path.join(wasmPkgDir, 'solvarium_wasm.js')).href);
  mod.initSync({ module: fs.readFileSync(path.join(wasmPkgDir, 'solvarium_wasm_bg.wasm')) });
  if (typeof mod.compute_float_paths === 'function') {
    registerFloatPathsWasm(mod);
    test('Rust WASM compute_float_paths matches TS fallback identically', () => {
      const project = {
        dataDate: 0,
        activities: [
          { id: 'S', name: 'Start', dur: 2, preds: [] },
          { id: 'P1', name: 'Longest', dur: 9, preds: [{ id: 'S', type: 'FS', lag: 0 }] },
          { id: 'P2', name: 'Second', dur: 6, preds: [{ id: 'S', type: 'FS', lag: 0 }] },
          { id: 'P3', name: 'Third', dur: 3, preds: [{ id: 'S', type: 'FS', lag: 0 }] },
          { id: 'E', name: 'End', dur: 1, preds: [{ id: 'P1', type: 'FS', lag: 0 }, { id: 'P2', type: 'FS', lag: 0 }, { id: 'P3', type: 'FS', lag: 0 }] },
        ],
      };
      const wasmRes = computeFloatPaths(project, null, { maxPaths: 5, orderBy: 'TotalFloat' });
      assert.equal(wasmRes.engine, 'rust-wasm');
      registerFloatPathsWasm(null);
      const tsRes = computeFloatPaths(project, null, { maxPaths: 5, orderBy: 'TotalFloat' });
      assert.equal(tsRes.engine, 'ts-fallback');
      assert.deepEqual(wasmRes.paths, tsRes.paths);
      assert.deepEqual(wasmRes.activityPathMap, tsRes.activityPathMap);
      assert.equal(wasmRes.projectFinish, tsRes.projectFinish);
    });
  }
}

test('Gantt task splitting supports 2+ segments, partial join, full join, and .slv round-trip', () => {
  const act = { id: 'A5', name: 'Concrete Pour', dur: 8, preds: [] };
  assert.equal(hasSplitSegments(act), false);

  const split1 = splitActivityAt(act, { gapDays: 2, schedStart: 10, schedFinish: 18 });
  assert.equal(split1.ok, true);
  assert.equal(split1.segments.length, 2);
  assert.deepEqual(split1.segments, [
    { start: 10, finish: 14 },
    { start: 16, finish: 20 },
  ]);
  assert.equal(hasSplitSegments(split1.activity), true);

  const summary1 = getActivitySegments(split1.activity, 10, 18);
  assert.equal(summary1.isSplit, true);
  assert.equal(summary1.workDays, 8);
  assert.equal(summary1.gaps.length, 1);
  assert.deepEqual(summary1.gaps[0], { index: 0, from: 14, to: 16, widthDays: 2 });

  const split2 = splitActivityAt(split1.activity, { gapDays: 3 });
  assert.equal(split2.ok, true);
  assert.equal(split2.segments.length, 3);
  const summary2 = getActivitySegments(split2.activity);
  assert.equal(summary2.workDays, 8);
  assert.equal(summary2.gaps.length, 2);

  const slvSplits = toSlvSplitSegments(split2.segments, 480);
  assert.equal(slvSplits.length, 3);
  assert.deepEqual(fromSlvSplitSegments(slvSplits, 480), split2.segments);

  const proj = updateProjectActivitySplit({ name: 'Split Demo', activities: [act], resources: [], calendars: {} }, 'A5', () => split2.activity);
  const encoded = encodeSlvDocument(proj, {}, { portable: true });
  assert.equal(encoded.ok, true);
  const decoded = decodeSlvDocument(encoded.bytes);
  assert.equal(decoded.ok, true);
  assert.deepEqual(decoded.project.activities[0].segments, split2.segments);

  const partialJoin = joinActivitySegments(split2.activity, 0);
  assert.equal(partialJoin.ok, true);
  assert.equal(partialJoin.segments.length, 2);

  const fullJoin = joinActivitySegments(partialJoin.activity);
  assert.equal(fullJoin.ok, true);
  assert.equal(hasSplitSegments(fullJoin.activity), false);
  assert.equal(fullJoin.activity.segments, undefined);
});

console.log(`\nALL ${passed} OPS PACK 3 UNIT TESTS PASSED`);
