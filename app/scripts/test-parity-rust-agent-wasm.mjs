#!/usr/bin/env node
// Parity Swarm #57 — Stage 2 Wave 6:
// Verifies sync Node WASM auto-load, SOLV_ENGINE=js opt-out guard, golden outputs across
// all 25 retired app/src/{agent,plugins}/* WASM facades, WASM <-> native Rust
// `agent_engine_parity_cli` parity, malformed-input zero-panic checks, JSON hydration,
// and WASM throughput.

import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

import { engineApi } from '../src/engine/engineApi.js';
import * as agentWasm from '../src/engine/agentWasmBridge.ts';

// Retired Wave 1-5 agent & plugin WASM facades (sync Node WASM auto-load — NO manual engineApi.load!)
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
import { expandShorthand, phraseScope } from '../src/agent/shorthand.ts';
import { detectAnalysisIntent, presetQuestion } from '../src/agent/analysisIntents.ts';
import { nextReview } from '../src/agent/plannerPolicy.ts';
import { keyOutputs } from '../src/agent/keyOutputs.ts';
import { lastAnswerKey, carryRoute } from '../src/agent/followUp.ts';
import { sheetKind } from '../src/agent/fileRole.js';
import { validateChangeSet } from '../src/agent/scheduleApi.ts';
import { claimRoute } from '../src/agent/claims.ts';
import { detectIntent } from '../src/agent/agent.ts';
import { esc, namedActs } from '../src/agent/namedActs.ts';
import { refsNote, docsBlock } from '../src/agent/docsBlock.ts';
import { checkReply } from '../src/agent/checkReply.ts';
import { buildProjectSummary, inferSoftCodes, detectParadePatterns, detectInterfaces } from '../src/agent/projectSummary.ts';

import { parseManifest, validateManifest, isKey, isSemver, semverCmp, scopeTier, pathError } from '../src/plugins/manifest.ts';
import { normalizePolicy, killedBy, refusal, trustOf, effectiveManifest, allows, licencePermitsFork } from '../src/plugins/policy.ts';
import { scanPackage } from '../src/plugins/scan.ts';
import { normalizeView, normalizeResult, viewText } from '../src/plugins/viewTree.ts';
import { isExternalSolverPlugin, compareSchedulesParity, solverContractInfo, validateSolverRequest, noExternalPluginMessage } from '../src/plugins/solverPluginContract.ts';
import { scanRuleCode } from '../src/plugins/engineRuleCore.ts';
import { diffProject } from '../src/plugins/cmdRun.ts';
import { commandId } from '../src/plugins/commands.ts';
import { modeOf, highlight, lint } from '../src/plugins/devEditor.ts';
import { fits } from '../src/plugins/guard.ts';
import { wasmHash } from '../src/plugins/wasmRule.ts';
import { scheduleInput, rankStrategies } from '../src/plugins/rulePoints.ts';
import { wantsMakeMod, planFromText } from '../src/plugins/makeMod.ts';
import { validateProject } from '../src/engine/validate.ts';
import { hasResourceDemand } from '../src/engine/resourceDemand.ts';
import { hashName, resolveTab } from '../src/state/viewUrl.ts';
import { detectClass } from '../src/engine/arcl.ts';
import { chipNodeIds } from '../src/agent/brain.ts';
import { scenarioNameFrom, greetingText } from '../src/agent/wording.ts';
import { crewDur } from '../src/agent/workflow/exploreDeep.ts';
import { choiceQ, noulQ } from '../src/agent/systemOne.ts';
import { openEndCount } from '../src/agent/builderScore.ts';
import { amountOf as jevAmountOf } from '../src/agent/jevEdit.ts';
import { compareRoute } from '../src/agent/compareDrop.ts';
import { industryScheme } from '../src/agent/industryScheme.ts';
import { wantsOverview } from '../src/agent/insights.ts';
import { progressLines } from '../src/agent/progressFiles.ts';
import { dateOf, docFacts } from '../src/agent/contextRead.js';
import { delayCandidates } from '../src/agent/delayEvents.ts';
import { isFeatureQuestion } from '../src/agent/catalogue.ts';
import { detectLang, startBuilder } from '../src/agent/scheduleBuilder.js';
import { routeAnswer } from '../src/agent/answers.ts';
import { SIMPLE_PLAYBOOKS } from '../src/agent/simplePlaybooks.ts';
import { controlIntent, moneyIn } from '../src/agent/costControl.ts';
import { routeControl, controlFollow } from '../src/agent/controlAnswers.ts';
import { classifyQuery } from '../src/agent/templates.ts';
import { parityOf, checkRiskFigures } from '../src/agent/analysisTools.ts';
import { horizonOf, rateIn, capIn } from '../src/agent/claims.ts';
import { extractMentions, parseLocationConstraint, productivityFactor, splitHashPills, compareCriticalPath } from '../src/agent/agent.ts';

import { ROSTER } from '../src/agent/roster.ts';
import { INDUSTRY_PACKS } from '../src/agent/industry/index.ts';
import { OFFSHORE_SCENARIOS } from '../src/agent/samples/offshoreScenarios.ts';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..');
const pkgDir = join(here, '..', 'src', 'engine', 'wasm', 'pkg');

if (!existsSync(join(pkgDir, 'solvarium_wasm_bg.wasm'))) {
  const b = spawnSync(process.execPath, [join(here, 'build-engine-wasm.mjs')], { stdio: 'inherit' });
  if (b.status !== 0) {
    console.error('FAIL  build-engine-wasm.mjs failed');
    process.exit(1);
  }
}

const cliBin = join(
  repoRoot,
  'engine-rs',
  'target',
  'release',
  'examples',
  process.platform === 'win32' ? 'agent_engine_parity_cli.exe' : 'agent_engine_parity_cli',
);
if (!existsSync(cliBin)) {
  execFileSync(
    'cargo',
    ['build', '--release', '-p', 'solvarium-core', '--example', 'agent_engine_parity_cli'],
    { cwd: join(repoRoot, 'engine-rs'), stdio: 'inherit' },
  );
}

function runNativeRustBatch(batch) {
  const p = spawnSync(cliBin, [], {
    input: JSON.stringify({ batch }),
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  assert.equal(p.status, 0, `agent_engine_parity_cli failed: ${p.stderr}`);
  return JSON.parse(p.stdout);
}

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

// ---------------------------------------------------------------------------
// 0. Sync Node WASM auto-load & SOLV_ENGINE=js opt-out guard (NO manual load)
// ---------------------------------------------------------------------------
check('bridge: sync Node auto-load works without engineApi.load(), flag=false opts out cleanly', () => {
  assert.equal(agentWasm.isAgentWasmReady(), true);
  engineApi.flag = false;
  assert.equal(agentWasm.isAgentWasmReady(), false);
  assert.throws(() => tierOf('read'), /requires Rust\/WASM/);
  assert.throws(() => expandShorthand('HLV mob slips 2 days'), /requires Rust\/WASM/);
  assert.throws(() => parseManifest('{}'), /requires Rust\/WASM/);
  engineApi.flag = null;
  assert.equal(agentWasm.isAgentWasmReady(), true);
});

// ---------------------------------------------------------------------------
// 1. Golden outputs across all 16 retired app/src/agent/* facades
// ---------------------------------------------------------------------------
check('agent/tiers.ts: golden tierOf / tierRank / callerMax / toolGate', () => {
  assert.equal(tierOf('read'), 'T0');
  assert.equal(tierOf('propose'), 'T1');
  assert.equal(tierOf('commit'), 'T2');
  assert.equal(tierOf('export_xer'), 'T3');
  assert.equal(tierOf('q:level'), 'T2');
  assert.equal(tierOf('unknown_tool'), 'T3');
  assert.equal(tierRank('T2'), 2);
  assert.equal(callerMax('planner'), 'T3');
  assert.equal(callerMax('model'), 'T1');
  assert.equal(callerMax('agent:ext'), 'T1');
  assert.equal(callerMax('guest'), 'T0');
  assert.equal(toolGate('propose', 'model').ok, true);
  assert.equal(toolGate('commit', 'model').ok, false);
});

check('agent/knowledge/sanitize.ts: golden findViolations + sanitize', () => {
  const sample = 'Contact user@example.com with Bearer abcdefghijklmnopqrstuvwx at /Users/alice/secret';
  const v = findViolations(sample);
  assert.ok(v.some((x) => x.rule === 'email'));
  assert.ok(v.some((x) => x.rule === 'bearer'));
  assert.ok(v.some((x) => x.rule === 'user-path'));
  const clean = sanitize(sample);
  assert.ok(!clean.includes('user@example.com'));
  assert.ok(clean.includes('[removed]'));
});

check('agent/mentions.ts: golden parseSegments / trailingQuery / atQuery / @mentions', () => {
  const msg = 'Delay #"Steel frame A" and #A7 by 5 days @editor check';
  assert.deepEqual(
    parseSegments(msg).filter((s) => s.type === 'mention').map((s) => s.value),
    ['Steel frame A', 'A7'],
  );
  assert.equal(trailingQuery('Check #Pil'), 'Pil');
  assert.equal(trailingQuery('No mention here'), null);
  assert.equal(atQuery('Ask @ed'), 'ed');
  assert.equal(atQuery('plain@email.com'), null);
  const split = splitAtMentions(msg, ROSTER);
  assert.ok(split.some((s) => s.type === 'agent' && s.value === 'editor'));
  assert.deepEqual(agentMentions(msg, ROSTER), ['editor']);
  assert.ok(!stripAgentMentions(msg, ROSTER).includes('@editor'));
});

check('agent/shorthand.ts: golden expandShorthand + phraseScope', () => {
  assert.equal(expandShorthand('HLV mob slips ten days'), 'delay mobilise heavy lift vessel by 10 days');
  assert.equal(expandShorthand('Allow two days waiting on weather on the topside lift'), 'add 2 days to the duration of topside lift');
  const proj = {
    activities: [
      { id: 'A1', name: 'Pile installation and grouting' },
      { id: 'A2', name: 'Mobilise heavy lift vessel' },
    ],
  };
  const scoped = phraseScope(proj, 'Delay pile installation by 3 days');
  assert.ok(Array.isArray(scoped) && scoped.length === 1 && scoped[0] === proj.activities[0]);
  assert.equal(phraseScope(proj, 'Delay subsea trenching by 3 days'), null);
});

check('agent/analysisIntents.ts: golden detectAnalysisIntent + presetQuestion', () => {
  assert.equal(detectAnalysisIntent('What is the P80 finish?'), 'pdate');
  assert.equal(detectAnalysisIntent('Run DCMA checks'), 'quality');
  assert.equal(detectAnalysisIntent('Insert a fragnet'), 'fragnet');
  assert.equal(detectAnalysisIntent('Hello world'), null);
  assert.equal(presetQuestion({ q: 'Trace {act}' }, { activities: [{ id: 'A12', dur: 5 }] }), 'Trace A12');
});

check('agent/plannerPolicy.ts: golden nextReview', () => {
  const project = {
    dataDate: 10,
    activities: [
      { id: 'A1', status: 'Not Started', preds: [], req: { R1: 4 } },
      { id: 'A2', status: 'Not Started', preds: [], req: { R1: 4 } },
    ],
    resources: [{ id: 'R1', cap: 4 }],
  };
  const plan = { S: { A1: 0, A2: 2 }, F: { A1: 5, A2: 7 } };
  const rec = nextReview(project, plan, 0.45, false);
  assert.ok(typeof rec.action === 'string' && rec.action.length > 0);
  assert.ok(typeof rec.reason === 'string' && rec.reason.length > 0);
});

check('agent/keyOutputs.ts + followUp.ts + fileRole.js + scheduleApi.ts', () => {
  const msg = {
    role: 'agent',
    proposal: { status: 'pending', rows: [{ id: 'A1', name: 'Piling', field: 'dur', before: 5, after: 8 }] },
    refs: [{ kind: 'screen', label: 'Gantt', to: ['gantt'] }],
  };
  const ko = keyOutputs(msg);
  assert.equal(ko.length, 2);
  assert.equal(ko[0].kind, 'edits');
  assert.equal(ko[1].kind, 'views');

  const msgs = [{ role: 'agent', record: { key: 'dcma' } }];
  assert.equal(lastAnswerKey(msgs), 'dcma');
  assert.equal(carryRoute('dcma', 'Show the top three of those'), 'dcma');
  assert.equal(carryRoute('dcma', 'What is the critical path?'), null);

  assert.equal(sheetKind([['Activity ID', 'Activity Name', 'Original Duration'], ['A1', 'Site prep', 5]]), 'activity-list');

  assert.equal(validateChangeSet({ label: 'Test', edits: [] }), null);
  assert.equal(validateChangeSet({ label: '', edits: [] }), 'a change set needs a label');
  assert.equal(validateChangeSet(null), 'a change set is an object');
});

check('agent/claims.ts + agent.js + namedActs.ts + docsBlock.ts + checkReply.ts + projectSummary.ts', () => {
  assert.equal(claimRoute('Show notice deadlines'), 'notices');
  assert.equal(claimRoute('What is the prolongation cost?'), 'prolong');
  assert.equal(claimRoute('Plain question'), null);

  assert.equal(detectIntent('Add 20% to the duration of #A7').kind, 'multiply_duration');
  assert.equal(detectIntent('Delay #Superstructure by 10 days').kind, 'delay_start');
  assert.equal(detectIntent('Add 3 days lag after #A7').kind, 'add_lag_after');

  assert.equal(esc('a.b+c'), 'a\\.b\\+c');
  const p = {
    name: 'Demo',
    activities: [
      { id: 'A10', name: 'Pile driving zone A', dur: 5, wbs: 'W1', preds: [] },
      { id: 'A20', name: 'Pile driving zone B', dur: 6, wbs: 'W2', preds: [{ id: 'A10', type: 'FS', lag: 0 }] },
    ],
    resources: [{ id: 'R1', name: 'Crew', cap: 2 }],
  };
  assert.deepEqual(namedActs('Check A10 impact', p).map((a) => a.id), ['A10']);
  assert.ok(refsNote([{ name: 'letter.pdf', kind: 'document' }]).includes('letter.pdf'));
  assert.ok(docsBlock([{ name: 'letter.pdf', kind: 'document', text: 'Clause 20.1 notice' }]).includes('Clause 20.1'));
  assert.equal(checkReply('CPM finish is day 11', p, { ok: true, makespan: 11 }), null);
  assert.ok(checkReply('CPM finish is day 99', p, { ok: true, makespan: 11 })?.includes('could not verify'));

  const sum = buildProjectSummary(p);
  assert.equal(sum.activityCount, 2);
  assert.ok(inferSoftCodes(p).length > 0);
  assert.ok(detectParadePatterns(p).length >= 1);
  assert.equal(detectInterfaces(p).length, 1);
});

// ---------------------------------------------------------------------------
// 2. Golden outputs across all 9 retired app/src/plugins/* facades
// ---------------------------------------------------------------------------
check('plugins/manifest.js + policy.ts + scan.ts', () => {
  assert.equal(isKey('acme.demo-pack'), true);
  assert.equal(isKey('BAD'), false);
  assert.equal(isSemver('1.2.3-rc.1'), true);
  assert.equal(semverCmp('1.0.0-alpha', '1.0.0'), -1);
  assert.equal(scopeTier('schedule:read'), 'T0');
  assert.equal(scopeTier('files:export'), 'T3');
  assert.equal(pathError('../bad.js') !== null, true);
  assert.equal(pathError('src/index.js'), null);

  const manifest = {
    key: 'acme.demo-pack',
    name: 'Demo Pack',
    version: '1.0.0',
    apps: ['solvarium'],
    windows: [{ id: 'main', entry: 'index.html' }],
    scopes: ['schedule:read'],
  };
  const parsed = parseManifest(JSON.stringify(manifest));
  assert.equal(parsed.ok, true);
  assert.equal(validateManifest(manifest).ok, true);

  const pol = normalizePolicy({ blockT3: true, allow: 'verified' });
  assert.equal(pol.blockT3, true);
  assert.equal(refusal(manifest, pol, { company: false, verified: false })?.code, 'verified_only');
  assert.equal(refusal(manifest, pol, { company: true, verified: false }), null);
  assert.equal(killedBy([{ key: 'acme.demo-pack', version: '1.0.0', reason: 'vuln' }], 'acme.demo-pack', '1.0.0')?.reason, 'vuln');
  assert.deepEqual(trustOf({ origin: { company: true, verified: false } }), { company: true, verified: false });
  assert.equal(allows(pol, 'devtools').ok, true);
  assert.equal(licencePermitsFork('MIT'), true);
  assert.equal(licencePermitsFork('Proprietary'), false);
  assert.deepEqual(effectiveManifest({ ...manifest, engine: [{ id: 'r1' }] }, { engineRules: false }).engine, []);

  const sc = scanPackage({}, { 'index.js': 'const x = 1;\neval("bad");\n', 'tiny.js': 'const a=1;' });
  assert.equal(sc.ok, false);
  assert.ok(sc.findings.some((f) => f.rule === 'eval'));
});

check('plugins/viewTree.ts + solverPluginContract.ts + engineRuleCore.ts + cmdRun.ts + commands.ts + devEditor.ts', () => {
  const view = [
    { type: 'text', text: 'Hello' },
    { type: 'badge', text: 'OK', tone: 'ok' },
    { type: 'table', columns: ['ID', 'Dur'], rows: [['A1', 5]] },
  ];
  const nv = normalizeView(view);
  assert.equal(nv.ok, true);
  assert.equal(viewText(nv.view), 'Hello\n[OK]\nID | Dur\nA1 | 5');
  assert.equal(normalizeResult('plain text').kind, 'text');

  assert.equal(isExternalSolverPlugin({ id: 'browser-js-ssgs', name: 'Built-in', transport: 'browser' }), false);
  assert.equal(isExternalSolverPlugin({ id: 'cp-sat', name: 'CP-SAT', transport: 'http' }), true);
  const par = compareSchedulesParity([{ id: 'A1', start: 0, finish: 5 }], [{ id: 'A1', start: 0, finish: 5 }]);
  assert.equal(par.exact, true);
  assert.equal(solverContractInfo([{ id: 'cp-sat', name: 'CP-SAT', transport: 'http' }]).hasExternal, true);
  assert.equal(validateSolverRequest(null).ok, false);
  assert.ok(noExternalPluginMessage().includes('built-in browser solver'));

  assert.equal(scanRuleCode('return input.activities.map(a => a.id);').ok, true);
  assert.equal(scanRuleCode('return Math.random();').ok, false);

  const before = { activities: [{ id: 'A1', name: 'One', dur: 5, preds: [] }] };
  const after = { activities: [{ id: 'A1', name: 'One', dur: 8, preds: [] }, { id: 'A2', name: 'Two', dur: 3, preds: [] }] };
  assert.equal(diffProject(before, after).length, 2);

  assert.equal(commandId('acme.demo', 'run'), 'x:acme.demo:run');
  assert.equal(modeOf('panel.html'), 'html');
  assert.equal(modeOf('main.js'), 'js');
  assert.ok(highlight('const x = 1;', 'js')[0].some((s) => s.c === 'k' && s.x === 'const'));
  assert.ok(lint('eval("bad")', 'js', 'mod.js').some((d) => d.message.includes('eval')));
  assert.deepEqual(lint('', 'js', 'empty.js'), []);
});

// ---------------------------------------------------------------------------
// 3. WASM <-> native Rust `agent_engine_parity_cli` exact parity cross-check
// ---------------------------------------------------------------------------
check('parity: WASM facades === native Rust agent_engine_parity_cli', () => {
  const reqs = [
    { op: 'agent_tiers', payload: { tool: 'q:level', by: 'model' } },
    { op: 'agent_sanitize', payload: { text: 'Email a@b.co token Bearer abcdefghijklmnop123' } },
    { op: 'agent_docs_block', payload: { refs: [{ name: 'c.pdf', kind: 'document', text: 'Notice 14 days' }], max: 1000 } },
    { op: 'policy_eval', payload: { manifest: { key: 'a.b', name: 'AB', version: '1.0.0', scopes: ['files:export'] }, policy: { blockT3: true }, company: false, verified: false, killList: [], what: 'devtools', role: 'admin', record: { origin: { company: true, verified: true } }, licence: 'Apache-2.0' } },
    { op: 'view_tree', payload: { view: [{ type: 'text', text: 'Hi' }, { type: 'badge', text: 'Go', tone: 'ok' }], result: { text: 'Done' } } },
  ];
  const nativeOut = runNativeRustBatch(reqs);
  const wasmOut = agentWasm.wasmAgentBatch(reqs);
  assert.deepEqual(wasmOut, nativeOut);
});

// ---------------------------------------------------------------------------
// 4. Malformed-input zero-panic checks
// ---------------------------------------------------------------------------
check('safety: malformed JSON, empty/short inputs, and multibyte UTF-8 never panic', () => {
  const bad = agentWasm.wasmAgentDispatch('nonexistent_op', { bad: true });
  assert.ok(bad !== undefined);
  assert.equal(parseManifest('{not json').ok, false);
  assert.equal(scanPackage({}, { 'empty.js': '', 'short.js': 'x', 'uni.js': 'const 日本語 = "🚀";' }).ok, true);
  assert.deepEqual(lint('x', 'js', 'short.js'), []);
  assert.equal(normalizeView(null).ok, false);
  assert.equal(detectAnalysisIntent('日本語 🚀'), null);
  assert.equal(claimRoute(''), null);
});

check('W7 plugin_scan: short inputs len 0..20 & UTF-8 zero-panic without JS padding', () => {
  for (let len = 0; len <= 20; len++) {
    const r = scanPackage({}, { 'short.js': 'x'.repeat(len), 'short.svg': 's'.repeat(len) });
    assert.equal(r.ok, true);
    assert.equal(r.scanned, 2);
  }
  const hit = scanPackage({}, { 'imp.js': 'importScripts', 'utf8.js': '🚀é日' });
  assert.equal(hit.ok, false);
  assert.equal(hit.findings.length, 1);
  assert.equal(hit.findings[0].rule, 'importScripts');
});

check('W7 agent_core: detectIntent matches all 37 EVAL_CASES phrasings via Rust/WASM', () => {
  const cases = [
    ['Add 50% to the duration of all #Piling activities', 'multiply_duration', 1.5],
    ['Add 3 days lag after every #Piling activity', 'add_lag_after', 3],
    ['Delay #Superstructure by 10 days', 'delay_start', 10],
    ['Reduce the duration of #A14 by 20%', 'multiply_duration', 0.8],
    ['Set the duration of #A20 to 4 days', 'set_duration', 4],
    ['Add 2 days to the duration of #A3', 'add_duration_days', 2],
    ['Double the duration of #A5', 'multiply_duration', 2],
    ['Halve the duration of #A27', 'multiply_duration', 0.5],
    ['Increase the duration of #MEP by 10%', 'multiply_duration', 1.1],
    ['#"Steel frame A" needs 3 Steel crew', 'unknown', 0],
    ['Extend #A7 by 3 days', 'add_duration_days', 3],
    ['Make #A12 take 2 days longer', 'add_duration_days', 2],
    ['Shorten #A16 by 2 days', 'add_duration_days', -2],
    ['Crash #A24 by 1 day', 'add_duration_days', -1],
    ['Push #A18 back by 5 days', 'delay_start', 5],
    ['Postpone #Envelope by 4 days', 'delay_start', 4],
    ['Slip #A21 by 3 days', 'delay_start', 3],
    ['#A9 should take 5 days', 'set_duration', 5],
    ['Change #A26 to 4 days', 'set_duration', 4],
    ['Make the steel frames 10% faster', 'multiply_duration', 0.9],
    ['Piling will be 25% slower', 'multiply_duration', 1.25],
    ['Extend #Envelope by 20%', 'multiply_duration', 1.2],
    ['Make #A17 twice as long', 'multiply_duration', 2],
    ['Put a 2 day gap after #A11', 'add_lag_after', 2],
    ['Add a 1 week buffer before #A29', 'add_lag_before', 7],
    ['Lengthen #A2 by 1 week', 'add_duration_days', 7],
    ['Give #A6 3 more days', 'add_duration_days', 3],
    ['#A10 needs 2 extra days', 'add_duration_days', 2],
    ['Cut 2 days off #A4', 'add_duration_days', -2],
    ['Reduce #Piling by 1 day', 'add_duration_days', -1],
    ['Speed up #A25 by 15%', 'multiply_duration', 0.85],
    ['Excavation will take 30% longer', 'multiply_duration', 1.3],
    ['Hold #A19 for 2 days', 'delay_start', 2],
    ['Make #A28 last 7 days', 'set_duration', 7],
    ['Change the duration of #A3 to 4', 'set_duration', 4],
    ['Add 2 days to #A13', 'add_duration_days', 2],
    ['Add 1 week to #A23', 'add_duration_days', 7],
  ];
  for (const [q, kind, value] of cases) {
    const got = detectIntent(q);
    assert.equal(got.kind, kind, `kind mismatch for "${q}": got ${got.kind}`);
    assert.ok(Math.abs(got.value - value) < 1e-9, `value mismatch for "${q}": got ${got.value}`);
  }
});

// ---------------------------------------------------------------------------
// 5. JSON extraction hydration check
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// 6. WASM Throughput Benchmark (120-activity schedule, 120 x 4 ops)
// ---------------------------------------------------------------------------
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
agentWasm.wasmAgentBenchBatch(benchItems, 10);
const tWasm0 = performance.now();
const wasmChecksum = agentWasm.wasmAgentBenchBatch(benchItems, ITERS);
const wasmMs = performance.now() - tWasm0;

check('benchmark: WASM batch throughput', () => {
  assert.ok(wasmChecksum !== null && wasmChecksum > 0, 'WASM benchmark returned invalid checksum');
  console.log(`BENCH  ${ITERS}x4 ops (120-act schedule policy + summary + NLP): WASM=${wasmMs.toFixed(2)}ms (checksum=${wasmChecksum})`);
  assert.ok(wasmMs < 2000, `Expected WASM batch under 2000ms, got ${wasmMs.toFixed(2)}ms`);
});

// ---------------------------------------------------------------------------
// 7. Stage 2 Wave 10 — All newly retired engine / state / plugin / Wave 2-5 agent facades
// ---------------------------------------------------------------------------
check('wave 10: engine / state / plugin retired WASM facades', () => {
  assert.equal(validateProject({ horizon: 10, activities: [{ id: 'A1', name: 'Start', dur: 3, preds: [] }], resources: [], defaultCal: 'c5', calendars: { c5: { week: [0, 1, 1, 1, 1, 1, 0], isWork: new Uint8Array(10).fill(1) } } }).errors.length, 0);
  assert.equal(hasResourceDemand({ resources: [{ id: 'R1', cap: 2 }], activities: [{ id: 'A1', dur: 3, req: { R1: 2 } }] }), true);
  assert.equal(hasResourceDemand({ resources: [{ id: 'R1', cap: 2 }], activities: [{ id: 'A1', dur: 3, req: {} }] }), false);
  assert.equal(hashName('gantt'), 'gantt');
  assert.equal(resolveTab('gantt', ['home', 'gantt', 'data']).tab, 'gantt');
  assert.equal(fits('number', 42), true);
  assert.equal(fits('number', 'abc'), false);
  assert.equal(typeof wasmHash(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])), 'string');
  assert.equal(scheduleInput({ activities: [{ id: 'A1', name: 'X', dur: 2 }] }).activities.length, 1);
  assert.equal(rankStrategies([{ id: 's1', makespan: 10, cost: 100 }, { id: 's2', makespan: 8, cost: 120 }]).length, 2);
  assert.equal(typeof wantsMakeMod('make a mod for weather risk'), 'boolean');
  assert.ok(planFromText('add a panel showing float histogram'));
  assert.equal(typeof detectClass({ horizon: 10, defaultCal: 'c5', calendars: { c5: { week: [0, 1, 1, 1, 1, 1, 0], isWork: new Uint8Array(10).fill(1) } }, activities: [{ id: 'A1', dur: 3, preds: [], req: {} }], resources: [] }).cls, 'string');
  // devEditor short-input lint without padding guard
  assert.ok(Array.isArray(lint('x', 'js', 'a.js')));
});

check('wave 10: Wave 2-5 retired agent WASM facades', () => {
  assert.deepEqual(chipNodeIds('P1', [{ kind: 'activity', id: 'A1' }]), ['a:P1/A1', 'n:a1']);
  assert.equal(typeof scenarioNameFrom('Delay #A1 by 5 days'), 'string');
  assert.ok(greetingText().length > 0);
  assert.equal(crewDur(10, 2), 10);
  assert.equal(choiceQ('Pick', { a: 'A' }).type, 'choice');
  assert.equal(noulQ('Shorter?').type, 'noul');
  assert.equal(openEndCount([{ id: 'A1', preds: [] }, { id: 'A2', preds: ['A1'] }]), 0);
  assert.equal(jevAmountOf('add 5 days').days, 5);
  assert.equal(compareRoute('compare update 1 and update 2'), 'apart');
  assert.ok(industryScheme('offshore-oil-gas'));
  assert.equal(wantsOverview('give me an overview of the schedule'), true);
  assert.equal(progressLines('Mobilise completed 5 July 2024.').length, 1);
  assert.equal(dateOf('3 February 2025'), '2025-02-03');
  assert.equal(docFacts('Under Clause 20.1 submit within 14 days.').clauses[0], '20.1');
  assert.equal(delayCandidates({ name: 'l.pdf', facts: { subject: 'Late delivery of steel The steel was late', events: [{ quote: 'The steel for A3 was delayed by 8 working days.', page: 1 }], dates: [] } }, { activities: [{ id: 'A3', name: 'Site clearing' }] })[0].title, 'Late delivery of steel');
  assert.equal(isFeatureQuestion('Where is the calendar screen?'), true);
  assert.equal(detectLang('Build a jetty in Indonesia'), 'en');
  assert.equal(startBuilder('en').lang, 'en');
  assert.equal(routeAnswer('what is the CPI?'), 'evm');
  assert.ok(SIMPLE_PLAYBOOKS.length > 0 && agentWasm.wasmAgentSimplePlaybooks({ fn: 'route_offline_playbook', q: 'run dcma health check', hasEngine: true }));
  assert.equal(controlIntent('how much do we spend in April?'), 'cashflow');
  assert.equal(moneyIn('£50,000'), 50000);
  assert.equal(routeControl('make a KPI dashboard'), null);
  assert.equal(controlFollow('Which KPI is the worst?'), 'worst-kpi');
  assert.equal(classifyQuery('Show the critical path').templateId, 'show-critical-path');
  assert.equal(parityOf({ isDemo: true }), 'pass');
  assert.equal(checkRiskFigures({ probability: 0.5, optimistic: 1, most_likely: 3, pessimistic: 5 }).figures.prob, 50);
  assert.equal(horizonOf('in the next 14 days'), 14);
  assert.equal(rateIn('Liquidated damages GBP 15,000 per day', 'ld').amount, 15000);
  assert.equal(capIn('Liquidated damages capped at GBP 500,000').amount, 500000);
  assert.deepEqual(extractMentions('Delay #A1 and #"Steel frame"'), ['A1', 'Steel frame']);
  assert.equal(parseLocationConstraint('in zone A').zone, 'A');
  assert.equal(productivityFactor(20), 1.25);
  assert.equal(splitHashPills('Check #A1 now').some((p) => p.type === 'pill' && p.value === '#A1'), true);
  assert.deepEqual(compareCriticalPath(['A1'], ['A1', 'A2']).gained, ['A2']);
});

console.log(`RESULT  passed=${passed} failed=${failed}`);
if (failed > 0) process.exit(1);
