#!/usr/bin/env node
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { engineApi } from '../src/engine/engineApi.js';
import * as agentWasm from '../src/engine/agentWasmBridge.ts';

import { tierOf, tierRank, callerMax, toolGate } from '../src/agent/tiers.ts';
import { findViolations, sanitize } from '../src/agent/knowledge/sanitize.ts';
import {
  parseSegments,
  trailingQuery,
  atQuery,
  splitAtMentions,
  agentMentions,
  stripAgentMentions,
} from '../src/agent/mentions.ts';
import { tokenize, guessOp } from '../src/agent/memory/similarity.ts';
import { expandShorthand } from '../src/agent/shorthand.ts';
import { detectAnalysisIntent, presetQuestion } from '../src/agent/analysisIntents.ts';
import { nextReview } from '../src/agent/plannerPolicy.ts';
import { keyOutputs } from '../src/agent/keyOutputs.ts';
import { lastAnswerKey, carryRoute } from '../src/agent/followUp.ts';
import { sheetKind } from '../src/agent/fileRole.js';
import { validateChangeSet } from '../src/agent/scheduleApi.ts';
import { claimRoute } from '../src/agent/claims.ts';
import { detectIntent } from '../src/agent/agent.js';
import { parseManifest, scopeTier } from '../src/plugins/manifest.js';
import { scanPackage } from '../src/plugins/scan.ts';
import { normalizeView } from '../src/plugins/viewTree.ts';
import { scanRuleCode } from '../src/plugins/engineRuleCore.ts';
import { diffProject } from '../src/plugins/cmdRun.ts';
import { commandId } from '../src/plugins/commands.ts';
import { modeOf } from '../src/plugins/devEditor.ts';
import { ROSTER } from '../src/agent/roster.ts';
import { INDUSTRY_PACKS } from '../src/agent/industry/index.ts';
import { OFFSHORE_SCENARIOS } from '../src/agent/samples/offshoreScenarios.ts';

const here = dirname(fileURLToPath(import.meta.url));
const pkgDir = join(here, '..', 'src', 'engine', 'wasm', 'pkg');

if (!existsSync(join(pkgDir, 'solvarium_wasm_bg.wasm'))) {
  const b = spawnSync(process.execPath, [join(here, 'build-engine-wasm.mjs')], { stdio: 'inherit' });
  if (b.status !== 0) {
    console.error('FAIL  build-engine-wasm.mjs failed');
    process.exit(1);
  }
}

const wasmMod = await import(pathToFileURL(join(pkgDir, 'solvarium_wasm.js')).href);
wasmMod.initSync({ module: readFileSync(join(pkgDir, 'solvarium_wasm_bg.wasm')) });
await engineApi.load(wasmMod);

let passed = 0;
let failed = 0;

function check(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    failed++;
    console.error(`FAIL  ${name}: ${err?.message || err}`);
  }
}

function runBoth(fn) {
  engineApi.flag = false;
  const jsRes = fn();
  engineApi.flag = true;
  const wasmRes = fn();
  return { jsRes, wasmRes };
}

check('bridge: ready when enabled, disabled when flag=false', () => {
  engineApi.flag = false;
  assert.equal(agentWasm.isAgentWasmReady(), false);
  engineApi.flag = true;
  assert.equal(agentWasm.isAgentWasmReady(), true);
});

check('caller: agent/tiers.ts parity', () => {
  for (const tool of ['read', 'propose', 'commit', 'export_xer', 'q:level', 'unknown_tool']) {
    const r1 = runBoth(() => tierOf(tool));
    assert.deepEqual(r1.wasmRes, r1.jsRes);
    const r2 = runBoth(() => tierRank(r1.jsRes));
    assert.deepEqual(r2.wasmRes, r2.jsRes);
    const r3 = runBoth(() => toolGate(tool, 'model'));
    assert.deepEqual(r3.wasmRes, r3.jsRes);
  }
  for (const by of ['planner', 'model', 'agent:ext', 'guest']) {
    const r = runBoth(() => callerMax(by));
    assert.deepEqual(r.wasmRes, r.jsRes);
  }
});

check('caller: agent/knowledge/sanitize.ts parity', () => {
  const sample = 'Contact user@example.com with Bearer abcdefghijklmnopqrstuvwx at /Users/alice/secret';
  const r1 = runBoth(() => findViolations(sample));
  assert.deepEqual(r1.wasmRes, r1.jsRes);
  const r2 = runBoth(() => sanitize(sample));
  assert.deepEqual(r2.wasmRes, r2.jsRes);
});

check('caller: agent/mentions.ts parity', () => {
  const msg = 'Delay #"Steel frame A" and #A7 by 5 days @editor check';
  assert.deepEqual(...Object.values(runBoth(() => parseSegments(msg))));
  assert.deepEqual(...Object.values(runBoth(() => trailingQuery('Check #Pil'))));
  assert.deepEqual(...Object.values(runBoth(() => atQuery('Ask @ed'))));
  assert.deepEqual(...Object.values(runBoth(() => splitAtMentions(msg, ROSTER))));
  assert.deepEqual(...Object.values(runBoth(() => agentMentions(msg, ROSTER))));
  assert.deepEqual(...Object.values(runBoth(() => stripAgentMentions(msg, ROSTER))));
});

check('caller: agent/memory/similarity.ts parity', () => {
  const text = 'Crash piling activities by 20% and add 2 cranes';
  const r1 = runBoth(() => tokenize(text));
  assert.deepEqual(r1.wasmRes, r1.jsRes);
  const r2 = runBoth(() => guessOp(text));
  assert.deepEqual(r2.wasmRes, r2.jsRes);
});

check('caller: agent/shorthand.ts parity', () => {
  const samples = [
    'HLV mob slips ten days',
    'Allow two days waiting on weather on the topside lift',
    'DSV demob delayed by 3 days',
  ];
  for (const s of samples) {
    const r = runBoth(() => expandShorthand(s));
    assert.deepEqual(r.wasmRes, r.jsRes);
  }
});

check('caller: agent/analysisIntents.ts parity', () => {
  const queries = ['What is the P80 finish?', 'Run DCMA checks', 'Insert a fragnet', 'Hello world'];
  for (const q of queries) {
    const r = runBoth(() => detectAnalysisIntent(q));
    assert.deepEqual(r.wasmRes, r.jsRes);
  }
  const pq = runBoth(() => presetQuestion({ q: 'Trace {act}' }, { activities: [{ id: 'A12', dur: 5 }] }));
  assert.deepEqual(pq.wasmRes, pq.jsRes);
});

check('caller: agent/plannerPolicy.ts parity', () => {
  const project = {
    dataDate: 10,
    activities: [
      { id: 'A1', status: 'Not Started', preds: [], req: { R1: 4 } },
      { id: 'A2', status: 'Not Started', preds: [], req: { R1: 4 } },
    ],
    resources: [{ id: 'R1', cap: 4 }],
  };
  const plan = { S: { A1: 0, A2: 2 }, F: { A1: 5, A2: 7 } };
  const r = runBoth(() => nextReview(project, plan, 0.45, false));
  assert.deepEqual(r.wasmRes, r.jsRes);
});

check('caller: agent/keyOutputs.ts parity', () => {
  const msg = {
    role: 'agent',
    proposal: { status: 'pending', rows: [{ id: 'A1', name: 'Piling', field: 'dur', before: 5, after: 8 }] },
    refs: [{ kind: 'screen', label: 'Gantt', to: ['gantt'] }],
  };
  const r = runBoth(() => keyOutputs(msg));
  assert.deepEqual(r.wasmRes, r.jsRes);
});

check('caller: agent/followUp.ts parity', () => {
  const msgs = [{ role: 'agent', record: { key: 'dcma' } }];
  const r1 = runBoth(() => lastAnswerKey(msgs));
  assert.deepEqual(r1.wasmRes, r1.jsRes);
  const r2 = runBoth(() => carryRoute('dcma', 'Show the top three of those'));
  assert.deepEqual(r2.wasmRes, r2.jsRes);
});

check('caller: agent/fileRole.js parity', () => {
  const grid = [['Activity ID', 'Activity Name', 'Original Duration'], ['A1', 'Site prep', 5]];
  const r = runBoth(() => sheetKind(grid));
  assert.deepEqual(r.wasmRes, r.jsRes);
});

check('caller: agent/scheduleApi.ts parity', () => {
  for (const cs of [{ label: 'Test', edits: [] }, { label: '', edits: [] }, null]) {
    const r = runBoth(() => validateChangeSet(cs));
    assert.deepEqual(r.wasmRes, r.jsRes);
  }
});

check('caller: agent/claims.ts parity', () => {
  for (const q of ['Show notice deadlines', 'What is the prolongation cost?', 'Plain question']) {
    const r = runBoth(() => claimRoute(q));
    assert.deepEqual(r.wasmRes, r.jsRes);
  }
});

check('caller: agent/agent.js parity', () => {
  for (const q of [
    'Add 20% to the duration of #A7',
    'Delay #Superstructure by 10 days',
    'Add 3 days lag after #A7',
  ]) {
    const r = runBoth(() => detectIntent(q));
    assert.deepEqual(r.wasmRes, r.jsRes);
  }
});

check('caller: plugins/manifest.js parity', () => {
  const valid = JSON.stringify({
    key: 'acme.demo-pack',
    name: 'Demo Pack',
    version: '1.0.0',
    apps: ['solvarium'],
    scopes: ['schedule:read'],
  });
  const r1 = runBoth(() => parseManifest(valid));
  assert.deepEqual(r1.wasmRes, r1.jsRes);
  for (const sc of ['schedule:read', 'schedule:write', 'files:export', 'connectors:erp', 'bad']) {
    const r2 = runBoth(() => scopeTier(sc));
    assert.deepEqual(r2.wasmRes, r2.jsRes);
  }
});

check('caller: plugins/scan.ts parity', () => {
  const files = {
    'index.js': 'const x = 1;\neval("bad");\n',
    'safe.js': 'export const ok = 42;\n',
  };
  const r = runBoth(() => scanPackage({}, files));
  assert.deepEqual(r.wasmRes, r.jsRes);
});

check('caller: plugins/viewTree.ts parity', () => {
  const view = [{ type: 'text', text: 'Hello' }, { type: 'badge', text: 'OK', tone: 'ok' }];
  const r = runBoth(() => normalizeView(view));
  assert.deepEqual(r.wasmRes, r.jsRes);
});

check('caller: plugins/engineRuleCore.ts parity', () => {
  for (const code of ['return input.activities.map(a => a.id);', 'return Math.random();', '']) {
    const r = runBoth(() => scanRuleCode(code));
    assert.deepEqual(r.wasmRes, r.jsRes);
  }
});

check('caller: plugins/cmdRun.ts parity', () => {
  const before = { activities: [{ id: 'A1', name: 'One', dur: 5, preds: [] }] };
  const after = { activities: [{ id: 'A1', name: 'One', dur: 8, preds: [] }, { id: 'A2', name: 'Two', dur: 3, preds: [] }] };
  const r = runBoth(() => diffProject(before, after));
  assert.deepEqual(r.wasmRes, r.jsRes);
});

check('caller: plugins/commands.ts & devEditor.ts parity', () => {
  const r1 = runBoth(() => commandId('acme.demo', 'run'));
  assert.deepEqual(r1.wasmRes, r1.jsRes);
  for (const f of ['main.js', 'panel.html', 'style.css', 'rule.spd', 'data.json', 'readme.txt']) {
    const r2 = runBoth(() => modeOf(f));
    assert.deepEqual(r2.wasmRes, r2.jsRes);
  }
});

check('wasm exports: all 77 Wave 1-5 module exports + zero-panic guard', () => {
  engineApi.flag = true;
  const exportNames = Object.keys(wasmMod).filter(
    (k) =>
      typeof wasmMod[k] === 'function' &&
      (k.startsWith('agent_') || k.startsWith('plugin_') || k === 'engine_view_url' || k === 'engine_arcl'),
  );
  assert.ok(exportNames.length >= 115, `expected >= 115 agent/plugin WASM exports, got ${exportNames.length}`);
  const bad = wasmMod.agent_wasm_dispatch('{not json');
  assert.equal(JSON.parse(bad).ok, false);
});

check('json extraction: industry packs, roster, and offshore scenarios hydrated identically', () => {
  assert.equal(INDUSTRY_PACKS.length, 12);
  for (const p of INDUSTRY_PACKS) {
    assert.ok(p.id && p.label);
    if (p.concepts) {
      for (const re of Object.values(p.concepts)) assert.ok(re instanceof RegExp, `${p.id} concept not RegExp`);
    }
  }
  assert.ok(ROSTER.length >= 10);
  assert.ok(ROSTER.some((r) => r.cue instanceof RegExp));
  assert.ok(OFFSHORE_SCENARIOS.length > 0);
});

// Benchmark: WASM vs JS across realistic Wave 1-5 schedule-agent compute workloads (120-activity schedule)
import { buildProjectSummary } from '../src/agent/projectSummary.ts';

const benchActs = Array.from({ length: 120 }, (_, i) => ({
  id: `A${i + 1}`,
  name: `Install package ${i + 1} steelwork`,
  dur: 3 + (i % 7),
  wbs: `W${(i % 6) + 1}`,
  status: i < 20 ? 'Complete' : 'Not Started',
  preds: i > 0 ? [{ id: `A${i}`, type: 'FS', lag: i % 3 }] : [],
  req: { R1: 1 + (i % 3), R2: i % 2 },
}));
const benchProj = {
  dataDate: 25,
  activities: benchActs,
  resources: [{ id: 'R1', cap: 4, name: 'Steel crew' }, { id: 'R2', cap: 2, name: 'Crane' }],
};
const benchPlan = {
  S: Object.fromEntries(benchActs.map((a, i) => [a.id, i * 2])),
  F: Object.fromEntries(benchActs.map((a, i) => [a.id, i * 2 + a.dur])),
  ES: Object.fromEntries(benchActs.map((a, i) => [a.id, i * 2])),
  EF: Object.fromEntries(benchActs.map((a, i) => [a.id, i * 2 + a.dur])),
  LS: Object.fromEntries(benchActs.map((a, i) => [a.id, i * 2 + (i % 4)])),
  LF: Object.fromEntries(benchActs.map((a, i) => [a.id, i * 2 + a.dur + (i % 4)])),
  TF: Object.fromEntries(benchActs.map((a, i) => [a.id, i % 4])),
  critical: benchActs.filter((_, i) => i % 4 === 0).map((a) => a.id),
  makespan: 260,
};

const benchItems = [
  { op: 'planner_policy', payload: { cases: [{ project: benchProj, plan: benchPlan, probability: 0.62, costMissing: false }] } },
  { op: 'agent_summary', payload: { project: benchProj, cpm: benchPlan } },
  { op: 'agent_core', payload: { mentionMsg: 'Delay #A7 and #"Steel frame A"', intentMsgs: ['Add 20% to the duration of #A7', 'Delay #Superstructure by 10 days', 'Add 3 days lag after #A7'] } },
  { op: 'agent_claims', payload: { routeMsgs: ['Show notice deadlines', 'What is the prolongation cost?'], horizonMsgs: ['next 14 days'], contractText: 'Liquidated damages $5,000 per day capped at $500,000.' } },
];

const ITERS = 120;

// Warmup
engineApi.flag = false;
for (let i = 0; i < 10; i++) {
  nextReview(benchProj, benchPlan, 0.62, false);
  buildProjectSummary(benchProj, benchPlan);
}
engineApi.flag = true;
agentWasm.wasmAgentBenchBatch(benchItems, 10);

engineApi.flag = false;
const tJs0 = performance.now();
let jsAcc = 0;
for (let i = 0; i < ITERS; i++) {
  jsAcc += nextReview(benchProj, benchPlan, 0.62, false).action.length;
  jsAcc += Object.keys(buildProjectSummary(benchProj, benchPlan)).length;
  jsAcc += detectIntent('Add 20% to the duration of #A7').kind.length;
  jsAcc += detectIntent('Delay #Superstructure by 10 days').kind.length;
  jsAcc += detectIntent('Add 3 days lag after #A7').kind.length;
  jsAcc += (claimRoute('Show notice deadlines') || '').length;
  jsAcc += (claimRoute('What is the prolongation cost?') || '').length;
}
const jsMs = performance.now() - tJs0;

engineApi.flag = true;
const tWasm0 = performance.now();
const wasmChecksum = agentWasm.wasmAgentBenchBatch(benchItems, ITERS);
const wasmMs = performance.now() - tWasm0;

check('benchmark: WASM >= JS speed', () => {
  assert.ok(wasmChecksum !== null && wasmChecksum > 0, 'WASM benchmark returned invalid checksum');
  assert.ok(jsAcc > 0);
  const speedup = jsMs / Math.max(0.01, wasmMs);
  console.log(`BENCH  ${ITERS}x4 ops (120-act schedule policy + summary + NLP): JS=${jsMs.toFixed(2)}ms | WASM=${wasmMs.toFixed(2)}ms | speedup=${speedup.toFixed(2)}x`);
  assert.ok(wasmMs <= jsMs, `Expected WASM (${wasmMs.toFixed(2)}ms) <= JS (${jsMs.toFixed(2)}ms)`);
});

console.log(`RESULT  passed=${passed} failed=${failed}`);
if (failed > 0) process.exit(1);
