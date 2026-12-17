#!/usr/bin/env node
/**
 * Captures crisp 1440x900 clean-room screenshots for README.md and docs/user-guide/.
 * Uses ONLY Solvarium-authored clean-room demos (never real/client projects or third-party demos).
 *
 * Usage:
 *   node installer/capture-readme-shots.mjs [--port 33127]
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const outDir = path.join(repoRoot, 'docs', 'brand', 'readme');
const serverBin = path.join(
  repoRoot,
  'engine-rs',
  'target',
  'release',
  process.platform === 'win32' ? 'solvarium-server.exe' : 'solvarium-server',
);
const distDir = path.join(repoRoot, 'app', 'dist');

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForHealthz(baseUrl, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/healthz`);
      if (res.status === 200) return;
    } catch {
      // retry
    }
    await sleep(200);
  }
  throw new Error(`Server did not respond on ${baseUrl}/healthz`);
}

function pngToWebp(pngPath, webpPath) {
  execFileSync('cwebp', ['-q', '88', '-m', '6', pngPath, '-o', webpPath], { stdio: 'ignore' });
  fs.unlinkSync(pngPath);
}

async function loadPlaywright() {
  const modPath = path.join(repoRoot, 'app', 'node_modules', 'playwright', 'index.mjs');
  const mod = await import(pathToFileURL(modPath).href);
  return mod.default ?? mod;
}

async function dismissToasts(page) {
  await page.evaluate(() => {
    // Dismiss "Suggested layout" or transient toast popups for clean screenshots
    document.querySelectorAll('button').forEach((b) => {
      const txt = (b.textContent || '').trim();
      const aria = (b.getAttribute('aria-label') || '').toLowerCase();
      if (txt === '×' || aria.includes('dismiss') || aria.includes('close')) {
        const box = b.closest('[role="status"], [class*="toast"], [class*="suggest"], [class*="banner"]');
        if (box) b.click();
      }
    });
  }).catch(() => {});
  await page.waitForTimeout(300);
}

async function gotoHash(page, baseUrl, hash) {
  await page.goto(`${baseUrl}/${hash}`, { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction(
    () => (document.getElementById('root')?.innerText || '').trim().length > 40,
    { timeout: 20000 },
  );
  await page.waitForTimeout(1600);
  await dismissToasts(page);
}

async function capture(page, name) {
  const pngPath = path.join(outDir, `${name}.png`);
  const webpPath = path.join(outDir, `${name}.webp`);
  await page.screenshot({ path: pngPath, fullPage: false });
  pngToWebp(pngPath, webpPath);
  const sizeKb = Math.round(fs.statSync(webpPath).size / 1024);
  console.log(`[shots] captured ${path.relative(repoRoot, webpPath)} (${sizeKb} KB)`);
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const port = Number(process.argv.includes('--port') ? process.argv[process.argv.indexOf('--port') + 1] : 33127);
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'solvarium-shots-'));
  const baseUrl = `http://127.0.0.1:${port}`;

  const child = spawn(serverBin, ['--dist', distDir], {
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(port),
      SCHEDMATE_DATA_DIR: tmpData,
    },
    stdio: 'pipe',
  });

  try {
    await waitForHealthz(baseUrl);
    const pw = await loadPlaywright();
    const browser = await pw.chromium.launch({ headless: true });

    try {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 1,
      });
      const page = await context.newPage();

      await page.addInitScript(() => {
        try {
          localStorage.setItem('solv_tour_done', '1');
          localStorage.setItem('schedmate_tour_seen', '1');
        } catch {}
      });

      // 1. Hero workspace: Full Gantt + Activity Table on clean-room demo (Riverside Depot)
      await gotoHash(page, baseUrl, '#tab=gantt');
      await page.keyboard.press('F9').catch(() => {});
      await page.waitForTimeout(900);
      await dismissToasts(page);
      await capture(page, 'hero-workspace');

      // 2. Classic P6 mode on Gantt
      await gotoHash(page, baseUrl, '#tab=gantt&mode=p6');
      await page.waitForTimeout(800);
      await dismissToasts(page);
      await capture(page, 'modes-p6-modern-simple');

      // 3. F212 Benchmark tab — run live Rust WASM benchmark so real timings appear
      await gotoHash(page, baseUrl, '#tab=benchmark');
      const runBenchBtn = page.locator('button:has-text("Run all"), button:has-text("ws.bench.run_all")').first();
      if (await runBenchBtn.isVisible().catch(() => false)) {
        await runBenchBtn.click().catch(() => {});
        await page.waitForTimeout(4500);
      }
      await dismissToasts(page);
      await capture(page, 'benchmark-f212');

      // 4. SolvaHealth DCMA 14-point schedule health (Quality sub-tab)
      await gotoHash(page, baseUrl, '#tab=solvahealth');
      const qualityTab = page.locator('button:has-text("Quality")').first();
      if (await qualityTab.isVisible().catch(() => false)) {
        await qualityTab.click().catch(() => {});
        await page.waitForTimeout(1000);
      }
      await dismissToasts(page);
      await capture(page, 'analysis-dcma-montecarlo');

      // 5. Projects gallery / clean-room demos & multi-format import/export
      await gotoHash(page, baseUrl, '#tab=projects');
      await page.waitForTimeout(800);
      await dismissToasts(page);
      await capture(page, 'formats-import-export');
    } finally {
      await browser.close();
    }
  } finally {
    child.kill('SIGTERM');
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[shots] FAIL:', err);
  process.exit(1);
});
