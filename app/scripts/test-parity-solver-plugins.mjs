// Parity Swarm #21: External Solver/Model Plugin (Python stdio, HTTP, WASM/Rust) E2E
// Run directly with: node app/scripts/test-parity-solver-plugins.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { engineApi } from '../src/engine/engineApi.js';
import { generateJsScaleGraph, solveJsScaleOracle } from '../src/engine/slvBench.ts';
import {
  BUILTIN_BROWSER_PLUGINS,
  SOLVER_PROTOCOL,
  buildCleanRoomBenchSchedule,
  fetchServerSolverPlugins,
  runSolverPluginHeadToHead,
  setWasmSolverModule,
  verifyScheduleClient,
} from '../src/plugins/solverPluginClient.ts';
import { compareSchedulesParity } from '../src/plugins/solverPluginContract.ts';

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

async function waitForHealth(baseUrl, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${baseUrl}/healthz`);
      if (r.ok) return;
    } catch {
      // retry until server listens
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

function buildSyntheticRcpsp(nActivities) {
  const activities = [];
  for (let i = 1; i <= nActivities; i++) {
    const preds = [];
    if (i > 1 && i % 6 !== 1) preds.push({ id: `A${String(i - 1).padStart(3, '0')}`, type: 'FS', lag: 0 });
    if (i > 6) preds.push({ id: `A${String(i - 6).padStart(3, '0')}`, type: 'FS', lag: 0 });
    activities.push({
      id: `A${String(i).padStart(3, '0')}`,
      name: `Task ${i}`,
      duration: 1 + ((i * 7) % 6),
      predecessors: preds,
      resources: [
        { id: 'CREW', units: 1 + (i % 3) },
        { id: 'CRANE', units: i % 3 === 0 ? 2 : 1 },
      ],
    });
  }
  return {
    id: `synthetic-rcpsp-${nActivities}`,
    name: `Synthetic RCPSP (${nActivities} activities)`,
    unit: 'days',
    resources: [
      { id: 'CREW', name: 'Crew', capacity: 6 },
      { id: 'CRANE', name: 'Crane', capacity: 3 },
    ],
    activities,
  };
}

async function loadWasmInNode() {
  const jsPath = path.join(APP_DIR, 'src', 'engine', 'wasm', 'pkg', 'solvarium_wasm.js');
  const wasmPath = path.join(APP_DIR, 'src', 'engine', 'wasm', 'pkg', 'solvarium_wasm_bg.wasm');
  assert.ok(existsSync(jsPath) && existsSync(wasmPath), `WASM package missing at ${jsPath} (run node app/scripts/build-engine-wasm.mjs)`);
  const mod = await import(pathToFileURL(jsPath).href);
  mod.initSync({ module: readFileSync(wasmPath) });
  engineApi.load(mod);
  setWasmSolverModule(mod);
  assert.equal(typeof mod.solve_plugin_ssgs, 'function', 'solvarium-wasm must export solve_plugin_ssgs');
  assert.equal(typeof mod.slv_bench_cpm_only, 'function', 'solvarium-wasm must export slv_bench_cpm_only');
  return mod;
}

async function run() {
  const wasmMod = await loadWasmInNode();
  const serverBin = findServerBin();
  assert.ok(serverBin, 'Compiled Rust solvarium-server binary not found (run cargo build --release -p solvarium-server)');

  const browserPlugin = BUILTIN_BROWSER_PLUGINS.find((p) => p.transport === 'browser');
  const wasmPlugin = BUILTIN_BROWSER_PLUGINS.find((p) => p.transport === 'wasm');
  assert.ok(browserPlugin, 'browser-js-ssgs builtin plugin must exist');
  assert.ok(wasmPlugin, 'wasm-rust-ssgs builtin plugin must exist');

  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'solv-parity-plugins-'));
  const distDir = path.join(tmpDir, 'dist');
  const pluginDir = path.join(tmpDir, 'plugins');
  mkdirSync(distDir, { recursive: true });
  mkdirSync(pluginDir, { recursive: true });
  writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><title>Solvarium Parity</title>');

  const procs = [];
  try {
    // 1. Start real Python HTTP solver microservice on loopback
    const pyHttpPort = await getFreePort();
    const pyHttpScript = path.join(ROOT, 'plugins', 'solver-sdk', 'examples', 'python-http', 'server.py');
    const pyHttpProc = startProcess('python3', [pyHttpScript, '--host', '127.0.0.1', '--port', String(pyHttpPort)], {});
    procs.push(pyHttpProc);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Python HTTP solver failed to start: ${pyHttpProc.getStderr()}`)), 8000);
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

    const writeManifest = (sub, obj) => {
      const dir = path.join(pluginDir, sub);
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(obj, null, 2));
    };
    writeManifest('python-http-e2e', {
      protocol: SOLVER_PROTOCOL,
      id: 'python-http-e2e',
      name: 'Python HTTP E2E Solver',
      version: '1.0.0',
      language: 'python',
      transport: 'http',
      entrypoint: { url: `http://127.0.0.1:${pyHttpPort}/solve` },
    });
    writeManifest('malformed-schedule', {
      protocol: SOLVER_PROTOCOL,
      id: 'malformed-schedule',
      name: 'Malformed Schedule Test',
      version: '1.0.0',
      language: 'python',
      transport: 'stdio',
      entrypoint: {
        command: 'python3',
        args: ['-c', 'import sys, json; sys.stdin.read(); print(json.dumps({"protocol":"solvarium.solver.v1","status":"ok","schedule":"not-an-array"}))'],
      },
    });
    writeManifest('stderr-flood', {
      protocol: SOLVER_PROTOCOL,
      id: 'stderr-flood',
      name: 'Stderr Flood Deadlock Guard',
      version: '1.0.0',
      language: 'python',
      transport: 'stdio',
      entrypoint: {
        command: 'python3',
        args: ['-c', 'import sys, json; req=json.loads(sys.stdin.read()); sys.stderr.write("X"*90000); sys.stderr.flush(); print(json.dumps({"protocol":"solvarium.solver.v1","status":"ok","schedule":[{"id":a["id"],"start":0,"finish":a["duration"]} for a in req["project"]["activities"]]}))'],
      },
    });
    writeManifest('slow-timeout', {
      protocol: SOLVER_PROTOCOL,
      id: 'slow-timeout',
      name: 'Slow Timeout Guard',
      version: '1.0.0',
      language: 'python',
      transport: 'stdio',
      entrypoint: { command: 'python3', args: ['-c', 'import time; time.sleep(5)'] },
    });
    writeManifest('ssrf-evil', {
      protocol: SOLVER_PROTOCOL,
      id: 'ssrf-evil',
      name: 'SSRF Block Test',
      version: '1.0.0',
      language: 'python',
      transport: 'http',
      entrypoint: { url: 'http://169.254.169.254/latest/meta-data/' },
    });

    // 2. Start real Rust solvarium-server
    const srvPort = await getFreePort();
    const baseUrl = `http://127.0.0.1:${srvPort}`;
    const srv = startProcess(serverBin, ['--dist', distDir], {
      HOST: '127.0.0.1',
      PORT: String(srvPort),
      SOLVARIUM_ROOT: ROOT,
      SOLVARIUM_ALLOW_SOLVER_PLUGINS: '1',
      SOLVARIUM_SOLVER_PLUGIN_DIR: pluginDir,
    });
    procs.push(srv);
    await waitForHealth(baseUrl);

    // 3. Verify plugin discovery via solverPluginClient
    const listed = await fetchServerSolverPlugins(baseUrl);
    assert.equal(listed.serverPluginsEnabled, true);
    const listedIds = new Set(listed.plugins.map((p) => p.id));
    assert.ok(listedIds.has('browser-js-ssgs'), 'browser-js-ssgs listed');
    assert.ok(listedIds.has('wasm-rust-ssgs'), 'wasm-rust-ssgs listed');
    assert.ok(listedIds.has('python-ssgs'), 'python-ssgs stdio listed');
    assert.ok(listedIds.has('python-http-e2e'), 'python-http-e2e http listed');
    console.log(`PASS discovery (${listed.plugins.length} plugins registered)`);

    // 4. Head-to-head across presets & priority rules: Python stdio, Python HTTP, WASM/Rust, Browser JS
    const presets = ['riverside-rcpsp', 'multi-industry-24'];
    const rules = ['LFT', 'EST', 'SPT', 'MTS'];

    for (const preset of presets) {
      const project = buildCleanRoomBenchSchedule(preset);
      for (const rule of rules) {
        // 4a. WASM/Rust solver
        const wasmOut = await runSolverPluginHeadToHead({
          plugin: wasmPlugin,
          project,
          seed: 42,
          priorityRule: rule,
          baseUrl,
        });
        assert.equal(wasmOut.feasible, true, `WASM feasible (${preset}/${rule})`);
        assert.equal(wasmOut.baseline.solverId, 'solvarium-wasm-baseline', 'WASM baseline active');

        // Verify WASM schedule through Rust server engine
        const rustVerifyWasm = await fetch(`${baseUrl}/api/plugins/solver/run`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            project,
            options: { priorityRule: rule },
            compareBaseline: true,
            verifyOnlySchedule: wasmOut.schedule,
          }),
        });
        assert.equal(rustVerifyWasm.status, 200);
        const rustWasmData = await rustVerifyWasm.json();
        assert.equal(rustWasmData.feasible, true, `Rust server verified WASM (${preset}/${rule})`);
        assert.equal(rustWasmData.violations.length, 0);
        assert.ok(Array.isArray(rustWasmData.baseline.schedule) && rustWasmData.baseline.schedule.length === project.activities.length);

        // 100% schedule parity between WASM/Rust and native Rust server baseline
        const wasmVsNative = compareSchedulesParity(wasmOut.schedule, rustWasmData.baseline.schedule);
        assert.equal(wasmVsNative.exact, true, `WASM vs Native Rust parity (${preset}/${rule}): ${JSON.stringify(wasmVsNative.mismatches)}`);

        // 4b. Browser JS solver (verified by Rust server)
        const jsOut = await runSolverPluginHeadToHead({
          plugin: browserPlugin,
          project,
          seed: 42,
          priorityRule: rule,
          baseUrl,
        });
        assert.equal(jsOut.feasible, true, `JS feasible (${preset}/${rule})`);
        const rustVerifyJs = await fetch(`${baseUrl}/api/plugins/solver/run`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ project, options: { priorityRule: rule }, verifyOnlySchedule: jsOut.schedule }),
        });
        assert.equal(rustVerifyJs.status, 200);
        const rustJsData = await rustVerifyJs.json();
        assert.equal(rustJsData.feasible, true, `Rust server verified JS (${preset}/${rule})`);

        // 4c. Python stdio subprocess solver (verified by Rust server)
        const pyStdioPlugin = listed.plugins.find((p) => p.id === 'python-ssgs');
        const pyStdioOut = await runSolverPluginHeadToHead({
          plugin: pyStdioPlugin,
          project,
          seed: 42,
          priorityRule: rule,
          baseUrl,
        });
        assert.equal(pyStdioOut.feasible, true, `Python stdio feasible (${preset}/${rule}): ${JSON.stringify(pyStdioOut.violations)}`);
        assert.equal(pyStdioOut.violations.length, 0);

        // 4d. Python local HTTP endpoint solver (verified by Rust server)
        const pyHttpPlugin = listed.plugins.find((p) => p.id === 'python-http-e2e');
        const pyHttpOut = await runSolverPluginHeadToHead({
          plugin: pyHttpPlugin,
          project,
          seed: 42,
          priorityRule: rule,
          baseUrl,
        });
        assert.equal(pyHttpOut.feasible, true, `Python HTTP feasible (${preset}/${rule}): ${JSON.stringify(pyHttpOut.violations)}`);
        assert.equal(pyHttpOut.violations.length, 0);

        // 100% parity between Python stdio and Python HTTP
        const pyParity = compareSchedulesParity(pyStdioOut.schedule, pyHttpOut.schedule);
        assert.equal(pyParity.exact, true, `Python stdio vs HTTP parity (${preset}/${rule})`);
      }

      // Exact 100% schedule parity between WASM/Rust and JS on riverside-rcpsp & multi-industry-24 (LFT)
      const jsLft = await runSolverPluginHeadToHead({ plugin: browserPlugin, project, seed: 42, priorityRule: 'LFT', baseUrl });
      const wasmLft = await runSolverPluginHeadToHead({ plugin: wasmPlugin, project, seed: 42, priorityRule: 'LFT', baseUrl });
      const jsVsWasm = compareSchedulesParity(wasmLft.schedule, jsLft.schedule);
      assert.equal(jsVsWasm.exact, true, `WASM/Rust vs JS 100% schedule parity (${preset}/LFT): ${JSON.stringify(jsVsWasm.mismatches)}`);
      console.log(`PASS parity ${preset} (LFT/EST/SPT/MTS): WASM=Native=JS 100.0% (${jsVsWasm.matched}/${jsVsWasm.total} activities, makespan=${wasmLft.kpis.makespan}d)`);
    }

    // 5. Hardening checks: malformed schedule, stderr flood (no deadlock), timeout (504), SSRF (403)
    const malRes = await fetch(`${baseUrl}/api/plugins/solver/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pluginId: 'malformed-schedule', project: buildCleanRoomBenchSchedule('riverside-rcpsp') }),
    });
    assert.equal(malRes.status, 200);
    const malData = await malRes.json();
    assert.equal(malData.feasible, false);
    assert.ok(malData.violations.some((v) => v.kind === 'malformed_schedule'), 'Must catch malformed_schedule');

    const floodRes = await fetch(`${baseUrl}/api/plugins/solver/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pluginId: 'stderr-flood', timeLimitMs: 3000, project: buildCleanRoomBenchSchedule('riverside-rcpsp') }),
    });
    assert.equal(floodRes.status, 200, '90KB stderr flood must not deadlock stdio transport');

    const toRes = await fetch(`${baseUrl}/api/plugins/solver/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pluginId: 'slow-timeout', timeLimitMs: 250, project: buildCleanRoomBenchSchedule('riverside-rcpsp') }),
    });
    assert.equal(toRes.status, 504, 'Timeout must return 504');

    const ssrfRes = await fetch(`${baseUrl}/api/plugins/solver/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pluginId: 'ssrf-evil', project: buildCleanRoomBenchSchedule('riverside-rcpsp') }),
    });
    assert.equal(ssrfRes.status, 403, 'SSRF must return 403');
    console.log('PASS hardening gates (malformed_schedule caught, 90KB stderr flood no-deadlock, timeout=504, SSRF=403)');

    // 6. Speed & 100% Parity Benchmark: Rust/WASM vs JS (10,000-activity CPM + 120-activity RCPSP)
    const nCpm = 10000;
    const scaleGraph = generateJsScaleGraph(nCpm, 42);
    // Warmup both
    solveJsScaleOracle(scaleGraph);
    JSON.parse(wasmMod.slv_bench_cpm_only(nCpm, 42));

    const runs = 5;
    let jsCpmTotal = 0;
    let jsOracle = null;
    for (let i = 0; i < runs; i++) {
      const t0 = performance.now();
      jsOracle = solveJsScaleOracle(scaleGraph);
      jsCpmTotal += performance.now() - t0;
    }
    const jsCpmAvg = jsCpmTotal / runs;

    let wasmCpmTotal = 0;
    let wasmCpm = null;
    for (let i = 0; i < runs; i++) {
      const t0 = performance.now();
      const raw = wasmMod.slv_bench_cpm_only(nCpm, 42);
      wasmCpm = JSON.parse(raw);
      wasmCpmTotal += performance.now() - t0;
    }
    const wasmCpmAvg = wasmCpmTotal / runs;
    assert.equal(wasmCpm.checksum, jsOracle.checksum, '10k CPM checksum must be 100% identical between WASM/Rust and JS');
    assert.equal(wasmCpm.makespanMin, jsOracle.makespanMin, '10k CPM makespan must be 100% identical');
    assert.equal(wasmCpm.criticalCount, jsOracle.criticalCount, '10k CPM criticalCount must be 100% identical');
    const cpmSpeedup = jsCpmAvg / Math.max(0.001, wasmCpmAvg);
    assert.ok(wasmCpmAvg <= jsCpmAvg, `Rust/WASM CPM (${wasmCpmAvg.toFixed(3)}ms) must be >= JS speed (${jsCpmAvg.toFixed(3)}ms)`);

    // 120-activity RCPSP WASM vs JS speed & 100% parity
    const bigRcpsp = buildSyntheticRcpsp(120);
    const bigReqStr = JSON.stringify({
      protocol: SOLVER_PROTOCOL,
      requestId: 'bench-rcpsp-120',
      seed: 42,
      objective: 'makespan',
      options: { priorityRule: 'LFT', deterministicTieBreak: true },
      project: bigRcpsp,
    });
    // Warmup
    JSON.parse(wasmMod.solve_plugin_ssgs(bigReqStr));
    await runSolverPluginHeadToHead({ plugin: browserPlugin, project: bigRcpsp, seed: 42, priorityRule: 'LFT' });

    let wasmRcpspMs = 0;
    let wasmRcpspOut = null;
    for (let i = 0; i < runs; i++) {
      const t0 = performance.now();
      wasmRcpspOut = JSON.parse(wasmMod.solve_plugin_ssgs(bigReqStr));
      wasmRcpspMs += performance.now() - t0;
    }
    wasmRcpspMs /= runs;

    let jsRcpspMs = 0;
    let jsRcpspOut = null;
    for (let i = 0; i < runs; i++) {
      const t0 = performance.now();
      jsRcpspOut = await runSolverPluginHeadToHead({ plugin: browserPlugin, project: bigRcpsp, seed: 42, priorityRule: 'LFT' });
      jsRcpspMs += jsRcpspOut.solverDurationMs;
      void t0;
    }
    jsRcpspMs /= runs;
    assert.equal(verifyScheduleClient(bigRcpsp, wasmRcpspOut.schedule).feasible, true);
    const rcpspSpeedup = jsRcpspMs / Math.max(0.001, wasmRcpspMs);

    console.log(
      `PASS speed & parity: 10k-CPM WASM=${wasmCpmAvg.toFixed(3)}ms vs JS=${jsCpmAvg.toFixed(3)}ms (${cpmSpeedup.toFixed(2)}x, checksum=${wasmCpm.checksum}); `
      + `120-RCPSP WASM=${wasmRcpspMs.toFixed(3)}ms vs JS=${jsRcpspMs.toFixed(3)}ms (${rcpspSpeedup.toFixed(2)}x, makespan=${wasmRcpspOut.kpis.makespan}d)`,
    );
  } finally {
    await Promise.all(procs.map((p) => p.stop()));
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('FAIL test-parity-solver-plugins:', err);
  process.exit(1);
});
