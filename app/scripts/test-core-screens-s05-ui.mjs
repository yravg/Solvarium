// Playwright UI verification for PR5: S05 Report 2-column above-the-fold Recent exports + Ribbon label/view-name alignment & SolvaHealth definition
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.env.SHOT_DIR || path.resolve(ROOT, '..', 'docs/qa/core-screens-shots');
fs.mkdirSync(SHOTS, { recursive: true });

async function startPreview() {
  const port = 4570 + Math.floor(Math.random() * 200);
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
      raw.welcomeDismissed = true;
      raw.checklistOpen = false;
      localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify(raw));
    } catch { /* ignore */ }
  });
  const skipBtn = page.locator('[data-testid="planner-welcome-dismiss"]');
  if (await skipBtn.isVisible().catch(() => false)) {
    await skipBtn.click().catch(() => {});
    await page.waitForTimeout(200);
  }
}

async function run() {
  const srv = await startPreview();
  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => {
      if (m.type() === 'error' && !/favicon|401|net::ERR_/.test(m.text())) errors.push('console: ' + m.text());
    });

    await page.goto(srv.url + 'demo#tab=report', { waitUntil: 'domcontentloaded' });
    await dismissWelcome(page);
    await page.goto(srv.url + 'demo#tab=report', { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="pack-generate"]', { timeout: 15000 });

    // Old UI: recent-above-fold card hidden, ribbon labels stay original
    assert.equal(await page.locator('[data-testid="rpt-recent-above-fold"]').count(), 0, 'Recent exports card hidden in Old UI');
    await page.screenshot({ path: path.join(SHOTS, 'pr5-s05-old-1440.png') });

    // Switch to New UI via Settings menu
    if (await page.locator('[data-testid="hdr-right-toggle"].is-collapsed').count()) {
      await page.click('[data-testid="hdr-right-toggle"]');
    }
    await page.click('[data-testid="settings-toggle"]');
    await page.click('[data-testid="ui-mode-new"]');
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-testid="rpt-recent-above-fold"]', { timeout: 5000 });

    // Verify Recent exports is above the fold (top < 450px on 1440x900) and inline health definition is visible
    const geom = await page.evaluate(() => {
      const rec = document.querySelector('[data-testid="rpt-recent-above-fold"]').getBoundingClientRect();
      const def = document.querySelector('[data-testid="rpt-health-def"]');
      const reportGroup = document.querySelector('[data-testid="oe-tb-group-quality"]');
      return {
        recTop: Math.round(rec.top),
        defVisible: !!(def && def.offsetHeight > 0),
        reportLabel: reportGroup?.querySelector('.oe-tbar-glbl')?.textContent.trim() || '',
        reportFid: reportGroup?.querySelector('[data-testid="oe-tb-tb-reports"]')?.getAttribute('data-fid'),
        overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
      };
    });
    assert.ok(geom.recTop < 450, `Recent exports above the fold (got top=${geom.recTop}px)`);
    assert.equal(geom.defVisible, true, 'Inline SolvaHealth / DCMA definition visible');
    assert.equal(geom.reportLabel, 'Quality & Reports', 'The New UI toolbar labels the group that contains Reports');
    assert.equal(geom.reportFid, 'F47', 'The toolbar Reports action retains its permanent screen');
    assert.equal(geom.overflow, false, '0 overflow at 1440x900');

    await page.screenshot({ path: path.join(SHOTS, 'pr5-s05-new-1440.png') });
    assert.equal(errors.length, 0, '0 desktop errors: ' + errors.join('; '));
    await ctx.close();

    // Mobile 390x844
    const mctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mpage = await mctx.newPage();
    const merrors = [];
    mpage.on('pageerror', e => merrors.push('pageerror: ' + e.message));
    await mpage.goto(srv.url + 'demo#tab=report', { waitUntil: 'domcontentloaded' });
    await dismissWelcome(mpage);
    await mpage.evaluate(() => localStorage.setItem('solv.uiMode.v1', 'new'));
    await mpage.goto(srv.url + 'demo#tab=report', { waitUntil: 'networkidle' });
    await mpage.waitForTimeout(500);
    const mOverflow = await mpage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
    assert.equal(mOverflow, true, '0 horizontal overflow on mobile 390x844');
    await mpage.screenshot({ path: path.join(SHOTS, 'pr5-s05-new-390.png') });
    assert.equal(merrors.length, 0, '0 mobile errors: ' + merrors.join('; '));
    await mctx.close();

    console.log(`PASS  PR5 S05 Report & Ribbon Clarity Playwright verified (Recent exports top=${geom.recTop}px, 1440x900 & 390x844, 0 errors, 0 overflow)`);
  } finally {
    await browser.close();
    srv.close();
  }
}

run().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});
