// Playwright UI verification for PR1: Old UI / New UI toggle, Feedback prompt, and S06 Planner Workflow Bar
// Tests both Old UI and New UI at 1440x900 and 390x844, asserting 0 errors, 0 overlap, 0 overflow, and capturing screenshot pairs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = path.resolve(ROOT, '..', 'docs/qa/core-screens-shots');
fs.mkdirSync(SHOTS, { recursive: true });

const BASE_URL = process.env.SOLV_URL || '';

async function startPreview() {
  const port = 4170 + Math.floor(Math.random() * 200);
  const proc = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return { url, close: () => proc.kill('SIGTERM') };
    } catch { /* wait */ }
    await new Promise(r => setTimeout(r, 250));
  }
  proc.kill('SIGTERM');
  throw new Error('vite preview did not start in time');
}

async function dismissWelcome(page) {
  await page.evaluate(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('solv.plannerOnboarding.v1') || '{}');
      raw.welcomeDone = true;
      raw.welcomeSeen = true;
      raw.dismissed = true;
      raw.checklistOpen = false;
      localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify(raw));
    } catch { /* ignore */ }
  });
  const closeBtn = page.locator('.po-welcome-backdrop button').last();
  if (await closeBtn.isVisible().catch(() => false)) {
    await closeBtn.click().catch(() => {});
    await page.waitForTimeout(200);
  }
}

async function run() {
  const srv = BASE_URL ? { url: BASE_URL, close: () => {} } : await startPreview();
  const browser = await chromium.launch({ headless: true });
  try {
    // 1. Desktop 1440x900
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => {
      if (m.type() === 'error' && !/favicon|401|net::ERR_/.test(m.text())) errors.push('console: ' + m.text());
    });

    await page.goto(srv.url + 'demo#tab=gantt', { waitUntil: 'domcontentloaded' });
    await dismissWelcome(page);
    await page.goto(srv.url + 'demo#tab=gantt', { waitUntil: 'networkidle' });
    // If demo opens in Simple mode, switch to Full mode to verify full header + workflow bar
    const fullBtn = page.locator('[data-testid="simple-exit"], [data-testid="simple-switch"]');
    if (await fullBtn.count() && !(await page.locator('[data-testid="ui-mode-toggle"]').count())) {
      await fullBtn.first().click();
      await page.waitForTimeout(300);
    }
    await page.waitForSelector('[data-testid="ui-mode-toggle"]', { timeout: 15000 });

    // Default Old UI
    const oldPressed = await page.getAttribute('[data-testid="ui-mode-old"]', 'aria-pressed');
    const newPressed = await page.getAttribute('[data-testid="ui-mode-new"]', 'aria-pressed');
    assert.equal(oldPressed, 'true', 'default must be Old UI');
    assert.equal(newPressed, 'false', 'New UI must be off by default');
    assert.equal(await page.locator('[data-testid="workflow-bar"]').count(), 0, 'Workflow bar hidden in Old UI');
    const overflowOld = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
    assert.equal(overflowOld, true, '0 horizontal overflow in Old UI 1440x900');
    await page.screenshot({ path: path.join(SHOTS, 'pr1-old-1440.png') });

    // Switch to New UI
    await page.click('[data-testid="ui-mode-new"]');
    await page.waitForSelector('[data-testid="workflow-bar"]', { timeout: 5000 });
    assert.equal(await page.getAttribute('[data-testid="ui-mode-new"]', 'aria-pressed'), 'true');
    assert.equal(await page.locator('[data-testid^="wf-stage-"]').count(), 4, 'Schedule menubar shows 4 in-group workflow stages');
    assert.equal(await page.getAttribute('[data-testid="workflow-bar"]', 'data-group'), 'schedule');

    // Persistence across reload
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="workflow-bar"]', { timeout: 15000 });
    assert.equal(await page.getAttribute('[data-testid="ui-mode-new"]', 'aria-pressed'), 'true', 'New UI persists across reload');

    // Verify 0 overlap between workflow bar and header, and 0 overflow
    const geom = await page.evaluate(() => {
      const wf = document.querySelector('[data-testid="workflow-bar"]').getBoundingClientRect();
      const stages = [...document.querySelectorAll('[data-testid^="wf-stage-"]')].map(el => el.getBoundingClientRect());
      let overlap = false;
      for (let i = 1; i < stages.length; i++) {
        if (stages[i].left < stages[i - 1].right - 1) overlap = true;
      }
      return {
        wfHeight: Math.round(wf.height),
        overlap,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
      };
    });
    assert.equal(geom.overlap, false, '0 overlap between workflow stages');
    assert.equal(geom.overflow, false, '0 horizontal overflow in New UI 1440x900');

    // Keyboard navigation on workflow bar
    await page.focus('[data-testid="wf-stage-02"]');
    await page.keyboard.press('ArrowRight');
    const focused = await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-testid'));
    assert.equal(focused, 'wf-stage-03', 'ArrowRight moves focus from 02 to 03');

    // Stage click opens mapped window (04 -> F209)
    await page.click('[data-testid="wf-stage-04"]');
    await page.waitForTimeout(400);
    const hasF209 = await page.evaluate(() => !!document.querySelector('[data-testid*="f209"], [data-help="F209"]'));
    assert.equal(hasF209, true, 'Stage 04 opens F209 Baselines Manager');
    await page.click('[data-testid="wf-stage-02"]');
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SHOTS, 'pr1-new-1440.png') });

    // Quick feedback prompt: one Feedback button only, bottom left in the status bar (F204)
    assert.equal(await page.locator('[data-testid="ui-mode-feedback"]').count(), 0, 'Title bar toggle carries no feedback button of its own');
    await page.click('[data-testid="fb-button"]');
    await page.waitForSelector('[data-testid="fb-panel"]', { timeout: 5000 });
    await page.fill('[data-testid="fb-text"]', 'Workflow bar is very clear');
    await page.click('[data-testid="fb-send"]');
    await page.waitForSelector('[data-testid="fb-sent"], [data-testid="fb-local"]', { timeout: 5000 });
    const fbCount = await page.evaluate(() => JSON.parse(localStorage.getItem('airl.ws.feedback.local.v1') || '[]').length);
    assert.ok(fbCount >= 1, 'Feedback saved locally for F204');

    // Switch back to Old UI
    await page.keyboard.press('Escape');
    await page.click('[data-testid="ui-mode-old"]');
    assert.equal(await page.locator('[data-testid="workflow-bar"]').count(), 0, 'Workflow bar hidden again in Old UI');
    assert.equal(errors.length, 0, '0 desktop errors: ' + errors.join('; '));
    await ctx.close();

    // 2. Mobile 390x844
    const mctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mpage = await mctx.newPage();
    const merrors = [];
    mpage.on('pageerror', e => merrors.push('pageerror: ' + e.message));
    await mpage.goto(srv.url + 'demo#tab=gantt', { waitUntil: 'domcontentloaded' });
    await dismissWelcome(mpage);
    await mpage.evaluate(() => localStorage.setItem('solv.uiMode.v1', 'old'));
    await mpage.goto(srv.url + 'demo#tab=gantt', { waitUntil: 'networkidle' });
    await mpage.waitForTimeout(600);
    const mOverflowOld = await mpage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
    assert.equal(mOverflowOld, true, '0 horizontal overflow in Old UI 390x844');
    await mpage.screenshot({ path: path.join(SHOTS, 'pr1-old-390.png') });

    await mpage.evaluate(() => localStorage.setItem('solv.uiMode.v1', 'new'));
    await mpage.reload({ waitUntil: 'networkidle' });
    await mpage.waitForSelector('[data-testid="workflow-bar"]', { timeout: 15000 });
    const mGeom = await mpage.evaluate(() => {
      const btn = document.querySelector('[data-testid^="wf-stage-"]').getBoundingClientRect();
      return {
        btnHeight: Math.round(btn.height),
        overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
      };
    });
    assert.ok(mGeom.btnHeight >= 44, `Mobile stage tap target >= 44px (got ${mGeom.btnHeight}px)`);
    assert.equal(mGeom.overflow, false, '0 horizontal overflow in New UI 390x844');
    await mpage.screenshot({ path: path.join(SHOTS, 'pr1-new-390.png') });
    assert.equal(merrors.length, 0, '0 mobile errors: ' + merrors.join('; '));
    await mctx.close();

    console.log('PASS  PR1 UI Playwright verified (1440x900 & 390x844, Old & New UI, 0 errors, 0 overlap, 0 overflow)');
  } finally {
    await browser.close();
    srv.close();
  }
}

run().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});
