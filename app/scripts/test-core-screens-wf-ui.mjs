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

async function ensureSettingsOpen(page) {
  const toggle = page.locator('[data-testid="settings-toggle"]');
  if (await page.locator('[data-testid="hdr-right-toggle"].is-collapsed').count()) {
    await page.click('[data-testid="hdr-right-toggle"]');
    await page.waitForTimeout(150);
  }
  if (!(await page.locator('[data-testid="settings-panel"]').count())) {
    await toggle.click();
    await page.waitForSelector('[data-testid="settings-panel"]', { timeout: 5000 });
  }
}

async function run() {
  const srv = BASE_URL ? { url: BASE_URL, close: () => {} } : await startPreview();
  const browser = await chromium.launch({ headless: true });
  try {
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
    const fullBtn = page.locator('[data-testid="simple-exit"], [data-testid="simple-switch-full"]');
    if (await fullBtn.count() && !(await page.locator('.gtop').count())) {
      await fullBtn.first().click();
      await page.waitForTimeout(300);
    }
    await page.waitForSelector('[data-testid="hdr-help-cluster"]', { timeout: 15000 });

    assert.equal(await page.locator('[data-testid="ui-mode-toggle"]').count(), 0, 'Old/New UI toggle removed from top bar');

    const helpW = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="hdr-help-cluster"]');
      return el ? Math.round(el.getBoundingClientRect().width) : 999;
    });
    assert.ok(helpW > 0 && helpW < 150, `Compact /demo Help cluster < 150px (got ${helpW}px)`);

    await ensureSettingsOpen(page);
    await page.waitForSelector('[data-testid="ui-mode-toggle"]', { timeout: 5000 });
    assert.equal(await page.getAttribute('[data-testid="ui-mode-old"]', 'aria-pressed'), 'true');
    assert.equal(await page.getAttribute('[data-testid="ui-mode-new"]', 'aria-pressed'), 'false');
    assert.equal(await page.locator('[data-testid="workflow-bar"]').count(), 0);
    await page.keyboard.press('Escape');

    await ensureSettingsOpen(page);
    await page.click('[data-testid="ui-mode-new"]');
    await page.waitForSelector('[data-testid="workflow-bar"]', { timeout: 5000 });
    assert.equal(await page.getAttribute('[data-testid="ui-mode-new"]', 'aria-pressed'), 'true');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('[data-testid^="wf-stage-"]').count(), 4, 'Schedule menubar shows 4 in-group workflow stages');
    assert.equal(await page.getAttribute('[data-testid="workflow-bar"]', 'data-group'), 'schedule');

    assert.equal(await page.getAttribute('[data-testid="wf-stage-02"]', 'aria-current'), 'step', 'Stage 02 active on Gantt');
    assert.equal(await page.getAttribute('[data-testid="wf-stage-05"]', 'aria-current'), null, 'Stage 05 not hijacked by F07');

    await page.click('[data-testid="wf-bar-toggle"]');
    await page.waitForSelector('[data-testid="wf-bar-collapsed"]', { timeout: 5000 });
    assert.equal(await page.getAttribute('[data-testid="wf-bar-toggle"]', 'aria-expanded'), 'false');
    await page.click('[data-testid="wf-bar-toggle"]');
    await page.waitForSelector('[data-testid="wf-stage-02"]', { timeout: 5000 });
    assert.equal(await page.getAttribute('[data-testid="wf-bar-toggle"]', 'aria-expanded'), 'true');

    await page.focus('[data-testid="wf-stage-02"]');
    await page.keyboard.press('ArrowRight');
    const focused = await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-testid'));
    assert.equal(focused, 'wf-stage-03', 'ArrowRight moves focus from 02 to 03');

    assert.equal(await page.locator('[data-testid="ui-mode-feedback"]').count(), 0, 'UI mode toggle carries no feedback button of its own');
    await page.click('[data-testid="fb-button"]');
    await page.waitForSelector('[data-testid="fb-panel"]', { timeout: 5000 });
    await page.fill('[data-testid="fb-text"]', 'Workflow bar is very clear');
    await page.click('[data-testid="fb-send"]');
    await page.waitForSelector('[data-testid="fb-sent"], [data-testid="fb-local"]', { timeout: 5000 });
    const fbCount = await page.evaluate(() => JSON.parse(localStorage.getItem('airl.ws.feedback.local.v1') || '[]').length);
    assert.ok(fbCount >= 1, 'Feedback saved locally for F204');
    await page.keyboard.press('Escape');

    await ensureSettingsOpen(page);
    await page.click('[data-testid="ui-mode-old"]');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('[data-testid="workflow-bar"]').count(), 0, 'Workflow bar hidden again in Old UI');
    assert.equal(errors.length, 0, '0 desktop errors: ' + errors.join('; '));
    await ctx.close();
    console.log('PASS test-core-screens-wf-ui');
  } finally {
    await browser.close();
    srv.close();
  }
}

run().catch(e => {
  console.error(e);
  process.exit(1);
});
