// Confirmation tokens, unknown-tool JSON-RPC -32602, and progress notifications on the solv bridge.
//   node scripts/test-mcp-confirm.mjs
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PassThrough } from 'node:stream';
import { createConfirmStore } from '../../server/bridge/confirm.mjs';
import { workspace, createBridge } from '../../server/bridge/core.mjs';
import { solvBridge } from '../../server/bridge/index.mjs';
import { createMcpHandler } from '../../server/bridge/mcp.mjs';
import { serveStdio } from '../../server/bridge/stdio.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const code = async (f) => { try { await f(); return 'none'; } catch (e) { return e && e.code ? e.code : 'thrown'; } };

console.log('— confirm store —');
{
  let now = 1_000_000;
  let n = 0;
  const store = createConfirmStore({ now: () => now, random: () => 'aa' + String(++n).padStart(30, '0') });
  const plan = store.issue('solv.project.drop', { project: 'p-0000000a' });
  ok(plan.confirmation_required === true && plan.confirm_token === 'aa' + '1'.padStart(30, '0') && plan.expires_in === 300 && plan.tool === 'solv.project.drop', 'issue returns a 5-minute token and changes nothing itself');
  ok(plan.confirm_token.length === 32, 'token is 32 hex chars from the supplied random');
  ok(store.consume(plan.confirm_token, 'solv.project.drop', { project: 'p-0000000a' }) === null, 'the matching call consumes the token');
  ok(/already-used|invalid/.test(store.consume(plan.confirm_token, 'solv.project.drop', { project: 'p-0000000a' }) || ''), 'a token is single-use');

  const again = store.issue('solv.project.drop', { b: 1, a: 2, confirm_token: 'ignore-me' });
  ok(store.consume(again.confirm_token, 'solv.project.drop', { a: 2, b: 1 }) === null, 'the binding ignores key order and confirm_token');

  const wrong = store.issue('solv.gen.learn', { project: 'p-0000000b' });
  ok(/does not match/.test(store.consume(wrong.confirm_token, 'solv.gen.train', { project: 'p-0000000b' }) || ''), 'a token is bound to the tool');
  ok(/already-used|invalid/.test(store.consume(wrong.confirm_token, 'solv.gen.learn', { project: 'p-0000000b' }) || ''), 'a mismatched token is spent');

  const args = store.issue('solv.gen.train', { apply: false });
  ok(/does not match/.test(store.consume(args.confirm_token, 'solv.gen.train', { apply: true }) || ''), 'a token is bound to the arguments');

  const exp = store.issue('solv.project.drop', { project: 'p-0000000c' });
  now += 5 * 60 * 1000;
  ok(store.consume(exp.confirm_token, 'solv.project.drop', { project: 'p-0000000c' }) === null, 'a token is still valid at the 5-minute mark');
  const exp2 = store.issue('solv.project.drop', { project: 'p-0000000d' });
  now += 5 * 60 * 1000 + 1;
  ok(/expired/.test(store.consume(exp2.confirm_token, 'solv.project.drop', { project: 'p-0000000d' }) || ''), 'one millisecond past 5 minutes the token is expired');

  const live = createConfirmStore();
  const a = live.issue('solv.project.drop', { project: 'p-00000001' });
  const b = live.issue('solv.project.drop', { project: 'p-00000001' });
  ok(a.confirm_token !== b.confirm_token && /^[0-9a-f]{32}$/.test(a.confirm_token), 'each issue mints a fresh 32-hex token');
}

console.log('— destructive gate —');
{
  const dir = mkdtempSync(join(tmpdir(), 'solv-confirm-'));
  const ws = workspace(join(dir, 'ws'));
  const log = join(dir, 'bridge.log');
  let ran = 0;
  const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
  const fake = {
    name: 'solv.box.wipe', since: '1.7.0', title: 'Wipe', description: 'test double',
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    write: true, input: obj({ project: { type: 'string' } }, ['project']), output: obj({}),
    run(a) { ran++; return { wiped: a.project }; },
  };
  let now = 5_000;
  const store = createConfirmStore({ now: () => now, random: () => 'bb' + String(ran + 1).padStart(30, '0') });
  const bridge = createBridge([fake], { ws, log, confirm: store });
  const ctx = { write: true, remote: false };
  const preview = await bridge.call('solv.box.wipe', { project: 'p-1' }, ctx);
  ok(ran === 0 && preview.confirmation_required === true && preview.confirm_token, 'without confirm_token the tool does not run');
  const done = await bridge.call('solv.box.wipe', { project: 'p-1', confirm_token: preview.confirm_token }, ctx);
  ok(ran === 1 && done.wiped === 'p-1', 'the same arguments plus the token run the tool once');
  ok(await code(() => bridge.call('solv.box.wipe', { project: 'p-1', confirm_token: preview.confirm_token }, ctx)) === 'forbidden', 'reusing the token is forbidden');
  ok(await code(() => bridge.call('solv.box.wipe', { project: 'p-1' }, { write: false, remote: false })) === 'forbidden' && ran === 1, 'the env write gate still refuses a write tool before any token is issued');

  const real = solvBridge({ ws, log: join(dir, 'real.log') });
  const imp = await real.call('solv.project.import', { dataset: 'construction' }, { write: false, remote: false });
  const id = imp.id;
  const listed = async () => (await real.call('solv.project.list', {}, { write: false, remote: false })).projects.some(p => p.id === id);
  const hold = await real.call('solv.project.drop', { project: id }, { write: false, remote: false });
  ok(hold.confirmation_required === true && hold.tool === 'solv.project.drop' && await listed(), 'drop without a token leaves the staged project in place');
  const dropped = await real.call('solv.project.drop', { project: id, confirm_token: hold.confirm_token }, { write: false, remote: false });
  ok(dropped.dropped === id && !(await listed()), 'drop with the token removes that project');

  const imp2 = await real.call('solv.project.import', { dataset: 'j30' }, { write: false, remote: false });
  const learn = await real.call('solv.gen.learn', { project: imp2.id }, { write: true, remote: false });
  ok(learn.confirmation_required === true && learn.added === undefined && learn.tool === 'solv.gen.learn', 'learn with the write gate and no token does not ingest');
  ok(await code(() => real.call('solv.gen.learn', { project: imp2.id }, { write: false, remote: false })) === 'forbidden', 'learn without SOLV_BRIDGE_WRITE stays forbidden');
  const train = await real.call('solv.gen.train', { apply: false }, { write: true, remote: false });
  ok(train.confirmation_required === true && train.applied === undefined && train.tool === 'solv.gen.train', 'train with the write gate and no token does not train');
  const opt = await real.call('solv.schedule.optimize', { project: imp2.id, iterations: 3, seed: 1 }, { write: false, remote: false });
  ok(typeof opt.makespan === 'number' && opt.confirmation_required !== true, 'optimize is not behind a confirm token');
  rmSync(dir, { recursive: true, force: true });
}

console.log('— unknown tool is -32602 —');
{
  const dir = mkdtempSync(join(tmpdir(), 'solv-rpc-'));
  const ws = workspace(join(dir, 'ws'));
  const b = solvBridge({ ws, log: join(dir, 'bridge.log') });
  const h = createMcpHandler(b, { write: false, remote: false });
  const unk = await h.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'solv.nope.tool', arguments: {} } });
  ok(unk.error && unk.error.code === -32602 && !unk.result, 'an unknown tool name is a JSON-RPC error, not an isError result');
  const known = await h.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'solv.schedule.cpm', arguments: { project: 'p-00000000' } } });
  ok(known.result && known.result.isError && /^not_found: /.test(known.result.content[0].text), 'a known tool that fails stays an isError result');
  const imp = await b.call('solv.project.import', { dataset: 'j30' }, { write: false, remote: false });
  const method = await h.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'solv.project.call', arguments: { project: imp.id, method: 'sol_nope' } } });
  ok(method.result && method.result.isError && /^unknown_tool: /.test(method.result.content[0].text), 'an unknown app method inside project.call stays a tool error');
  rmSync(dir, { recursive: true, force: true });
}

console.log('— progress —');
{
  const dir = mkdtempSync(join(tmpdir(), 'solv-progress-'));
  const ws = workspace(join(dir, 'ws'));
  const b = solvBridge({ ws, log: join(dir, 'bridge.log') });
  const ctx = { write: false, remote: false };
  const imp = await b.call('solv.project.import', { dataset: 'construction' }, ctx);
  const notes = [];
  const h = createMcpHandler(b, ctx, { notify: (m) => notes.push(m) });
  const quiet = await h.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'solv.schedule.optimize', arguments: { project: imp.id, iterations: 4, seed: 1 } } });
  ok(notes.length === 0 && quiet.result && !quiet.result.isError && quiet.result.structuredContent.makespan > 0, 'no progressToken means no progress notification');
  notes.length = 0;
  const opt = await h.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'solv.schedule.optimize', arguments: { project: imp.id, iterations: 4, seed: 1 }, _meta: { progressToken: 'pt-opt' } } });
  const seen = notes.map(n => n.params && n.params.progress);
  ok(opt.result && !opt.result.isError && notes.every(n => n.method === 'notifications/progress' && n.params.progressToken === 'pt-opt' && n.params.total === 4) && seen.includes(4) && seen.some(p => p > 0 && p < 4), 'optimize emits iteration counts for the progress token');
  notes.length = 0;
  const mc = await h.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'solv.risk.montecarlo', arguments: { project: imp.id, iterations: 100, seed: 1 }, _meta: { progressToken: 7 } } });
  ok(mc.result && !mc.result.isError && notes.some(n => n.params.progressToken === 7 && n.params.total === 100 && n.params.progress > 0 && n.params.progress < 100) && notes.some(n => n.params.progress === 100), 'Monte Carlo emits iteration counts');
  notes.length = 0;
  const study = await h.handle({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'solv.scenario.study', arguments: { project: imp.id, factors: [{ name: 'Spread', options: [{ name: 'One' }, { name: 'Two' }] }] }, _meta: { progressToken: 'pt-study' } } });
  ok(study.result && !study.result.isError && study.result.structuredContent.scenarios.length === 2 && notes.some(n => /built/.test(n.params.message || '')) && notes.some(n => /planned/.test(n.params.message || '')) && notes.some(n => n.params.progress === n.params.total), 'scenario study emits per-scenario progress and finishes at the total');

  const input = new PassThrough(), output = new PassThrough();
  let buf = '';
  output.setEncoding('utf8');
  output.on('data', (d) => { buf += d; });
  const done = serveStdio({ input, output, bridge: b, ctx });
  input.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 't', version: '1' } } }) + '\n');
  input.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'solv.schedule.optimize', arguments: { project: imp.id, iterations: 4, seed: 2 }, _meta: { progressToken: 'stdio-1' } } }) + '\n');
  input.end();
  await done;
  const lines = buf.trim().split('\n').map(l => JSON.parse(l));
  const prog = lines.filter(l => l.method === 'notifications/progress');
  const result = lines.find(l => l.id === 2);
  ok(prog.length >= 2 && prog.every(l => l.params.progressToken === 'stdio-1') && result && result.result && !result.result.isError && lines.indexOf(prog[0]) < lines.indexOf(result), 'stdio writes progress notifications before the tool result');
  rmSync(dir, { recursive: true, force: true });
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
