#!/usr/bin/env node
/**
 * Parity Swarm #44: Cross-language exact parity & speed benchmark
 * comparing Rust (`solvarium-core` / `solvarium-mcp` via `agent_engine_parity_cli`)
 * against the read-only JS/TS reference implementations in `app/src/{engine,plugins,agent}`.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

// Read-only JS/TS reference imports
import { validateProject, issueText, issueLines, newIssues } from '../src/engine/validate.ts';
import { findCycle, cycleMessage } from '../src/engine/engine.js';
import { hasResourceDemand } from '../src/engine/resourceDemand.ts';
import {
  isKey,
  isSemver,
  semverCmp,
  isConnectorScope,
  scopeTier,
  pathError,
  parseManifest,
  validateManifest,
} from '../src/plugins/manifest.js';
import {
  normalizePolicy,
  killedBy,
  refusal,
  trustOf,
  effectiveManifest,
  allows,
  licencePermitsFork,
} from '../src/plugins/policy.ts';
import { scanPackage } from '../src/plugins/scan.ts';
import { normalizeView, normalizeResult, viewText } from '../src/plugins/viewTree.ts';
import {
  isExternalSolverPlugin,
  compareSchedulesParity,
  solverContractInfo,
  validateSolverRequest,
  noExternalPluginMessage,
} from '../src/plugins/solverPluginContract.ts';
import { tierOf, tierRank, callerMax, toolGate, TIER_LABEL } from '../src/agent/tiers.ts';
import { findViolations, sanitize } from '../src/agent/knowledge/sanitize.ts';
import {
  pillText,
  atText,
  parseSegments,
  trailingQuery,
  applyPick,
  atQuery,
  applyAtPick,
  splitAtMentions,
  agentMentions,
  stripAgentMentions,
} from '../src/agent/mentions.ts';
import {
  tokenize,
  guessOp,
  projectClass,
  classKey,
  classSim,
  gainOf,
} from '../src/agent/memory/similarity.ts';
import {
  keepScore,
  derive,
  view,
  createIndex,
  withScore,
  memoryLine,
  memoryRefs,
  applyRerank,
} from '../src/agent/memory/recall.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..', '..');
const ENGINE_RS = path.join(REPO, 'engine-rs');
const CLI_BIN = path.join(
  ENGINE_RS,
  'target',
  'release',
  'examples',
  process.platform === 'win32' ? 'agent_engine_parity_cli.exe' : 'agent_engine_parity_cli',
);

// Build release CLI binary if needed
execFileSync(
  'cargo',
  ['build', '--release', '-p', 'solvarium-core', '--example', 'agent_engine_parity_cli'],
  { cwd: ENGINE_RS, stdio: 'inherit' },
);
assert.ok(fs.existsSync(CLI_BIN), `Missing CLI binary at ${CLI_BIN}`);

function runRustBatch(batch) {
  const input = JSON.stringify({ batch });
  const t0 = performance.now();
  const proc = spawnSync(CLI_BIN, [], {
    input,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  const elapsed = performance.now() - t0;
  assert.equal(proc.status, 0, `Rust CLI failed: ${proc.stderr}`);
  return { out: JSON.parse(proc.stdout), elapsed };
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------
const validProject = {
  horizon: 120,
  defaultCal: '5d',
  calendars: { '5d': { workList: [0, 1, 2, 3, 4], horizon: 120 } },
  resources: [{ id: 'R1', cap: 4 }],
  activities: [
    { id: 'A1', dur: 5, preds: [], req: { R1: 2 } },
    { id: 'A2', dur: 3, preds: [{ id: 'A1', type: 'FS', lag: 1 }], req: { R1: 4 } },
  ],
};

const brokenProject = {
  horizon: 0,
  defaultCal: 'missing',
  calendars: { empty: { workList: [], horizon: 5 } },
  resources: [
    { id: 'R1', cap: 2 },
    { id: 'R1', cap: -1 },
  ],
  activities: [
    {
      id: 'A1',
      dur: -2,
      cal: 'empty',
      preds: [{ id: 'GHOST', type: 'XX', lag: 'bad' }],
      req: { R1: 5, R9: 1 },
    },
    {
      id: 'A2',
      dur: 2,
      cal: 'empty',
      preds: [
        { id: 'A1', type: 'FS' },
        { id: 'A1', type: 'FS' },
      ],
    },
  ],
};

const cycleActs = [
  { id: 'A', preds: [{ id: 'C' }] },
  { id: 'B', preds: [{ id: 'A' }] },
  { id: 'C', preds: [{ id: 'B' }] },
];

const goodManifestText = JSON.stringify({
  key: 'acme.lookahead',
  name: 'Lookahead Helper',
  version: '1.2.0',
  apps: ['solvarium'],
  scopes: ['project:read', 'schedule:propose'],
  commands: [{ id: 'run', kind: 'js', file: 'run.js' }],
  contributes: {
    homePanel: [{ id: 'dash', title: 'Dash', command: 'run' }],
    slashCommand: [{ name: 'acme', description: 'Run acme', command: 'run' }],
    homeMenuItem: [{ tab: 'quick', label: 'Acme', opens: 'homePanel:dash' }],
  },
});

const badManifestObj = {
  key: 'BadKey',
  name: '',
  version: '01.2.3',
  apps: ['other'],
  scopes: ['unknown:scope', 'calendars:write'],
  windows: [{ id: '1bad', entry: '../escape.html' }],
};

const policyObj = {
  allow: 'verified',
  scopeCeiling: 'T2',
  blockT3: true,
  engineRules: false,
  approval: true,
  pins: { 'acme.mod': '1.0.0', BAD: 'nope' },
  disabled: ['z.mod', 'a.mod', 'a.mod'],
};

const scanFiles = {
  'evil.js':
    "const a = import('./x');\neval('1');\nnew Function('x');\nwindow.parent.x;\nReflect.construct(A,[]);\nsetTimeout('x', 1);\nobj['a' + 'b'];\n",
  'bad.svg': '<svg><script>alert(1)</script></svg>',
  'clean.md': 'Just documentation',
};

const viewSample = [
  'Hello',
  { type: 'badge', text: 'Ready', tone: 'ok' },
  { type: 'list', ordered: true, items: ['One', { type: 'badge', text: 'Two', tone: 'warn' }] },
  { type: 'table', columns: ['ID', 'Dur'], rows: [['A1', 5]] },
  { type: 'button', label: 'Apply', propose: { label: 'Shift', edits: [{ id: 'A1' }] } },
];

const solverPlugins = [
  { id: 'browser-js-ssgs', name: 'Built-in JS', transport: 'browser', enabled: true },
  { id: 'ortools', name: 'OR-Tools', transport: 'http', enabled: true },
];

const sanitizeText =
  'Email bob@corp.io token sk-1234567890abcdef1234 Bearer abcdefghijklmnop1234 secret=mysecret123 /Users/alice C:\\Users\\bob\\f.txt \\\\srv\\share\\f deadbeefdeadbeefdeadbeefdeadbeef';

const rosterList = [
  { id: 'skedy', name: 'Skedy', domain: 'lead' },
  { id: 'risk', name: 'Risk', domain: 'risk' },
];
const rosterIds = rosterList.map((r) => r.id);

const offshoreProj = {
  name: 'Offshore Jacket & Topside Installation',
  resources: [{ name: 'HLV Vessel' }],
  calendars: { '7d': { week: [1, 1, 1, 1, 1, 1, 1] } },
  defaultCal: '7d',
  activities: [{ name: 'Mobilise vessel' }, { name: 'Topside lift' }],
};

const memCls = { type: 'offshore', size: 's', cal: '7d', eng: 'airl' };
const memNow = 1700000000000;
const memRecords = [
  {
    id: 'm1',
    c: memCls,
    q: 'Add crane crew to topside lift',
    sc: ['topside'],
    ed: { op: 'set_resource', v: 2, s: 'topside', m: 'Add 2 crane' },
    kb: { finish: 200 },
    ka: { finish: 180 },
    u: 'd',
    out: 'accepted',
    src: 'user',
    t: memNow,
    why: 'Bottleneck',
  },
  {
    id: 'm2',
    c: { type: 'construction', size: 's', cal: '6d', eng: 'airl' },
    q: 'Crash piling foundation',
    sc: ['piling'],
    ed: { op: 'multiply_duration', v: 0.8, s: 'piling', m: 'Crash 20%' },
    kb: { finish: 150 },
    ka: { finish: 140 },
    u: 'd',
    out: 'accepted',
    src: 'seed',
    t: null,
  },
];

// Build parity batch
const cases = [
  {
    name: '01a validate_project valid',
    req: { op: 'validate_project', payload: { project: validProject, cpm: { ok: true, makespan: 10 } } },
    js: () => {
      const result = validateProject(validProject, { cpm: { ok: true, makespan: 10 } });
      return { result, lines: issueLines(result), errorText: issueText(result.errors, 3, result.nErrors) };
    },
  },
  {
    name: '01b validate_project broken',
    req: { op: 'validate_project', payload: { project: brokenProject } },
    js: () => {
      const result = validateProject(brokenProject);
      return { result, lines: issueLines(result), errorText: issueText(result.errors, 3, result.nErrors) };
    },
  },
  {
    name: '01c find_cycle + cycleMessage',
    req: { op: 'find_cycle', payload: { activities: cycleActs } },
    js: () => {
      const cycle = findCycle(cycleActs);
      return { cycle, message: cycle ? cycleMessage(cycle) : null };
    },
  },
  {
    name: '01d newIssues diff',
    req: {
      op: 'validate_diff',
      payload: { before: validateProject(validProject), after: validateProject(brokenProject), warnings: false },
    },
    js: () => newIssues(validateProject(validProject), validateProject(brokenProject), 'errors'),
  },
  {
    name: '02a hasResourceDemand true',
    req: { op: 'has_resource_demand', payload: { project: validProject } },
    js: () => hasResourceDemand(validProject),
  },
  {
    name: '02b hasResourceDemand false (LOE/Complete)',
    req: {
      op: 'has_resource_demand',
      payload: {
        project: {
          resources: [{ id: 'R1' }],
          activities: [
            { id: 'A1', kind: 'LOE', dur: 5, req: { R1: 2 } },
            { id: 'A2', status: 'Complete', dur: 5, req: { R1: 2 } },
          ],
        },
      },
    },
    js: () =>
      hasResourceDemand({
        resources: [{ id: 'R1' }],
        activities: [
          { id: 'A1', kind: 'LOE', dur: 5, req: { R1: 2 } },
          { id: 'A2', status: 'Complete', dur: 5, req: { R1: 2 } },
        ],
      }),
  },
  {
    name: '03a parseManifest valid',
    req: { op: 'manifest_parse', payload: { text: goodManifestText } },
    js: () => parseManifest(goodManifestText),
  },
  {
    name: '03b validateManifest errors',
    req: { op: 'manifest_validate', payload: { manifest: badManifestObj, app: 'solvarium' } },
    js: () => validateManifest(badManifestObj, { app: 'solvarium' }),
  },
  {
    name: '03c manifest helpers',
    req: {
      op: 'manifest_helpers',
      payload: { key: 'acme.lookahead', v1: '1.2.0-rc.1', v2: '1.2.0', scope: 'connectors:sap', path: '../bad.js' },
    },
    js: () => ({
      isKey: isKey('acme.lookahead'),
      isSemver: isSemver('1.2.0-rc.1'),
      semverCmp: semverCmp('1.2.0-rc.1', '1.2.0'),
      isConnectorScope: isConnectorScope('connectors:sap'),
      scopeTier: scopeTier('connectors:sap'),
      pathError: pathError('../bad.js'),
    }),
  },
  {
    name: '04 plugin policy full eval',
    req: {
      op: 'policy_eval',
      payload: {
        policy: policyObj,
        manifest: { key: 'acme.mod', name: 'Acme', version: '1.0.0', scopes: ['files:export'], engine: [1], agentTools: [2] },
        company: true,
        verified: true,
        killList: [],
        what: 'install',
        role: 'member',
        record: { origin: { company: true, verified: false } },
        licence: 'GPL-3.0-or-later',
      },
    },
    js: () => {
      const m = { key: 'acme.mod', name: 'Acme', version: '1.0.0', scopes: ['files:export'], engine: [1], agentTools: [2] };
      return {
        normalized: normalizePolicy(policyObj),
        refusal: refusal(m, policyObj, { company: true, verified: true, killList: [] }),
        effective: effectiveManifest(m, policyObj),
        allows: allows(policyObj, 'install', { role: 'member' }),
        trust: trustOf({ origin: { company: true, verified: false } }),
        licencePermitsFork: licencePermitsFork('GPL-3.0-or-later'),
        killedBy: killedBy([], 'acme.mod', '1.0.0'),
      };
    },
  },
  {
    name: '05 scanPackage security rules',
    req: { op: 'scan_package', payload: { manifest: {}, files: scanFiles } },
    js: () => scanPackage({}, scanFiles),
  },
  {
    name: '06 viewTree normalizeView + normalizeResult + viewText',
    req: {
      op: 'view_tree',
      payload: { view: viewSample, result: { proposal: { label: 'Shift', edits: [{ id: 'A1' }] } } },
    },
    js: () => {
      const nv = normalizeView(viewSample);
      return {
        normalizedView: nv,
        viewText: nv.ok ? viewText(nv.view) : '',
        normalizedResult: normalizeResult({ proposal: { label: 'Shift', edits: [{ id: 'A1' }] } }),
      };
    },
  },
  {
    name: '07 solverPluginContract parity + validation',
    req: {
      op: 'solver_contract',
      payload: {
        plugins: solverPlugins,
        candidate: [{ id: 'A1', start: 0, finish: 5 }],
        reference: [{ id: 'A1', start: 0, finish: 6 }],
        eps: 1e-6,
        request: {
          protocol: 'solvarium.solver.v1',
          seed: 42,
          project: { activities: [{ id: 'A1', duration: 5 }], resources: [{ id: 'R1', capacity: 2 }] },
        },
      },
    },
    js: () => ({
      externalFlags: solverPlugins.map(isExternalSolverPlugin),
      info: solverContractInfo(solverPlugins),
      parity: compareSchedulesParity([{ id: 'A1', start: 0, finish: 5 }], [{ id: 'A1', start: 0, finish: 6 }], 1e-6),
      requestValidation: validateSolverRequest({
        protocol: 'solvarium.solver.v1',
        seed: 42,
        project: { activities: [{ id: 'A1', duration: 5 }], resources: [{ id: 'R1', capacity: 2 }] },
      }),
      noExternalMsg: noExternalPluginMessage(),
    }),
  },
  {
    name: '08 agent tiers toolGate',
    req: { op: 'agent_tiers', payload: { tool: 'q:optimize', by: 'agent:skedy' } },
    js: () => {
      const t = tierOf('q:optimize');
      return {
        tier: t,
        rank: tierRank(t),
        callerMax: callerMax('agent:skedy'),
        gate: toolGate('q:optimize', 'agent:skedy'),
        label: TIER_LABEL[t],
        parsed: t,
      };
    },
  },
  {
    name: '09 agent sanitize deny-list',
    req: { op: 'agent_sanitize', payload: { text: sanitizeText } },
    js: () => ({ violations: findViolations(sanitizeText), sanitized: sanitize(sanitizeText) }),
  },
  {
    name: '10 agent mentions # and @',
    req: {
      op: 'agent_mentions',
      payload: {
        text: '@skedy check #A1 and #"Bulk excavation" with @risk ',
        pillLabel: 'Bulk excavation',
        pickInput: 'delay #A1',
        pickInsert: '#A10',
        atInput: 'ask @sk',
        atId: 'skedy',
        roster: rosterIds,
      },
    },
    js: () => ({
      pillText: pillText('Bulk excavation'),
      atText: atText('skedy'),
      segments: parseSegments('@skedy check #A1 and #"Bulk excavation" with @risk '),
      trailingQuery: trailingQuery('delay #A1'),
      applyPick: applyPick('delay #A1', '#A10'),
      atQuery: atQuery('ask @sk'),
      applyAtPick: applyAtPick('ask @sk', 'skedy'),
      splitAt: splitAtMentions('@skedy check #A1 and #"Bulk excavation" with @risk ', rosterList),
      agentMentions: agentMentions('@skedy check #A1 and #"Bulk excavation" with @risk ', rosterList),
      stripped: stripAgentMentions('@skedy check #A1 and #"Bulk excavation" with @risk ', rosterList),
    }),
  },
  {
    name: '11 memory similarity',
    req: {
      op: 'memory_similarity',
      payload: {
        text: 'Crash the piling foundations by 2 days',
        project: offshoreProj,
        otherClass: { type: 'construction', size: 'm', cal: '6d', eng: 'airl' },
        before: { finish: 100, cost: 500 },
        after: { finish: 90, cost: 520 },
      },
    },
    js: () => {
      const cls = projectClass(offshoreProj);
      return {
        tokens: tokenize('Crash the piling foundations by 2 days'),
        op: guessOp('Crash the piling foundations by 2 days'),
        projectClass: cls,
        classKey: classKey(cls),
        classSim: classSim(cls, { type: 'construction', size: 'm', cal: '6d', eng: 'airl' }),
        gain: gainOf({ finish: 100, cost: 500 }, { finish: 90, cost: 520 }),
      };
    },
  },
  {
    name: '12 memory recall index + rerank',
    req: {
      op: 'memory_recall',
      payload: {
        records: memRecords,
        cls: memCls,
        tokens: ['topside', 'op:set_resource'],
        k: 5,
        now: memNow,
        op: 'set_resource',
        rerankScores: { m1: 0.8 },
      },
    },
    js: () => {
      const recs = memRecords.map((r) => derive(structuredClone(r)));
      const keepScores = recs.map((r) => keepScore(r, memNow));
      const idx = createIndex();
      idx.rebuild(recs);
      const rawRecall = idx.recall(memCls, ['topside', 'op:set_resource'], 5, { now: memNow });
      const recall = rawRecall.map(withScore);
      const best = idx.best(memCls, 5, { now: memNow, op: 'set_resource' }).map(withScore);
      const views = rawRecall.map((h) => view(h.r));
      const lines = views.map(memoryLine);
      const refs = memoryRefs(views);
      const reranked = applyRerank(recall, { m1: 0.8 }, 5, 0.5);
      return { keepScores, recall, best, lines, refs, reranked };
    },
  },
];

// Run parity check
const batchReqs = cases.map((c) => c.req);
const { out: rustOutputs } = runRustBatch(batchReqs);

let passed = 0;
for (let i = 0; i < cases.length; i++) {
  const c = cases[i];
  const jsVal = JSON.parse(JSON.stringify(c.js()));
  const rsVal = rustOutputs[i];
  assert.deepStrictEqual(rsVal, jsVal, `Parity mismatch on case "${c.name}"`);
  passed++;
}

// ---------------------------------------------------------------------------
// Speed Benchmark: 300x repeated workload batch (5,400 ops, JS vs Rust compute)
// ---------------------------------------------------------------------------
const REPEAT = 300;

// Warmup JS
for (const c of cases) c.js();

const tJs0 = performance.now();
for (let r = 0; r < REPEAT; r++) {
  for (const c of cases) c.js();
}
const jsMs = performance.now() - tJs0;

const benchProc = spawnSync(CLI_BIN, [], {
  input: JSON.stringify({ batch: batchReqs, repeat: REPEAT }),
  encoding: 'utf8',
  maxBuffer: 32 * 1024 * 1024,
});
assert.equal(benchProc.status, 0, `Rust bench CLI failed: ${benchProc.stderr}`);
const benchRes = JSON.parse(benchProc.stdout);
const rustMs = benchRes.computeMs;
const speedup = jsMs / rustMs;

console.log(`PARITY PASS: ${passed}/${cases.length} cases (12 ported modules) — 100% exact match`);
console.log(
  `BENCHMARK (${benchRes.ops} ops): JS=${jsMs.toFixed(2)} ms | Rust=${rustMs.toFixed(2)} ms | Speedup=${speedup.toFixed(2)}x`,
);
assert.ok(rustMs <= jsMs, `Expected Rust (${rustMs.toFixed(2)} ms) <= JS (${jsMs.toFixed(2)} ms)`);
