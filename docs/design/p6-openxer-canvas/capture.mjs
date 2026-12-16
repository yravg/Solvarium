// Captures real Solvarium 1600x900 chrome slices (c-top, c-rail, c-rrail, c-status) and
// Before screenshots (b-*.png) of today's P6/workspace screens for docs/design/p6-openxer-canvas/.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, '../../../app');
const IMG_DIR = path.join(HERE, 'project', 'img');
mkdirSync(IMG_DIR, { recursive: true });

const { chromium } = createRequire(path.join(APP_DIR, 'package.json'))('playwright');
const PORT = 33149;
const BASE = `http://127.0.0.1:${PORT}`;

const vite = spawn(process.execPath, [path.join(APP_DIR, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
  cwd: APP_DIR,
  stdio: ['ignore', 'pipe', 'pipe'],
});

async function waitReady(timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(BASE);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error('Vite dev server did not start in time');
}

try {
  await waitReady();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1, colorScheme: 'light' });
  const pg = await ctx.newPage();
  await pg.route('**/api/auth/me', (r) => r.fulfill({ status: 404, body: '' }));
  await pg.goto(BASE, { waitUntil: 'domcontentloaded' });
  await pg.waitForSelector('[data-testid="ws-status"]', { timeout: 60000 });
  const skip = pg.locator('button:text-is("Skip onboarding")');
  if (await skip.count()) await skip.first().click().catch(() => {});

  // Navigate to Gantt view
  const more = pg.locator('[data-testid="hdr-more"]');
  if (await more.count()) {
    await more.first().click().catch(() => {});
    await pg.waitForTimeout(300);
    const gtab = pg.locator('[data-testid="hdr-item-gantt"]');
    if (await gtab.count()) await gtab.first().click().catch(() => {});
  }
  await pg.waitForTimeout(900);
  await pg.mouse.move(4, 896);
  await pg.waitForTimeout(400);

  // Measure chrome bounding boxes from DOM
  const boxes = await pg.evaluate(() => {
    const rect = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return b.width > 0 && b.height > 0 ? { x: Math.max(0, Math.floor(b.x)), y: Math.max(0, Math.floor(b.y)), width: Math.ceil(b.width), height: Math.ceil(b.height) } : null;
    };
    const hdr = rect('header') || rect('.ws-hdr') || { x: 0, y: 0, width: 1600, height: 42 };
    const status = rect('[data-testid="ws-status"]') || { x: 0, y: 874, width: 1600, height: 26 };
    const leftRail = rect('.ws-rail') || rect('[data-testid="ws-nav-rail"]') || { x: 0, y: hdr.height, width: 44, height: Math.max(100, status.y - hdr.height) };
    const rightRail = rect('.ws-rrail') || rect('[data-testid="ws-right-rail"]') || { x: 1556, y: hdr.height, width: 44, height: Math.max(100, status.y - hdr.height) };
    return { hdr, status, leftRail, rightRail };
  });

  // Save real chrome slices
  await pg.screenshot({ path: path.join(IMG_DIR, 'c-top.png'), clip: { x: 0, y: 0, width: 1600, height: Math.min(84, Math.max(40, boxes.hdr.height)) } });
  await pg.screenshot({ path: path.join(IMG_DIR, 'c-rail.png'), clip: boxes.leftRail });
  await pg.screenshot({ path: path.join(IMG_DIR, 'c-rrail.png'), clip: boxes.rightRail });
  await pg.screenshot({ path: path.join(IMG_DIR, 'c-status.png'), clip: boxes.status });
  await pg.screenshot({ path: path.join(IMG_DIR, 'b-gantt.png') });
  console.log('captured chrome slices + b-gantt.png', JSON.stringify(boxes));

  // Capture Before screenshots of today's screens via ?r=<num>
  const screens = [
    ['b-f110.png', '?r=110'],
    ['b-f05.png', '?r=5'],
    ['b-f34.png', '?r=34'],
    ['b-f77.png', '?r=77'],
    ['b-f108.png', '?r=108'],
    ['b-f24.png', '?r=24'],
    ['b-f85.png', '?r=85'],
    ['b-f47.png', '?r=47'],
    ['b-f173.png', '?r=173'],
  ];
  for (const [file, q] of screens) {
    await pg.goto(`${BASE}/${q}`, { waitUntil: 'domcontentloaded' });
    await pg.waitForSelector('[data-testid="ws-status"]', { timeout: 30000 });
    await pg.waitForTimeout(900);
    await pg.mouse.move(4, 896);
    await pg.screenshot({ path: path.join(IMG_DIR, file) });
    console.log('captured', file);
  }
  await browser.close();
} finally {
  vite.kill('SIGTERM');
}
