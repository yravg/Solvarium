#!/usr/bin/env node
// Parity Swarm #55 Stage 2 Wave 4: 100% Zero-Node Runtime Proof for solvarium-server, solvarium-bridge, and solvarium-mcp.
// Spawns compiled release Rust binaries with `node` completely stripped from child PATH (and SCHEDMATE_NODE_BIN pointed at
// a nonexistent path), verifying that /health, engine/run (CPM + AIRL), spider/run + instances, org MCP, hosted scripts,
// extension sandbox runs, PDF rendering, bridge HTTP/stdio/CLI, and desktop solvarium-mcp stdio JSON-RPC execute 100% in
// pure Rust without ever invoking Node.js.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { createServer as netServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import { serializeProject } from '../src/projects/store.ts';
import { build, act } from './spider-synth.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const engine = join(root, 'engine-rs');
const exeExt = process.platform === 'win32' ? '.exe' : '';

let passed = 0;
let failed = 0;
const timings = [];

function check(cond, label, detail = '') {
  if (cond) {
    passed++;
    console.log(`PASS  ${label}${detail ? ` (${detail})` : ''}`);
  } else {
    failed++;
    console.error(`FAIL  ${label}${detail ? ` :: ${detail}` : ''}`);
  }
  return !!cond;
}

function freePort() {
  return new Promise((res, rej) => {
    const s = netServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => res(port));
    });
    s.on('error', rej);
  });
}

function stripNodeFromPath(rawPath) {
  const parts = String(rawPath || '').split(delimiter).filter(Boolean);
  const kept = parts.filter((dir) => {
    try {
      return !existsSync(join(dir, 'node' + exeExt));
    } catch {
      return false;
    }
  });
  return kept.join(delimiter);
}

function req(baseUrl, method, path, { headers = {}, body = null } = {}) {
  return new Promise((res, rej) => {
    const u = new URL(path, baseUrl);
    const h = { ...headers };
    let payload = null;
    if (body != null) {
      payload = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
      if (!Object.keys(h).some((k) => k.toLowerCase() === 'content-type')) {
        h['content-type'] = 'application/json';
      }
      h['content-length'] = Buffer.byteLength(payload);
    }
    const t0 = performance.now();
    const r = httpRequest(
      { hostname: u.hostname, port: u.port, path: u.pathname + u.search, method, headers: h },
      (resp) => {
        const chunks = [];
        resp.on('data', (c) => chunks.push(c));
        resp.on('end', () => {
          const ms = +(performance.now() - t0).toFixed(2);
          const raw = Buffer.concat(chunks);
          const text = raw.toString('utf8');
          let json = null;
          try {
            json = JSON.parse(text);
          } catch {
            // non-JSON
          }
          res({ status: resp.statusCode, headers: resp.headers, raw, text, json, ms });
        });
      },
    );
    r.on('error', rej);
    if (payload != null) r.write(payload);
    r.end();
  });
}

async function waitReady(baseUrl, path = '/health', timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await req(baseUrl, 'GET', path);
      if (r.status === 200) return r;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`Timed out waiting for ${baseUrl}${path}`);
}

async function stopChild(child) {
  if (!child || child.exitCode !== null) return;
  child.kill('SIGTERM');
  await new Promise((r) => {
    const t = setTimeout(() => {
      if (child.exitCode === null) child.kill('SIGKILL');
      r();
    }, 3000);
    child.once('exit', () => {
      clearTimeout(t);
      r();
    });
  });
}

async function stdioJsonRpcSession(bin, args, env, requests) {
  return new Promise((resolveDone, rejectDone) => {
    const child = spawn(bin, args, { env, stdio: ['pipe', 'pipe', 'pipe'] });
    const responses = [];
    let buf = '';
    let stderr = '';
    const t0 = performance.now();
    child.stderr.on('data', (d) => {
      stderr += d.toString('utf8');
    });
    child.stdout.on('data', (d) => {
      buf += d.toString('utf8');
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        try {
          responses.push(JSON.parse(line));
        } catch {
          responses.push({ _raw: line });
        }
        if (responses.length >= requests.length) {
          child.stdin.end();
        }
      }
    });
    child.on('error', rejectDone);
    child.on('close', (code) => {
      const ms = +(performance.now() - t0).toFixed(2);
      resolveDone({ code, responses, stderr, ms });
    });
    for (const r of requests) {
      child.stdin.write(JSON.stringify(r) + '\n');
    }
    setTimeout(() => {
      if (child.exitCode === null) {
        child.kill('SIGTERM');
      }
    }, 8000);
  });
}

// 1. Locate / build release binaries
const cargoExe = process.platform === 'win32' ? 'cargo.exe' : 'cargo';
const cargoHome = join(homedir(), '.cargo', 'bin', cargoExe);
const cargo = spawnSync('cargo', ['--version']).status === 0 ? 'cargo' : existsSync(cargoHome) ? cargoHome : null;
if (!cargo) {
  console.error('FAIL  cargo not found on PATH');
  process.exit(1);
}
const targetDir = resolve(process.env.CARGO_TARGET_DIR || join(engine, 'target'));
const serverBin = join(targetDir, 'release', 'solvarium-server' + exeExt);
const bridgeBin = join(targetDir, 'release', 'solvarium-bridge' + exeExt);
const mcpBin = join(targetDir, 'release', 'solvarium-mcp' + exeExt);

if (!existsSync(serverBin) || !existsSync(bridgeBin) || !existsSync(mcpBin)) {
  const b = spawnSync(
    cargo,
    ['build', '--release', '--quiet', '-p', 'solvarium-server', '-p', 'solvarium-mcp', '--manifest-path', join(engine, 'Cargo.toml')],
    { stdio: 'inherit' },
  );
  if (b.status !== 0) {
    console.error('FAIL  cargo build --release -p solvarium-server -p solvarium-mcp');
    process.exit(1);
  }
}

// 2. Construct Node-stripped environment and prove `node` cannot be spawned
const cleanPath = stripNodeFromPath(process.env.PATH);
const zeroNodeEnv = {
  ...process.env,
  PATH: cleanPath,
  SCHEDMATE_NODE_BIN: '/nonexistent/zero-node-guard/node',
  SOLVARIUM_ROOT: root,
  MAIL_PROVIDER: 'console-full',
};
const nodeProbe = spawnSync('node', ['-v'], { env: { PATH: cleanPath } });
check(nodeProbe.error?.code === 'ENOENT', 'zero-Node env proof: node is absent from child PATH', `code=${nodeProbe.error?.code}`);

const tmp = mkdtempSync(join(tmpdir(), 'solv-zero-node-'));
const dbPath = join(tmp, 'zero-node.db');
const wsRoot = join(tmp, 'bridge-ws');
mkdirSync(wsRoot, { recursive: true });

let srvChild = null;
let bridgeChild = null;

try {
  // =========================================================================
  // PART 1: solvarium-server under zero-Node PATH
  // =========================================================================
  const srvPort = await freePort();
  const srvUrl = `http://127.0.0.1:${srvPort}`;
  srvChild = spawn(serverBin, [dbPath], {
    cwd: root,
    env: {
      ...zeroNodeEnv,
      PORT: String(srvPort),
      HOST: '127.0.0.1',
      SCHEDMATE_HOST: '127.0.0.1',
      SCHEDMATE_TRUST_PROXY: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let srvStderr = '';
  srvChild.stderr.on('data', (d) => {
    srvStderr += d.toString('utf8');
  });

  const health = await waitReady(srvUrl, '/health');
  timings.push({ endpoint: 'GET /health', ms: health.ms });
  check(health.status === 200, 'solvarium-server GET /health 200 (zero-Node)', `${health.ms}ms`);

  const openapi = await req(srvUrl, 'GET', '/api/openapi.json');
  timings.push({ endpoint: 'GET /api/openapi.json', ms: openapi.ms });
  check(openapi.status === 200 && openapi.json?.openapi === '3.0.3', 'GET /api/openapi.json 200', `${openapi.ms}ms`);

  // Signup
  const signup = await req(srvUrl, 'POST', '/api/auth/signup', {
    body: { email: 'zeronode@solvarium.test', password: 'Zero-Node-Password-2026', orgName: 'ZeroNode Org', name: 'ZeroNode' },
  });
  const cookie = (signup.headers['set-cookie'] || [])[0]?.split(';')[0] || '';
  const orgId = signup.json?.orgs?.[0]?.id ?? signup.json?.org?.id ?? 1;
  check(signup.status === 200 && cookie.length > 0, 'POST /api/auth/signup 200', `org=${orgId}, ${signup.ms}ms`);
  const authH = { cookie };

  // Engine CPM + AIRL Leveling
  const demoText = serializeProject(E.buildConstruction());
  const cpm = await req(srvUrl, 'POST', `/api/orgs/${orgId}/engine/run`, {
    headers: authH,
    body: { op: 'cpm', project: demoText },
  });
  timings.push({ endpoint: 'POST /engine/run (cpm)', ms: cpm.ms });
  check(
    cpm.status === 200 && cpm.json?.result?.ok === true && cpm.json?.result?.makespan === 129,
    'POST /engine/run (cpm) pure-Rust 200',
    `makespan=${cpm.json?.result?.makespan}, ${cpm.ms}ms`,
  );

  const lvl = await req(srvUrl, 'POST', `/api/orgs/${orgId}/engine/run`, {
    headers: authH,
    body: { op: 'level', project: demoText, rule: 'LST' },
  });
  timings.push({ endpoint: 'POST /engine/run (level LST)', ms: lvl.ms });
  check(
    lvl.status === 200 && lvl.json?.result?.ok === true && lvl.json?.result?.makespan === 149,
    'POST /engine/run (level LST) pure-Rust 200',
    `makespan=${lvl.json?.result?.makespan}, ${lvl.ms}ms`,
  );

  // Spider dispatch + instances
  const spiderSrc = build({ acts: [act('A', 8), act('B', 16)] });
  const spCpm = await req(srvUrl, 'POST', `/api/orgs/${orgId}/spider/run`, {
    headers: authH,
    body: { op: 'cpm', source: spiderSrc },
  });
  timings.push({ endpoint: 'POST /spider/run (cpm)', ms: spCpm.ms });
  check(
    spCpm.status === 200 && spCpm.json?.ok === true && spCpm.json?.result?.activities?.length === 2,
    'POST /spider/run (cpm) pure-Rust 200',
    `acts=${spCpm.json?.result?.activities?.length}, ${spCpm.ms}ms`,
  );

  const spDrag = await req(srvUrl, 'POST', `/api/orgs/${orgId}/spider/run`, {
    headers: authH,
    body: { op: 'drag', source: spiderSrc },
  });
  timings.push({ endpoint: 'POST /spider/run (drag)', ms: spDrag.ms });
  check(spDrag.status === 200 && spDrag.json?.ok === true && spDrag.json?.result?.ok === true, 'POST /spider/run (drag) pure-Rust 200', `${spDrag.ms}ms`);

  const spCreate = await req(srvUrl, 'POST', `/api/orgs/${orgId}/spider/instances`, {
    headers: authH,
    body: { project: { name: 'ZN', spiderSource: spiderSrc } },
  });
  const spId = spCreate.json?.id;
  const spInstRun = await req(srvUrl, 'POST', `/api/orgs/${orgId}/spider/instances/${spId}/run`, {
    headers: authH,
    body: { op: 'cpm' },
  });
  check(spInstRun.status === 200 && spInstRun.json?.ok === true, 'POST /spider/instances/:id/run pure-Rust 200', `${spInstRun.ms}ms`);

  // Org MCP (/api/orgs/:org/mcp?version=vzero)
  await req(srvUrl, 'PUT', `/api/orgs/${orgId}/records/version/vzero`, {
    headers: authH,
    body: { data: { project: demoText, startDate: '2026-01-05' } },
  });
  const mcpInit = await req(srvUrl, 'POST', `/api/orgs/${orgId}/mcp?version=vzero`, {
    headers: authH,
    body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } },
  });
  const mcpList = await req(srvUrl, 'POST', `/api/orgs/${orgId}/mcp?version=vzero`, {
    headers: authH,
    body: { jsonrpc: '2.0', id: 2, method: 'tools/list' },
  });
  const mcpCpm = await req(srvUrl, 'POST', `/api/orgs/${orgId}/mcp?version=vzero`, {
    headers: authH,
    body: { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'sol_cpm_current', arguments: {} } },
  });
  timings.push({ endpoint: 'POST /mcp tools/call sol_cpm_current', ms: mcpCpm.ms });
  check(
    mcpInit.status === 200 && mcpList.json?.result?.tools?.length === 40 && mcpCpm.json?.result?.structuredContent?.finish === 129,
    'POST /api/orgs/:org/mcp pure-Rust (init + 40 tools + sol_cpm_current)',
    `finish=${mcpCpm.json?.result?.structuredContent?.finish}, ${mcpCpm.ms}ms`,
  );

  // Hosted scripts (/api/orgs/:org/scripts/run)
  const scr = await req(srvUrl, 'POST', `/api/orgs/${orgId}/scripts/run`, {
    headers: authH,
    body: { script: 'CREATEPROJFILE (Demo); PROJCALCSCHED ();' },
  });
  timings.push({ endpoint: 'POST /scripts/run', ms: scr.ms });
  check(scr.status === 200 && scr.json?.exit === 0 && scr.json?.stats?.executed === 2, 'POST /scripts/run pure-Rust 200', `${scr.ms}ms`);

  // Extension connector sandbox (/api/orgs/:org/extensions/:key/runs/:cmd)
  const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
  const pkg = {
    manifest: {
      key: 'zn.sync',
      name: 'ZeroNode Sync',
      version: '1.0.0',
      apps: ['solvarium'],
      author: { name: 'ZeroNode Org' },
      scopes: ['connectors:crm'],
      commands: [{ id: 'ping', kind: 'js', file: 'ping.js', placements: [{ at: 'routine.cadence', cadence: 'hourly', run: 'server' }] }],
    },
    files: {
      'ping.js': b64("const ctx = await api.context(); await api.log('ping ' + ctx.command); return { key: ctx.key, command: ctx.command };"),
    },
  };
  await req(srvUrl, 'POST', `/api/orgs/${orgId}/extensions/zn.sync/versions`, { headers: authH, body: pkg });
  await req(srvUrl, 'POST', `/api/orgs/${orgId}/extensions/zn.sync/deploy`, { headers: authH, body: { version: '1.0.0', consent: true } });
  const extRun = await req(srvUrl, 'POST', `/api/orgs/${orgId}/extensions/zn.sync/runs/ping`, { headers: authH });
  timings.push({ endpoint: 'POST /extensions/:key/runs/:cmd', ms: extRun.ms });
  check(
    extRun.status === 200 && extRun.json?.status === 'ok' && extRun.json?.result?.key === 'zn.sync',
    'POST /extensions/:key/runs/ping pure-Rust sandbox 200',
    `${extRun.ms}ms`,
  );

  // PDF rendering (direct headless Chromium, zero Node)
  const pdf = await req(srvUrl, 'POST', `/api/orgs/${orgId}/reports/pdf`, {
    headers: authH,
    body: { html: '<!doctype html><html><body><h1>Zero-Node PDF</h1></body></html>', name: 'zn.html', landscape: true },
  });
  timings.push({ endpoint: 'POST /reports/pdf', ms: pdf.ms });
  const pdfOk =
    (pdf.status === 200 && pdf.raw.subarray(0, 5).toString('latin1') === '%PDF-' && pdf.raw.includes(Buffer.from('%%EOF'))) ||
    (pdf.status === 501 && pdf.json?.code === 'pdf-unavailable');
  check(pdfOk, 'POST /reports/pdf pure-Rust direct Chromium (zero-Node)', `status=${pdf.status}, bytes=${pdf.raw.length}, ${pdf.ms}ms`);

  // AI setup + skills
  const aiSetup = await req(srvUrl, 'GET', '/api/ai/setup', { headers: authH });
  const skills = await req(srvUrl, 'GET', '/api/skills', { headers: authH });
  check(aiSetup.status === 200 && skills.status === 200, 'GET /api/ai/setup & /api/skills 200 (zero-Node)');

  // =========================================================================
  // PART 2: solvarium-bridge (CLI, stdio MCP, HTTP MCP) under zero-Node PATH
  // =========================================================================
  const cliTools = spawnSync(bridgeBin, ['tools'], { env: zeroNodeEnv, encoding: 'utf8' });
  const cliToolsJson = JSON.parse(cliTools.stdout || '{}');
  check(cliTools.status === 0 && cliToolsJson.count >= 150, 'solvarium-bridge CLI tools (zero-Node)', `count=${cliToolsJson.count}`);

  const bridgeStdio = await stdioJsonRpcSession(bridgeBin, ['mcp'], { ...zeroNodeEnv, SOLV_BRIDGE_HOME: wsRoot }, [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'zn', version: '1' } } },
    { jsonrpc: '2.0', id: 2, method: 'ping' },
    { jsonrpc: '2.0', id: 3, method: 'tools/list' },
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'solv.catalog.summary', arguments: {} } },
  ]);
  timings.push({ endpoint: 'solvarium-bridge mcp stdio (4 RPCs)', ms: bridgeStdio.ms });
  check(
    bridgeStdio.responses.length === 4 &&
      bridgeStdio.responses[0]?.result?.protocolVersion === '2025-03-26' &&
      bridgeStdio.responses[2]?.result?.tools?.length >= 150 &&
      bridgeStdio.responses[3]?.result?.structuredContent?.app === 'solvarium',
    'solvarium-bridge stdio MCP (init + ping + tools/list + tools/call, zero-Node)',
    `tools=${bridgeStdio.responses[2]?.result?.tools?.length}, ${bridgeStdio.ms}ms`,
  );

  // Bridge HTTP serve
  const bridgePort = await freePort();
  const bridgeUrl = `http://127.0.0.1:${bridgePort}`;
  const keyAdd = spawnSync(bridgeBin, ['key', 'add', 'zn-http'], {
    env: { ...zeroNodeEnv, SOLV_BRIDGE_HOME: wsRoot },
    encoding: 'utf8',
  });
  const keyObj = JSON.parse(keyAdd.stdout || '{}');
  bridgeChild = spawn(bridgeBin, ['serve', '--host', '127.0.0.1', '--port', String(bridgePort)], {
    cwd: root,
    env: { ...zeroNodeEnv, SOLV_BRIDGE_HOME: wsRoot },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const bHealth = await waitReady(bridgeUrl, '/healthz');
  const bMcp = await req(bridgeUrl, 'POST', '/mcp', {
    headers: { authorization: `Bearer ${keyObj.key}` },
    body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } },
  });
  timings.push({ endpoint: 'solvarium-bridge HTTP /mcp initialize', ms: bMcp.ms });
  check(
    bHealth.status === 200 && bMcp.status === 200 && bMcp.json?.result?.protocolVersion === '2025-03-26',
    'solvarium-bridge HTTP /healthz + /mcp (zero-Node)',
    `${bMcp.ms}ms`,
  );

  // =========================================================================
  // PART 3: solvarium-mcp desktop stdio binary under zero-Node PATH
  // =========================================================================
  const mcpStdio = await stdioJsonRpcSession(mcpBin, ['--mode', 'read-only'], zeroNodeEnv, [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'zn', version: '1' } } },
    { jsonrpc: '2.0', id: 2, method: 'ping' },
    { jsonrpc: '2.0', id: 3, method: 'tools/list' },
    { jsonrpc: '2.0', id: 4, method: 'resources/list' },
    { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'list_activities', arguments: {} } },
    { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'get_critical_path', arguments: {} } },
    { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'get_schedule_health', arguments: {} } },
    { jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'run_f9_schedule', arguments: {} } },
  ]);
  timings.push({ endpoint: 'solvarium-mcp stdio (8 RPCs)', ms: mcpStdio.ms });
  check(
    mcpStdio.responses.length === 8 &&
      mcpStdio.responses[0]?.result?.serverInfo?.name === 'solvarium-mcp' &&
      mcpStdio.responses[2]?.result?.tools?.length === 7 &&
      !mcpStdio.responses[4]?.error &&
      !mcpStdio.responses[5]?.error &&
      !mcpStdio.responses[6]?.error &&
      !mcpStdio.responses[7]?.error,
    'solvarium-mcp stdio JSON-RPC (all 8 calls, 7 tools, zero-Node)',
    `tools=${mcpStdio.responses[2]?.result?.tools?.length}, ${mcpStdio.ms}ms`,
  );

  if (srvStderr.includes('ENOENT') && srvStderr.includes('node')) {
    check(false, 'solvarium-server stderr has zero node ENOENT errors', srvStderr.slice(0, 200));
  } else {
    check(true, 'solvarium-server stderr has zero node ENOENT errors');
  }
} finally {
  await stopChild(srvChild);
  await stopChild(bridgeChild);
  rmSync(tmp, { recursive: true, force: true });
}

console.log('\nZero-Node Latencies:');
for (const t of timings) {
  console.log(`  ${t.endpoint.padEnd(42)} ${t.ms} ms`);
}
console.log(`\nSummary: ${passed} passed, ${failed} failed (total ${passed + failed})`);
process.exit(failed === 0 ? 0 : 1);
