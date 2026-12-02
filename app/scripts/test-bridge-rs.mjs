// Bridge parity gate (RS-SVC slice 14): compares Node (server/bridge/http.mjs, stdio.mjs, keyStore) side by side with
// Rust (solvarium-bridge) on HTTP security/auth/rate-limit/body-cap/metrics/JSON-RPC/quota/tenant-isolation, shared
// keys.json interoperability both ways, and stdio MCP framing.
// Usage: node --no-warnings scripts/test-bridge-rs.mjs
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHttpServer, keyStore } from '../../server/bridge/http.mjs';
import { workspace } from '../../server/bridge/core.mjs';
import { solvBridge } from '../../server/bridge/index.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const engine = join(root, 'engine-rs');
const exe = process.platform === 'win32' ? 'cargo.exe' : 'cargo';
const home = join(homedir(), '.cargo', 'bin', exe);
const cargo = spawnSync('cargo', ['--version']).status === 0 ? 'cargo' : existsSync(home) ? home : null;
if (!cargo) { console.log('SKIP  test-bridge-rs: no cargo'); process.exit(0); }

const build = spawnSync(cargo, ['build', '--release', '--quiet', '-p', 'solvarium-server', '--bin', 'solvarium-bridge', '--manifest-path', join(engine, 'Cargo.toml')], { stdio: 'inherit' });
if (build.status !== 0) { console.log('FAIL  cargo build --release --bin solvarium-bridge'); process.exit(1); }
const bin = join(resolve(process.env.CARGO_TARGET_DIR || join(engine, 'target')), 'release', 'solvarium-bridge' + (process.platform === 'win32' ? '.exe' : ''));

let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (c) pass++; else fail++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((res, rej) => { const s = createServer(); s.on('error', rej); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });
const send = (port, method, path, rawBody, headers = {}) => new Promise((res, rej) => {
  const buf = rawBody === undefined ? null : Buffer.from(rawBody);
  const hdrs = { host: `127.0.0.1:${port}`, ...(buf ? { 'content-type': 'application/json', 'content-length': String(buf.length) } : {}), ...headers };
  const req = request({ host: '127.0.0.1', port, method, path, headers: hdrs, agent: false }, (r) => {
    const ch = []; r.on('data', (c) => ch.push(c)); r.on('end', () => res({ status: r.statusCode, headers: r.headers, body: Buffer.concat(ch).toString('utf8') }));
  });
  req.on('error', rej); req.end(buf || undefined);
});

const tmp = mkdtempSync(join(tmpdir(), 'bridge-rs-'));
const wsNode = join(tmp, 'ws-node'), wsRs = join(tmp, 'ws-rs');
const keysNode = join(tmp, 'keys-node.json'), keysRs = join(tmp, 'keys-rs.json');
const sharedKeys = join(tmp, 'keys-shared.json');

// 1. KeyStore interoperability (Rust <-> Node on same keys.json)
{
  const kNode = keyStore(sharedKeys);
  const fromNode = kNode.add('node-key', 'free', ['*']);
  const rList = JSON.parse(spawnSync(bin, ['key', 'list'], { cwd: root, env: { ...process.env, SOLV_KEYS_FILE: sharedKeys }, encoding: 'utf8' }).stdout || '[]');
  ok(rList.length === 1 && rList[0].id === fromNode.id && rList[0].label === 'node-key', 'keys.json: Rust lists key created by Node');

  const fromRust = JSON.parse(spawnSync(bin, ['key', 'add', 'rust-key', '--plan', 'pro'], { cwd: root, env: { ...process.env, SOLV_KEYS_FILE: sharedKeys }, encoding: 'utf8' }).stdout || '{}');
  const checkedByNode = kNode.check(fromRust.key);
  ok(!!checkedByNode && checkedByNode.id === fromRust.id && checkedByNode.plan === 'pro', 'keys.json: Node verifies solv_ key minted by Rust');

  const rev = spawnSync(bin, ['key', 'revoke', fromNode.id], { cwd: root, env: { ...process.env, SOLV_KEYS_FILE: sharedKeys }, encoding: 'utf8' });
  ok(rev.status === 0 && kNode.check(fromNode.key) === null, 'keys.json: Rust revoke stops Node check');
}

// 2. Non-loopback bind refused without SOLV_HTTP_PUBLIC=1
{
  const envClean = { ...process.env };
  delete envClean.SOLV_HTTP_PUBLIC;
  const pubRefuse = spawnSync(bin, ['serve', '--host', '0.0.0.0', '--port', '0'], { cwd: root, env: envClean, encoding: 'utf8' });
  ok(pubRefuse.status !== 0 && /SOLV_HTTP_PUBLIC=1/.test(pubRefuse.stderr), 'serve: refuses 0.0.0.0 without SOLV_HTTP_PUBLIC=1');
}

// 3. Side-by-side HTTP parity: Node createHttpServer vs Rust solvarium-bridge serve
const kN = keyStore(keysNode), kR = keyStore(keysRs);
const keyA_N = kN.add('a', 'free', ['*']), keyA_R = kR.add('a', 'free', ['*']);
const keyB_N = kN.add('b', 'pro', ['*']), keyB_R = kR.add('b', 'pro', ['*']);

const nodePort = await freePort(), rsPort = await freePort();
process.env.SOLV_FREE_QUOTA = '2';
const bridgeEnv = { SOLV_METRICS_TOKEN: 'met-tok-14', SOLV_RATE_LIMIT: '30', SOLV_HTTP_MAX_BODY: '2048', SOLV_FREE_QUOTA: '2' };
const nSrv = createHttpServer({ bridge: solvBridge({ ws: workspace(wsNode) }), keys: kN, env: { ...process.env, ...bridgeEnv, SOLV_ACCESS_LOG: join(tmp, 'access-n.log') } });
await new Promise((r) => nSrv.listen(nodePort, '127.0.0.1', r));
const rProc = spawn(bin, ['serve', '--host', '127.0.0.1', '--port', String(rsPort)], {
  cwd: root,
  env: { ...process.env, ...bridgeEnv, SOLV_BRIDGE_DIR: wsRs, SOLV_KEYS_FILE: keysRs, SOLV_ACCESS_LOG: join(tmp, 'access-r.log') },
  stdio: ['ignore', 'pipe', 'pipe'],
});
for (let i = 0; i < 100; i++) {
  try { if ((await send(rsPort, 'GET', '/healthz')).status === 200) break; } catch {}
  await sleep(100);
}

const same = async (label, method, path, rawN, hdrN = {}, rawR = rawN, hdrR = hdrN, expectStatus) => {
  const [a, b] = await Promise.all([send(nodePort, method, path, rawN, hdrN), send(rsPort, method, path, rawR, hdrR)]);
  const match = a.status === b.status && (expectStatus === undefined || a.status === expectStatus) && a.body === b.body;
  ok(match, `${label}: ${a.status}` + (match ? '' : `\n  N(${a.status}): ${a.body.slice(0, 220)}\n  R(${b.status}): ${b.body.slice(0, 220)}`));
  return [a, b];
};

try {
  await same('GET /healthz', 'GET', '/healthz', undefined, {}, undefined, {}, 200);
  await same('GET /missing 404', 'GET', '/missing', undefined, {}, undefined, {}, 404);
  await same('GET /metrics unauth 401', 'GET', '/metrics', undefined, {}, undefined, {}, 401);
  await same('GET /mcp 405', 'GET', '/mcp', undefined, {}, undefined, {}, 405);
  await same('POST /mcp foreign Origin 403', 'POST', '/mcp', '{}', { origin: 'https://evil.example' }, '{}', { origin: 'https://evil.example' }, 403);
  await same('POST /mcp no auth 401', 'POST', '/mcp', '{}', {}, '{}', {}, 401);
  const authA = (k) => ({ authorization: 'Bearer ' + k.key, origin: 'http://localhost:33033', 'x-request-id': 'req-14' });
  await same('POST /mcp bad JSON 400', 'POST', '/mcp', '{bad', authA(keyA_N), '{bad', authA(keyA_R), 400);
  await same('POST /mcp oversize body 413', 'POST', '/mcp', 'x'.repeat(3000), authA(keyA_N), 'x'.repeat(3000), authA(keyA_R), 413);
  await same('POST /mcp notification 202', 'POST', '/mcp', JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }), authA(keyA_N), JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }), authA(keyA_R), 202);
  await same('POST /mcp initialize 200', 'POST', '/mcp', JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 't', version: '1' } } }), authA(keyA_N), JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 't', version: '1' } } }), authA(keyA_R), 200);
  await same('POST /mcp tools/list 200', 'POST', '/mcp', JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }), authA(keyA_N), JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }), authA(keyA_R), 200);
  await same('POST /mcp tools/call solv.server.info (#1 of 2 quota)', 'POST', '/mcp', JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'solv.server.info', arguments: {} } }), authA(keyA_N), JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'solv.server.info', arguments: {} } }), authA(keyA_R), 200);
  await same('POST /mcp tools/call solv.plan.solve (#2 of 2 quota)', 'POST', '/mcp', JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'solv.plan.solve', arguments: { plan: { start: '2027-01-04', tasks: [{ id: 'A', duration: 2 }, { id: 'B', duration: 3, depends: ['A'] }] } } } }), authA(keyA_N), JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'solv.plan.solve', arguments: { plan: { start: '2027-01-04', tasks: [{ id: 'A', duration: 2 }, { id: 'B', duration: 3, depends: ['A'] }] } } } }), authA(keyA_R), 200);
  await same('POST /mcp tools/call #3 quota_exceeded on free plan', 'POST', '/mcp', JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'solv.server.info', arguments: {} } }), authA(keyA_N), JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'solv.server.info', arguments: {} } }), authA(keyA_R), 200);

  // Metrics check with valid token
  const [mN, mR] = await Promise.all([
    send(nodePort, 'GET', '/metrics', undefined, { authorization: 'Bearer met-tok-14' }),
    send(rsPort, 'GET', '/metrics', undefined, { authorization: 'Bearer met-tok-14' }),
  ]);
  ok(mN.status === 200 && mR.status === 200 && mR.body.includes('solv_tool_calls_total{tool="solv.plan.solve",status="ok"} 1') && mR.body.includes('solv_tool_calls_total{tool="solv.server.info",status="quota_exceeded"} 1'), 'GET /metrics Prometheus counters match');

  // Pro key B has its own tenant workspace & unlimited quota
  await same('POST /mcp pro key B solv.project.list (empty tenant)', 'POST', '/mcp', JSON.stringify({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'solv.project.list', arguments: {} } }), authA(keyB_N), JSON.stringify({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'solv.project.list', arguments: {} } }), authA(keyB_R), 200);

  // 4. Stdio MCP parity
  const runStdio = (cmd, args) => new Promise((res, rej) => {
    const p = spawn(cmd, args, { cwd: root, env: { ...process.env, SOLV_BRIDGE_DIR: join(tmp, 'ws-stdio') }, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = ''; p.stdout.on('data', (d) => { out += d; });
    p.on('error', rej);
    p.on('close', () => res(out.trim().split('\n').filter(Boolean)));
    p.stdin.write('{not json\n');
    p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'stdio', version: '1' } } }) + '\n');
    p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'solv.plan.solve', arguments: { plan: { start: '2027-01-04', tasks: [{ id: 'A', duration: 2 }] } } } }) + '\n');
    p.stdin.end();
  });
  const [sN, sR] = await Promise.all([
    runStdio(process.execPath, ['--no-warnings', join(root, 'server', 'bridge', 'stdio.mjs')]),
    runStdio(bin, ['mcp']),
  ]);
  ok(sN.length === 3 && JSON.stringify(sN) === JSON.stringify(sR), `stdio MCP: 3 JSON-RPC replies byte-identical (parse error, initialize, solv.plan.solve)`);
} finally {
  nSrv.close();
  rProc.kill('SIGKILL');
  rmSync(tmp, { recursive: true, force: true });
}

console.log(`\nbridge-rs: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
