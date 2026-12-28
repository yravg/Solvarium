// Unit & Rust-binary integration test for OPS Pack 2 Desktop MCP Server (`solvarium-mcp`) and TypeScript Safety Switches model.
// Usage: node scripts/test-desktop-mcp.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as M from '../src/views/mcp/mcpTypes.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..');
const REPO = path.resolve(APP, '..');
const ext = process.platform === 'win32' ? '.exe' : '';
const BIN = path.join(REPO, 'engine-rs', 'target', 'release', `solvarium-mcp${ext}`);

let pass = 0;
let fail = 0;
const ok = (cond, msg) => {
  if (cond) pass++;
  else fail++;
  console.log((cond ? '  ✓ ' : '  ✗ ') + msg);
};

console.log('TypeScript Safety Switches model (mcpTypes.ts)');
{
  const def = M.defaultMcpSafetyState();
  ok(def.mode === 'read-only', 'default safety mode is read-only');
  ok(def.client === 'claude-desktop', 'default client target is claude-desktop');
  ok(M.DESKTOP_MCP_TOOLS.length === 7, 'catalog lists all 7 core Rust MCP tools');

  ok(M.evaluateToolPolicy('read-only', 'read').allowed === true, 'read-only allows read tools');
  ok(M.evaluateToolPolicy('read-only', 'propose').allowed === false, 'read-only blocks propose tools');
  ok(M.evaluateToolPolicy('read-only', 'apply').allowed === false, 'read-only blocks apply tools');
  ok(M.evaluateToolPolicy('propose-only', 'propose').allowed === true, 'propose-only allows propose tools');
  ok(M.evaluateToolPolicy('propose-only', 'apply').allowed === false, 'propose-only blocks apply tools');
  ok(M.evaluateToolPolicy('apply', 'apply').allowed === true, 'apply allows validated mutations');

  const dirty = M.sanitizeMcpSafetyState({
    mode: 'bogus-mode',
    client: 'unknown-client',
    binaryPath: '  /custom/solvarium-mcp ',
    schedulePath: '/tmp/sched.json',
    audit: [{ id: 'a1', tool: 'list_activities', safetyMode: 'propose-only', decision: 'allowed', durationMs: 2, summary: 'ok' }, { bad: true }],
  });
  ok(dirty.mode === 'read-only', 'sanitize falls back invalid mode to read-only');
  ok(dirty.client === 'claude-desktop', 'sanitize falls back invalid client to claude-desktop');
  ok(dirty.binaryPath === '/custom/solvarium-mcp', 'sanitize trims valid binaryPath');
  ok(dirty.audit.length === 1 && dirty.audit[0].tool === 'list_activities', 'sanitize drops malformed audit rows');

  const mem = new Map();
  const fakeStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  M.saveMcpSafetyState({ ...def, mode: 'propose-only', client: 'cursor' }, fakeStorage);
  const reloaded = M.loadMcpSafetyState(fakeStorage);
  ok(reloaded.mode === 'propose-only' && reloaded.client === 'cursor', 'save/load roundtrips mode and client target');

  const claudeCfg = JSON.parse(M.buildDesktopMcpConfig('claude-desktop', { mode: 'propose-only' }));
  ok(claudeCfg.mcpServers.solvarium.args.includes('propose-only'), 'Claude Desktop config reflects active --mode');
  const codexCfg = JSON.parse(M.buildDesktopMcpConfig('codex', { mode: 'apply' }));
  ok(codexCfg.mcpServers['solvarium-desktop'].transport === 'stdio' && codexCfg.mcpServers['solvarium-desktop'].env.SOLVARIUM_MCP_MODE === 'apply', 'Codex config includes stdio transport and SOLVARIUM_MCP_MODE');

  const css = fs.readFileSync(path.join(APP, 'src', 'views', 'mcp', 'mcp-safety.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  ok(!(css.match(/#[0-9a-f]{3,8}\b/gi) || []).length, 'mcp-safety.css has 0 raw hex colours');
  ok(!(css.match(/font-size\s*:\s*\d+(?:\.\d+)?px\b/gi) || []).length, 'mcp-safety.css has 0 raw font-size: Npx');
}

console.log('\nCompiled Rust solvarium-mcp stdio safety-mode integration');
if (!fs.existsSync(BIN)) {
  const build = spawnSync('cargo', ['build', '--release', '-p', 'solvarium-mcp', '--manifest-path', path.join(REPO, 'engine-rs', 'Cargo.toml')], { stdio: 'inherit' });
  assert.equal(build.status, 0, 'cargo build --release -p solvarium-mcp must succeed');
}
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'solvarium-mcp-node-test-'));
  const sched = path.join(tmp, 'schedule.json');
  const backups = path.join(tmp, 'backups');
  const sample = {
    horizon: 120,
    defaultCal: 'wd5',
    dataDate: 0,
    startDate: '2026-01-05',
    calendars: [{ id: 'wd5', name: '5d', week: [1, 1, 1, 1, 1, 0, 0], day0: 1, horizon: 120, hoursPerDay: 8, exceptions: [], workExceptions: [] }],
    resources: [{ id: 'R1', name: 'Crew', cap: 4, rate: 100 }],
    activities: [
      { id: 'A1', name: 'Start', wbs: '1', dur: 4, status: 'NotStart', preds: [], req: {} },
      { id: 'A2', name: 'Build', wbs: '1', dur: 6, status: 'NotStart', preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: {} },
    ],
  };
  fs.writeFileSync(sched, JSON.stringify(sample, null, 2));

  const runRpc = (mode, requests) => {
    const input = requests.map((r) => JSON.stringify(r)).join('\n') + '\n';
    const res = spawnSync(BIN, ['--mode', mode, '--schedule', sched, '--backup-dir', backups], { input, encoding: 'utf8' });
    assert.equal(res.status, 0, `solvarium-mcp exited ${res.status}: ${res.stderr}`);
    return res.stdout.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  };

  const ro = runRpc('read-only', [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_schedule_health', arguments: {} } },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'propose_schedule_edit', arguments: { operations: [{ op: 'update_activity', id: 'A2', dur: 9 }] } } },
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'apply_schedule_edit', arguments: { operations: [{ op: 'update_activity', id: 'A2', dur: 9 }] } } },
  ]);
  ok(ro[0].result?.serverInfo?.name === 'solvarium-mcp', 'stdio initialize identifies solvarium-mcp');
  ok(ro[1].result?.structuredContent?.standard === 'DCMA-14', 'get_schedule_health returns DCMA-14 in read-only');
  ok(ro[2].error?.code === -32001, 'read-only blocks propose_schedule_edit with -32001');
  ok(ro[3].error?.code === -32001, 'read-only blocks apply_schedule_edit with -32001');

  const po = runRpc('propose-only', [
    { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'propose_schedule_edit', arguments: { operations: [{ op: 'update_activity', id: 'A2', dur: 9 }] } } },
    { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'apply_schedule_edit', arguments: { operations: [{ op: 'update_activity', id: 'A2', dur: 9 }] } } },
  ]);
  ok(po[0].result?.structuredContent?.dryRun === true && po[0].result?.structuredContent?.mutated === false, 'propose-only returns non-mutating dry-run diff');
  ok(po[1].error?.code === -32001, 'propose-only blocks apply_schedule_edit with -32001');
  ok(JSON.parse(fs.readFileSync(sched, 'utf8')).activities[1].dur === 6, 'saved schedule untouched after propose-only');

  const ap = runRpc('apply', [
    { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'apply_schedule_edit', arguments: { operations: [{ op: 'update_activity', id: 'A2', dur: 9 }] } } },
  ]);
  const backupPath = ap[0].result?.structuredContent?.backupPath;
  ok(ap[0].result?.structuredContent?.applied === true, 'apply mutates schedule in apply mode');
  ok(typeof backupPath === 'string' && fs.existsSync(backupPath), 'apply writes automatic pre-edit backup snapshot');
  ok(JSON.parse(fs.readFileSync(backupPath, 'utf8')).activities[1].dur === 6, 'backup snapshot preserves pre-edit duration (6)');
  ok(JSON.parse(fs.readFileSync(sched, 'utf8')).activities[1].dur === 9, 'persisted schedule has updated duration (9)');

  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
