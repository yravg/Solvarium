import assert from 'node:assert/strict';
import {
  normalizeProviders,
  permissionsFromServer,
  permissionsToServer,
  isDoctorPass,
  filterRunnableSpecialists,
  PERSONAL_BOT_IDS,
} from '../src/workspace/windows/f215Model.js';
import {
  parseMarkdownBlocks,
  tableToTsv,
  extractActivityIds,
  buildAutocomplete,
  inferDryRunOps,
  parseSseChunk,
  estimateTokens,
  formatTokenCount,
} from '../src/workspace/windows/f217Model.js';
import { AI_AGENTS_ITEMS, getModernAiAgentsItems } from '../src/workspace/p6mode/actionsAiAgents.js';

// 1. F215 provider normalization supports both Rust object map and array
const fromMap = normalizeProviders({
  ollama: { connected: true, model: 'qwen4-35b', models: ['qwen4-35b', 'llama3.3:8b'] },
  claude: { keySet: true, keyHint: 'sk-a…9f2a', model: 'claude-sonnet-4-6' },
});
const ol = fromMap.find((p) => p.id === 'ollama');
assert.equal(ol.status, 'connected');
assert.ok(ol.models.includes('qwen4-35b'));
const cl = fromMap.find((p) => p.id === 'claude');
assert.equal(cl.keySet, true);
assert.equal(cl.keyHint, 'sk-a…9f2a');

// 2. Permissions round-trip with Rust allow/ask/deny arrays
const srvPerm = {
  defaultMode: 'ask',
  sandboxPolicy: 'strict',
  allow: ['read_schedule', 'export_file'],
  ask: ['query_cpm', 'apply_schedule_edit'],
  deny: ['delete_activity', 'read_personal_hermes_profiles', 'export_api_keys'],
};
const uiPerm = permissionsFromServer(srvPerm);
assert.equal(uiPerm.rules.read, 'allow');
assert.equal(uiPerm.rules.cpm, 'ask');
assert.equal(uiPerm.rules.delete, 'deny');
const back = permissionsToServer({ ...uiPerm, rules: { ...uiPerm.rules, cpm: 'allow' } });
assert.ok(back.allow.includes('query_cpm'));
assert.ok(back.deny.includes('read_personal_hermes_profiles'));

// 3. Doctor result normalization (Rust lowercase 'pass'/'fail' and legacy 'Pass'/'Fail')
assert.equal(isDoctorPass({ result: 'pass' }), true);
assert.equal(isDoctorPass({ result: 'fail' }), false);
assert.equal(isDoctorPass({ res: 'Pass' }), true);

// 4. Roster clean-room invariant: 10 runnable specialists, 0 personal bots
const specs = filterRunnableSpecialists();
assert.equal(specs.length, 10);
for (const s of specs) {
  assert.equal(PERSONAL_BOT_IDS.has(s.id), false);
  assert.equal(s.inApp, true);
}

// 5. F217 markdown table + TSV + activity ID extraction
const sampleProject = {
  activities: [
    { id: 'HLP-ENG-110', name: 'Detail Engineering', dur: 14 },
    { id: 'HLP-FAB-204', name: 'Topside Fabrication', dur: 25 },
    { id: 'HLP-MS-210', name: 'Topside Lift Readiness', dur: 0 },
  ],
};
const md = 'Driving path:\n\n| Activity ID | Name | Dur |\n|---|---|---|\n| HLP-ENG-110 | Detail Engineering | 14d |\n| HLP-FAB-204 | Topside Fabrication | 25d |';
const blocks = parseMarkdownBlocks(md);
assert.equal(blocks.length, 2);
assert.equal(blocks[1].type, 'table');
assert.equal(tableToTsv(blocks[1].headers, blocks[1].rows), 'Activity ID\tName\tDur\nHLP-ENG-110\tDetail Engineering\t14d\nHLP-FAB-204\tTopside Fabrication\t25d');
const ids = extractActivityIds(md, sampleProject);
assert.deepEqual(ids, ['HLP-ENG-110', 'HLP-FAB-204']);

// 6. Autocomplete (/ playbooks and @ activities + specialists)
const slashAc = buildAutocomplete('/what', [], sampleProject);
assert.equal(slashAc.trigger, '/');
assert.ok(slashAc.items.some((i) => i.id === 'what-if-options'));
const atAc = buildAutocomplete('check @HLP', [], sampleProject);
assert.equal(atAc.trigger, '@');
assert.ok(atAc.items.some((i) => i.id === 'HLP-FAB-204'));
const specAc = buildAutocomplete('@sched', [], sampleProject);
assert.ok(specAc.items.some((i) => i.id === 'schedule-analyst'));

// 7. Dry-run op inference & SSE parsing
const ops = inferDryRunOps('crash HLP-FAB-204 by 5d', sampleProject, 'HLP-MS-210');
assert.deepEqual(ops, [{ op: 'set_duration', activityId: 'HLP-FAB-204', dur: 20 }]);
const sse = parseSseChunk('event: tool_done\ndata: {"kind":"read_schedule","status":"done"}\n\nevent: token\ndata: {"delta":"ok"}\n\n');
assert.equal(sse.events.length, 2);
assert.equal(sse.events[0].event, 'tool_done');
assert.equal(sse.events[1].data.delta, 'ok');

// 8. Token estimation & AI Agents menu (7 items)
assert.ok(formatTokenCount(estimateTokens('hello world', true, sampleProject)).includes('tokens'));
assert.equal(AI_AGENTS_ITEMS.length, 7);
assert.equal(getModernAiAgentsItems().length, 7);

console.log('test-wave-c-agents: all passed');
