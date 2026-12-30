#!/usr/bin/env node
/**
 * Cross-platform E2E smoke test for Solvarium zero-Docker browser-launcher bundles.
 * Runs locally and in GitHub Actions (Windows, macOS, Linux) before publishing a release.
 *
 * Usage:
 *   node installer/smoke-test.mjs --launcher <path-to-ctl> [--dist <dist-dir>] [--port 33119]
 *   node installer/smoke-test.mjs --server <path-to-binary> --dist <dist-dir> [--port 33119]
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const out = { port: 33119, launcher: '', server: '', dist: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--launcher') out.launcher = path.resolve(argv[++i]);
    else if (a === '--server') out.server = path.resolve(argv[++i]);
    else if (a === '--dist') out.dist = path.resolve(argv[++i]);
    else if (a === '--port') out.port = Number(argv[++i]);
  }
  return out;
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForHealthz(baseUrl, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = '';
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/healthz`);
      if (res.status === 200) {
        const body = await res.json();
        return { status: res.status, body };
      }
      lastErr = `HTTP ${res.status}`;
    } catch (err) {
      lastErr = err.message;
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${baseUrl}/healthz (${lastErr})`);
}

async function assertServerStopped(baseUrl, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await fetch(`${baseUrl}/healthz`, { signal: AbortSignal.timeout(1000) });
      await sleep(200);
    } catch {
      return;
    }
  }
  throw new Error(`Server still responded at ${baseUrl}/healthz after stop`);
}

function runLauncher(launcher, command, env) {
  // Capture output via a temp file instead of stdio:'pipe' so Windows execFileSync
  // does not block waiting for pipe EOF when solvarium-server.exe stays running in background.
  const outPath = path.join(
    os.tmpdir(),
    `solvarium-launcher-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.log`,
  );
  const outFd = fs.openSync(outPath, 'w');
  try {
    const opts = { env, stdio: ['ignore', outFd, outFd], timeout: 30000 };
    if (process.platform === 'win32') {
      if (launcher.toLowerCase().endsWith('.ps1')) {
        execFileSync(
          'powershell.exe',
          ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', launcher, command],
          opts,
        );
      } else {
        execFileSync('cmd.exe', ['/c', launcher, command], opts);
      }
    } else {
      execFileSync('bash', [launcher, command], opts);
    }
    return fs.readFileSync(outPath, 'utf8');
  } catch (err) {
    const captured = fs.existsSync(outPath) ? fs.readFileSync(outPath, 'utf8') : '';
    err.message = `${err.message}${captured ? `\nLauncher output:\n${captured}` : ''}`;
    throw err;
  } finally {
    fs.closeSync(outFd);
    fs.rmSync(outPath, { force: true });
  }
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

function findWasmAsset(distDir) {
  if (!distDir || !fs.existsSync(distDir)) return null;
  const assetsDir = path.join(distDir, 'assets');
  if (!fs.existsSync(assetsDir)) return null;
  const files = fs.readdirSync(assetsDir);
  return files.find((f) => f.endsWith('.wasm')) || null;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.launcher && !opts.server) {
    console.error('Usage: node installer/smoke-test.mjs --launcher <path> | --server <bin> --dist <dir>');
    process.exit(2);
  }

  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'solvarium-smoke-'));
  const baseUrl = `http://127.0.0.1:${opts.port}`;
  const env = {
    ...process.env,
    SOLVARIUM_HOME: tmpHome,
    SOLVARIUM_PORT: String(opts.port),
    SOLVARIUM_NO_OPEN: '1',
    HOST: '127.0.0.1',
    PORT: String(opts.port),
    SCHEDMATE_DATA_DIR: path.join(tmpHome, 'data'),
  };

  let directChild = null;
  let distDir = opts.dist;
  if (!distDir && opts.launcher) {
    const candidate = path.join(path.dirname(opts.launcher), 'dist');
    if (fs.existsSync(candidate)) distDir = candidate;
  }

  try {
    // 1. Start server
    if (opts.launcher) {
      const startOut = runLauncher(opts.launcher, 'start', env);
      console.log(`[smoke] launcher start: ${startOut.trim()}`);
      const statusOut = runLauncher(opts.launcher, 'status', env);
      assert.match(statusOut, /running/i, `Expected running status, got: ${statusOut}`);
      console.log(`[smoke] launcher status: ${statusOut.trim()}`);
    } else {
      assert.ok(distDir && fs.existsSync(path.join(distDir, 'index.html')), 'Missing --dist');
      directChild = spawn(opts.server, ['--dist', distDir], { env, stdio: 'pipe' });
    }

    // 2. Verify /healthz
    const health = await waitForHealthz(baseUrl);
    assert.equal(health.status, 200);
    assert.equal(health.body.ok, true, `Unexpected /healthz payload: ${JSON.stringify(health.body)}`);
    console.log(`[smoke] /healthz HTTP 200 ok=true version=${health.body.version}`);

    // 3. Verify / and /demo (and /docs/ when offline docs are bundled)
    const rootRes = await fetch(`${baseUrl}/`);
    assert.equal(rootRes.status, 200, `GET / returned ${rootRes.status}`);
    const html = await rootRes.text();
    assert.ok(html.includes('root'), 'GET / did not return app HTML shell');
    console.log(`[smoke] / HTTP 200 (${html.length} bytes)`);

    const demoRes = await fetch(`${baseUrl}/demo`);
    assert.equal(demoRes.status, 200, `GET /demo returned ${demoRes.status}`);
    console.log(`[smoke] /demo HTTP 200`);

    const bundledDocs = distDir ? path.join(path.dirname(distDir), 'docs', 'index.html') : '';
    if (bundledDocs && fs.existsSync(bundledDocs)) {
      const docsRes = await fetch(`${baseUrl}/docs/`);
      assert.equal(docsRes.status, 200, `GET /docs/ returned ${docsRes.status}`);
      const docsHtml = await docsRes.text();
      assert.ok(docsHtml.includes('Solvarium'), 'GET /docs/ missing docs content');
      console.log(`[smoke] /docs/ HTTP 200 (${docsHtml.length} bytes)`);
    }

    // 4. Verify .wasm asset
    const wasmFile = findWasmAsset(distDir);
    assert.ok(wasmFile, `No .wasm asset found under ${distDir}/assets`);
    const wasmRes = await fetch(`${baseUrl}/assets/${wasmFile}`);
    assert.equal(wasmRes.status, 200, `GET /assets/${wasmFile} returned ${wasmRes.status}`);
    const wasmBuf = await wasmRes.arrayBuffer();
    assert.ok(wasmBuf.byteLength > 100_000, `Unexpectedly small WASM asset: ${wasmBuf.byteLength}`);
    const wasmCt = wasmRes.headers.get('content-type') || '';
    assert.match(wasmCt, /wasm/i, `Unexpected WASM content-type: ${wasmCt}`);
    console.log(`[smoke] /assets/${wasmFile} HTTP 200 (${wasmBuf.byteLength} bytes, ${wasmCt})`);

    // 5. Playwright headless browser verification
    const pw = await loadPlaywright();
    const browser = await pw.chromium.launch({ headless: true });
    const pageErrors = [];
    const consoleErrors = [];
    const badAssetResponses = [];
    let wasmFetchedInBrowser = false;

    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      page.on('pageerror', (err) => pageErrors.push(err.message || String(err)));
      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          const text = msg.text();
          const locUrl = msg.location()?.url || '';
          // Standalone --dist mode intentionally returns 404 for hosted-only /api/* endpoints.
          const isOptionalApi404 =
            text.includes('status of 404') &&
            (locUrl.includes('/api/') || text.includes('/api/'));
          if (!isOptionalApi404) {
            consoleErrors.push(`${text}${locUrl ? ` (${locUrl})` : ''}`);
          }
        }
      });
      page.on('response', (res) => {
        const url = res.url();
        if (url.includes('.wasm') && res.status() === 200) {
          wasmFetchedInBrowser = true;
        }
        if (res.status() >= 400 && !url.includes('/api/')) {
          badAssetResponses.push(`${res.status()} ${url}`);
        }
      });

      await page.goto(`${baseUrl}/#tab=gantt`, { waitUntil: 'load', timeout: 30000 });
      await page.waitForFunction(
        () => (document.getElementById('root')?.innerText || '').trim().length > 20,
        { timeout: 20000 },
      );
      await page.waitForTimeout(1500);

      const layout = await page.evaluate(() => ({
        rootLen: (document.getElementById('root')?.innerText || '').trim().length,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        title: document.title,
      }));
      assert.ok(layout.rootLen > 20, `App root rendered empty (len=${layout.rootLen})`);
      assert.ok(
        layout.scrollWidth <= layout.innerWidth + 2,
        `Horizontal overflow: scrollWidth=${layout.scrollWidth} > innerWidth=${layout.innerWidth}`,
      );

      // Trigger F9 (CPM schedule calculation) and verify zero errors
      await page.keyboard.press('F9');
      await page.waitForTimeout(800);

      assert.equal(badAssetResponses.length, 0, `Broken static assets: ${badAssetResponses.join(' | ')}`);
      assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join(' | ')}`);
      assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join(' | ')}`);

      console.log(
        `[smoke] Playwright 1440x900 OK: title="${layout.title}" rootChars=${layout.rootLen} overflow=${layout.scrollWidth}/${layout.innerWidth} wasmLoaded=${wasmFetchedInBrowser} F9=ok pageErrors=0 consoleErrors=0`,
      );
    } finally {
      await browser.close();
    }

    // 6. Stop cleanly
    if (opts.launcher) {
      const stopOut = runLauncher(opts.launcher, 'stop', env);
      console.log(`[smoke] launcher stop: ${stopOut.trim()}`);
      await assertServerStopped(baseUrl);
    } else if (directChild) {
      directChild.kill('SIGTERM');
      await assertServerStopped(baseUrl);
    }
    console.log('[smoke] PASS: clean shutdown verified');
  } finally {
    if (opts.launcher) {
      try {
        runLauncher(opts.launcher, 'stop', env);
      } catch {
        // already stopped
      }
    }
    if (directChild && !directChild.killed) {
      directChild.kill('SIGKILL');
    }
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(`[smoke] FAIL: ${err.stack || err.message}`);
  process.exit(1);
});
