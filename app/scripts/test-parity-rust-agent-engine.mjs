#!/usr/bin/env node
/**
 * Parity Swarm #44: Cross-language exact parity & speed benchmark
 * comparing Rust (`solvarium-core` / `solvarium-mcp` via `agent_engine_parity_cli`)
 * against the read-only JS/TS reference implementations in `app/src/{engine,plugins,agent}`.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

// Allow loading read-only JS/TS reference modules that transitively import
// optional UI/zip packages (e.g. react, fflate) even in worktrees without app/node_modules.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (e) {
      if (!specifier.startsWith('.') && !specifier.startsWith('/') && !specifier.startsWith('node:')) {
        return { url: 'stub:' + specifier, shortCircuit: true };
      }
      throw e;
    }
  },
  load(url, context, nextLoad) {
    if (url.startsWith('stub:')) {
      return {
        format: 'module',
        source:
          'export default {}; export const useState=()=>{}; export const useEffect=()=>{}; export const useMemo=()=>{}; export const useCallback=()=>{}; export const useRef=()=>{}; export const useSyncExternalStore=()=>{}; export const createContext=()=>({}); export const useContext=()=>({}); export const zipSync=()=>{}; export const unzipSync=()=>{}; export const zlibSync=x=>x; export const unzlibSync=x=>x; export const strToU8=x=>x; export const strFromU8=x=>x; export const deflateSync=x=>x; export const inflateSync=x=>x;',
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});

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
// Wave 2 read-only JS/TS reference imports (16 modules)
import {
  inputOf,
  checkOutput,
  orderOf,
  checkRows,
  fieldValues,
  durationProposal,
  riskSummary,
  riskConfig,
  costRollup,
  rankStrategies,
  exportFileOf,
} from '../src/plugins/rulePoints.ts';
import { scanRuleCode, seededRng } from '../src/plugins/engineRuleCore.ts';
import { scopesOf, validateCore } from '../src/plugins/shared/core.ts';
import { canon as canonHotkey } from '../src/workspace/logic/keys.js';
const { diffProject } = await import('../src/plugins/cmdRun.ts');
const {
  commandId,
  commandDescriptors,
  placedAt,
  placementLabel,
} = await import('../src/plugins/commands.ts');
const { hashName, resolveTab } = await import('../src/state/viewUrl.ts');
import {
  chipNodeIds,
  buildBrain,
  localGraph,
  refsFor,
  scopeLessons,
} from '../src/agent/brain.ts';
import {
  scenarioNameFrom,
  acceptInto,
  estimatedImpactLine,
  greetingText,
  editsProposedLine,
  editsAcceptedLine,
  diagnoseDrivingWording,
  compressIntro,
  compressReduceLine,
  codeIdentified,
  bulkFindName,
  bulkIncreasePct,
  reducePctLine,
  addMultiPrereqWording,
  addMultiZoneWording,
} from '../src/agent/wording.ts';
import { expandShorthand, phraseScope } from '../src/agent/shorthand.ts';
import {
  ANALYSIS_PRESETS,
  detectAnalysisIntent,
  presetQuestion,
} from '../src/agent/analysisIntents.ts';
import {
  buildProjectSummary,
  inferSoftCodes,
  detectParadePatterns,
  detectInterfaces,
} from '../src/agent/projectSummary.ts';
import {
  crewDur,
  crewable,
  addGangs,
  withCrews,
  crewUsage,
  peakCrews,
  crewHist,
} from '../src/agent/workflow/exploreDeep.ts';
import { DOCS_MAX_CHARS, refsNote, docsBlock } from '../src/agent/docsBlock.ts';
import { nextReview } from '../src/agent/plannerPolicy.ts';
import { keyOutputs } from '../src/agent/keyOutputs.ts';
import { csvCell } from '../src/util/csv.ts';
import { lastAnswerKey, carryRoute, answerKey } from '../src/agent/followUp.ts';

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
  // -------------------------------------------------------------------------
  // Wave 2 (Parity Swarm #46 — 16 newly ported modules)
  // -------------------------------------------------------------------------
  {
    name: '13 plugin rulePoints',
    req: {
      op: 'rule_points',
      payload: {
        project: {
          name: 'Offshore',
          dataDate: 5,
          defaultCal: '5d',
          activities: [
            { id: 'A1', name: 'Mob', wbs: 'W1', dur: 4, preds: [], req: { R1: 1 } },
            { id: 'A2', name: 'Lift', wbs: 'W2', dur: 6, preds: [{ id: 'A1', type: 'FS', lag: 1 }], req: { R1: 2 } },
          ],
          resources: [{ id: 'R1', name: 'HLV', cap: 2, rate: 1000 }],
        },
        ctx: { cpm: { ok: true, ES: { A1: 0, A2: 5 }, EF: { A1: 4, A2: 11 }, LS: { A1: 0, A2: 5 }, LF: { A1: 4, A2: 11 }, TF: { A1: 0, A2: 0 }, makespanWd: 11 } },
        prioOut: { keys: { A1: 2, A2: 1 } },
        badPrioOut: { order: ['A1'] },
        checkOut: { checks: [{ id: 'c1', name: 'Open ends', status: 'warn', metric: 2, threshold: 0, message: '2 open', ids: ['A1'] }] },
        fieldOut: { name: 'Score', type: 'number', values: { A1: 10, A2: 20 } },
        durOut: { durations: { A1: 5, A2: 6 } },
        simResult: { ok: true, seed: 7, finish: [[10, 12, 15, 20, 25]], wdIdx: Array.from({ length: 26 }, (_, i) => i), fingerprint: 'fp1' },
        riskOut: { inputs: { A1: { o: 3, ml: 4, p: 6 } } },
        costOut: { costs: { A1: 100, A2: 300 } },
        strategies: [{ id: 's1', label: 'Base' }, { id: 's2', label: 'Fast' }],
        objOut: { scores: { s1: 10, s2: 5 } },
        expOut: { name: 'plan.csv', text: 'id,dur\nA1,4', mime: 'text/csv' },
      },
    },
    js: () => {
      const p = {
        name: 'Offshore',
        dataDate: 5,
        defaultCal: '5d',
        activities: [
          { id: 'A1', name: 'Mob', wbs: 'W1', dur: 4, preds: [], req: { R1: 1 } },
          { id: 'A2', name: 'Lift', wbs: 'W2', dur: 6, preds: [{ id: 'A1', type: 'FS', lag: 1 }], req: { R1: 2 } },
        ],
        resources: [{ id: 'R1', name: 'HLV', cap: 2, rate: 1000 }],
      };
      const ctx = { cpm: { ok: true, ES: { A1: 0, A2: 5 }, EF: { A1: 4, A2: 11 }, LS: { A1: 0, A2: 5 }, LF: { A1: 4, A2: 11 }, TF: { A1: 0, A2: 0 }, makespanWd: 11 } };
      const inp = inputOf('priority.rule', p, ctx);
      return {
        input: inp,
        okPrio: checkOutput('priority.rule', { keys: { A1: 2, A2: 1 } }, inp),
        badPrio: checkOutput('priority.rule', { order: ['A1'] }, inp),
        order: orderOf(inp, { keys: { A1: 2, A2: 1 } }),
        checkRows: checkRows({ checks: [{ id: 'c1', name: 'Open ends', status: 'warn', metric: 2, threshold: 0, message: '2 open', ids: ['A1'] }] }),
        fieldValues: fieldValues({ name: 'Score', type: 'number', values: { A1: 10, A2: 20 } }),
        durationProposal: durationProposal(p, { durations: { A1: 5, A2: 6 } }),
        riskSummary: riskSummary({ ok: true, seed: 7, finish: [[10, 12, 15, 20, 25]], wdIdx: Array.from({ length: 26 }, (_, i) => i), fingerprint: 'fp1' }),
        riskConfig: riskConfig({ inputs: { A1: { o: 3, ml: 4, p: 6 } } }),
        costRollup: costRollup(p, { costs: { A1: 100, A2: 300 } }),
        ranked: rankStrategies([{ id: 's1', label: 'Base' }, { id: 's2', label: 'Fast' }], { scores: { s1: 10, s2: 5 } }),
        exportFile: exportFileOf({ name: 'plan.csv', text: 'id,dur\nA1,4', mime: 'text/csv' }),
        exportCheck: checkOutput('export.format', { name: 'plan.csv', text: 'id,dur\nA1,4', mime: 'text/csv' }, inp),
      };
    },
  },
  {
    name: '14 plugin engineRuleCore scan + rng',
    req: {
      op: 'engine_rule_scan',
      payload: {
        codes: [
          'return { order: input.activities.map(a => a.id) };',
          'return { x: Math.random() };',
          'return Date.now();',
          'fetch("https://example.com");',
          'const f = obj["constructor"];',
          '   ',
        ],
        seed: 42,
      },
    },
    js: () => {
      const codes = [
        'return { order: input.activities.map(a => a.id) };',
        'return { x: Math.random() };',
        'return Date.now();',
        'fetch("https://example.com");',
        'const f = obj["constructor"];',
        '   ',
      ];
      const rngFn = seededRng(42);
      return {
        scans: codes.map((c) => scanRuleCode(c)),
        rng: [rngFn(), rngFn(), rngFn(), rngFn(), rngFn()],
      };
    },
  },
  {
    name: '15 plugin cmdRun diffProject',
    req: {
      op: 'cmd_diff',
      payload: {
        before: {
          activities: [
            { id: 'A1', name: 'Excavate', dur: 5, wbs: 'W1', preds: [], req: { R1: 1 } },
            { id: 'A2', name: 'Old', dur: 2, preds: [{ id: 'A1', type: 'FS', lag: 0 }] },
          ],
        },
        after: {
          activities: [
            { id: 'A1', name: 'Excavate', dur: 7, wbs: 'W1', preds: [], req: { R1: 2 } },
            { id: 'A3', name: 'Pour', dur: 4, preds: [{ id: 'A1', type: 'SS', lag: 2 }] },
          ],
        },
      },
    },
    js: () =>
      diffProject(
        {
          activities: [
            { id: 'A1', name: 'Excavate', dur: 5, wbs: 'W1', preds: [], req: { R1: 1 } },
            { id: 'A2', name: 'Old', dur: 2, preds: [{ id: 'A1', type: 'FS', lag: 0 }] },
          ],
        },
        {
          activities: [
            { id: 'A1', name: 'Excavate', dur: 7, wbs: 'W1', preds: [], req: { R1: 2 } },
            { id: 'A3', name: 'Pour', dur: 4, preds: [{ id: 'A1', type: 'SS', lag: 2 }] },
          ],
        },
      ),
  },
  {
    name: '16 plugin shared/core validation',
    req: {
      op: 'shared_core',
      payload: {
        adapter: { app: 'solvarium', scopes: ['schedule:read'], methods: { 'schedule.get': 'schedule:read' } },
        manifest: { key: 'acme.lookahead', name: 'Lookahead', version: '1.2.0', apps: ['solvarium'], scopes: ['schedule:read'] },
        badManifest: { key: 'BAD', name: '', version: '1.2', apps: ['other'], scopes: ['unknown'] },
        infoMsg: { v: 1, id: 1, method: 'runtime.info' },
        missingMsg: { v: 1, id: 2, method: 'missing.fn' },
      },
    },
    js: () => {
      const adapter = {
        app: 'solvarium',
        scopes: ['schedule:read'],
        methods: { 'schedule.get': { scope: 'schedule:read' } },
        run: () => null,
      };
      const manifest = { key: 'acme.lookahead', name: 'Lookahead', version: '1.2.0', apps: ['solvarium'], scopes: ['schedule:read'] };
      const badManifest = { key: 'BAD', name: '', version: '1.2', apps: ['other'], scopes: ['unknown'] };
      return {
        scopes: scopesOf(manifest, 'solvarium'),
        valid: validateCore(manifest, adapter),
        invalid: validateCore(badManifest, adapter),
        info: { v: 1, id: 1, ok: true, data: { app: 'solvarium', key: 'acme.lookahead', version: '1.2.0', scopes: ['schedule:read'] } },
        notFound: { v: 1, id: 2, ok: false, error: { code: 'NOT_FOUND', message: 'no method missing.fn in solvarium' } },
      };
    },
  },
  {
    name: '17 plugin commands descriptors + placement',
    req: {
      op: 'plugin_commands',
      payload: {
        key: 'acme.tools',
        id: 'fix',
        hotkey: 'cmd + shift + r',
        taken: ['Ctrl+Shift+X'],
        gid: 'analyse',
        activity: { id: 'M1', dur: 0 },
        record: {
          manifest: {
            key: 'acme.tools',
            name: 'Acme',
            version: '1.0.0',
            author: { name: 'Alice', verified: true },
            commands: [
              {
                id: 'fix',
                kind: 'spider-script',
                file: 'fix.sps',
                placements: [
                  { at: 'ribbon.group', tab: 'risk', label: 'Fix Risks', hotkey: 'ctrl+shift+r' },
                  { at: 'gantt.rowMenu', when: { selected: 'milestone' } },
                ],
              },
            ],
          },
        },
      },
    },
    js: () => {
      const rec = {
        manifest: {
          key: 'acme.tools',
          name: 'Acme',
          version: '1.0.0',
          author: { name: 'Alice', verified: true },
          commands: [
            {
              id: 'fix',
              kind: 'spider-script',
              file: 'fix.sps',
              placements: [
                { at: 'ribbon.group', tab: 'risk', label: 'Fix Risks', hotkey: 'ctrl+shift+r' },
                { at: 'gantt.rowMenu', when: { selected: 'milestone' } },
              ],
            },
          ],
        },
      };
      const stripLoad = (arr) => arr.map(({ load: _load, ...rest }) => rest);
      const descs = commandDescriptors(rec, { taken: new Set(['Ctrl+Shift+X']) });
      return {
        commandId: commandId('acme.tools', 'fix'),
        canon: canonHotkey('cmd + shift + r'),
        descriptors: stripLoad(descs),
        placedRibbon: stripLoad(placedAt(descs, 'ribbon.group', { gid: 'analyse' })),
        placedRow: stripLoad(placedAt(descs, 'gantt.rowMenu', { activity: { id: 'M1', dur: 0 } })),
        label: placementLabel(descs[0], 'ribbon.group'),
      };
    },
  },
  {
    name: '18 state viewUrl hash + resolveTab',
    req: {
      op: 'view_url',
      payload: {
        hashInputs: ['dash', 'assurance', 'forensics', 'gantt', 'timecost'],
        resolveInputs: ['SolvaHealth', 'tia', 'weather', 'schedule', 'unknown-route'],
      },
    },
    js: () => ({
      hashNames: ['dash', 'assurance', 'forensics', 'gantt', 'timecost'].map(hashName),
      resolved: ['SolvaHealth', 'tia', 'weather', 'schedule', 'unknown-route'].map(resolveTab),
    }),
  },
  {
    name: '19 agent brain graph + localGraph + scopeLessons',
    req: {
      op: 'agent_brain',
      payload: {
        code: 'P1',
        chips: [{ kind: 'wbs', id: 'Marine', label: 'Marine' }, { kind: 'resource', id: 'R1', label: 'Crane' }],
        entries: [
          {
            code: 'P1',
            name: 'Alpha',
            version: 'R0',
            project: {
              resources: [{ id: 'R1', name: 'Crane' }],
              activities: [
                { id: 'A1', name: 'Lift', wbs: 'Marine', req: { R1: 1 }, preds: [] },
                { id: 'A2', name: 'Weld', wbs: 'Marine', req: {}, preds: [{ id: 'A1' }] },
              ],
            },
          },
        ],
        lessons: [
          { id: 'L1', when: 100, project: 'Alpha', request: 'Add crane shift', impact: '-3d', nodes: ['n:marine'] },
          { id: 'L2', when: 200, kind: 'analysis', record: { key: 'risks' }, nodes: ['n:marine'] },
        ],
        focus: 'a:P1/A1',
        tag: { project: 'Alpha', version: 'R0', dataDate: '2026-05-01' },
        text: 'DCMA checks passed',
        scopeActs: [{ id: 'A1', wbs: 'Marine' }],
      },
    },
    js: () => {
      const chips = [{ kind: 'wbs', id: 'Marine', label: 'Marine' }, { kind: 'resource', id: 'R1', label: 'Crane' }];
      const entries = [
        {
          code: 'P1',
          name: 'Alpha',
          version: 'R0',
          project: {
            resources: [{ id: 'R1', name: 'Crane' }],
            activities: [
              { id: 'A1', name: 'Lift', wbs: 'Marine', req: { R1: 1 }, preds: [] },
              { id: 'A2', name: 'Weld', wbs: 'Marine', req: {}, preds: [{ id: 'A1' }] },
            ],
          },
        },
      ];
      const lessons = [
        { id: 'L1', when: 100, project: 'Alpha', request: 'Add crane shift', impact: '-3d', nodes: ['n:marine'] },
        { id: 'L2', when: 200, kind: 'analysis', record: { key: 'risks' }, nodes: ['n:marine'] },
      ];
      const brain = buildBrain(entries, lessons);
      return {
        chipNodes: chipNodeIds('P1', chips),
        brain,
        local: localGraph(brain, 'a:P1/A1', 1),
        refs: refsFor({ tag: { project: 'Alpha', version: 'R0', dataDate: '2026-05-01' }, chips, lessons, text: 'DCMA checks passed' }),
        scopeLessons: scopeLessons(lessons, { code: 'P1', activities: [{ id: 'A1', wbs: 'Marine' }], limit: 3 }),
      };
    },
  },
  {
    name: '20 agent wording templates + acceptInto',
    req: {
      op: 'agent_wording',
      payload: {
        messages: [
          { msg: "New scenario: add activity called 'QA Check' to each zone" },
          { msg: 'Reduce #piling by 20%' },
          { msg: 'Increase #concrete by 15%' },
          { msg: 'Fix open ends' },
          { msg: 'Custom', hint: { name: 'Lift', dur: 4 } },
        ],
        scenarios: [{ id: 's0', name: 'Base', project: { k: 0 } }],
        activeId: 's0',
        entry: { id: 's1', name: 'Fast', project: { k: 1 }, order: ['A1'], orderRule: 'LFT', wasLeveled: true },
      },
    },
    js: () => {
      const scenarios = [{ id: 's0', name: 'Base', project: { k: 0 } }];
      const entry = { id: 's1', name: 'Fast', project: { k: 1 }, order: ['A1'], orderRule: 'LFT', wasLeveled: true };
      return {
        names: [
          scenarioNameFrom("New scenario: add activity called 'QA Check' to each zone"),
          scenarioNameFrom('Reduce #piling by 20%'),
          scenarioNameFrom('Increase #concrete by 15%'),
          scenarioNameFrom('Fix open ends'),
          scenarioNameFrom('Custom', { name: 'Lift', dur: 4 }),
        ],
        acceptNew: acceptInto(scenarios, 's0', entry, false),
        acceptDraft: acceptInto(scenarios, 's0', entry, true),
        impact: estimatedImpactLine({ delta: -5, before: 120, after: 115 }, 'd'),
        greeting: greetingText(),
        proposed: editsProposedLine(4),
        accepted: editsAcceptedLine(4),
        driving: diagnoseDrivingWording('A2', 'A1'),
        compressIntro: compressIntro('A5'),
        compressLine: compressReduceLine('A1', 10, 7),
        code1: codeIdentified('CON', 1),
        codeN: codeIdentified('CON', 3),
        bulkFind: bulkFindName('Pour', 5),
        bulkInc: bulkIncreasePct('Pour', 5, 10),
        reducePct: reducePctLine('#CON', 20),
        prereq: addMultiPrereqWording('A', 'B', 'C'),
        zone: addMultiZoneWording('QA', 'W1', 2, 'A', 'B'),
      };
    },
  },
  {
    name: '21 agent shorthand + phraseScope',
    req: {
      op: 'agent_shorthand',
      payload: {
        inputs: [
          'HLV mob slips ten days',
          'Allow 2 days WOW on the topside lift.',
          'The DSV arrives 1 week late',
          'Pipelay slips three days',
        ],
        project: {
          activities: [
            { id: 'A1', name: 'Mobilise pile barge' },
            { id: 'A2', name: 'Pile installation and grouting' },
            { id: 'A3', name: 'Pile cap concrete' },
          ],
        },
        phraseMsg: 'extend pile installation by 3 days',
        missingMsg: 'delay turbine commissioning by 5 days',
      },
    },
    js: () => {
      const proj = {
        activities: [
          { id: 'A1', name: 'Mobilise pile barge' },
          { id: 'A2', name: 'Pile installation and grouting' },
          { id: 'A3', name: 'Pile cap concrete' },
        ],
      };
      return {
        expanded: [
          'HLV mob slips ten days',
          'Allow 2 days WOW on the topside lift.',
          'The DSV arrives 1 week late',
          'Pipelay slips three days',
        ].map(expandShorthand),
        scoped: phraseScope(proj, 'extend pile installation by 3 days'),
        missing: phraseScope(proj, 'delay turbine commissioning by 5 days'),
      };
    },
  },
  {
    name: '22 agent analysisIntents + presetQuestion',
    req: {
      op: 'agent_intents',
      payload: {
        queries: [...ANALYSIS_PRESETS.map((p) => p.q), 'hello world'],
        project: { activities: [{ id: 'M0', dur: 0 }, { id: 'T5', dur: 3 }] },
      },
    },
    js: () => ({
      detected: [...ANALYSIS_PRESETS.map((p) => p.q), 'hello world'].map(detectAnalysisIntent),
      presetQuestion: presetQuestion({ q: 'Trace {act}' }, { activities: [{ id: 'M0', dur: 0 }, { id: 'T5', dur: 3 }] }),
    }),
  },
  {
    name: '23 agent projectSummary',
    req: {
      op: 'agent_summary',
      payload: {
        project: {
          name: 'Tower',
          resources: [{ id: 'CR1', name: 'Crane', cap: 1 }],
          activities: [
            { id: 'A1', name: 'Pour Concrete - Zone A', dur: 5, wbs: 'Zone A', codes: ['CON', 'Concrete'], preds: [] },
            { id: 'A2', name: 'Pour Concrete - Zone B', dur: 5, wbs: 'Zone B', codes: ['CON'], preds: [{ id: 'A1' }] },
          ],
        },
      },
    },
    js: () => {
      const proj = {
        name: 'Tower',
        resources: [{ id: 'CR1', name: 'Crane', cap: 1 }],
        activities: [
          { id: 'A1', name: 'Pour Concrete - Zone A', dur: 5, wbs: 'Zone A', codes: ['CON', 'Concrete'], preds: [] },
          { id: 'A2', name: 'Pour Concrete - Zone B', dur: 5, wbs: 'Zone B', codes: ['CON'], preds: [{ id: 'A1' }] },
        ],
      };
      return {
        summary: buildProjectSummary(proj),
        softCodes: inferSoftCodes(proj),
        patterns: detectParadePatterns(proj),
        interfaces: detectInterfaces(proj),
      };
    },
  },
  {
    name: '24 agent exploreDeep crew allocation',
    req: {
      op: 'explore_deep',
      payload: {
        project: {
          horizon: 30,
          resources: [{ id: 'V1', name: 'HLV', cap: 1 }],
          activities: [
            { id: 'A1', dur: 10, req: {} },
            { id: 'A2', dur: 8, req: { V1: 1 } },
            { id: 'M1', dur: 0, req: {} },
          ],
        },
        limit: 6,
        rate: 750,
        bound: ['V1'],
        crews: { A1: 4 },
        res: { makespan: 7, usage: { _LAB: [2, 4, 4, 3, 2, 1, 1, 0] } },
      },
    },
    js: () => {
      const proj = {
        horizon: 30,
        resources: [{ id: 'V1', name: 'HLV', cap: 1 }],
        activities: [
          { id: 'A1', dur: 10, req: {} },
          { id: 'A2', dur: 8, req: { V1: 1 } },
          { id: 'M1', dur: 0, req: {} },
        ],
      };
      const withPool = addGangs(proj, { limit: 6, rate: 750, bound: (r) => r === 'V1' });
      const applied = withCrews(withPool, { A1: 4 });
      const res = { makespan: 7, usage: { _LAB: [2, 4, 4, 3, 2, 1, 1, 0] } };
      return {
        durs: [1, 2, 3, 4].map((k) => crewDur(10, k)),
        crewable: proj.activities.map(crewable),
        withPool,
        applied,
        usage: crewUsage(res),
        peak: peakCrews(res),
        hist: crewHist(res, 4),
      };
    },
  },
  {
    name: '25 agent docsBlock + refsNote',
    req: {
      op: 'agent_docs_block',
      payload: {
        refs: [
          {
            name: 'Notice.pdf',
            kind: 'document',
            pages: 3,
            ocr: { confidence: 82, lowPages: [2] },
            facts: { dated: { iso: '2026-05-01' }, periods: [{ text: '28 days', due: { iso: '2026-05-29', rule: 'calendar' } }], clauses: ['20.1'] },
            text: 'Contractor hereby gives notice under Clause 20.1.',
          },
          { name: 'Rates.xlsx', kind: 'sheet', sheets: ['S1'] },
        ],
        max: 80,
      },
    },
    js: () => {
      const refs = [
        {
          name: 'Notice.pdf',
          kind: 'document',
          pages: 3,
          ocr: { confidence: 82, lowPages: [2] },
          facts: { dated: { iso: '2026-05-01' }, periods: [{ text: '28 days', due: { iso: '2026-05-29', rule: 'calendar' } }], clauses: ['20.1'] },
          text: 'Contractor hereby gives notice under Clause 20.1.',
        },
        { name: 'Rates.xlsx', kind: 'sheet', sheets: ['S1'] },
      ];
      return {
        refsNote: refsNote(refs),
        docsFull: docsBlock(refs, DOCS_MAX_CHARS),
        docsCut: docsBlock(refs, 80),
      };
    },
  },
  {
    name: '26 agent plannerPolicy nextReview',
    req: {
      op: 'planner_policy',
      payload: {
        cases: [
          {
            project: { dataDate: 10, activities: [{ id: 'A1', status: 'Complete' }] },
            plan: { S: {}, F: {} },
            probability: 0.9,
            costMissing: false,
          },
          {
            project: { dataDate: 0, activities: [{ id: 'A1' }] },
            plan: { S: { A1: 0 }, F: { A1: 5 } },
            probability: null,
            costMissing: false,
          },
          {
            project: {
              dataDate: 0,
              resources: [{ id: 'R1', cap: 1 }],
              activities: [
                { id: 'A1', preds: [], req: { R1: 2 } },
                { id: 'A2', preds: [{ id: 'A1' }], req: { R1: 2 } },
              ],
            },
            plan: { S: { A1: 0, A2: 0 }, F: { A1: 5, A2: 5 } },
            probability: 0.9,
            costMissing: false,
          },
          {
            project: {
              dataDate: 10,
              resources: [{ id: 'R1', cap: 10 }],
              activities: [
                { id: 'A1', preds: [] },
                { id: 'A2', preds: [{ id: 'A1' }] },
              ],
            },
            plan: { S: { A1: 10, A2: 15 }, F: { A1: 15, A2: 20 } },
            probability: 0.85,
            costMissing: true,
          },
        ],
      },
    },
    js: () => {
      const cases = [
        [{ dataDate: 10, activities: [{ id: 'A1', status: 'Complete' }] }, { S: {}, F: {} }, 0.9, false],
        [{ dataDate: 0, activities: [{ id: 'A1' }] }, { S: { A1: 0 }, F: { A1: 5 } }, null, false],
        [
          {
            dataDate: 0,
            resources: [{ id: 'R1', cap: 1 }],
            activities: [
              { id: 'A1', preds: [], req: { R1: 2 } },
              { id: 'A2', preds: [{ id: 'A1' }], req: { R1: 2 } },
            ],
          },
          { S: { A1: 0, A2: 0 }, F: { A1: 5, A2: 5 } },
          0.9,
          false,
        ],
        [
          {
            dataDate: 10,
            resources: [{ id: 'R1', cap: 10 }],
            activities: [
              { id: 'A1', preds: [] },
              { id: 'A2', preds: [{ id: 'A1' }] },
            ],
          },
          { S: { A1: 10, A2: 15 }, F: { A1: 15, A2: 20 } },
          0.85,
          true,
        ],
      ];
      return cases.map(([p, pl, pr, cm]) => nextReview(p, pl, pr, cm));
    },
  },
  {
    name: '27 agent keyOutputs + csvCell',
    req: {
      op: 'agent_key_outputs',
      payload: {
        cells: ['=SUM(A1)', '-2', 'a,b', 'plain'],
        message: {
          role: 'agent',
          proposal: {
            status: 'accepted',
            matches: ['A1'],
            rows: [
              { id: 'A1', name: 'Excavate', field: 'dur', before: 5, after: 8 },
              { field: 'warning', before: '', after: 'ignore' },
            ],
          },
          refs: [{ kind: 'screen', label: 'Health', to: ['assurance', 'dcma'] }],
          sources: [{ n: 1, cite: 'Clause 8.4', factId: 'f1' }],
          skillRun: { title: 'Audit', file: 'audit.md', markdown: '# Ok' },
          text: 'a'.repeat(401),
        },
      },
    },
    js: () => ({
      cells: ['=SUM(A1)', '-2', 'a,b', 'plain'].map(csvCell),
      outputs: keyOutputs({
        role: 'agent',
        proposal: {
          status: 'accepted',
          matches: ['A1'],
          rows: [
            { id: 'A1', name: 'Excavate', field: 'dur', before: 5, after: 8 },
            { field: 'warning', before: '', after: 'ignore' },
          ],
        },
        refs: [{ kind: 'screen', label: 'Health', to: ['assurance', 'dcma'] }],
        sources: [{ n: 1, cite: 'Clause 8.4', factId: 'f1' }],
        skillRun: { title: 'Audit', file: 'audit.md', markdown: '# Ok' },
        text: 'a'.repeat(401),
      }),
    }),
  },
  {
    name: '28 agent followUp routing',
    req: {
      op: 'agent_follow_up',
      payload: {
        msgs: [
          { role: 'user', text: 'Show risks' },
          { role: 'agent', record: { key: 'riskdrivers' } },
        ],
        followUps: ['show me the top 3 of those', 'now review the critical path of those', 'unrelated'],
        answerMsg: 'which of them drove it?',
      },
    },
    js: () => {
      const msgs = [
        { role: 'user', text: 'Show risks' },
        { role: 'agent', record: { key: 'riskdrivers' } },
      ];
      const last = lastAnswerKey(msgs);
      return {
        last,
        carried: ['show me the top 3 of those', 'now review the critical path of those', 'unrelated'].map((m) =>
          carryRoute(last, m),
        ),
        answerKey: answerKey(msgs, 'which of them drove it?', null, null),
      };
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

console.log(`PARITY PASS: ${passed}/${cases.length} cases (28 ported modules: Waves 1–2) — 100% exact match`);
console.log(
  `BENCHMARK (${benchRes.ops} ops): JS=${jsMs.toFixed(2)} ms | Rust=${rustMs.toFixed(2)} ms | Speedup=${speedup.toFixed(2)}x`,
);
assert.ok(rustMs <= jsMs, `Expected Rust (${rustMs.toFixed(2)} ms) <= JS (${jsMs.toFixed(2)} ms)`);
