// Bridge parity gate (RS-SVC slice 14 + RS-WASM.6 bridge 1.8.0): compares Node (server/bridge/http.mjs, stdio.mjs,
// keyStore, solv.mjs) side by side with Rust (solvarium-bridge + solvarium-bridge-cli) on 1.8.0 160-tool manifest &
// catalog parity, HTTP security/auth/rate-limit/body-cap/metrics/JSON-RPC/quota/tenant-isolation/unknown-tool -32602,
// stateless solv.plan.solve (options.engine) and staged solv.schedule.solve_auto (j30 43d + zero-demand 1-eval
// short-circuit), shared keys.json interoperability both ways, and stdio MCP framing + notifications/progress.
// Usage: node --no-warnings scripts/test-bridge-rs.mjs
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHttpServer, keyStore } from '../../server/bridge/http.mjs';
import { canon, workspace } from '../../server/bridge/core.mjs';
import { solvBridge } from '../../server/bridge/index.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const engine = join(root, 'engine-rs');
const exe = process.platform === 'win32' ? 'cargo.exe' : 'cargo';
const home = join(homedir(), '.cargo', 'bin', exe);
const cargo = spawnSync('cargo', ['--version']).status === 0 ? 'cargo' : existsSync(home) ? home : null;
if (!cargo) { console.log('SKIP  test-bridge-rs: no cargo'); process.exit(0); }

const manifestPath = join(engine, 'Cargo.toml');
const buildServer = spawnSync(
  cargo,
  ['build', '--release', '--quiet', '-p', 'solvarium-server', '--bin', 'solvarium-bridge', '--manifest-path', manifestPath],
  { stdio: 'inherit' },
);
if (buildServer.status !== 0) { console.log('FAIL  cargo build --release --bin solvarium-bridge'); process.exit(1); }

const buildCatalogCli = spawnSync(
  cargo,
  ['build', '--release', '--quiet', '-p', 'solvarium-bridge', '--manifest-path', manifestPath],
  { stdio: 'inherit' },
);
if (buildCatalogCli.status !== 0) { console.log('FAIL  cargo build --release -p solvarium-bridge'); process.exit(1); }

const targetRelease = join(resolve(process.env.CARGO_TARGET_DIR || join(engine, 'target')), 'release');
const ext = process.platform === 'win32' ? '.exe' : '';
const bin = join(targetRelease, 'solvarium-bridge' + ext);
const catalogBin = join(targetRelease, 'solvarium-bridge-cli' + ext);
const childBaseEnv = { ...process.env, SCHEDMATE_NODE_BIN: process.execPath };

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

// 0. 1.8.0 Manifest & Native Rust Catalog Parity (bridge.manifest.json vs CLI vs solvarium-bridge crate)
{
  const committedMf = JSON.parse(readFileSync(join(root, 'bridge.manifest.json'), 'utf8'));
  const registryDoc = JSON.parse(readFileSync(join(root, 'server', 'bridge', 'registry.json'), 'utf8'));
  const probeBridge = solvBridge({ ws: workspace(join(tmp, 'ws-probe')) });
  const jsMf = probeBridge.manifest();
  const solveAutoEntry = committedMf.tools.find((t) => t.name === 'solv.schedule.solve_auto');
  const planSolveEntry = committedMf.tools.find((t) => t.name === 'solv.plan.solve');

  ok(
    committedMf.bridgeVersion === '1.8.0' &&
      committedMf.tools.length === 160 &&
      JSON.stringify(jsMf) === JSON.stringify(committedMf) &&
      !!solveAutoEntry &&
      solveAutoEntry.since === '1.8.0' &&
      solveAutoEntry.hash === 'b9e8660a46794e1ece0179ceb7ccbcfab7ec7ee44251248bc4fb2409e14bb6ef' &&
      !!planSolveEntry &&
      planSolveEntry.since === '1.8.0' &&
      planSolveEntry.hash === '88a9926fbb41c55569a2e6491d0d8313f7f7902e32c188fc214f4fb3dc31ce74',
    'manifest 1.8.0: bridge.manifest.json matches live solvBridge() (160 tools incl. solv.schedule.solve_auto)',
  );

  const cliMfRun = spawnSync(bin, ['manifest'], { cwd: root, env: { ...childBaseEnv, SOLV_BRIDGE_DIR: join(tmp, 'ws-cli') }, encoding: 'utf8' });
  const cliMf = JSON.parse(cliMfRun.stdout || '{}');
  ok(
    cliMfRun.status === 0 && JSON.stringify(cliMf) === JSON.stringify(committedMf),
    'CLI manifest: solvarium-bridge manifest matches bridge.manifest.json 1.8.0 (160 tools)',
  );

  const cliToolsRun = spawnSync(bin, ['tools'], { cwd: root, env: { ...childBaseEnv, SOLV_BRIDGE_DIR: join(tmp, 'ws-cli') }, encoding: 'utf8' });
  ok(
    cliToolsRun.status === 0 && cliToolsRun.stdout.includes('solv.schedule.solve_auto'),
    'CLI tools: solvarium-bridge tools lists solv.schedule.solve_auto',
  );

  const toolDefs = probeBridge.list({ write: true }).map((d) => {
    const t = probeBridge.tool(d.name);
    return {
      name: t.name,
      since: t.since,
      title: t.title,
      description: t.description,
      annotations: t.annotations || {},
      input: t.input,
      output: t.output,
    };
  });
  const catInput = [
    JSON.stringify({ cmd: 'catalog_manifest' }),
    JSON.stringify({ cmd: 'catalog_load', tools: toolDefs, registry: registryDoc }),
    JSON.stringify({
      cmd: 'catalog_validate_batch',
      calls: [
        { tool: 'solv.schedule.solve_auto', args: { project: 'p-12345678' } },
        { tool: 'solv.schedule.solve_auto', args: { project: 'p-12345678', engine: 'rcpsp-rl', schedules: 600, seed: 12, limit: 5 } },
        { tool: 'solv.schedule.solve_auto', args: { project: 'p-12345678', engine: 'bad-engine' } },
        { tool: 'solv.plan.solve', args: { plan: { start: '2027-01-04', tasks: [{ id: 'A', duration: 2 }] }, options: { engine: 'auto', schedules: 400, seed: 12 } } },
      ],
    }),
    JSON.stringify({ cmd: 'quit' }),
  ].join('\n') + '\n';
  const catRun = spawnSync(catalogBin, [], { cwd: root, input: catInput, encoding: 'utf8' });
  const catLines = (catRun.stdout || '').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const [catEmb, catLoad, catVal] = catLines;
  ok(
    catRun.status === 0 &&
      catEmb?.ok === true &&
      catEmb?.toolCount === 160 &&
      canon(catEmb.manifest) === canon(committedMf) &&
      catLoad?.ok === true &&
      catLoad?.toolCount === 160 &&
      catLoad?.committedMatch === true &&
      Array.isArray(catLoad?.committedDrift) &&
      catLoad.committedDrift.length === 0 &&
      catLoad?.registry?.ok === true &&
      catVal?.ok === true &&
      catVal?.results?.[0]?.ok === true &&
      catVal.results[0].value.engine === 'auto' &&
      catVal.results[0].value.schedules === 2000 &&
      catVal?.results?.[1]?.ok === true &&
      catVal.results[1].value.engine === 'rcpsp-rl' &&
      catVal?.results?.[2]?.ok === false &&
      catVal.results[2].code === 'invalid_input' &&
      catVal?.results?.[3]?.ok === true,
    'solvarium-bridge crate: embedded 1.8.0 manifest (160 tools), zero drift, and solve_auto schema validation match JS',
  );
}

// 1. KeyStore interoperability (Rust <-> Node on same keys.json)
{
  const kNode = keyStore(sharedKeys);
  const fromNode = kNode.add('node-key', 'free', ['*']);
  const rList = JSON.parse(spawnSync(bin, ['key', 'list'], { cwd: root, env: { ...childBaseEnv, SOLV_KEYS_FILE: sharedKeys }, encoding: 'utf8' }).stdout || '[]');
  ok(rList.length === 1 && rList[0].id === fromNode.id && rList[0].label === 'node-key', 'keys.json: Rust lists key created by Node');

  const fromRust = JSON.parse(spawnSync(bin, ['key', 'add', 'rust-key', '--plan', 'pro'], { cwd: root, env: { ...childBaseEnv, SOLV_KEYS_FILE: sharedKeys }, encoding: 'utf8' }).stdout || '{}');
  const checkedByNode = kNode.check(fromRust.key);
  ok(!!checkedByNode && checkedByNode.id === fromRust.id && checkedByNode.plan === 'pro', 'keys.json: Node verifies solv_ key minted by Rust');

  const rev = spawnSync(bin, ['key', 'revoke', fromNode.id], { cwd: root, env: { ...childBaseEnv, SOLV_KEYS_FILE: sharedKeys }, encoding: 'utf8' });
  ok(rev.status === 0 && kNode.check(fromNode.key) === null, 'keys.json: Rust revoke stops Node check');
}

// 2. Non-loopback bind refused without SOLV_HTTP_PUBLIC=1
{
  const envClean = { ...childBaseEnv };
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
const bridgeEnv = { SOLV_METRICS_TOKEN: 'met-tok-14', SOLV_RATE_LIMIT: '30', SOLV_HTTP_MAX_BODY: '8192', SOLV_FREE_QUOTA: '2' };
const nSrv = createHttpServer({ bridge: solvBridge({ ws: workspace(wsNode) }), keys: kN, env: { ...childBaseEnv, ...bridgeEnv, SOLV_ACCESS_LOG: join(tmp, 'access-n.log') } });
await new Promise((r) => nSrv.listen(nodePort, '127.0.0.1', r));
const rProc = spawn(bin, ['serve', '--host', '127.0.0.1', '--port', String(rsPort)], {
  cwd: root,
  env: { ...childBaseEnv, ...bridgeEnv, SOLV_BRIDGE_DIR: wsRs, SOLV_KEYS_FILE: keysRs, SOLV_ACCESS_LOG: join(tmp, 'access-r.log') },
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

const scrubTs = (s) => s.replace(/(\\"created\\":\\")[^"\\]+(\\")/g, '$1<ts>$2').replace(/("created":")[^"]+(")/g, '$1<ts>$2');
const scrubProjectId = (v, pid) => JSON.parse(scrubTs(JSON.stringify(v).split(pid).join('p-00000000')));

try {
  const [hzN] = await same('GET /healthz (bridge 1.8.0)', 'GET', '/healthz', undefined, {}, undefined, {}, 200);
  ok(JSON.parse(hzN.body).bridge === '1.8.0', 'GET /healthz reports bridge 1.8.0');
  await same('GET /missing 404', 'GET', '/missing', undefined, {}, undefined, {}, 404);
  await same('GET /metrics unauth 401', 'GET', '/metrics', undefined, {}, undefined, {}, 401);
  await same('GET /mcp 405', 'GET', '/mcp', undefined, {}, undefined, {}, 405);
  await same('POST /mcp foreign Origin 403', 'POST', '/mcp', '{}', { origin: 'https://evil.example' }, '{}', { origin: 'https://evil.example' }, 403);
  await same('POST /mcp no auth 401', 'POST', '/mcp', '{}', {}, '{}', {}, 401);
  const authA = (k) => ({ authorization: 'Bearer ' + k.key, origin: 'http://localhost:33033', 'x-request-id': 'req-14' });
  await same('POST /mcp bad JSON 400', 'POST', '/mcp', '{bad', authA(keyA_N), '{bad', authA(keyA_R), 400);
  await same('POST /mcp oversize body 413', 'POST', '/mcp', 'x'.repeat(9000), authA(keyA_N), 'x'.repeat(9000), authA(keyA_R), 413);
  await same('POST /mcp notification 202', 'POST', '/mcp', JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }), authA(keyA_N), JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }), authA(keyA_R), 202);
  await same('POST /mcp initialize 200', 'POST', '/mcp', JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 't', version: '1' } } }), authA(keyA_N), JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 't', version: '1' } } }), authA(keyA_R), 200);
  const [tlN] = await same('POST /mcp tools/list 200', 'POST', '/mcp', JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }), authA(keyA_N), JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }), authA(keyA_R), 200);
  const remoteTools = JSON.parse(tlN.body)?.result?.tools || [];
  ok(
    remoteTools.some((t) => t.name === 'solv.schedule.solve_auto') &&
      remoteTools.some((t) => t.name === 'solv.plan.solve' && t.inputSchema?.properties?.options?.properties?.engine),
    `tools/list exposes solv.schedule.solve_auto and 1.8.0 solv.plan.solve (${remoteTools.length} non-write remote tools)`,
  );
  await same('POST /mcp tools/call solv.server.info (#1 of 2 quota)', 'POST', '/mcp', JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'solv.server.info', arguments: {} } }), authA(keyA_N), JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'solv.server.info', arguments: {} } }), authA(keyA_R), 200);
  await same('POST /mcp tools/call solv.plan.solve (#2 of 2 quota)', 'POST', '/mcp', JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'solv.plan.solve', arguments: { plan: { start: '2027-01-04', tasks: [{ id: 'A', duration: 2 }, { id: 'B', duration: 3, depends: ['A'] }] } } } }), authA(keyA_N), JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'solv.plan.solve', arguments: { plan: { start: '2027-01-04', tasks: [{ id: 'A', duration: 2 }, { id: 'B', duration: 3, depends: ['A'] }] } } } }), authA(keyA_R), 200);
  await same('POST /mcp tools/call #3 quota_exceeded on free plan', 'POST', '/mcp', JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'solv.server.info', arguments: {} } }), authA(keyA_N), JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'solv.server.info', arguments: {} } }), authA(keyA_R), 200);

  // Pro key B: tenant isolation, -32602 unknown tool protocol error, stateless solv.plan.solve (options.engine), and staged solv.schedule.solve_auto
  await same('POST /mcp pro key B solv.project.list (empty tenant)', 'POST', '/mcp', JSON.stringify({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'solv.project.list', arguments: {} } }), authA(keyB_N), JSON.stringify({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'solv.project.list', arguments: {} } }), authA(keyB_R), 200);

  const [unkN] = await same(
    'POST /mcp unknown tool -32602 protocol error',
    'POST',
    '/mcp',
    JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'solv.schedule.no_such_tool', arguments: {} } }),
    authA(keyB_N),
    JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'solv.schedule.no_such_tool', arguments: {} } }),
    authA(keyB_R),
    200,
  );
  ok(JSON.parse(unkN.body)?.error?.code === -32602, 'unknown tool returns JSON-RPC -32602');

  // Stateless 2x2 job-shop plan solved via solv.plan.solve with options.engine = "auto" (optimal makespan = 6)
  const jspPlanReq = JSON.stringify({
    jsonrpc: '2.0',
    id: 8,
    method: 'tools/call',
    params: {
      name: 'solv.plan.solve',
      arguments: {
        plan: {
          start: '2027-01-04',
          calendar: { workweek: [1, 1, 1, 1, 1, 1, 1] },
          resources: [{ id: 'M1', capacity: 1 }, { id: 'M2', capacity: 1 }],
          tasks: [
            { id: 'J1_1', duration: 3, resources: { M1: 1 } },
            { id: 'J1_2', duration: 2, depends: ['J1_1'], resources: { M2: 1 } },
            { id: 'J2_1', duration: 2, resources: { M2: 1 } },
            { id: 'J2_2', duration: 3, depends: ['J2_1'], resources: { M1: 1 } },
          ],
        },
        options: { engine: 'auto', schedules: 400, seed: 12 },
      },
    },
  });
  const [jspN] = await same('POST /mcp solv.plan.solve options.engine=auto (2x2 disjunctive)', 'POST', '/mcp', jspPlanReq, authA(keyB_N), jspPlanReq, authA(keyB_R), 200);
  const jspOut = JSON.parse(jspN.body)?.result?.structuredContent;
  ok(jspOut?.cpm?.makespan === 5 && jspOut?.levelled?.makespan === 6, 'solv.plan.solve options.engine=auto reaches optimal 6d makespan');

  // Staged PSPLIB j30 + solv.schedule.solve_auto (auto -> rcpsp-dbga 43d, explicit rcpsp-rl 43d)
  const impReq = JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'solv.project.import', arguments: { dataset: 'j30' } } });
  const [impN, impR] = await Promise.all([send(nodePort, 'POST', '/mcp', impReq, authA(keyB_N)), send(rsPort, 'POST', '/mcp', impReq, authA(keyB_R))]);
  const pidN = JSON.parse(impN.body)?.result?.structuredContent?.id;
  const pidR = JSON.parse(impR.body)?.result?.structuredContent?.id;
  ok(
    /^p-[0-9a-f]{8}$/.test(pidN || '') &&
      /^p-[0-9a-f]{8}$/.test(pidR || '') &&
      JSON.stringify(scrubProjectId(JSON.parse(impN.body), pidN)) === JSON.stringify(scrubProjectId(JSON.parse(impR.body), pidR)),
    'POST /mcp solv.project.import dataset=j30 matches Node vs Rust',
  );

  const solveAutoReq = (id, pid, extra = {}) =>
    JSON.stringify({
      jsonrpc: '2.0',
      id,
      method: 'tools/call',
      params: { name: 'solv.schedule.solve_auto', arguments: { project: pid, schedules: 600, seed: 12, limit: 3, ...extra } },
    });
  const [saN, saR] = await Promise.all([
    send(nodePort, 'POST', '/mcp', solveAutoReq(10, pidN), authA(keyB_N)),
    send(rsPort, 'POST', '/mcp', solveAutoReq(10, pidR), authA(keyB_R)),
  ]);
  const saDataN = JSON.parse(saN.body)?.result?.structuredContent;
  ok(
    saN.status === 200 &&
      saR.status === 200 &&
      saDataN?.makespan === 43 &&
      saDataN?.cpmMakespan === 38 &&
      saDataN?.verified === true &&
      saDataN?.zeroDemand === false &&
      JSON.stringify(scrubProjectId(JSON.parse(saN.body), pidN)) === JSON.stringify(scrubProjectId(JSON.parse(saR.body), pidR)),
    'POST /mcp solv.schedule.solve_auto (auto on j30 -> 43d verified) byte-identical Node vs Rust',
  );

  const [rlN, rlR] = await Promise.all([
    send(nodePort, 'POST', '/mcp', solveAutoReq(11, pidN, { engine: 'rcpsp-rl' }), authA(keyB_N)),
    send(rsPort, 'POST', '/mcp', solveAutoReq(11, pidR, { engine: 'rcpsp-rl' }), authA(keyB_R)),
  ]);
  const rlDataN = JSON.parse(rlN.body)?.result?.structuredContent;
  ok(
    rlN.status === 200 &&
      rlR.status === 200 &&
      rlDataN?.makespan === 43 &&
      rlDataN?.verified === true &&
      JSON.stringify(scrubProjectId(JSON.parse(rlN.body), pidN)) === JSON.stringify(scrubProjectId(JSON.parse(rlR.body), pidR)),
    'POST /mcp solv.schedule.solve_auto (rcpsp-rl on j30 -> 43d verified) byte-identical Node vs Rust',
  );

  // Zero-demand staged project short-circuit over HTTP (schedules === 1, zeroDemand === true)
  const stageZeroReq = JSON.stringify({
    jsonrpc: '2.0',
    id: 12,
    method: 'tools/call',
    params: {
      name: 'solv.plan.stage',
      arguments: { plan: { name: 'ZeroDemandHttp', start: '2027-01-04', tasks: [{ id: 'A', duration: 2 }, { id: 'B', duration: 3, depends: ['A'] }] } },
    },
  });
  const [stZN, stZR] = await Promise.all([
    send(nodePort, 'POST', '/mcp', stageZeroReq, authA(keyB_N)),
    send(rsPort, 'POST', '/mcp', stageZeroReq, authA(keyB_R)),
  ]);
  const zPidN = JSON.parse(stZN.body)?.result?.structuredContent?.id;
  const zPidR = JSON.parse(stZR.body)?.result?.structuredContent?.id;
  const [zdN, zdR] = await Promise.all([
    send(nodePort, 'POST', '/mcp', solveAutoReq(13, zPidN, { schedules: 5000 }), authA(keyB_N)),
    send(rsPort, 'POST', '/mcp', solveAutoReq(13, zPidR, { schedules: 5000 }), authA(keyB_R)),
  ]);
  const zdDataN = JSON.parse(zdN.body)?.result?.structuredContent;
  ok(
    zdN.status === 200 &&
      zdR.status === 200 &&
      zdDataN?.zeroDemand === true &&
      zdDataN?.schedules === 1 &&
      zdDataN?.provenOptimal === true &&
      zdDataN?.makespan === 5 &&
      JSON.stringify(scrubProjectId(JSON.parse(zdN.body), zPidN)) === JSON.stringify(scrubProjectId(JSON.parse(zdR.body), zPidR)),
    'POST /mcp solv.schedule.solve_auto zero-demand 1-eval short-circuit matches Node vs Rust',
  );

  // Metrics check with valid token (including ok, quota_exceeded, unknown_tool, and solv.schedule.solve_auto counters)
  const [mN, mR] = await Promise.all([
    send(nodePort, 'GET', '/metrics', undefined, { authorization: 'Bearer met-tok-14' }),
    send(rsPort, 'GET', '/metrics', undefined, { authorization: 'Bearer met-tok-14' }),
  ]);
  ok(
    mN.status === 200 &&
      mR.status === 200 &&
      mN.body.includes('solv_tool_calls_total{tool="unknown",status="unknown_tool"} 1') &&
      mR.body.includes('solv_tool_calls_total{tool="unknown",status="unknown_tool"} 1') &&
      mR.body.includes('solv_tool_calls_total{tool="solv.plan.solve",status="ok"} 2') &&
      mR.body.includes('solv_tool_calls_total{tool="solv.schedule.solve_auto",status="ok"} 3') &&
      mR.body.includes('solv_tool_calls_total{tool="solv.server.info",status="quota_exceeded"} 1'),
    'GET /metrics Prometheus counters match (ok, quota_exceeded, unknown_tool, solv.schedule.solve_auto)',
  );

  // 4. Stdio MCP parity (including initialize, solv.plan.solve options.engine=auto, staged solv.schedule.solve_auto + notifications/progress)
  const runStdio = (cmd, args, wsSub) => new Promise((res, rej) => {
    const p = spawn(cmd, args, { cwd: root, env: { ...childBaseEnv, SOLV_BRIDGE_DIR: join(tmp, wsSub) }, stdio: ['pipe', 'pipe', 'pipe'] });
    const lines = [];
    let buf = '';
    let stagedSent = false;
    p.stdout.on('data', (d) => {
      buf += d.toString('utf8');
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        lines.push(line);
        const msg = JSON.parse(line);
        if (msg.id === 3 && !stagedSent) {
          stagedSent = true;
          const pid = msg.result?.structuredContent?.id;
          p.stdin.write(
            JSON.stringify({
              jsonrpc: '2.0',
              id: 4,
              method: 'tools/call',
              params: {
                name: 'solv.schedule.solve_auto',
                _meta: { progressToken: 'prog-auto-1' },
                arguments: { project: pid, schedules: 1000, seed: 5 },
              },
            }) + '\n',
          );
          p.stdin.end();
        }
      }
    });
    p.on('error', rej);
    p.on('close', () => res(lines));
    p.stdin.write('{not json\n');
    p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'stdio', version: '1' } } }) + '\n');
    p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'solv.plan.solve', arguments: { plan: { start: '2027-01-04', tasks: [{ id: 'A', duration: 2 }, { id: 'B', duration: 3, depends: ['A'] }] }, options: { engine: 'auto', schedules: 200, seed: 7 } } } }) + '\n');
    p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'solv.plan.stage', arguments: { plan: { name: 'StdioZero', start: '2027-01-04', tasks: [{ id: 'A', duration: 2 }, { id: 'B', duration: 3, depends: ['A'] }] } } } }) + '\n');
  });
  const [sN, sR] = await Promise.all([
    runStdio(process.execPath, ['--no-warnings', join(root, 'server', 'bridge', 'stdio.mjs')], 'ws-stdio-n'),
    runStdio(bin, ['mcp'], 'ws-stdio-r'),
  ]);
  const pidStdN = JSON.parse(sN.find((l) => JSON.parse(l).id === 3) || '{}')?.result?.structuredContent?.id || 'p-none-n';
  const pidStdR = JSON.parse(sR.find((l) => JSON.parse(l).id === 3) || '{}')?.result?.structuredContent?.id || 'p-none-r';
  const normStdN = sN.map((l) => scrubTs(l.split(pidStdN).join('p-00000000')));
  const normStdR = sR.map((l) => scrubTs(l.split(pidStdR).join('p-00000000')));
  const stdAutoRes = JSON.parse(sR.find((l) => JSON.parse(l).id === 4) || '{}')?.result?.structuredContent;
  const stdHasProgress = sR.some((l) => JSON.parse(l).method === 'notifications/progress');
  ok(
    normStdN.length >= 5 &&
      stdHasProgress &&
      stdAutoRes?.zeroDemand === true &&
      stdAutoRes?.makespan === 5 &&
      JSON.stringify(normStdN) === JSON.stringify(normStdR),
    `stdio MCP: ${normStdR.length} JSON-RPC lines byte-identical (parse error, initialize, solv.plan.solve, solv.plan.stage, progress + solv.schedule.solve_auto)`,
  );
} finally {
  nSrv.close();
  rProc.kill('SIGKILL');
  rmSync(tmp, { recursive: true, force: true });
}

console.log(`\nbridge-rs: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
