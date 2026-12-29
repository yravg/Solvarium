// Parity Swarm #21: Aside.app Playwright E2E for F212 Benchmark & Solver Plugins
// Exercises 1440x900 and 390x844 against built `vite preview` bundle using Aside.app ONLY.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, '..');

function resolveAsideExecutable() {
  const candidates = [
    process.env.CHROME,
    path.join(os.homedir(), 'Applications', 'Aside.app', 'Contents', 'MacOS', 'Aside'),
    '/Applications/Aside.app/Contents/MacOS/Aside',
  ].filter(Boolean);
  const hit = candidates.find((p) => existsSync(p));
  if (!hit) throw new Error('Aside.app executable not found (set CHROME=/path/to/Aside.app/Contents/MacOS/Aside).');
  return hit;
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

async function waitForUrl(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      // wait for preview server
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function startVitePreview() {
  if (process.env.UI_URL) {
    return { url: process.env.UI_URL, stop: async () => {} };
  }
  const port = await getFreePort();
  const url = `http://127.0.0.1:${port}`;
  const child = spawn(
    process.execPath,
    [path.join(APP_DIR, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: APP_DIR, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
  try {
    await waitForUrl(url);
  } catch (err) {
    child.kill('SIGTERM');
    throw new Error(`${err.message}\n${stderr}`);
  }
  return {
    url,
    stop: () => new Promise((resolve) => {
      if (child.exitCode !== null) return resolve();
      child.once('exit', () => resolve());
      child.kill('SIGTERM');
      setTimeout(() => { if (child.exitCode === null) child.kill('SIGKILL'); }, 1500).unref();
    }),
  };
}

async function checkGeometry(page) {
  return page.evaluate(() => {
    const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
    const panel = document.querySelector('[data-testid="f212-solver-plugins"]');
    if (!panel) return { ok: false, reason: 'missing f212-solver-plugins', docOverflow, overlaps: [] };

    const controls = [
      ...panel.querySelectorAll('.bench-actions button, .bench-actions select'),
    ].map((el) => {
      const r = el.getBoundingClientRect();
      return {
        id: el.getAttribute('data-testid') || el.tagName,
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
      };
    }).filter((b) => b.width > 0 && b.height > 0);

    const kpis = [
      ...panel.querySelectorAll('[data-testid="solver-plugin-result"] .bench-kpi'),
    ].map((el, idx) => {
      const r = el.getBoundingClientRect();
      return {
        id: `kpi-${idx}`,
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
      };
    }).filter((b) => b.width > 0 && b.height > 0);

    const overlaps = [];
    const checkGroup = (items, group) => {
      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          const a = items[i];
          const b = items[j];
          const dx = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const dy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (dx > 1 && dy > 1) {
            overlaps.push({ group, a: a.id, b: b.id, dx: Math.round(dx), dy: Math.round(dy) });
          }
        }
      }
    };
    checkGroup(controls, 'controls');
    checkGroup(kpis, 'kpis');

    const panelRect = panel.getBoundingClientRect();
    return {
      ok: docOverflow <= 2 && overlaps.length === 0,
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      docOverflow,
      panelWidth: Math.round(panelRect.width),
      controlCount: controls.length,
      kpiCount: kpis.length,
      overlaps,
    };
  });
}

async function testViewport(browser, baseUrl, viewport) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    pageErrors.push(String(err && err.message ? err.message : err));
  });

  try {
    await page.goto(`${baseUrl}/demo?r=212`, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.waitForSelector('[data-testid="f212-root"]', { timeout: 15000 });
    await page.waitForSelector('[data-testid="f212-solver-plugins"]', { timeout: 15000 });

    const pluginPanel = page.locator('[data-testid="f212-solver-plugins"]');
    await pluginPanel.scrollIntoViewIfNeeded();

    // Verify registered built-in plugins include Browser JS and WASM/Rust
    const optionValues = await page.locator('[data-testid="solver-plugin-select"] option').evaluateAll(
      (opts) => opts.map((o) => o.value),
    );
    assert.ok(optionValues.includes('browser-js-ssgs'), `${viewport.width}x${viewport.height}: browser-js-ssgs option present`);
    assert.ok(optionValues.includes('wasm-rust-ssgs'), `${viewport.width}x${viewport.height}: wasm-rust-ssgs option present`);

    // Run All Head-to-Head (Browser JS + WASM/Rust)
    await page.click('[data-testid="solver-plugin-run-all"]');
    await page.waitForSelector('[data-testid="solver-plugin-result"]', { timeout: 15000 });
    await page.waitForSelector('[data-testid="solver-plugin-h2h-table"]', { timeout: 15000 });

    const feasibleText = await page.locator('[data-testid="solver-plugin-feasible"]').textContent();
    assert.ok(/feasible/i.test(feasibleText || ''), `Expected Feasible badge, got: ${feasibleText}`);
    const jsRowText = await page.locator('[data-testid="solver-plugin-row-browser-js-ssgs"]').textContent();
    const wasmRowText = await page.locator('[data-testid="solver-plugin-row-wasm-rust-ssgs"]').textContent();
    assert.ok((jsRowText || '').includes('100.0%'), `Browser JS row must show 100.0% parity: ${jsRowText}`);
    assert.ok((wasmRowText || '').includes('100.0%'), `WASM/Rust row must show 100.0% parity: ${wasmRowText}`);

    // Switch preset to multi-industry-24 & rule to EST and run single head-to-head
    await page.selectOption('[data-testid="solver-plugin-preset"]', 'multi-industry-24');
    await page.selectOption('[data-testid="solver-plugin-rule"]', 'EST');
    await page.selectOption('[data-testid="solver-plugin-select"]', 'wasm-rust-ssgs');
    await page.click('[data-testid="solver-plugin-run"]');
    await page.waitForFunction(
      () => document.querySelectorAll('[data-testid="solver-plugin-h2h-table"] tbody tr').length >= 3,
      { timeout: 10000 },
    );

    const rowCount = await page.locator('[data-testid="solver-plugin-h2h-table"] tbody tr').count();
    assert.ok(rowCount >= 3, `Expected >= 3 comparison rows, got ${rowCount}`);

    const geom = await checkGeometry(page);
    assert.equal(consoleErrors.length, 0, `Console errors at ${viewport.width}x${viewport.height}: ${consoleErrors.join(' | ')}`);
    assert.equal(pageErrors.length, 0, `Page errors at ${viewport.width}x${viewport.height}: ${pageErrors.join(' | ')}`);
    assert.ok(geom.docOverflow <= 2, `Horizontal overflow at ${viewport.width}x${viewport.height}: scrollWidth=${geom.scrollWidth} > innerWidth=${geom.innerWidth}`);
    assert.equal(geom.overlaps.length, 0, `Overlaps at ${viewport.width}x${viewport.height}: ${JSON.stringify(geom.overlaps)}`);

    console.log(
      `PASS Aside E2E ${viewport.width}x${viewport.height}: `
      + `consoleErrors=0, pageErrors=0, overlaps=0, scrollWidth=${geom.scrollWidth}/${geom.innerWidth}, `
      + `h2hRows=${rowCount}, plugins=${optionValues.join(',')}`,
    );
  } finally {
    await ctx.close();
  }
}

async function run() {
  const executablePath = resolveAsideExecutable();
  const preview = await startVitePreview();
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox'],
  });
  try {
    await testViewport(browser, preview.url, { width: 1440, height: 900 });
    await testViewport(browser, preview.url, { width: 390, height: 844 });
  } finally {
    await browser.close();
    await preview.stop();
  }
}

run().catch((err) => {
  console.error('FAIL test-f212-solver-plugins-ui:', err);
  process.exit(1);
});
