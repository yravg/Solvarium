#!/usr/bin/env node
/**
 * End-to-end verification for the native macOS Tauri 2 Solvarium.app bundle.
 * Usage:
 *   node installer/mac/test-desktop-app.mjs [--app /Applications/Solvarium.app] [--universal] [--no-browser]
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

function parseArgs(argv) {
  const out = { app: '/Applications/Solvarium.app', noBrowser: false, universal: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--app') out.app = path.resolve(argv[++i]);
    else if (argv[i] === '--no-browser') out.noBrowser = true;
    else if (argv[i] === '--universal') out.universal = true;
  }
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function plistVal(plistPath, key) {
  return execFileSync('/usr/libexec/PlistBuddy', ['-c', `Print :${key}`, plistPath], { encoding: 'utf8' }).trim();
}

async function loadPlaywright() {
  const candidates = [
    path.join(repoRoot, 'app', 'node_modules', 'playwright', 'index.mjs'),
    path.join(repoRoot, 'app', 'node_modules', 'playwright', 'index.js'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      const mod = await import(pathToFileURL(c).href);
      return mod.default ?? mod;
    }
  }
  const mod = await import('playwright');
  return mod.default ?? mod;
}

async function waitForHealthz(dataDir, child, timeoutMs = 25000) {
  const portFile = path.join(dataDir, 'server-port');
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Solvarium.app exited early with code ${child.exitCode}`);
    }
    if (fs.existsSync(portFile)) {
      const port = Number(fs.readFileSync(portFile, 'utf8').trim());
      if (Number.isInteger(port) && port > 0) {
        try {
          const res = await fetch(`http://127.0.0.1:${port}/healthz`, { signal: AbortSignal.timeout(1500) });
          if (res.status === 200) {
            return { port, health: await res.json() };
          }
        } catch {}
      }
    }
    await sleep(200);
  }
  const logFile = path.join(dataDir, 'server.log');
  const log = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '(no server.log)';
  throw new Error(`Timed out waiting for Solvarium.app sidecar /healthz.\nserver.log:\n${log}`);
}

async function assertServerStopped(port, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await fetch(`http://127.0.0.1:${port}/healthz`, { signal: AbortSignal.timeout(800) });
      await sleep(200);
    } catch {
      return;
    }
  }
  throw new Error(`Sidecar still responded on 127.0.0.1:${port} after app quit`);
}

async function main() {
  if (process.platform !== 'darwin') {
    console.log('SKIP  desktop-mac-e2e: macOS only');
    return;
  }
  const opts = parseArgs(process.argv.slice(2));
  const appPath = opts.app;
  assert.ok(fs.existsSync(appPath), `Missing app bundle: ${appPath}`);

  // 1. Verify bundle structure and Info.plist metadata
  const contents = path.join(appPath, 'Contents');
  const plist = path.join(contents, 'Info.plist');
  const mainExe = path.join(contents, 'MacOS', 'solvarium-desktop');
  const sidecarExe = path.join(contents, 'MacOS', 'solvarium-server');
  const mcpExe = path.join(contents, 'MacOS', 'solvarium-mcp');
  const iconFile = path.join(contents, 'Resources', 'icon.icns');
  const distDir = path.join(contents, 'Resources', 'dist');
  const docsDir = path.join(contents, 'Resources', 'docs');

  for (const p of [plist, mainExe, sidecarExe, mcpExe, iconFile, path.join(distDir, 'index.html'), path.join(docsDir, 'index.html')]) {
    assert.ok(fs.existsSync(p), `Missing bundle file: ${p}`);
  }
  assert.ok(fs.statSync(iconFile).size > 10_000, 'icon.icns unexpectedly small');

  const archSummary = {};
  for (const [label, binPath] of [['solvarium-desktop', mainExe], ['solvarium-server', sidecarExe], ['solvarium-mcp', mcpExe]]) {
    const archs = execFileSync('lipo', ['-archs', binPath], { encoding: 'utf8' }).trim().split(/\s+/).filter(Boolean);
    archSummary[label] = archs;
    if (opts.universal) {
      assert.ok(archs.includes('arm64') && archs.includes('x86_64'), `${label} is not universal (arm64 + x86_64): ${archs.join(' ')}`);
    }
  }
  console.log(`[desktop-mac] Mach-O archs OK: ${JSON.stringify(archSummary)}`);

  // 1b. Verify bundled solvarium-mcp executes --help, --version, and MCP initialize/tools/list cleanly
  const mcpHelp = spawnSync(mcpExe, ['--help'], { encoding: 'utf8' });
  assert.equal(mcpHelp.status, 0, `solvarium-mcp --help failed (${mcpHelp.status}): ${mcpHelp.stderr}`);
  assert.ok(mcpHelp.stdout.includes('solvarium-mcp') && mcpHelp.stdout.includes('--mode'), 'solvarium-mcp --help missing usage text');
  const mcpVer = spawnSync(mcpExe, ['--version'], { encoding: 'utf8' });
  assert.equal(mcpVer.status, 0, `solvarium-mcp --version failed (${mcpVer.status}): ${mcpVer.stderr}`);
  assert.ok(mcpVer.stdout.includes('solvarium-mcp'), `Unexpected --version output: ${mcpVer.stdout}`);
  const rpcInput = [
    JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
    JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
  ].join('\n') + '\n';
  const mcpRpc = spawnSync(mcpExe, ['--mode', 'read-only'], { input: rpcInput, encoding: 'utf8', timeout: 10000 });
  assert.equal(mcpRpc.status, 0, `solvarium-mcp stdio failed (${mcpRpc.status}): ${mcpRpc.stderr}`);
  const rpcLines = mcpRpc.stdout.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  assert.equal(rpcLines.length, 2, `Expected 2 JSON-RPC responses from solvarium-mcp, got ${rpcLines.length}`);
  assert.equal(rpcLines[0].result?.serverInfo?.name, 'solvarium-mcp', 'MCP initialize serverInfo mismatch');
  assert.ok(Array.isArray(rpcLines[1].result?.tools) && rpcLines[1].result.tools.length >= 7, 'MCP tools/list missing core tools');
  console.log(`[desktop-mac] bundled solvarium-mcp OK: --help=0 --version="${mcpVer.stdout.trim()}" initialize=${rpcLines[0].result.protocolVersion} tools=${rpcLines[1].result.tools.length}`);

  const meta = {
    name: plistVal(plist, 'CFBundleName'),
    displayName: plistVal(plist, 'CFBundleDisplayName'),
    identifier: plistVal(plist, 'CFBundleIdentifier'),
    executable: plistVal(plist, 'CFBundleExecutable'),
    shortVersion: plistVal(plist, 'CFBundleShortVersionString'),
    version: plistVal(plist, 'CFBundleVersion'),
    icon: plistVal(plist, 'CFBundleIconFile'),
    category: plistVal(plist, 'LSApplicationCategoryType'),
    minOs: plistVal(plist, 'LSMinimumSystemVersion'),
  };
  assert.equal(meta.name, 'Solvarium');
  assert.equal(meta.displayName, 'Solvarium');
  assert.equal(meta.identifier, 'com.solvarium.desktop');
  assert.equal(meta.executable, 'solvarium-desktop');
  assert.ok(/^\d+\.\d+\.\d+/.test(meta.shortVersion), `Bad version: ${meta.shortVersion}`);
  assert.equal(meta.category, 'public.app-category.productivity');
  console.log(`[desktop-mac] Info.plist OK: id=${meta.identifier} ver=${meta.shortVersion} cat=${meta.category} minOS=${meta.minOs} icon=${meta.icon}`);

  // 2. Verify code signature
  execFileSync('codesign', ['--verify', '--deep', '--strict', appPath], { stdio: 'pipe' });
  console.log('[desktop-mac] codesign --verify --deep --strict OK');

  // 3. Launch Solvarium.app in isolated data dir and check live server + UI
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'solvarium-mac-e2e-'));
  const child = spawn(mainExe, [], {
    env: { ...process.env, SOLVARIUM_DATA_DIR: dataDir },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let procOut = '';
  child.stdout.on('data', (d) => { procOut += d; });
  child.stderr.on('data', (d) => { procOut += d; });
  const childExit = new Promise((r) => child.on('exit', (code, sig) => r({ code, sig })));

  try {
    const { port, health } = await waitForHealthz(dataDir, child);
    assert.equal(health.ok, true);
    assert.equal(health.mode, 'standalone');
    assert.equal(health.version, meta.shortVersion);
    const baseUrl = `http://127.0.0.1:${port}`;
    console.log(`[desktop-mac] launched PID=${child.pid} port=${port} /healthz=${JSON.stringify(health)}`);

    const rootRes = await fetch(`${baseUrl}/`);
    assert.equal(rootRes.status, 200);
    const rootHtml = await rootRes.text();
    assert.ok(rootHtml.includes('id="root"'), 'GET / missing #root');

    const docsRes = await fetch(`${baseUrl}/docs/`);
    assert.equal(docsRes.status, 200, `GET /docs/ returned ${docsRes.status}`);
    const docsHtml = await docsRes.text();
    assert.ok(docsHtml.includes('Solvarium'), 'GET /docs/ missing docs content');

    const apiRes = await fetch(`${baseUrl}/api/model-setup`);
    assert.equal(apiRes.status, 200, `GET /api/model-setup returned ${apiRes.status}`);

    const updRes = await fetch(`${baseUrl}/api/desktop/update`);
    assert.equal(updRes.status, 200, `GET /api/desktop/update returned ${updRes.status}`);
    const updJson = await updRes.json();
    assert.equal(updJson.enabled, true, `Expected desktop manifest updater enabled: ${JSON.stringify(updJson)}`);
    assert.equal(updJson.mode, 'manifest', `Expected manifest updater mode: ${JSON.stringify(updJson)}`);
    assert.equal(updJson.current, meta.shortVersion, `Updater current version mismatch: ${JSON.stringify(updJson)}`);
    assert.ok(['current', 'available', 'offline'].includes(updJson.state), `Unexpected updater state: ${JSON.stringify(updJson)}`);
    console.log(`[desktop-mac] /api/desktop/update OK: mode=${updJson.mode} state=${updJson.state} current=${updJson.current}`);

    const wasmName = fs.readdirSync(path.join(distDir, 'assets')).find((f) => f.endsWith('.wasm'));
    assert.ok(wasmName, 'Missing .wasm asset in Resources/dist/assets');
    const wasmRes = await fetch(`${baseUrl}/assets/${wasmName}`);
    assert.equal(wasmRes.status, 200);
    assert.match(wasmRes.headers.get('content-type') || '', /wasm/i);
    const wasmBytes = (await wasmRes.arrayBuffer()).byteLength;
    assert.ok(wasmBytes > 100_000, `WASM unexpectedly small: ${wasmBytes}`);
    console.log(`[desktop-mac] HTTP checks OK: /=200 /docs/=200 /api/model-setup=200 /assets/${wasmName}=200 (${wasmBytes}B)`);

    // 4. Playwright UI + WASM + F9 + macOS chrome verification
    if (!opts.noBrowser) {
      const pw = await loadPlaywright();
      const browser = await pw.chromium.launch({ headless: true });
      const pageErrors = [];
      const consoleErrors = [];
      const badAssets = [];
      let wasmLoaded = false;

      try {
        const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        await ctx.addInitScript(() => {
          window.__TAURI__ = { window: { getCurrentWindow: () => ({}) } };
          Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' });
        });
        const page = await ctx.newPage();
        page.on('pageerror', (e) => pageErrors.push(e.message || String(e)));
        page.on('console', (msg) => {
          if (msg.type() === 'error') {
            const text = msg.text();
            const loc = msg.location()?.url || '';
            const isOptionalApi404 = text.includes('status of 404') && (loc.includes('/api/') || text.includes('/api/'));
            if (!isOptionalApi404) consoleErrors.push(`${text}${loc ? ` (${loc})` : ''}`);
          }
        });
        page.on('response', (res) => {
          const u = res.url();
          if (u.includes('.wasm') && res.status() === 200) wasmLoaded = true;
          if (res.status() >= 400 && !u.includes('/api/')) badAssets.push(`${res.status()} ${u}`);
        });

        await page.goto(`${baseUrl}/#tab=gantt`, { waitUntil: 'load', timeout: 30000 });
        await page.waitForFunction(
          () => (document.getElementById('root')?.innerText || '').trim().length > 20,
          { timeout: 20000 },
        );
        await page.waitForTimeout(1500);
        await page.keyboard.press('F9');
        await page.waitForTimeout(800);

        const metrics = await page.evaluate(() => {
          const gtRow = document.querySelector('.gtop .gt-row');
          return {
            title: document.title,
            rootChars: (document.getElementById('root')?.innerText || '').trim().length,
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            osAttr: document.documentElement.dataset.os || '',
            macPadLeft: gtRow ? getComputedStyle(gtRow).paddingLeft : '',
          };
        });
        assert.ok(metrics.rootChars > 20, `Empty root render (${metrics.rootChars})`);
        assert.ok(metrics.scrollWidth <= metrics.innerWidth + 2, `Overflow: ${metrics.scrollWidth} > ${metrics.innerWidth}`);
        assert.equal(metrics.osAttr, 'mac', `Expected data-os=mac, got ${metrics.osAttr}`);
        assert.equal(badAssets.length, 0, `Broken static assets: ${badAssets.join(' | ')}`);
        assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join(' | ')}`);
        assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join(' | ')}`);

        console.log(
          `[desktop-mac] Playwright 1440x900 OK: title="${metrics.title}" rootChars=${metrics.rootChars} overflow=${metrics.scrollWidth}/${metrics.innerWidth} os=${metrics.osAttr} padLeft=${metrics.macPadLeft} wasmLoaded=${wasmLoaded} F9=ok pageErrors=0 consoleErrors=0`,
        );
      } finally {
        await browser.close();
      }
    }

    // 5. Clean shutdown: quit app and verify sidecar stops
    child.kill('SIGTERM');
    const exited = await Promise.race([childExit, sleep(10000).then(() => null)]);
    assert.ok(exited, `Solvarium.app did not exit on SIGTERM. output=${procOut}`);
    await assertServerStopped(port);
    console.log(`[desktop-mac] clean shutdown OK: exit=${JSON.stringify(exited)} sidecarStopped=true`);
    console.log('PASS  desktop-mac-e2e');
  } finally {
    if (child.exitCode === null) child.kill('SIGKILL');
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(`FAIL  desktop-mac-e2e: ${err.stack || err.message}`);
  process.exit(1);
});
