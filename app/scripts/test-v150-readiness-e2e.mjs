#!/usr/bin/env node
/**
 * Pre-v1.5.0 Zero-Docker Installer, Compiled Rust Server/MCP, /demo & Tauri Desktop Readiness E2E.
 *
 * Verifies:
 *   1. Zero-Docker installer, desktop Tauri, and release workflow configs (solvarium-server + solvarium-mcp + docs).
 *   2. Staged isolated bundle of compiled Rust `solvarium-server` + `solvarium-mcp` + `app/dist/` + `site/docs-dist/`.
 *   3. Live HTTP `/healthz` (200, ok:true), `/demo` (200), `.wasm` asset (200), and ALL offline `/docs/` pages (200).
 *   4. Real `solvarium-mcp` stdio JSON-RPC (`initialize`, `tools/list`, `tools/call` for `get_schedule_health` + `list_activities`).
 *   5. Aside.app Playwright E2E at 1440x900 and 390x844: clean-room `/demo` loads, WASM loads, F9 CPM calculation runs,
 *      0 console errors, 0 page errors, 0 measured bounding-box overlaps, 0 horizontal overflow.
 *   6. Clean SIGTERM shutdown with 0 orphan processes and temp directory cleanup.
 *
 * Usage:
 *   node app/scripts/test-v150-readiness-e2e.mjs
 */
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { checkOutput, readPin } from './build-cadcraft.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, '..');
const REPO_ROOT = path.resolve(APP_DIR, '..');
const { chromium } = createRequire(path.join(APP_DIR, 'package.json'))('playwright');

const EXT = process.platform === 'win32' ? '.exe' : '';
const SERVER_SRC = path.join(REPO_ROOT, 'engine-rs', 'target', 'release', `solvarium-server${EXT}`);
const MCP_SRC = path.join(REPO_ROOT, 'engine-rs', 'target', 'release', `solvarium-mcp${EXT}`);
const DIST_SRC = path.join(APP_DIR, 'dist');
const DOCS_SRC = path.join(REPO_ROOT, 'site', 'docs-dist');
const ASIDE_BIN = path.join(os.homedir(), 'Applications', 'Aside.app', 'Contents', 'MacOS', 'Aside');

function resolveAside() {
  if (process.env.CHROME && /Aside\.app/i.test(process.env.CHROME)) return process.env.CHROME;
  if (fs.existsSync(ASIDE_BIN)) return ASIDE_BIN;
  throw new Error(`Aside.app executable not found at ${ASIDE_BIN} — Solvarium E2E must use Aside.app`);
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function isPidAlive(pid) {
  if (!pid || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function collectHtmlRelPaths(dir, base = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectHtmlRelPaths(full, base));
    } else if (entry.isFile() && entry.name.endsWith('.html')) {
      const rel = path.relative(base, full).split(path.sep).join('/');
      out.push(rel);
    }
  }
  return out.sort();
}

async function waitForHealthz(baseUrl, child, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = '';
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`solvarium-server exited early with code ${child.exitCode}`);
    }
    try {
      const res = await fetch(`${baseUrl}/healthz`, { signal: AbortSignal.timeout(1500) });
      if (res.status === 200) {
        return { status: res.status, body: await res.json() };
      }
      lastErr = `HTTP ${res.status}`;
    } catch (err) {
      lastErr = err.message;
    }
    await sleep(200);
  }
  throw new Error(`Timed out waiting for ${baseUrl}/healthz (${lastErr})`);
}

function verifyInstallerAndDesktopConfigs() {
  const read = (rel) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');

  const installSh = read('install.sh');
  assert.ok(installSh.includes('SHA256SUMS.txt'), 'install.sh must verify SHA256SUMS.txt');
  assert.ok(installSh.includes('bin/solvarium-server'), 'install.sh must handle bin/solvarium-server');
  assert.ok(installSh.includes('bin/solvarium-mcp'), 'install.sh must handle bin/solvarium-mcp');

  const installPs1 = read('install.ps1');
  assert.ok(installPs1.includes('Solvarium-Windows-Portable.zip'), 'install.ps1 must fetch Solvarium-Windows-Portable.zip');
  assert.ok(installPs1.includes('SHA256SUMS.txt'), 'install.ps1 must verify SHA256SUMS.txt');

  const unixCtl = read('installer/unix/solvarium-ctl.sh');
  assert.ok(unixCtl.includes('solvarium-mcp'), 'solvarium-ctl.sh uninstall must clean up solvarium-mcp symlink');

  const iss = read('installer/solvarium.iss');
  assert.ok(iss.includes('solvarium-server.exe'), 'solvarium.iss must package solvarium-server.exe');
  assert.ok(iss.includes('solvarium-mcp.exe'), 'solvarium.iss must package solvarium-mcp.exe');
  assert.ok(iss.includes('\\docs\\*'), 'solvarium.iss must package offline docs');

  const dmgSh = read('installer/mac/build-dmg.sh');
  assert.ok(dmgSh.includes('solvarium-server'), 'build-dmg.sh must package solvarium-server');
  assert.ok(dmgSh.includes('solvarium-mcp'), 'build-dmg.sh must package solvarium-mcp');
  assert.ok(dmgSh.includes('site/docs-dist'), 'build-dmg.sh must package offline docs');

  const releaseWeb = read('.github/workflows/release-web.yml');
  assert.ok(releaseWeb.includes('-p solvarium-server -p solvarium-mcp'), 'release-web.yml must build both solvarium-server and solvarium-mcp');
  assert.ok(releaseWeb.includes('solvarium-mcp.exe'), 'release-web.yml Windows must package solvarium-mcp.exe');
  assert.ok(releaseWeb.includes('site\\docs-dist'), 'release-web.yml Windows must package offline docs');
  assert.ok(releaseWeb.includes('site/docs-dist'), 'release-web.yml macOS/Linux must package offline docs');
  assert.ok(releaseWeb.includes('Solvarium-x86_64.AppImage'), 'release-web.yml must package Linux AppImage');

  const desktopWf = read('.github/workflows/desktop.yml');
  assert.ok(desktopWf.includes('universal-apple-darwin'), 'desktop.yml must build macOS universal (x86_64+arm64)');
  assert.ok(desktopWf.includes('desktop-latest.json'), 'desktop.yml must generate desktop-latest.json');
  assert.ok(desktopWf.includes('solvarium-mcp'), 'desktop.yml must package and verify solvarium-mcp');

  const tauriConf = JSON.parse(read('engine-rs/crates/solvarium-desktop/tauri.conf.json'));
  assert.deepEqual(
    tauriConf.bundle?.externalBin,
    ['binaries/solvarium-server', 'binaries/solvarium-mcp'],
    'tauri.conf.json externalBin must ship solvarium-server and solvarium-mcp',
  );
  assert.equal(tauriConf.bundle?.resources?.['../../../app/dist/'], 'dist/', 'tauri.conf.json must ship app/dist');
  assert.equal(tauriConf.bundle?.resources?.['../../../site/docs-dist/'], 'docs/', 'tauri.conf.json must ship site/docs-dist');

  console.log('[readiness] 1/6 Installer, desktop Tauri, and updater configs OK');
}

function verifyStagedMcp(mcpBin, tmpRoot) {
  const helpRes = spawnSync(mcpBin, ['--help'], { encoding: 'utf8', timeout: 10000 });
  assert.equal(helpRes.status, 0, `solvarium-mcp --help failed: ${helpRes.stderr}`);
  assert.ok(helpRes.stdout.includes('solvarium-mcp'), 'solvarium-mcp --help missing binary name');

  const verRes = spawnSync(mcpBin, ['--version'], { encoding: 'utf8', timeout: 10000 });
  assert.equal(verRes.status, 0, `solvarium-mcp --version failed: ${verRes.stderr}`);

  const schedPath = path.join(tmpRoot, 'mcp-sample-schedule.json');
  fs.writeFileSync(
    schedPath,
    JSON.stringify({
      horizon: 120,
      defaultCal: 'wd5',
      dataDate: 0,
      startDate: '2026-01-05',
      calendars: [{ id: 'wd5', name: '5d', week: [1, 1, 1, 1, 1, 0, 0], day0: 1, horizon: 120, hoursPerDay: 8, exceptions: [], workExceptions: [] }],
      resources: [{ id: 'R1', name: 'Crew', cap: 4, rate: 100 }],
      activities: [
        { id: 'A1', name: 'Mobilize', wbs: '1', dur: 3, status: 'NotStart', preds: [], req: {} },
        { id: 'A2', name: 'Install', wbs: '1', dur: 5, status: 'NotStart', preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: {} },
      ],
    }),
  );

  const requests = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
    { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_schedule_health', arguments: {} } },
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'list_activities', arguments: {} } },
  ];
  const rpcRes = spawnSync(mcpBin, ['--mode', 'read-only', '--schedule', schedPath], {
    input: requests.map((r) => JSON.stringify(r)).join('\n') + '\n',
    encoding: 'utf8',
    timeout: 10000,
  });
  assert.equal(rpcRes.status, 0, `solvarium-mcp stdio failed (${rpcRes.status}): ${rpcRes.stderr}`);
  const lines = rpcRes.stdout.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  assert.equal(lines.length, 4, `Expected 4 JSON-RPC responses, got ${lines.length}`);
  assert.equal(lines[0].result?.serverInfo?.name, 'solvarium-mcp', 'initialize serverInfo mismatch');
  assert.ok(Array.isArray(lines[1].result?.tools) && lines[1].result.tools.length >= 7, 'tools/list missing core tools');
  assert.equal(lines[2].result?.structuredContent?.standard, 'DCMA-14', 'get_schedule_health did not return DCMA-14');
  assert.equal(lines[3].result?.structuredContent?.total, 2, 'list_activities expected 2 activities');

  const summary = {
    version: verRes.stdout.trim(),
    protocolVersion: lines[0].result.protocolVersion,
    toolCount: lines[1].result.tools.length,
    healthStandard: lines[2].result.structuredContent.standard,
    listedActivities: lines[3].result.structuredContent.total,
  };
  console.log(`[readiness] 4/6 Staged solvarium-mcp stdio JSON-RPC OK: ${JSON.stringify(summary)}`);
  return summary;
}

async function runAsideE2E(baseUrl) {
  const exe = resolveAside();
  const browser = await chromium.launch({ headless: true, executablePath: exe });
  const pageErrors = [];
  const consoleErrors = [];
  const badAssets = [];
  const viewports = {};

  try {
    for (const [label, viewport] of [
      ['desktop-1440x900', { width: 1440, height: 900 }],
      ['mobile-390x844', { width: 390, height: 844 }],
    ]) {
      let wasmLoaded = false;
      const ctx = await browser.newContext({ viewport });
      await ctx.addInitScript(() => {
        try {
          localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false }));
          localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null }));
        } catch { /* ignore */ }
      });
      const page = await ctx.newPage();
      page.on('pageerror', (err) => pageErrors.push(`${label}: ${err.message || String(err)}`));
      page.on('console', (msg) => {
        if (msg.type() !== 'error') return;
        const text = msg.text();
        const locUrl = msg.location()?.url || '';
        const isOptionalApi404 =
          text.includes('status of 404') &&
          (locUrl.includes('/api/') || text.includes('/api/'));
        if (!isOptionalApi404) {
          consoleErrors.push(`${label}: ${text}${locUrl ? ` (${locUrl})` : ''}`);
        }
      });
      page.on('response', (res) => {
        const u = res.url();
        if (u.includes('.wasm') && res.status() === 200) wasmLoaded = true;
        if (res.status() >= 400 && !u.includes('/api/')) {
          badAssets.push(`${label}: ${res.status()} ${u}`);
        }
      });

      await page.goto(`${baseUrl}/demo#p=DEMO-RIV&tab=gantt`, { waitUntil: 'load', timeout: 30000 });
      await page.waitForURL(/#.*p=DEMO-RIV/);
      const activityRows = page.locator('[data-testid="gantt-scroll"] [data-gt-table][data-aid]:visible, [data-testid^="phone-gantt-card-"]:visible');
      const activityBars = page.locator('[data-testid^="gt-bar-"]:visible, [data-testid^="phone-gantt-bar-"]:visible');
      try {
        await activityRows.first().waitFor({ timeout: 10000 });
        await activityBars.first().waitFor({ timeout: 10000 });
      } catch (error) {
        const visible = await page.locator('#root').innerText();
        throw new Error(`${label}: Gantt did not render at ${page.url()}: ${visible.slice(0, 600)}`, { cause: error });
      }

      // Trigger WASM F9 / CPM calculation
      await page.keyboard.press('F9');
      await page.getByText(/^Schedule calculated\./).first().waitFor();
      assert.ok(wasmLoaded, `${label}: the Rust engine did not load over HTTP`);

      const metrics = await page.evaluate(() => {
        const scrollW = document.documentElement.scrollWidth;
        const innerW = window.innerWidth;
        const over = scrollW - innerW;
        const rootText = (document.getElementById('root')?.innerText || '').trim();

        // Measure sibling bounding-box overlaps inside visible top-level bars/strips
        const containerSelectors = [
          '.gtop .gt-row',
          '[role="tablist"]',
          '.ribbon-tabs',
          '.core-status-strip',
          '.wf-bar',
        ];
        const overlaps = [];
        let checkedControls = 0;
        for (const sel of containerSelectors) {
          for (const container of document.querySelectorAll(sel)) {
            const cr = container.getBoundingClientRect();
            if (cr.width <= 0 || cr.height <= 0) continue;
            const cs = getComputedStyle(container);
            if (cs.display === 'none' || cs.visibility === 'hidden') continue;
            const kids = [...container.children]
              .filter((el) => {
                const s = getComputedStyle(el);
                if (s.display === 'none' || s.visibility === 'hidden' || s.position === 'absolute' || s.position === 'fixed') return false;
                const r = el.getBoundingClientRect();
                return r.width > 2 && r.height > 2;
              })
              .map((el, i) => {
                const r = el.getBoundingClientRect();
                return {
                  name: el.getAttribute('data-testid') || el.getAttribute('aria-label') || (el.textContent || '').trim().slice(0, 24) || `${sel}[${i}]`,
                  x: r.x, y: r.y, w: r.width, h: r.height,
                };
              });
            checkedControls += kids.length;
            for (let i = 0; i < kids.length; i++) {
              for (let j = i + 1; j < kids.length; j++) {
                const a = kids[i], b = kids[j];
                const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
                const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
                if (ox > 2 && oy > 2) {
                  overlaps.push(`${sel}: "${a.name}" overlaps "${b.name}" (${Math.round(ox)}x${Math.round(oy)}px)`);
                }
              }
            }
          }
        }

        const svgCount = document.querySelectorAll('svg').length;
        return {
          title: document.title,
          rootChars: rootText.length,
          scrollW,
          innerW,
          over,
          overlaps,
          checkedControls,
          svgCount,
        };
      });

      assert.ok(metrics.rootChars > 40, `${label}: empty root render (${metrics.rootChars})`);
      assert.ok(metrics.over <= 2, `${label}: horizontal overflow ${metrics.over}px (scrollW=${metrics.scrollW} > innerW=${metrics.innerW})`);
      assert.equal(metrics.overlaps.length, 0, `${label}: bounding-box overlaps: ${metrics.overlaps.join('; ')}`);

      viewports[label] = {
        ...metrics,
        activityRows: await activityRows.count(),
        activityBars: await activityBars.count(),
        wasmLoaded,
        f9Triggered: true,
      };
      await ctx.close();
    }

    assert.equal(badAssets.length, 0, `Broken static assets: ${badAssets.join(' | ')}`);
    assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join(' | ')}`);
    assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join(' | ')}`);

    console.log(`[readiness] 5/6 Aside.app E2E (1440x900 & 390x844) OK: ${JSON.stringify(viewports)}`);
    return viewports;
  } finally {
    await browser.close();
  }
}

async function main() {
  // 1. Static config audit
  verifyInstallerAndDesktopConfigs();

  // 2. Verify compiled release binaries & built dist/docs exist
  assert.ok(fs.existsSync(SERVER_SRC), `Missing compiled solvarium-server at ${SERVER_SRC} — run cargo build --release -p solvarium-server -p solvarium-mcp`);
  assert.ok(fs.existsSync(MCP_SRC), `Missing compiled solvarium-mcp at ${MCP_SRC} — run cargo build --release -p solvarium-server -p solvarium-mcp`);
  assert.ok(fs.existsSync(path.join(DIST_SRC, 'index.html')), `Missing app/dist/index.html — run npm run build in app/`);
  assert.ok(fs.existsSync(path.join(DOCS_SRC, 'index.html')), `Missing site/docs-dist/index.html — run npm run build in app/`);
  const version = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'package.json'), 'utf8')).version;

  // Stage isolated unpacked bundle in temp dir
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'solvarium-v150-readiness-'));
  const bundleDir = path.join(tmpRoot, 'bundle');
  const binDir = path.join(bundleDir, 'bin');
  const distDir = path.join(bundleDir, 'dist');
  const docsDir = path.join(bundleDir, 'docs');
  const dataDir = path.join(tmpRoot, 'data');

  let serverProc = null;
  let serverLogs = '';
  let serverPid = 0;

  try {
    fs.mkdirSync(binDir, { recursive: true });
    fs.mkdirSync(dataDir, { recursive: true });
    const stagedServer = path.join(binDir, `solvarium-server${EXT}`);
    const stagedMcp = path.join(binDir, `solvarium-mcp${EXT}`);
    fs.copyFileSync(SERVER_SRC, stagedServer);
    fs.copyFileSync(MCP_SRC, stagedMcp);
    if (process.platform !== 'win32') {
      fs.chmodSync(stagedServer, 0o755);
      fs.chmodSync(stagedMcp, 0o755);
    }
    fs.cpSync(DIST_SRC, distDir, { recursive: true });
    fs.cpSync(DOCS_SRC, docsDir, { recursive: true });

    const port = await getFreePort();
    const baseUrl = `http://127.0.0.1:${port}`;
    console.log(`[readiness] 2/6 Staged isolated bundle at ${bundleDir} (ephemeral port ${port})`);

    serverProc = spawn(stagedServer, ['--dist', distDir], {
      cwd: bundleDir,
      env: {
        ...process.env,
        HOST: '127.0.0.1',
        PORT: String(port),
        SCHEDMATE_DATA_DIR: dataDir,
        SOLVARIUM_APP_VERSION: version,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    serverPid = serverProc.pid || 0;
    serverProc.stdout.on('data', (d) => { serverLogs += d.toString(); });
    serverProc.stderr.on('data', (d) => { serverLogs += d.toString(); });
    const exitPromise = new Promise((resolve) => serverProc.on('exit', (code, signal) => resolve({ code, signal })));

    // 3. Verify /healthz, /demo, .wasm, and ALL offline /docs/ pages
    const health = await waitForHealthz(baseUrl, serverProc);
    assert.equal(health.status, 200);
    assert.equal(health.body.ok, true, `Unexpected /healthz payload: ${JSON.stringify(health.body)}`);
    assert.equal(health.body.version, version);

    const demoRes = await fetch(`${baseUrl}/demo`);
    assert.equal(demoRes.status, 200, `GET /demo returned ${demoRes.status}`);
    const demoHtml = await demoRes.text();
    assert.ok(demoHtml.includes('id="root"'), 'GET /demo missing #root');

    const wasmFile = fs.readdirSync(path.join(distDir, 'assets')).find((f) => f.endsWith('.wasm'));
    assert.ok(wasmFile, 'Missing .wasm asset in staged dist/assets');
    const wasmRes = await fetch(`${baseUrl}/assets/${wasmFile}`);
    assert.equal(wasmRes.status, 200, `GET /assets/${wasmFile} returned ${wasmRes.status}`);
    assert.match(wasmRes.headers.get('content-type') || '', /wasm/i, 'WASM content-type mismatch');
    const wasmBytes = (await wasmRes.arrayBuffer()).byteLength;
    assert.ok(wasmBytes > 100_000, `WASM unexpectedly small: ${wasmBytes}`);

    const cadcraftDir = path.join(distDir, 'cadcraft');
    const cadcraft = checkOutput(cadcraftDir, readPin().commit);
    assert.ok(cadcraft.ok, cadcraft.reason);
    for (const asset of ['cadcraft.build.json', 'ifc/api.js', 'manifold-3d/manifold.wasm']) {
      const response = await fetch(`${baseUrl}/cadcraft/${asset}`);
      assert.equal(response.status, 200, `GET /cadcraft/${asset}`);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), fs.readFileSync(path.join(cadcraftDir, asset)));
    }
    console.log(`[readiness] CadCraft ${cadcraft.commit.slice(0, 12)} manifest, IFC API and manifold WASM served byte-for-byte`);

    const docsPages = collectHtmlRelPaths(docsDir);
    assert.ok(docsPages.length >= 120, `Expected >= 120 offline docs pages, found ${docsPages.length}`);
    const docsRootRes = await fetch(`${baseUrl}/docs/`);
    assert.equal(docsRootRes.status, 200, `GET /docs/ returned ${docsRootRes.status}`);
    const failedDocs = [];
    for (const rel of docsPages) {
      const r = await fetch(`${baseUrl}/docs/${rel}`);
      if (r.status !== 200) {
        failedDocs.push(`${rel} -> HTTP ${r.status}`);
      }
    }
    assert.equal(failedDocs.length, 0, `Offline docs failures: ${failedDocs.slice(0, 10).join(', ')}`);
    console.log(
      `[readiness] 3/6 HTTP OK: /healthz=200(ok:true,v=${health.body.version}) /demo=200 /assets/${wasmFile}=200(${wasmBytes}B) /docs/=${docsPages.length}/${docsPages.length} pages HTTP 200`,
    );

    // 4. Verify staged solvarium-mcp stdio JSON-RPC
    verifyStagedMcp(stagedMcp, tmpRoot);

    // 5. Aside.app Playwright E2E at 1440x900 and 390x844
    await runAsideE2E(baseUrl);

    // 6. Clean SIGTERM shutdown & zero orphan processes
    serverProc.kill('SIGTERM');
    const exited = await Promise.race([exitPromise, sleep(5000).then(() => null)]);
    assert.ok(exited, `solvarium-server did not exit within 5s on SIGTERM. Logs:\n${serverLogs}`);
    assert.equal(isPidAlive(serverPid), false, `Orphan solvarium-server process still alive (PID ${serverPid})`);

    let stillResponding = false;
    try {
      await fetch(`${baseUrl}/healthz`, { signal: AbortSignal.timeout(800) });
      stillResponding = true;
    } catch { /* expected */ }
    assert.equal(stillResponding, false, 'Server still answered /healthz after SIGTERM');

    console.log(`[readiness] 6/6 Clean SIGTERM shutdown OK: exit=${JSON.stringify(exited)} orphan=false`);
  } finally {
    if (serverProc && serverProc.exitCode === null) {
      serverProc.kill('SIGKILL');
    }
    fs.rmSync(tmpRoot, { recursive: true, force: true });
    assert.equal(fs.existsSync(tmpRoot), false, `Temp directory not removed: ${tmpRoot}`);
  }

  console.log('PASS  v1.5.0 readiness E2E (configs + staged Rust server/MCP + all /docs/ + Aside.app 1440x900 & 390x844 + clean SIGTERM)');
}

main().catch((err) => {
  console.error(`FAIL  v1.5.0 readiness E2E: ${err.stack || err.message}`);
  process.exit(1);
});
