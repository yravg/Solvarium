import { mkdtempSync, existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { workspace, BridgeError, validate } from '../../server/bridge/core.mjs';
import { solvBridge } from '../../server/bridge/index.mjs';
import { createMcpHandler } from '../../server/bridge/mcp.mjs';
import { P6_CRUD_TOOL_NAMES } from '../../server/bridge/p6CrudTools.mjs';
import { CHANGES_SCHEMA } from '../../server/bridge/changesApply.mjs';
import { PLAYBOOKS } from '../../server/bridge/playbooks.mjs';
import { MCP_CLIENTS, buildClientSnippet, writeClientConfig } from '../../server/bridge/connectCli.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };
const errCode = async (fn) => { try { await fn(); return 'none'; } catch (e) { return e instanceof BridgeError ? e.code : 'err:' + e.message; } };

const dir = mkdtempSync(join(tmpdir(), 'solv-p6crud-'));
const ws = workspace(join(dir, 'ws'));
const b = solvBridge({ ws, log: join(dir, 'bridge.log') });
const ctx = { write: false, remote: false };
const call = (t, a = {}) => b.call(t, a, ctx);

try {
  console.log('— P6 CRUD bridge coverage & schemas —');
  const expectedTools = [
    ...P6_CRUD_TOOL_NAMES,
    'solv.changes.apply',
    'solv.playbook.list',
    'solv.playbook.get',
  ];
  const listed = b.list(ctx);
  const byName = new Map(listed.map(t => [t.name, t]));
  ok(P6_CRUD_TOOL_NAMES.length >= 18, '18+ granular P6 CRUD tools defined');
  ok(expectedTools.every(n => byName.has(n)), 'all 21 Wave 4 tools registered in bridge catalog');
  ok(expectedTools.every(n => {
    const t = byName.get(n);
    return t && t.inputSchema && t.inputSchema.type === 'object' && t.inputSchema.additionalProperties === false && t.outputSchema && t.outputSchema.type === 'object';
  }), 'every Wave 4 tool has strict inputSchema and outputSchema');

  console.log('— granular P6 CRUD tools —');
  const imp = await call('solv.project.import', { dataset: 'construction' });
  const pid = imp.id;
  const proj = await call('solv.project.get', { project: pid, limit: 50 });
  const a0 = proj.activities[0];
  const a1 = proj.activities[1];
  const res0 = proj.resources[0];
  const cal0 = proj.calendars[0];

  const setRes = await call('solv.activity.set', { project: pid, activity: a1.id, dur: 9, notes: 'Updated via CRUD', udf: { discipline: 'Piping' } });
  ok(setRes.activity === a1.id && setRes.changes.some(c => c.field === 'dur' && c.after === 9), 'solv.activity.set updates duration, notes, and UDF');

  const addRes = await call('solv.activity.add', { project: pid, id: 'P6-NEW-1', name: 'Hydrotest Loop', dur: 4, preds: [{ id: a0.id, type: 'FS', lag: 1 }] });
  ok(addRes.activity === 'P6-NEW-1' && addRes.activities === imp.activities + 1, 'solv.activity.add adds activity with predecessor');

  const addRes2 = await call('solv.activity.add', { project: pid, id: 'P6-NEW-2', name: 'Flush Loop', dur: 3, preds: [{ id: 'P6-NEW-1', type: 'FS', lag: 0 }] });
  ok(addRes2.activity === 'P6-NEW-2', 'solv.activity.add adds successor for dissolve test');

  const disRes = await call('solv.activity.dissolve', { project: pid, activity: 'P6-NEW-1' });
  ok(disRes.dissolved === 'P6-NEW-1' && disRes.addedLinks >= 1, 'solv.activity.dissolve re-links predecessor to successor');

  const delRes = await call('solv.activity.delete', { project: pid, activity: 'P6-NEW-2' });
  ok(delRes.deleted === 'P6-NEW-2' && delRes.activities === imp.activities, 'solv.activity.delete removes activity cleanly');

  const assignAdd = await call('solv.assignment.add', { project: pid, activity: a0.id, resource: res0.id, units: 2, curve: 'BELL' });
  ok(assignAdd.assignment.units === 2 && assignAdd.assignment.curve === 'BELL', 'solv.assignment.add assigns resource with curve');

  const assignSet = await call('solv.assignment.set', { project: pid, activity: a0.id, resource: res0.id, units: 3, curve: 'TRAP', lag: 0.5, rateSource: 'override' });
  ok(assignSet.assignment.units === 3 && assignSet.assignment.curve === 'TRAP' && assignSet.assignment.rateSource === 'override', 'solv.assignment.set updates units, curve, lag, rateSource');

  const assignRem = await call('solv.assignment.remove', { project: pid, activity: a0.id, resource: res0.id });
  ok(assignRem.removed === true, 'solv.assignment.remove deletes assignment');

  const calDay = await call('solv.calendar.day', { project: pid, calendar: cal0, date: '2024-07-18', working: false });
  ok(calDay.working === false && calDay.exceptions.includes(calDay.dayOffset), 'solv.calendar.day adds non-working holiday exception');

  const calWd = await call('solv.calendar.weekday', { project: pid, calendar: cal0, weekday: 'sat', working: true });
  ok(calWd.working === true && calWd.week[5] === 1, 'solv.calendar.weekday toggles Saturday working rule');

  const stepAdd = await call('solv.step.add', { project: pid, activity: a1.id, stepId: 'ST-1', name: 'Fit-up', weight: 2, pctComplete: 50 });
  ok(stepAdd.step.id === 'ST-1' && stepAdd.weightedPct === 50, 'solv.step.add adds weighted step');

  const stepSet = await call('solv.step.set', { project: pid, activity: a1.id, stepId: 'ST-1', complete: true });
  ok(stepSet.step.complete === true && stepSet.weightedPct === 100, 'solv.step.set completes step and updates weightedPct');

  const stepDel = await call('solv.step.delete', { project: pid, activity: a1.id, stepId: 'ST-1' });
  ok(stepDel.deleted === 'ST-1' && stepDel.steps === 0, 'solv.step.delete removes step');

  const progUp = await call('solv.progress.update', { project: pid, activity: a1.id, status: 'in_progress', remDur: 4, pctComplete: 55, actStart: '2024-07-16' });
  ok(progUp.progress.remDur === 4 && progUp.progress.pctComplete === 55, 'solv.progress.update updates status, remDur, pctComplete, actStart');

  const applyAct = await call('solv.progress.applyactuals', { project: pid, dataDate: '2024-07-22' });
  ok(applyAct.dataDate === '2024-07-22' && applyAct.updatedCount >= 1, 'solv.progress.applyactuals advances dataDate and updates tasks');

  const blAssign = await call('solv.baseline.assign', { project: pid, slot: 'project', baselineId: 'BL-00', snapshot: true, name: 'Contract Baseline' });
  ok(blAssign.slots.project === 'BL-00', 'solv.baseline.assign snapshots and assigns project baseline slot');

  const blList = await call('solv.baseline.list', { project: pid });
  ok(blList.baselines.length === 1 && blList.slots.project === 'BL-00', 'solv.baseline.list returns stored baselines and slots');

  await call('solv.activity.set', { project: pid, activity: a1.id, dur: 11 });
  const blUpDry = await call('solv.baseline.update', { project: pid, baselineId: 'BL-00', dryRun: true });
  ok(blUpDry.dryRun === true && blUpDry.modified >= 1, 'solv.baseline.update dryRun previews modified activities');
  const blUpCommit = await call('solv.baseline.update', { project: pid, baselineId: 'BL-00', dryRun: false });
  ok(blUpCommit.dryRun === false && blUpCommit.modified >= 1, 'solv.baseline.update commits selective update');

  const gcRes = await call('solv.globalchange.run', {
    project: pid,
    name: 'Bump short tasks',
    where: [{ field: 'dur', op: 'gt', value: 0 }],
    then: [{ field: 'priority', op: 'set', value: 75 }],
    dryRun: false,
  });
  ok(gcRes.matched >= 1 && gcRes.updated >= 1, 'solv.globalchange.run evaluates where/then across activities');

  console.log('— transactional solv.changes.apply (solvarium-changes/1) —');
  const dryBatch = await call('solv.changes.apply', {
    project: pid,
    schema: CHANGES_SCHEMA,
    dryRun: true,
    recalculate: true,
    note: 'Weekly update dry-run',
    operations: [
      { op: 'progress.update', params: { activity: a1.id, remDur: 3, pctComplete: 70 }, meta: 'weekly-update-u14' },
      { op: 'assignment.set', params: { activity: a1.id, resource: res0.id, units: 2, curve: 'TRAP', lag: 0.5, rateSource: 'override' }, meta: 'night-shift-plan' },
      { op: 'baseline.update', params: { baselineId: 'BL-00', dryRun: false }, meta: 'bl01-sync' },
      { op: 'globalchange.run', params: { name: 'Priority check', where: [{ field: 'id', op: 'eq', value: a1.id }], then: [{ field: 'priority', op: 'set', value: 80 }] }, meta: 'gc-batch-04' },
    ],
  });
  ok(dryBatch.dryRun === true && dryBatch.committed === false && dryBatch.operationCount === 4 && dryBatch.diffs.length === 4, 'solv.changes.apply --dry-run previews all 4 ops without committing');
  ok(dryBatch.diffs[0].meta === 'weekly-update-u14' && dryBatch.recalculated === true && dryBatch.beforePlan && dryBatch.afterPlan, 'dry-run preserves meta provenance and computes before/after CPM plan');

  const beforeRollback = ws.load(pid).project;
  const badCode = await errCode(() => call('solv.changes.apply', {
    project: pid,
    dryRun: false,
    operations: [
      { op: 'activity.set', params: { activity: a1.id, dur: 99 }, meta: 'op1-should-rollback' },
      { op: 'activity.set', params: { activity: 'DOES-NOT-EXIST', dur: 5 }, meta: 'op2-fails' },
    ],
  }));
  ok(badCode === 'not_found' && ws.load(pid).project === beforeRollback, 'atomic all-or-nothing rollback leaves staged project 100% untouched on mid-batch error');

  const rawBatch = await call('solv.changes.apply', {
    project: pid,
    dryRun: false,
    recalculate: false,
    note: 'Raw mode commit',
    operations: [
      { op: 'progress.update', params: { activity: a1.id, remDur: 3, pctComplete: 70 }, meta: 'raw-meta-1' },
    ],
  });
  ok(rawBatch.committed === true && rawBatch.recalculated === false && rawBatch.afterPlan === null, 'solv.changes.apply --recalculate false commits in raw mode without CPM');
  const savedRec = ws.load(pid);
  ok(Array.isArray(savedRec.provenance) && savedRec.provenance.length === 1 && savedRec.provenance[0].operations[0].meta === 'raw-meta-1', 'provenance log persisted on staged project record');

  console.log('— structured playbooks (solv.playbook.list / get) —');
  const pbList = await call('solv.playbook.list');
  const requiredIds = ['build', 'update', 'lookahead', 'audit', 'critical-path', 'delay-recovery', 'earned-value', 'resource-review', 'what-if', 'narrative', 'schedule-check'];
  ok(pbList.count === PLAYBOOKS.length && pbList.count >= 11 && requiredIds.every(id => pbList.playbooks.some(p => p.id === id)), 'solv.playbook.list returns all 11 required playbooks');
  const pbWeekly = await call('solv.playbook.get', { id: 'weekly-update' });
  ok(pbWeekly.id === 'update' && pbWeekly.steps.length >= 4 && pbWeekly.markdown.includes('solv.changes.apply'), 'solv.playbook.get resolves weekly-update alias with ordered steps and markdown');
  ok(PLAYBOOKS.every(pb => pb.steps.every(s => byName.has(s.tool))), 'every tool referenced inside all 11 playbooks is registered in the bridge');
  ok(await errCode(() => call('solv.playbook.get', { id: 'no-such-playbook' })) === 'not_found', 'solv.playbook.get returns not_found for unknown id');

  console.log('— MCP protocol & connectCli —');
  const h = createMcpHandler(b, ctx);
  await h.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
  const mcpTools = (await h.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).result.tools;
  ok(expectedTools.every(n => mcpTools.some(t => t.name === n)), 'MCP tools/list exposes all 21 Wave 4 tools');
  const mcpPb = await h.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'solv.playbook.list', arguments: {} } });
  ok(!mcpPb.result.isError && mcpPb.result.structuredContent.count === PLAYBOOKS.length, 'MCP tools/call executes solv.playbook.list');

  ok(MCP_CLIENTS.length === 5 && MCP_CLIENTS.every(c => buildClientSnippet(c.id).length > 10), 'connectCli builds valid config snippets for all 5 MCP clients');
  const cfgFile = join(dir, 'claude_desktop_config.json');
  writeFileSync(cfgFile, JSON.stringify({ mcpServers: { existing: { command: 'echo' } } }, null, 2));
  const written = writeClientConfig('claude-desktop', cfgFile, { timestamp: '2026-12-16T10:00:00Z' });
  ok(written.backupPath && existsSync(written.backupPath), 'writeClientConfig creates timestamped backup before overwriting');
  const merged = JSON.parse(readFileSync(cfgFile, 'utf8'));
  ok(merged.mcpServers.existing && merged.mcpServers.solvarium, 'writeClientConfig merges solvarium entry while preserving existing servers');

  const tomlFile = join(dir, 'config.toml');
  writeFileSync(tomlFile, 'model = "gpt-5"\n');
  const writtenToml = writeClientConfig('codex', tomlFile, { timestamp: '2026-12-16T10:00:00Z' });
  ok(writtenToml.backupPath && readFileSync(tomlFile, 'utf8').includes('[mcp_servers.solvarium]'), 'writeClientConfig writes Codex TOML config with backup');
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
