// Unit tests for Warp #4: Action Blocks, Per-Block Snapshot Rollback, Thread Persistence,
// Rich @-Context Pills, and Parallel Multi-Specialist Dispatch (Item 189).
// Usage: node scripts/test-warp4-chat-blocks.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { engineApi } from '../src/engine/engineApi.js';
import { buildBlueprint } from '../src/data/simpleBlueprints.js';
import {
  buildRichAtCandidates,
  buildSimpleMentionGroups,
  extractRichPills,
  resolvePromptContext,
  richAtQuery,
  applyRichAtPick,
  splitRichAtMentions,
} from '../src/views/simple/richContextPills.ts';
import {
  applyBlockProposalToApp,
  buildFullDiffRows,
  captureBlockSnapshot,
  deserializeThread,
  formatBlockForShare,
  loadOrgThread,
  mergeThreads,
  restoreBlockSnapshot,
  saveOrgThread,
  serializeThread,
} from '../src/views/simple/chatBlockStore.ts';
import {
  buildUnifiedParallelProposal,
  runParallelSpecialists,
} from '../src/views/simple/parallelSpecialists.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let passed = 0;
let failed = 0;

function check(cond, label, detail = '') {
  if (cond) {
    console.log('PASS  ' + label);
    passed++;
  } else {
    console.error('FAIL  ' + label + (detail ? ' :: ' + detail : ''));
    failed++;
  }
}

const sched = {
  cpm: (p) => engineApi.cpm(p),
  levelAsync: async (order, p) => engineApi.airl(p, order),
};
const project = buildBlueprint('epci-ti');
const cpm = sched.cpm(project);
assert.equal(cpm.ok, true, 'EPCI blueprint CPM must solve cleanly');

// 1. Verify stale roster.hermes_only is gone from MentionInput.jsx
const mentionSrc = fs.readFileSync(path.join(__dirname, '../src/views/MentionInput.tsx'), 'utf8');
check(!mentionSrc.includes('roster.hermes_only'), 'MentionInput.jsx removed stale roster.hermes_only badge');
check(mentionSrc.includes('richAtQuery') && mentionSrc.includes('splitRichAtMentions'), 'MentionInput.jsx wired to richContextPills.ts');

// 2. Rich mention groups (#activity, #wbs, #resource)
const groups = buildSimpleMentionGroups(project);
check(groups.activity.length >= 10, `buildSimpleMentionGroups builds activity list (${groups.activity.length})`);
check(groups.wbs.length >= 2, `buildSimpleMentionGroups builds WBS list (${groups.wbs.length})`);
check(groups.resource.length >= 1, `buildSimpleMentionGroups builds resource list (${groups.resource.length})`);

// 3. Rich @-context candidates (@specialist, @scenario, @run)
const sampleScenarios = [{ id: 'sc_bl1', name: 'Recovery Plan A', valueEval: { finishWd: 92 } }];
const sampleBlocks = [{
  id: 'blk_123456',
  kind: 'playbook',
  createdAt: 1000,
  updatedAt: 1000,
  elapsedMs: 42,
  inputSummary: 'Check & Fix Logic',
  inputPills: [],
  title: 'Check & Fix Logic',
  summary: 'Proposed 2 links',
  engine: 'Local Engine',
  status: 'done',
  collapsed: false,
  steps: [],
  sources: [],
  proposal: null,
  rollbackSnapshot: null,
  rerunSpec: { mode: 'playbook', playbookId: 'pb-logic' },
}];
const allAt = buildRichAtCandidates({ query: '', scenarios: sampleScenarios, blocks: sampleBlocks });
check(allAt.some((c) => c.pillKind === 'specialist' && c.id === 'risk-analyst'), '@ picker includes @risk-analyst specialist');
check(allAt.some((c) => c.pillKind === 'scenario' && c.id === 'scenario:sc-bl1'), '@ picker includes @scenario:sc-bl1');
check(allAt.some((c) => c.pillKind === 'run' && c.id === 'run:blk_123456'), '@ picker includes @run:blk_123456');
check(richAtQuery('check @scenario:sc') === 'scenario:sc', 'richAtQuery extracts colon-namespaced @scenario query');
check(applyRichAtPick('check @scen', 'scenario:sc-bl1') === 'check @scenario:sc-bl1 ', 'applyRichAtPick inserts atomic @scenario token');

// 4. All 6 atomic pill types parsed & resolved
const firstAct = project.activities[0];
const firstWbs = firstAct.wbs;
const firstRes = project.resources[0];
const richPrompt = `@risk-analyst @optimiser inspect #${firstAct.id} #"${firstWbs}" #${firstRes.id} vs @scenario:sc-bl1 and @run:blk_123456 `;
const pills = extractRichPills(richPrompt, { project, scenarios: sampleScenarios, blocks: sampleBlocks });
const kinds = new Set(pills.map((p) => p.kind));
for (const k of ['activity', 'wbs', 'resource', 'scenario', 'run', 'specialist']) {
  check(kinds.has(k), `extractRichPills detects ${k} pill`);
}
const splitSegs = splitRichAtMentions(richPrompt, ['scenario:sc-bl1', 'run:blk_123456']);
check(splitSegs.filter((s) => s.type === 'agent').length === 4, `splitRichAtMentions produces 4 atomic @ pills (got ${splitSegs.filter((s) => s.type === 'agent').length})`);
const resolved = resolvePromptContext(richPrompt, { project, scenarios: sampleScenarios, blocks: sampleBlocks });
check(resolved.specialistIds.length === 2 && resolved.specialistIds.includes('risk-analyst') && resolved.specialistIds.includes('optimiser'), 'resolvePromptContext extracts parallel specialist IDs');
check(resolved.activities.length === 1 && resolved.resources.length === 1 && resolved.scenarios.length === 1 && resolved.runs.length === 1, 'resolvePromptContext resolves activity, resource, scenario, and run');

// 5. Full uncompressed Activity Diff Table (must NOT truncate to 5 or 8!)
const modified = JSON.parse(JSON.stringify(project));
for (let i = 0; i < Math.min(14, modified.activities.length); i++) {
  modified.activities[i].dur = (modified.activities[i].dur || 5) + 3;
}
const modCpm = sched.cpm(modified);
const fullDiff = buildFullDiffRows({ beforeProject: project, beforeCpm: cpm, afterProject: modified, afterCpm: modCpm });
const durRows = fullDiff.filter((r) => r.field === 'Duration');
check(durRows.length === Math.min(14, modified.activities.length), `buildFullDiffRows preserves all ${durRows.length} duration diffs (no 5-row truncation)`);

// 6. Per-block snapshot rollback (NEVER calls unsafe global app.undo())
let undoCalls = 0;
let forceUpdates = 0;
const mockApp = {
  project: JSON.parse(JSON.stringify(project)),
  baseline: cpm,
  leveled: null,
  order: project.activities.map((a) => a.id),
  state: { startDate: '2026-06-15' },
  schedule: () => sched,
  undo: () => { undoCalls++; },
  forceUpdate: () => { forceUpdates++; },
};
const targetActId = mockApp.project.activities[1].id;
const origDur1 = mockApp.project.activities[1].dur;
const otherActId = mockApp.project.activities[2].id;
const origDur2 = mockApp.project.activities[2].dur;

const applyRes = applyBlockProposalToApp(mockApp, { kind: 'tia', actId: targetActId, delta: 10 });
check(applyRes.ok && Boolean(applyRes.snapshot), 'applyBlockProposalToApp captures snapshot before mutating');
check(mockApp.project.activities[1].dur === origDur1 + 10, `applyBlockProposalToApp applied +10d to ${targetActId}`);

// Intervening manual edit after block 1 applied
mockApp.project.activities[2].dur = origDur2 + 25;
check(mockApp.project.activities[2].dur === origDur2 + 25, `Intervening edit changed ${otherActId} duration`);

// Per-block rollback restores exact checkpoint of block 1 without touching app.undo()
const rbOk = restoreBlockSnapshot(mockApp, applyRes.snapshot);
check(rbOk, 'restoreBlockSnapshot succeeded');
check(undoCalls === 0, `Per-block rollback NEVER called unsafe global app.undo() (calls=${undoCalls})`);
check(mockApp.project.activities[1].dur === origDur1, `Checkpoint restored ${targetActId} to ${origDur1}d`);
check(mockApp.project.activities[2].dur === origDur2, `Checkpoint restored ${otherActId} to exact pre-block state (${origDur2}d)`);
check(forceUpdates >= 2, 'app.forceUpdate() notified UI on apply & rollback');

// 7. Thread persistence (serialize/deserialize + merge + hosted org record sync)
const blockWithSnap = {
  ...sampleBlocks[0],
  status: 'applied',
  rollbackSnapshot: captureBlockSnapshot(mockApp),
  proposal: {
    title: 'Test Proposal',
    summary: 'Full diff test',
    sources: [targetActId],
    changes: durRows.map((r) => ({ actId: r.actId, name: r.name, change: r.change })),
    diffRows: durRows,
    applyPlan: { kind: 'tia', actId: targetActId, delta: 10 },
  },
};
const ser = serializeThread('proj-1', [blockWithSnap]);
const deser = deserializeThread(JSON.stringify(ser));
check(deser.length === 1 && deser[0].proposal.diffRows.length === durRows.length, 'Thread serialization preserves full diffRows');
check(Boolean(deser[0].rollbackSnapshot && deser[0].rollbackSnapshot.project), 'Thread serialization preserves applied block rollbackSnapshot');
const merged = mergeThreads(deser, [{ ...sampleBlocks[0], id: 'blk_remote', createdAt: 500, updatedAt: 500 }]);
check(merged.length === 2 && merged[0].id === 'blk_remote', 'mergeThreads merges local + remote blocks ordered by createdAt');

const recordStore = new Map();
const mockFetch = async (url, init = {}) => {
  const m = (init.method || 'GET').toUpperCase();
  if (m === 'PUT') {
    const body = JSON.parse(init.body);
    recordStore.set(url.split('?')[0], body.data);
    return { status: 200, ok: true, json: async () => ({ ok: true }) };
  }
  const hit = recordStore.get(url.split('?')[0]);
  return { status: 200, ok: true, json: async () => (hit ? { data: hit } : { missing: true }) };
};
const savedOk = await saveOrgThread(7, 'proj-1', [blockWithSnap], mockFetch);
const loadedRemote = await loadOrgThread(7, 'proj-1', mockFetch);
check(savedOk && loadedRemote.length === 1 && loadedRemote[0].id === blockWithSnap.id, 'Hosted org record save/load sync works cleanly');

// 8. Share / Copy formatter
const shareText = formatBlockForShare(blockWithSnap);
check(shareText.includes('| ID | Activity | Field | Before | After | Delta |') && shareText.includes(durRows[durRows.length - 1].actId), 'formatBlockForShare includes full markdown diff table');

// 9. Parallel multi-specialist dispatch on cloned schedule snapshots
const snapshotBeforeParallel = JSON.stringify(project);
const progressSnapshots = [];
const parallelRes = await runParallelSpecialists({
  specialistIds: ['risk-analyst', 'optimiser', 'assurance-agent'],
  project,
  cpm,
  schedule: sched,
  order: project.activities.map((a) => a.id),
  startISO: '2026-06-15',
  prompt: 'Assess delay risks, fix open ends, and level resource overloads',
  onUpdate: (runs) => progressSnapshots.push(runs.map((r) => `${r.agentId}:${r.status}`)),
});
check(JSON.stringify(project) === snapshotBeforeParallel, 'Parallel dispatch NEVER mutates live base project');
check(parallelRes.runs.length === 3 && parallelRes.runs.every((r) => r.status === 'done'), 'All 3 parallel specialists completed cleanly');
check(parallelRes.runs.every((r) => r.elapsedMs >= 1), 'Every specialist recorded positive elapsedMs');
check(progressSnapshots.length >= 2, `Parallel dispatch emitted live status updates (${progressSnapshots.length})`);
check(parallelRes.unifiedDiffRows.length > 0, `Unified diff review computed ${parallelRes.unifiedDiffRows.length} row(s)`);

// 10. Conflict detection & agent include toggle in unified diff
const fakeRuns = [
  {
    agentId: 'risk-analyst', agentName: 'Risk Analyst', domain: 'Risk', status: 'done',
    startedAt: 1, elapsedMs: 12, summary: '+10d on A1', sources: [targetActId],
    diffRows: [{ actId: targetActId, name: 'Act 1', field: 'Duration', before: '5d', after: '15d', delta: '+10d', change: 'Duration 5d -> 15d', agentId: 'risk-analyst' }],
    proposal: { title: 'TIA', summary: '+10d', sources: [targetActId], changes: [], diffRows: [], applyPlan: { kind: 'tia', actId: targetActId, delta: 10 } },
    included: true,
  },
  {
    agentId: 'editor', agentName: 'Schedule Editor', domain: 'Edit', status: 'done',
    startedAt: 1, elapsedMs: 8, summary: '+5d on A1', sources: [targetActId],
    diffRows: [{ actId: targetActId, name: 'Act 1', field: 'Duration', before: '5d', after: '10d', delta: '+5d', change: 'Duration 5d -> 10d', agentId: 'editor' }],
    proposal: { title: 'Edit', summary: '+5d', sources: [targetActId], changes: [], diffRows: [], applyPlan: { kind: 'tia', actId: targetActId, delta: 5 } },
    included: true,
  },
];
const conflictRes = buildUnifiedParallelProposal({
  baseProject: project, baseCpm: cpm, runs: fakeRuns, schedule: sched, order: [], startISO: '2026-06-15',
});
check(conflictRes.conflicts.length === 1 && conflictRes.conflicts[0].actId === targetActId, 'buildUnifiedParallelProposal detects multi-specialist edit conflicts');
fakeRuns[1].included = false;
const resolvedConflictRes = buildUnifiedParallelProposal({
  baseProject: project, baseCpm: cpm, runs: fakeRuns, schedule: sched, order: [], startISO: '2026-06-15',
});
check(resolvedConflictRes.conflicts.length === 0, 'Unchecking conflicting specialist clears conflict cleanly');

// 11. STALE-01: an applied progress roll-up must be visible to every effectivePct() reader.
// The old writer touched the raw `pct` field only, leaving status/remain untouched, so the shown percent never
// moved and the same "0% -> 100%" proposal re-rendered forever. All apply paths now route through the canonical
// progress writer (rollupProgressEdits), and the proposal generators read the canonical percent.
const {
  effectivePct: modelEffectivePct,
  effectiveRemainingDur,
  normalizeStatus,
} = await import('../src/analysis/progress/progressModel.ts');
const { rollupProgressEdits, applyProgressUpdates } = await import('../src/workspace/logic/simpleProgress.ts');

// A legacy record whose only percent claim sits in the orphan raw field: exactly what the old writer produced.
const staleFixture = () => {
  const p = JSON.parse(JSON.stringify(project));
  p.dataDate = 20;
  p.activities = p.activities.slice(0, 6).map((a, i) => {
    const copy = { ...a };
    delete copy.pct; delete copy.pctComplete; delete copy.percentComplete; delete copy.phys; delete copy.p6;
    if (i < 2) { copy.status = 'Active'; copy.remain = copy.dur; copy.remDur = copy.dur; }
    else { copy.status = 'NotStart'; }
    return copy;
  });
  return p;
};
check(modelEffectivePct({ dur: 10, status: 'Active', remain: 10, pct: 100 }) === 0,
  'regression baseline: an orphan raw pct field cannot move the displayed percent (the STALE-01 mechanism)');

const rollFixture = staleFixture();
const rollApp = {
  project: rollFixture,
  baseline: null, leveled: null, order: [], state: { startDate: '2026-06-15' },
  schedule: () => sched, save: () => {}, snapUndo: () => {}, forceUpdate: () => {},
};
const faId = rollFixture.activities[0].id;
const fbId = rollFixture.activities[1].id;
const fcId = rollFixture.activities[2].id;
const fbDur = rollFixture.activities[1].dur;
const progApplyRes = applyBlockProposalToApp(rollApp, {
  kind: 'progress',
  edits: [{ actId: faId, toPct: 100 }, { actId: fbId, toPct: 20 }],
});
// commitSimpleProject clones before mutating: re-read the rows from the live project afterwards.
const fa = rollApp.project.activities.find((a) => a.id === faId);
const fb = rollApp.project.activities.find((a) => a.id === fbId);
const fc = rollApp.project.activities.find((a) => a.id === fcId);
check(progApplyRes.ok, 'applyBlockProposalToApp accepts a progress roll-up plan');
check(fa.status === 'Complete' && fa.done === true && fa.pct === 100 && fa.remain === 0 && fa.remDur === 0,
  'a 100% roll-up writes the full canonical record (status/done/pct/remain), never an orphan field');
check(modelEffectivePct(fa) === 100, 'the completed activity reads back 100% on every canonical reader');
check(fb.status === 'Active' && fb.pct === 20 && fb.pctComplete === 20 && fb.percentComplete === 20,
  'a partial roll-up moves every percent alias together');
// CP_Drtn reads the percent back through the rounded remaining days, so a 20% row on an N-day activity shows
// (N - round(N x 0.8)) / N - what matters is that the applied roll-up moved the number off zero at all.
check(modelEffectivePct(fb) > 0 && modelEffectivePct(fb) < 100 && effectiveRemainingDur(fb) === Math.max(1, Math.round(fbDur * 0.8)),
  'the partial activity shows its new percent and remaining duration immediately (metric cards react)');
check(fc.status === 'NotStart' && fc.pct === undefined && modelEffectivePct(fc) === 0, 'untouched activities stay untouched');

const rolled = rollupProgressEdits(staleFixture(), [{ actId: fbId, toPct: 50 }]);
const rolledB = (rolled && rolled.activities || []).find((a) => a.id === fbId);
check(rolledB && rolledB.pct === 50 && rolledB.pctComplete === 50 && modelEffectivePct(rolledB) === 50,
  'rollupProgressEdits converts proposal rows into the same canonical per-activity patch');
const zeroRow = rollupProgressEdits(staleFixture(), [{ actId: faId, toPct: 0 }]);
check(zeroRow.activities[0].status === 'NotStart', 'rolling back to 0% restores NotStart');
const directMap = applyProgressUpdates(staleFixture(), { [fcId]: { pct: 100 } }, 20);
check(directMap.activities[2].status === 'Complete' && directMap.dataDate === 20,
  'applyProgressUpdates stays the single underlying writer for direct map edits');

const chatStoreSrc = fs.readFileSync(path.join(__dirname, '../src/views/simple/chatBlockStore.ts'), 'utf8');
const workbenchSrc = fs.readFileSync(path.join(__dirname, '../src/views/simple/SimpleWorkbench.tsx'), 'utf8');
const specialistsSrc = fs.readFileSync(path.join(__dirname, '../src/views/simple/parallelSpecialists.ts'), 'utf8');
const opsSrc = fs.readFileSync(path.join(__dirname, '../src/views/simple/simpleProposalOps.ts'), 'utf8');
for (const [name, src] of [['chatBlockStore', chatStoreSrc], ['SimpleWorkbench', workbenchSrc], ['parallelSpecialists', specialistsSrc], ['simpleProposalOps', opsSrc]]) {
  check(src.includes('rollupProgressEdits'), `${name} routes progress applies through the canonical writer`);
  check(!/a\.pct = e\.toPct/.test(src), `${name} no longer writes an orphan raw pct field on apply`);
}
const playbooksSrc = fs.readFileSync(path.join(__dirname, '../src/agent/simplePlaybooks.ts'), 'utf8');
check(playbooksSrc.includes('Math.round(effectivePct(a))') && !playbooksSrc.includes('Number(a.pct || 0)'),
  'the Update Progress proposal quotes the displayed percent, never an orphan field');
const runnerSrc = fs.readFileSync(path.join(__dirname, '../src/views/simple/workflowRunner.ts'), 'utf8');
check(runnerSrc.includes('sum + effectivePct(a)') && !runnerSrc.includes('Number(a.pct || 0)'),
  'the cadence period line averages the canonical percent');

console.log(`\nSUMMARY: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
