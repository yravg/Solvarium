#!/usr/bin/env node
// Parity Swarm #32: Isolated Rust vs Node Bridge + Core Server Security & Parity Gate.
// Runs completely in an isolated temp directory on ephemeral ports (never touches 33033,
// ~/.local/share/solvarium, or /Applications/Solvarium.app) and verifies clean SIGTERM shutdown (0 orphans).
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { createServer as netServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const engine = join(root, 'engine-rs');
const exeExt = process.platform === 'win32' ? '.exe' : '';

let passed = 0;
let failed = 0;
const results = [];

function check(cond, label, detail = '') {
  if (cond) {
    passed++;
    console.log(`PASS  ${label}`);
  } else {
    failed++;
    console.error(`FAIL  ${label}${detail ? ` :: ${detail}` : ''}`);
  }
  results.push({ ok: !!cond, label, detail });
  return !!cond;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

function req(baseUrl, method, path, { headers = {}, body = null } = {}) {
  return new Promise((res, rej) => {
    const u = new URL(path, baseUrl);
    const h = { ...headers };
    let payload = null;
    if (body != null) {
      if (Buffer.isBuffer(body) || typeof body === 'string') {
        payload = body;
      } else {
        payload = JSON.stringify(body);
        if (!Object.keys(h).some((k) => k.toLowerCase() === 'content-type')) {
          h['content-type'] = 'application/json';
        }
      }
      h['content-length'] = String(Buffer.byteLength(payload));
    }
    const r = httpRequest(
      {
        hostname: u.hostname,
        port: u.port,
        path: u.pathname + u.search,
        method,
        headers: h,
      },
      (resp) => {
        const chunks = [];
        resp.on('data', (c) => chunks.push(c));
        resp.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try { json = JSON.parse(text); } catch {}
          res({ status: resp.statusCode, headers: resp.headers, text, json });
        });
      },
    );
    r.on('error', rej);
    if (payload != null) r.write(payload);
    r.end();
  });
}

async function waitHealthy(url, path = '/healthz', timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await req(url, 'GET', path);
      if (r.status === 200) return true;
    } catch {}
    await sleep(100);
  }
  return false;
}

function listChildPids(pid) {
  if (!pid || process.platform === 'win32') return [];
  const out = spawnSync('pgrep', ['-P', String(pid)], { encoding: 'utf8' });
  if (out.status !== 0 || !out.stdout.trim()) return [];
  return out.stdout.trim().split(/\s+/).map(Number).filter(Boolean);
}

function isPidAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function stopAndVerifyNoOrphans(child, name) {
  if (!child || child.exitCode !== null) return true;
  const childrenBefore = listChildPids(child.pid);
  const exited = new Promise((res) => child.once('exit', (code, sig) => res({ code, sig })));
  child.kill('SIGTERM');
  const outcome = await Promise.race([
    exited,
    sleep(5000).then(() => null),
  ]);
  if (!outcome) {
    child.kill('SIGKILL');
    check(false, `${name}: clean SIGTERM shutdown`, 'timed out after 5000ms');
    return false;
  }
  await sleep(200);
  const survivingParent = isPidAlive(child.pid);
  const survivingKids = childrenBefore.filter(isPidAlive);
  check(
    !survivingParent && survivingKids.length === 0,
    `${name}: clean SIGTERM shutdown (0 orphans)`,
    `parentAlive=${survivingParent} survivingKids=${JSON.stringify(survivingKids)}`,
  );
  return !survivingParent && survivingKids.length === 0;
}

const cargoBin = spawnSync('cargo', ['--version']).status === 0
  ? 'cargo'
  : existsSync(join(homedir(), '.cargo', 'bin', 'cargo' + exeExt))
    ? join(homedir(), '.cargo', 'bin', 'cargo' + exeExt)
    : null;
if (!cargoBin) {
  console.error('FAIL  cargo not found');
  process.exit(1);
}

console.log('Building solvarium-bridge and solvarium-server (release)...');
const build = spawnSync(
  cargoBin,
  [
    'build',
    '--release',
    '--quiet',
    '-p',
    'solvarium-server',
    '--bins',
    '--manifest-path',
    join(engine, 'Cargo.toml'),
  ],
  { stdio: 'inherit' },
);
if (build.status !== 0) {
  console.error('FAIL  cargo build --release -p solvarium-server --bins');
  process.exit(1);
}

const targetDir = resolve(process.env.CARGO_TARGET_DIR || join(engine, 'target'), 'release');
const bridgeBin = join(targetDir, 'solvarium-bridge' + exeExt);
const serverBin = join(targetDir, 'solvarium-server' + exeExt);

const tmp = mkdtempSync(join(tmpdir(), 'solv-parity-bridge-'));
const spawned = [];

try {
  // =========================================================================
  // PART 1: Bridge HTTP + OAuth 2.1 + KeyStore + Security Parity (Rust vs Node)
  // =========================================================================
  const rsWs = join(tmp, 'rs-bridge-ws');
  const nodeWs = join(tmp, 'node-bridge-ws');
  mkdirSync(nodeWs, { recursive: true });
  const rsPort = await freePort();
  const nodePort = await freePort();
  const metricsTok = 'metrics_secret_' + randomBytes(12).toString('hex');

  const rsBridgeEnv = {
    ...process.env,
    SOLV_BRIDGE_DIR: rsWs,
    SOLV_KEYS_FILE: join(rsWs, 'keys.json'),
    SOLV_OAUTH_FILE: join(rsWs, 'oauth.json'),
    SOLV_ACCESS_LOG: join(rsWs, 'access.log'),
    SOLV_METRICS_TOKEN: metricsTok,
    SOLV_HTTP_MAX_BODY: '4096',
    SOLV_RATE_LIMIT: '15',
  };

  // Key CLI parity via solvarium-bridge binary
  const addOut = spawnSync(bridgeBin, ['key', 'add', 'parity-ci', '--plan', 'free'], {
    env: rsBridgeEnv,
    encoding: 'utf8',
  });
  check(addOut.status === 0, 'bridge CLI: key add succeeds', addOut.stderr);
  const rsKeyObj = JSON.parse(addOut.stdout || '{}');
  check(
    typeof rsKeyObj.key === 'string' && rsKeyObj.key.startsWith('solv_') && rsKeyObj.id.startsWith('k-'),
    'bridge CLI: key add returns solv_ secret and k- id',
  );
  const usageOut = spawnSync(bridgeBin, ['key', 'usage'], { env: rsBridgeEnv, encoding: 'utf8' });
  check(
    usageOut.status === 0 && JSON.parse(usageOut.stdout || '[]').length === 1,
    'bridge CLI: key usage alias parity',
  );

  // Start Rust solvarium-bridge serve
  const rsBridge = spawn(bridgeBin, ['serve', '--host', '127.0.0.1', '--port', String(rsPort)], {
    env: rsBridgeEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  spawned.push({ child: rsBridge, name: 'solvarium-bridge' });

  // Start Node reference bridge in-process on ephemeral port
  const { workspace } = await import(pathToFileURL(join(root, 'server', 'bridge', 'core.mjs')).href);
  const { solvBridge } = await import(pathToFileURL(join(root, 'server', 'bridge', 'index.mjs')).href);
  const { keyStore, listen } = await import(pathToFileURL(join(root, 'server', 'bridge', 'http.mjs')).href);
  const nodeKeys = keyStore(join(nodeWs, 'keys.json'));
  const nodeKeyObj = nodeKeys.add('parity-ci', 'free', ['*']);
  const nodeBridgeSrv = await listen({
    port: nodePort,
    host: '127.0.0.1',
    bridge: solvBridge({ ws: workspace(nodeWs) }),
    keys: nodeKeys,
    env: {
      ...process.env,
      SOLV_BRIDGE_DIR: nodeWs,
      SOLV_KEYS_FILE: join(nodeWs, 'keys.json'),
      SOLV_OAUTH_FILE: join(nodeWs, 'oauth.json'),
      SOLV_ACCESS_LOG: join(nodeWs, 'access.log'),
      SOLV_METRICS_TOKEN: metricsTok,
      SOLV_HTTP_MAX_BODY: '4096',
      SOLV_RATE_LIMIT: '15',
    },
  });

  const rsUrl = `http://127.0.0.1:${rsPort}`;
  const nodeUrl = `http://127.0.0.1:${nodePort}`;
  check(await waitHealthy(rsUrl, '/healthz'), 'solvarium-bridge started and /healthz is 200');
  check(await waitHealthy(nodeUrl, '/healthz'), 'node bridge started and /healthz is 200');

  async function comparePair(label, method, path, optsRs = {}, optsNode = optsRs) {
    const [rRs, rNode] = await Promise.all([
      req(rsUrl, method, path, optsRs),
      req(nodeUrl, method, path, optsNode),
    ]);
    check(
      rRs.status === rNode.status,
      `parity status [${method} ${path}] ${label}: rs=${rRs.status} node=${rNode.status}`,
      `rsBody=${rRs.text.slice(0, 140)} nodeBody=${rNode.text.slice(0, 140)}`,
    );
    return { rRs, rNode };
  }

  // Healthz + 404 + 405 + Origin 403 + Metrics 401/200 + Auth 401 + Bad JSON 400 + Oversized 413
  {
    const { rRs, rNode } = await comparePair('healthz', 'GET', '/healthz');
    check(
      rRs.json?.ok === true && rRs.json?.bridge === rNode.json?.bridge,
      'parity /healthz payload matches Node',
    );
  }
  await comparePair('unknown route 404', 'GET', '/no-such-route');
  {
    const { rRs, rNode } = await comparePair('GET /mcp 405', 'GET', '/mcp');
    check(rRs.headers.allow === 'POST' && rNode.headers.allow === 'POST', 'parity /mcp 405 Allow: POST');
  }
  await comparePair('disallowed origin 403', 'POST', '/mcp', {
    headers: { origin: 'https://evil.example' },
    body: { jsonrpc: '2.0', id: 1, method: 'ping' },
  });
  await comparePair('metrics missing token 401', 'GET', '/metrics');
  await comparePair('metrics wrong token 401', 'GET', '/metrics', {
    headers: { authorization: 'Bearer wrong_token' },
  });
  await comparePair('metrics valid token 200', 'GET', '/metrics', {
    headers: { authorization: `Bearer ${metricsTok}` },
  });
  {
    const { rRs, rNode } = await comparePair('mcp unauth 401', 'POST', '/mcp', {
      body: { jsonrpc: '2.0', id: 1, method: 'ping' },
    });
    check(
      String(rRs.headers['www-authenticate'] || '').includes('resource_metadata=') &&
        String(rNode.headers['www-authenticate'] || '').includes('resource_metadata='),
      'parity /mcp 401 WWW-Authenticate advertises resource_metadata',
    );
  }
  await comparePair(
    'mcp malformed JSON 400',
    'POST',
    '/mcp',
    { headers: { authorization: `Bearer ${rsKeyObj.key}`, 'content-type': 'application/json' }, body: '{not-json' },
    { headers: { authorization: `Bearer ${nodeKeyObj.key}`, 'content-type': 'application/json' }, body: '{not-json' },
  );
  await comparePair(
    'mcp oversized body 413',
    'POST',
    '/mcp',
    { headers: { authorization: `Bearer ${rsKeyObj.key}` }, body: 'x'.repeat(5000) },
    { headers: { authorization: `Bearer ${nodeKeyObj.key}` }, body: 'x'.repeat(5000) },
  );
  {
    const { rRs, rNode } = await comparePair(
      'mcp initialize 200',
      'POST',
      '/mcp',
      { headers: { authorization: `Bearer ${rsKeyObj.key}` }, body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'parity', version: '1' } } } },
      { headers: { authorization: `Bearer ${nodeKeyObj.key}` }, body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'parity', version: '1' } } } },
    );
    check(
      rRs.json?.result?.protocolVersion === rNode.json?.result?.protocolVersion,
      'parity /mcp initialize protocolVersion matches',
    );
  }
  await comparePair(
    'mcp notification 202',
    'POST',
    '/mcp',
    { headers: { authorization: `Bearer ${rsKeyObj.key}` }, body: { jsonrpc: '2.0', method: 'notifications/initialized' } },
    { headers: { authorization: `Bearer ${nodeKeyObj.key}` }, body: { jsonrpc: '2.0', method: 'notifications/initialized' } },
  );

  // =========================================================================
  // PART 2: OAuth 2.1 Full Lifecycle + Security Negative Checks (Rust vs Node)
  // =========================================================================
  {
    const { rRs, rNode } = await comparePair('RFC 9728 protected resource', 'GET', '/.well-known/oauth-protected-resource');
    check(
      Array.isArray(rRs.json?.scopes_supported) &&
        JSON.stringify(rRs.json.scopes_supported) === JSON.stringify(rNode.json.scopes_supported),
      'parity OAuth protected-resource scopes_supported matches Node exactly',
    );
  }
  await comparePair('RFC 9728 /mcp suffix', 'GET', '/.well-known/oauth-protected-resource/mcp');
  {
    const { rRs, rNode } = await comparePair('RFC 8414 auth server', 'GET', '/.well-known/oauth-authorization-server');
    check(
      rRs.json?.code_challenge_methods_supported?.[0] === 'S256' &&
        rNode.json?.code_challenge_methods_supported?.[0] === 'S256',
      'parity OAuth authorization-server S256 PKCE advertised',
    );
  }
  await comparePair('GET /register 405', 'GET', '/register');
  await comparePair('POST /register bad redirect http://evil 400', 'POST', '/register', {
    body: { client_name: 'Bad', redirect_uris: ['http://evil.example/cb'] },
  });
  await comparePair('POST /register non-public client 400', 'POST', '/register', {
    body: { client_name: 'Bad', redirect_uris: ['https://app.example/cb'], token_endpoint_auth_method: 'client_secret_basic' },
  });

  // Full OAuth 2.1 PKCE S256 + refresh rotation + reuse family revocation on BOTH Rust & Node
  async function runOAuthFlow(baseUrl, keySecret, label) {
    const reg = await req(baseUrl, 'POST', '/register', {
      body: { client_name: 'ParityClient', redirect_uris: ['http://127.0.0.1:49999/cb'] },
    });
    check(reg.status === 201 && reg.json?.client_id?.startsWith('solvc_'), `${label}: POST /register -> 201`);
    const clientId = reg.json.client_id;

    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk_12345';
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const authQ = `/authorize?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent('http://127.0.0.1:49999/cb')}&response_type=code&code_challenge=${challenge}&code_challenge_method=S256&state=st42`;

    // Negative: missing PKCE
    const badAuth = await req(baseUrl, 'GET', `/authorize?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent('http://127.0.0.1:49999/cb')}&response_type=code`);
    check(badAuth.status === 400 && badAuth.headers['x-frame-options'] === 'DENY', `${label}: GET /authorize without PKCE -> 400 + X-Frame-Options DENY`);

    // Consent page
    const consent = await req(baseUrl, 'GET', authQ);
    const nonce = (/name="nonce"\s+value="([^"]+)"/.exec(consent.text) || [])[1];
    check(consent.status === 200 && !!nonce, `${label}: GET /authorize -> 200 consent with nonce`);

    // Negative: cross-site POST /authorize -> 403
    const csrfPost = await req(baseUrl, 'POST', '/authorize', {
      headers: { origin: 'https://evil.example', 'content-type': 'application/x-www-form-urlencoded' },
      body: `nonce=${encodeURIComponent(nonce)}&key=${encodeURIComponent(keySecret)}&action=allow`,
    });
    check(csrfPost.status === 403, `${label}: POST /authorize cross-site Origin -> 403`);

    // Negative: wrong key -> 401 + fresh nonce
    const wrongKey = await req(baseUrl, 'POST', '/authorize', {
      headers: { origin: baseUrl, 'content-type': 'application/x-www-form-urlencoded' },
      body: `nonce=${encodeURIComponent(nonce)}&key=solv_wrongwrongwrongwrongwrong&action=allow`,
    });
    const nonce2 = (/name="nonce"\s+value="([^"]+)"/.exec(wrongKey.text) || [])[1];
    check(wrongKey.status === 401 && !!nonce2 && nonce2 !== nonce, `${label}: POST /authorize wrong key -> 401 with fresh nonce`);

    // Allow -> 302 with code
    const allow = await req(baseUrl, 'POST', '/authorize', {
      headers: { origin: baseUrl, 'content-type': 'application/x-www-form-urlencoded' },
      body: `nonce=${encodeURIComponent(nonce2)}&key=${encodeURIComponent(keySecret)}&action=allow`,
    });
    const loc = allow.headers.location ? new URL(allow.headers.location) : null;
    const code = loc?.searchParams.get('code');
    check(allow.status === 302 && code?.startsWith('solvac_') && loc?.searchParams.get('state') === 'st42', `${label}: POST /authorize allow -> 302 with solvac_ code`);

    // Token exchange
    const tok = await req(baseUrl, 'POST', '/token', {
      body: { grant_type: 'authorization_code', code, client_id: clientId, redirect_uri: 'http://127.0.0.1:49999/cb', code_verifier: verifier },
    });
    check(
      tok.status === 200 && tok.json?.access_token?.startsWith('solvat_') && tok.json?.refresh_token?.startsWith('solvrt_'),
      `${label}: POST /token authorization_code -> 200 solvat_ + solvrt_`,
    );

    // Use OAuth access token on /mcp
    const mcpOk = await req(baseUrl, 'POST', '/mcp', {
      headers: { authorization: `Bearer ${tok.json.access_token}` },
      body: { jsonrpc: '2.0', id: 2, method: 'ping' },
    });
    check(mcpOk.status === 200 && mcpOk.json?.id === 2, `${label}: POST /mcp with OAuth solvat_ -> 200`);

    // Refresh token rotation
    const rot = await req(baseUrl, 'POST', '/token', {
      body: { grant_type: 'refresh_token', refresh_token: tok.json.refresh_token, client_id: clientId },
    });
    check(
      rot.status === 200 && rot.json?.access_token !== tok.json.access_token && rot.json?.refresh_token !== tok.json.refresh_token,
      `${label}: POST /token refresh_token rotation -> 200 new pair`,
    );

    // OAuth 2.1 reuse detection: replay old refresh token -> 400 AND revokes rotated family!
    const replay = await req(baseUrl, 'POST', '/token', {
      body: { grant_type: 'refresh_token', refresh_token: tok.json.refresh_token, client_id: clientId },
    });
    check(replay.status === 400 && replay.json?.error === 'invalid_grant', `${label}: replayed refresh_token -> 400 invalid_grant`);
    const afterReplay = await req(baseUrl, 'POST', '/mcp', {
      headers: { authorization: `Bearer ${rot.json.access_token}` },
      body: { jsonrpc: '2.0', id: 3, method: 'ping' },
    });
    check(afterReplay.status === 401, `${label}: refresh replay revoked rotated access_token (401)`);

    // Unsupported grant type -> 400; RFC 7009 /revoke -> 200
    const badGrant = await req(baseUrl, 'POST', '/token', { body: { grant_type: 'client_credentials' } });
    check(badGrant.status === 400 && badGrant.json?.error === 'unsupported_grant_type', `${label}: unsupported_grant_type -> 400`);
    const rev = await req(baseUrl, 'POST', '/revoke', { body: { token: rot.json.refresh_token } });
    check(rev.status === 200, `${label}: POST /revoke -> 200`);
  }

  await runOAuthFlow(rsUrl, rsKeyObj.key, 'Rust OAuth');
  await runOAuthFlow(nodeUrl, nodeKeyObj.key, 'Node OAuth');

  // Rate limit 429 check on Rust bridge (SOLV_RATE_LIMIT=15)
  let saw429 = false;
  for (let i = 0; i < 20; i++) {
    const r = await req(rsUrl, 'POST', '/mcp', {
      headers: { authorization: `Bearer ${rsKeyObj.key}` },
      body: { jsonrpc: '2.0', id: 100 + i, method: 'ping' },
    });
    if (r.status === 429 && r.headers['retry-after'] === '60') {
      saw429 = true;
      break;
    }
  }
  check(saw429, 'Rust bridge: rate limit trips 429 with Retry-After: 60');

  // Access log check
  const logLines = existsSync(join(rsWs, 'access.log'))
    ? readFileSync(join(rsWs, 'access.log'), 'utf8').trim().split('\n').filter(Boolean)
    : [];
  check(logLines.length >= 10, `Rust bridge: access.log recorded ${logLines.length} JSONL entries`);

  await new Promise((r) => nodeBridgeSrv.close(r));

  // =========================================================================
  // PART 3: Core Server /api/orgs/:org/mcp + Chat Attachment Traversal + SSRF
  // =========================================================================
  const rsSrvPort = await freePort();
  const nodeSrvPort = await freePort();
  const rsDb = join(tmp, 'rs-core.db');
  const nodeDb = join(tmp, 'node-core.db');
  const attachRoot = join(tmp, 'allowed-root');
  mkdirSync(attachRoot, { recursive: true });
  writeFileSync(join(tmp, 'secret.txt'), 'TOP_SECRET_OUTSIDE_ROOT');
  const srvEnvBase = {
    ...process.env,
    NODE_ENV: 'development',
    MAIL_PROVIDER: 'console-full',
    SCHEDMATE_SESSION_SECRET: 'parity-test-session-secret-32bytes!!',
    SCHEDMATE_AI_SECRET: 'parity-test-ai-secret-32bytes-key!!',
    SOLV_CHAT_FAKE: '1',
    SOLV_ATTACH_ROOTS: attachRoot,
    SCHEDMATE_TRUST_PROXY: '1',
  };

  const rsServer = spawn(serverBin, [rsDb], {
    env: { ...srvEnvBase, PORT: String(rsSrvPort), HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  spawned.push({ child: rsServer, name: 'solvarium-server' });

  const nodeServer = spawn(process.execPath, [join(root, 'server', 'index.mjs'), nodeDb], {
    env: { ...srvEnvBase, PORT: String(nodeSrvPort), HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  spawned.push({ child: nodeServer, name: 'node-server' });

  const rsSrvUrl = `http://127.0.0.1:${rsSrvPort}`;
  const nodeSrvUrl = `http://127.0.0.1:${nodeSrvPort}`;
  check(await waitHealthy(rsSrvUrl, '/health'), 'solvarium-server started and /health is 200');
  check(await waitHealthy(nodeSrvUrl, '/health'), 'node server started and /health is 200');

  async function signupAndOrg(baseUrl, tag) {
    const email = `parity-${tag}@solvarium.test`;
    const r = await req(baseUrl, 'POST', '/api/auth/signup', {
      headers: { 'x-forwarded-for': '198.51.100.10' },
      body: { email, password: 'StrongPassword!2026', name: 'Parity User', orgName: 'Parity Org' },
    });
    const setCookie = [].concat(r.headers['set-cookie'] || []).find((c) => c.startsWith('sm_session='));
    const cookie = setCookie ? setCookie.split(';')[0] : '';
    const me = await req(baseUrl, 'GET', '/api/auth/me', { headers: { cookie } });
    const orgId = me.json?.orgs?.[0]?.id;
    return { cookie, orgId, signupStatus: r.status };
  }

  const rsAuth = await signupAndOrg(rsSrvUrl, 'rs');
  const nodeAuth = await signupAndOrg(nodeSrvUrl, 'node');
  check(rsAuth.signupStatus === nodeAuth.signupStatus && !!rsAuth.orgId && !!nodeAuth.orgId, 'core servers: signup & org creation parity');

  // /api/orgs/:org/mcp unauth 401
  {
    const [rRs, rNode] = await Promise.all([
      req(rsSrvUrl, 'POST', `/api/orgs/${rsAuth.orgId}/mcp`, { body: { jsonrpc: '2.0', id: 1, method: 'initialize' } }),
      req(nodeSrvUrl, 'POST', `/api/orgs/${nodeAuth.orgId}/mcp`, { body: { jsonrpc: '2.0', id: 1, method: 'initialize' } }),
    ]);
    check(rRs.status === 401 && rNode.status === 401, `parity /api/orgs/:org/mcp unauth 401: rs=${rRs.status} node=${rNode.status}`);
  }

  // /api/orgs/:org/mcp authenticated initialize (proves .ts import fix in routes/mcp.rs!)
  {
    const [rRs, rNode] = await Promise.all([
      req(rsSrvUrl, 'POST', `/api/orgs/${rsAuth.orgId}/mcp`, {
        headers: { cookie: rsAuth.cookie, origin: rsSrvUrl },
        body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } } },
      }),
      req(nodeSrvUrl, 'POST', `/api/orgs/${nodeAuth.orgId}/mcp`, {
        headers: { cookie: nodeAuth.cookie, origin: nodeSrvUrl },
        body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } } },
      }),
    ]);
    check(
      rRs.status === 200 && rNode.status === 200 && rRs.json?.result?.protocolVersion === rNode.json?.result?.protocolVersion,
      `parity /api/orgs/:org/mcp initialize 200: rs=${rRs.status} node=${rNode.status}`,
      `rs=${rRs.text.slice(0, 140)}`,
    );
  }

  // /api/orgs/:org/mcp wrong org -> 404
  {
    const [rRs, rNode] = await Promise.all([
      req(rsSrvUrl, 'POST', '/api/orgs/999999/mcp', {
        headers: { cookie: rsAuth.cookie, origin: rsSrvUrl },
        body: { jsonrpc: '2.0', id: 1, method: 'ping' },
      }),
      req(nodeSrvUrl, 'POST', '/api/orgs/999999/mcp', {
        headers: { cookie: nodeAuth.cookie, origin: nodeSrvUrl },
        body: { jsonrpc: '2.0', id: 1, method: 'ping' },
      }),
    ]);
    check(rRs.status === 404 && rNode.status === 404, `parity /api/orgs/999999/mcp wrong org 404: rs=${rRs.status} node=${rNode.status}`);
  }

  // Chat attachment path traversal refusal parity
  {
    const traversalBody = {
      turnId: 'turn_traversal_check_1',
      models: ['auto'],
      messages: [{ role: 'user', content: 'read secret' }],
      attachments: [{ path: join(attachRoot, '..', 'secret.txt') }],
    };
    const [rRs, rNode] = await Promise.all([
      req(rsSrvUrl, 'POST', '/api/ai/shell/turn', {
        headers: { cookie: rsAuth.cookie, origin: rsSrvUrl },
        body: traversalBody,
      }),
      req(nodeSrvUrl, 'POST', '/api/ai/shell/turn', {
        headers: { cookie: nodeAuth.cookie, origin: nodeSrvUrl },
        body: traversalBody,
      }),
    ]);
    check(
      rRs.status === 400 && rNode.status === 400 && rRs.json?.code === 'attachment_refused' && rNode.json?.code === 'attachment_refused',
      `parity /api/ai/shell/turn path traversal 400 attachment_refused: rs=${rRs.status}/${rRs.json?.code} node=${rNode.status}/${rNode.json?.code}`,
    );
  }

  // SSRF guard parity on /api/ai/setup/test (cloud metadata IP 169.254.169.254)
  {
    const ssrfBody = {
      provider: 'custom',
      baseUrl: 'http://169.254.169.254/latest/meta-data/',
      apiKey: 'sk-test-1234567890',
      model: 'gpt-4o-mini',
    };
    const [rRs, rNode] = await Promise.all([
      req(rsSrvUrl, 'POST', `/api/ai/setup/test?org=${rsAuth.orgId}`, {
        headers: { cookie: rsAuth.cookie, origin: rsSrvUrl },
        body: ssrfBody,
      }),
      req(nodeSrvUrl, 'POST', `/api/ai/setup/test?org=${nodeAuth.orgId}`, {
        headers: { cookie: nodeAuth.cookie, origin: nodeSrvUrl },
        body: ssrfBody,
      }),
    ]);
    check(
      rRs.status === 400 && rNode.status === 400,
      `parity SSRF metadata IP guard 400: rs=${rRs.status} node=${rNode.status}`,
      `rs=${rRs.text.slice(0, 140)} node=${rNode.text.slice(0, 140)}`,
    );
  }

  // =========================================================================
  // PART 4: Clean SIGTERM shutdown & 0 orphans for every spawned server
  // =========================================================================
  for (const s of spawned) {
    await stopAndVerifyNoOrphans(s.child, s.name);
  }
} finally {
  for (const s of spawned) {
    try { if (s.child.exitCode === null) s.child.kill('SIGKILL'); } catch {}
  }
  try { rmSync(tmp, { recursive: true, force: true }); } catch {}
}

console.log(`\nSummary: ${passed} passed, ${failed} failed (total ${passed + failed})`);
process.exit(failed === 0 ? 0 : 1);
