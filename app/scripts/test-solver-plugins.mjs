// E2E verification for Option 2 Wave 2D: Language-Agnostic Solver Plugin SDK (solvarium.solver.v1)
// Tests real Rust solvarium-server + Python 3 stdio + Python 3 HTTP + Browser JS + verifier + security gates.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, '..');
const ROOT = path.resolve(APP_DIR, '..');

function findServerBin() {
  const ext = process.platform === 'win32' ? '.exe' : '';
  const candidates = [
    path.join(ROOT, 'engine-rs', 'target', 'release', `solvarium-server${ext}`),
    path.join(ROOT, 'engine-rs', 'target', 'debug', `solvarium-server${ext}`),
  ];
  return candidates.find((p) => existsSync(p)) || null;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

async function waitForHealth(baseUrl, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${baseUrl}/healthz`);
      if (r.ok) return;
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error(`Timed out waiting for ${baseUrl}/healthz`);
}

function startProcess(cmd, args, env) {
  const child = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
  return {
    child,
    getStderr: () => stderr,
    stop: () => new Promise((resolve) => {
      if (child.exitCode !== null) return resolve();
      child.once('exit', () => resolve());
      child.kill('SIGTERM');
      setTimeout(() => {
        if (child.exitCode === null) child.kill('SIGKILL');
      }, 1500).unref();
    }),
  };
}

async function run() {
  // 0. Validate JSON schemas parse cleanly
  const schemaDir = path.join(ROOT, 'plugins', 'solver-sdk', 'schema');
  for (const name of ['plugin-manifest.v1.schema.json', 'solver-request.v1.schema.json', 'solver-response.v1.schema.json']) {
    const parsed = JSON.parse(readFileSync(path.join(schemaDir, name), 'utf8'));
    assert.equal(parsed.$schema, 'https://json-schema.org/draft/2020-12/schema');
  }

  // 1. Test Browser JS example plugin + solverPluginClient.js directly
  const browserMod = await import(pathToFileURL(path.join(ROOT, 'plugins', 'solver-sdk', 'examples', 'browser-js', 'priority-rule-plugin.mjs')).href);
  const clientMod = await import(pathToFileURL(path.join(APP_DIR, 'src', 'plugins', 'solverPluginClient.js')).href);
  const project = clientMod.buildCleanRoomBenchSchedule('riverside-rcpsp');

  const browserResp = browserMod.solve({
    protocol: 'solvarium.solver.v1',
    requestId: 'test-browser-1',
    seed: 42,
    objective: 'makespan',
    project,
  });
  assert.equal(browserResp.status, 'ok');
  assert.equal(browserResp.schedule.length, project.activities.length);
  const clientCheck = clientMod.verifyScheduleClient(project, browserResp.schedule);
  assert.equal(clientCheck.feasible, true, `Browser schedule must be feasible: ${JSON.stringify(clientCheck.violations)}`);

  const h2h = await clientMod.runSolverPluginHeadToHead({
    plugin: clientMod.BUILTIN_BROWSER_PLUGINS[0],
    project,
    seed: 42,
  });
  assert.equal(h2h.feasible, true);
  assert.equal(h2h.baseline.feasible, true);
  console.log(`PASS browser-js plugin (makespan=${h2h.kpis.makespan}, baseline=${h2h.baseline.makespan})`);

  // 2. Locate compiled Rust solvarium-server binary
  const serverBin = findServerBin();
  if (!serverBin) {
    console.log('SKIP rust server E2E: solvarium-server binary not built (run cargo build --release -p solvarium-server in engine-rs/)');
    return;
  }

  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'solv-plugins-e2e-'));
  const distDir = path.join(tmpDir, 'dist');
  const pluginDir = path.join(tmpDir, 'plugins');
  mkdirSync(distDir, { recursive: true });
  mkdirSync(pluginDir, { recursive: true });
  writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><title>Solvarium Test</title>');

  const procs = [];
  try {
    // 2a. Start Python HTTP solver microservice on a free loopback port
    const pyHttpPort = await getFreePort();
    const pyHttpScript = path.join(ROOT, 'plugins', 'solver-sdk', 'examples', 'python-http', 'server.py');
    const pyHttpProc = startProcess('python3', [pyHttpScript, '--host', '127.0.0.1', '--port', String(pyHttpPort)], {});
    procs.push(pyHttpProc);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Python HTTP solver failed to start: ${pyHttpProc.getStderr()}`)), 6000);
      let out = '';
      pyHttpProc.child.stdout.on('data', (d) => {
        out += d.toString('utf8');
        if (out.includes('SOLVER_HTTP_READY')) {
          clearTimeout(timer);
          resolve();
        }
      });
      pyHttpProc.child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Python HTTP solver exited early (${code}): ${pyHttpProc.getStderr()}`));
      });
    });

    // Write test manifests in tmp pluginDir
    const writeManifest = (sub, obj) => {
      const dir = path.join(pluginDir, sub);
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(obj, null, 2));
    };
    writeManifest('python-http-test', {
      protocol: 'solvarium.solver.v1',
      id: 'python-http-test',
      name: 'Python HTTP Test Microservice',
      version: '1.0.0',
      language: 'python',
      transport: 'http',
      entrypoint: { url: `http://127.0.0.1:${pyHttpPort}/solve` },
    });
    writeManifest('ssrf-evil', {
      protocol: 'solvarium.solver.v1',
      id: 'ssrf-evil',
      name: 'Evil Metadata SSRF Test',
      version: '1.0.0',
      language: 'python',
      transport: 'http',
      entrypoint: { url: 'http://169.254.169.254/latest/meta-data/' },
    });
    writeManifest('slow-timeout', {
      protocol: 'solvarium.solver.v1',
      id: 'slow-timeout',
      name: 'Slow Timeout Test',
      version: '1.0.0',
      language: 'python',
      transport: 'stdio',
      entrypoint: { command: 'python3', args: ['-c', 'import time; time.sleep(5)'] },
    });

    // 3. Test AUTH_MODE=accounts gate (401 unauthenticated, 403 when opt-in disabled)
    const authPort = await getFreePort();
    const authUrl = `http://127.0.0.1:${authPort}`;
    const authSrv = startProcess(serverBin, ['--dist', distDir], {
      HOST: '127.0.0.1',
      PORT: String(authPort),
      SOLVARIUM_ROOT: ROOT,
      AUTH_MODE: 'accounts',
      SOLVARIUM_ALLOW_SOLVER_PLUGINS: '',
    });
    procs.push(authSrv);
    await waitForHealth(authUrl);

    const unauthList = await fetch(`${authUrl}/api/plugins/solver/list`);
    assert.equal(unauthList.status, 401, 'Unauthenticated GET /api/plugins/solver/list must return 401');
    const unauthRun = await fetch(`${authUrl}/api/plugins/solver/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pluginId: 'python-ssgs', project }),
    });
    assert.equal(unauthRun.status, 401, 'Unauthenticated POST /api/plugins/solver/run must return 401');

    const authDisabled = await fetch(`${authUrl}/api/plugins/solver/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-solv-admin': '1' },
      body: JSON.stringify({ pluginId: 'python-ssgs', project }),
    });
    assert.equal(authDisabled.status, 403, 'Accounts mode without SOLVARIUM_ALLOW_SOLVER_PLUGINS=1 must return 403');
    console.log('PASS security auth gate (401) and opt-in gate (403)');
    await authSrv.stop();

    // 4. Start Rust solvarium-server with SOLVARIUM_ALLOW_SOLVER_PLUGINS=1
    const port = await getFreePort();
    const baseUrl = `http://127.0.0.1:${port}`;
    const srv = startProcess(serverBin, ['--dist', distDir], {
      HOST: '127.0.0.1',
      PORT: String(port),
      SOLVARIUM_ROOT: ROOT,
      SOLVARIUM_ALLOW_SOLVER_PLUGINS: '1',
      SOLVARIUM_SOLVER_PLUGIN_DIR: pluginDir,
    });
    procs.push(srv);
    await waitForHealth(baseUrl);

    const listRes = await fetch(`${baseUrl}/api/plugins/solver/list`);
    assert.equal(listRes.status, 200);
    const listData = await listRes.json();
    assert.equal(listData.protocol, 'solvarium.solver.v1');
    assert.equal(listData.serverPluginsEnabled, true);
    const ids = new Set(listData.plugins.map((p) => p.id));
    assert.ok(ids.has('python-ssgs'), 'python-ssgs manifest must be listed');
    assert.ok(ids.has('python-http'), 'python-http manifest must be listed');
    assert.ok(ids.has('browser-js-ssgs'), 'browser-js-ssgs manifest must be listed');

    // 4a. Real Python 3 stdio run
    const stdioRes = await fetch(`${baseUrl}/api/plugins/solver/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pluginId: 'python-ssgs',
        compareBaseline: true,
        request: { protocol: 'solvarium.solver.v1', requestId: 'e2e-stdio', seed: 42, project },
      }),
    });
    assert.equal(stdioRes.status, 200);
    const stdioData = await stdioRes.json();
    assert.equal(stdioData.feasible, true, `stdio violations: ${JSON.stringify(stdioData.violations)}`);
    assert.equal(stdioData.violations.length, 0);
    assert.ok(stdioData.kpis.makespan > 0);
    assert.equal(stdioData.baseline.feasible, true);
    console.log(`PASS python-ssgs stdio (makespan=${stdioData.kpis.makespan}, solverMs=${stdioData.solverDurationMs}, rttMs=${stdioData.totalRoundTripMs}, rustBaselineMs=${stdioData.baseline.durationMs})`);

    // 4b. Real Python 3 HTTP microservice run
    const httpRes = await fetch(`${baseUrl}/api/plugins/solver/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pluginId: 'python-http-test',
        compareBaseline: true,
        request: { protocol: 'solvarium.solver.v1', requestId: 'e2e-http', seed: 42, project },
      }),
    });
    assert.equal(httpRes.status, 200);
    const httpData = await httpRes.json();
    assert.equal(httpData.feasible, true, `http violations: ${JSON.stringify(httpData.violations)}`);
    assert.equal(httpData.violations.length, 0);
    assert.equal(httpData.kpis.makespan, stdioData.kpis.makespan);
    console.log(`PASS python-http microservice (makespan=${httpData.kpis.makespan}, rttMs=${httpData.totalRoundTripMs})`);

    // 4c. Verify Browser JS schedule through Rust verifier
    const verifyBrowserRes = await fetch(`${baseUrl}/api/plugins/solver/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        project,
        verifyOnlySchedule: browserResp.schedule,
      }),
    });
    assert.equal(verifyBrowserRes.status, 200);
    const verifyBrowserData = await verifyBrowserRes.json();
    assert.equal(verifyBrowserData.feasible, true);
    assert.equal(verifyBrowserData.violations.length, 0);

    // 4d. Buggy infeasible schedule caught by Rust verifier
    const badSchedule = browserResp.schedule.map((item) => {
      if (item.id === 'A2') return { id: 'A2', start: 0, finish: 4 }; // violates FS from A1 (ends at 2) AND overloads CIVIL (2+3=5 > 4)
      return item;
    });
    const badRes = await fetch(`${baseUrl}/api/plugins/solver/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project, verifyOnlySchedule: badSchedule }),
    });
    assert.equal(badRes.status, 200);
    const badData = await badRes.json();
    assert.equal(badData.feasible, false);
    const kinds = new Set(badData.violations.map((v) => v.kind));
    assert.ok(kinds.has('precedence_violation'), 'Rust verifier must catch precedence_violation');
    assert.ok(kinds.has('resource_overload'), 'Rust verifier must catch resource_overload');
    console.log(`PASS Rust verifier infeasible detection (${badData.violations.length} violations caught)`);

    // 4e. Security gates: inline command injection, inline URL injection, SSRF, timeout
    const injCmd = await fetch(`${baseUrl}/api/plugins/solver/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pluginId: 'python-ssgs', command: '/bin/sh', args: ['-c', 'id'], project }),
    });
    assert.equal(injCmd.status, 400, 'Inline command injection must return 400');

    const injUrl = await fetch(`${baseUrl}/api/plugins/solver/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pluginId: 'python-http-test', url: 'http://127.0.0.1:1/evil', project }),
    });
    assert.equal(injUrl.status, 400, 'Inline URL override must return 400');

    const ssrfRes = await fetch(`${baseUrl}/api/plugins/solver/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pluginId: 'ssrf-evil', project }),
    });
    assert.equal(ssrfRes.status, 403, 'Non-loopback SSRF manifest must return 403');

    const timeoutRes = await fetch(`${baseUrl}/api/plugins/solver/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pluginId: 'slow-timeout', timeLimitMs: 300, project }),
    });
    assert.equal(timeoutRes.status, 504, 'Slow plugin exceeding timeLimitMs must return 504');
    console.log('PASS security gates (command injection=400, URL override=400, SSRF=403, timeout=504)');
  } finally {
    await Promise.all(procs.map((p) => p.stop()));
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('FAIL test-solver-plugins:', err);
  process.exit(1);
});
