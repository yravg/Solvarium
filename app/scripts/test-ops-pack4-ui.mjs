import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { chromium } from 'playwright';

const APP_DIR = path.resolve(import.meta.dirname, '..');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on('error', reject);
  });
}

async function waitForHttp(url, timeoutMs = 15000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      void 0;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function startPreviewServer() {
  const port = await getFreePort();
  const proc = spawn(
    path.join(APP_DIR, 'node_modules/.bin/vite'),
    ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: APP_DIR, stdio: 'pipe' },
  );
  const url = `http://127.0.0.1:${port}`;
  await waitForHttp(url);
  return { proc, url };
}

function rectsOverlap(a, b) {
  if (!a || !b || a.width <= 0 || a.height <= 0 || b.width <= 0 || b.height <= 0) return false;
  return a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
}

async function dismissOnboarding(page) {
  await page.evaluate(() => {
    try {
      localStorage.setItem(
        'solv.plannerOnboarding.v1',
        JSON.stringify({ welcomeDismissed: true, checklistOpen: false, role: 'p6', steps: {} }),
      );
      localStorage.setItem(
        'schedmate.onboarding.local',
        JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null }),
      );
    } catch {
      void 0;
    }
  });
  for (const sel of [
    '[data-testid="planner-welcome-dismiss"]',
    '[data-testid="welcome-skip"]',
    '[data-testid="welcome-close"]',
    'button:has-text("Skip onboarding")',
    '[data-testid="tour-skip"]',
  ]) {
    const loc = page.locator(sel).first();
    if (await loc.isVisible().catch(() => false)) {
      await loc.click().catch(() => {});
      await page.waitForTimeout(150);
    }
  }
}

async function checkNoHorizontalOverflow(page, label) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert.ok(
    metrics.scrollWidth <= metrics.innerWidth + 2,
    `${label}: horizontal overflow detected (${metrics.scrollWidth} > ${metrics.innerWidth})`,
  );
  return metrics;
}

const server = process.env.UI_URL ? null : await startPreviewServer();
const BASE = process.env.UI_URL || server.url;
const browser = await chromium.launch({ headless: true });

try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !/favicon|401|404|net::ERR_|Failed to load resource/.test(msg.text())) {
      consoleErrors.push(msg.text());
    }
  });

  await page.addInitScript(() => {
    localStorage.setItem(
      'solv.plannerOnboarding.v1',
      JSON.stringify({ welcomeDismissed: true, checklistOpen: false, role: 'p6', steps: {} }),
    );
    localStorage.setItem(
      'schedmate.onboarding.local',
      JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null }),
    );
    localStorage.setItem('solv.uiMode.v1', 'old');
    window.print = () => {
      window.__printCalled = (window.__printCalled || 0) + 1;
    };
  });

  // 1) Reports screen: Live A4-A1 PDF Report Preview side-by-side
  await page.goto(`${BASE}/demo#tab=report`, { waitUntil: 'networkidle' });
  await dismissOnboarding(page);
  await page.waitForSelector('[data-testid="rpt-live-preview-root"]', { timeout: 15000 });
  await page.waitForTimeout(400);

  const rptBox = await page.locator('[data-testid="rpt-live-preview-root"]').boundingBox();
  const packBox = await page.locator('[data-testid="pack-exec"]').boundingBox();
  assert.ok(rptBox && rptBox.width > 240 && rptBox.height > 200, 'LiveReportPreview rendered with real geometry');
  assert.ok(!rectsOverlap(packBox, rptBox), 'PackPanel and LiveReportPreview must not overlap');
  const dOverflow1 = await checkNoHorizontalOverflow(page, 'Reports 1440x900');

  await page.click('[data-testid="rpt-live-preview-orient-landscape"]');
  const seenPapers = [];
  for (const sz of ['A4', 'A3', 'A2', 'A1']) {
    await page.click(`[data-testid="rpt-live-preview-paper-${sz}"]`);
    const paperAttr = await page.getAttribute('[data-testid="rpt-live-preview-root"]', 'data-paper');
    const pageCss = await page.getAttribute('[data-testid="rpt-live-preview-root"]', 'data-page-css');
    const label = await page.textContent('[data-testid="rpt-live-preview-sheet-label"]');
    assert.equal(paperAttr, sz);
    assert.ok(pageCss.includes(`size: ${sz} landscape`), `Expected @page size ${sz} landscape, got ${pageCss}`);
    assert.ok(label.includes(sz), `Sheet label should include ${sz}`);
    seenPapers.push(`${sz}:${await page.getAttribute('[data-testid="rpt-live-preview-root"]', 'data-page-count')}p`);
  }

  await page.click('[data-testid="rpt-live-preview-orient-portrait"]');
  assert.equal(await page.getAttribute('[data-testid="rpt-live-preview-root"]', 'data-orientation'), 'portrait');
  assert.ok((await page.getAttribute('[data-testid="rpt-live-preview-root"]', 'data-page-css')).includes('A1 portrait'));
  await page.click('[data-testid="rpt-live-preview-orient-landscape"]');

  await page.click('[data-testid="rpt-live-preview-zoom-in"]');
  assert.equal(await page.getAttribute('[data-testid="rpt-live-preview-root"]', 'data-fit'), '0');
  const zoomAfterIn = await page.textContent('[data-testid="rpt-live-preview-zoom-value"]');
  assert.equal(zoomAfterIn.trim(), '115%');
  await page.click('[data-testid="rpt-live-preview-fit"]');
  assert.equal(await page.getAttribute('[data-testid="rpt-live-preview-root"]', 'data-fit'), '1');

  await page.click('[data-testid="pack-schedule"]');
  await page.click('[data-testid="rpt-live-preview-paper-A4"]');
  await page.waitForTimeout(200);
  const a4Pages = Number(await page.getAttribute('[data-testid="rpt-live-preview-root"]', 'data-page-count'));
  assert.ok(a4Pages >= 2, `Expected multi-page pagination on A4 schedule report, got ${a4Pages}`);
  await page.click('[data-testid="rpt-live-preview-page-next"]');
  assert.ok((await page.textContent('[data-testid="rpt-live-preview-page-info"]')).includes('Page 2 /'));
  await page.click('[data-testid="rpt-live-preview-page-prev"]');

  const beforeFilterText = await page.textContent('[data-testid="rpt-live-preview-row-count"]');
  await page.selectOption('[data-testid="rpt-live-preview-filter"]', 'milestones');
  const afterFilterText = await page.textContent('[data-testid="rpt-live-preview-row-count"]');
  assert.notEqual(beforeFilterText, afterFilterText, 'Milestones filter should immediately update preview row count');
  await page.selectOption('[data-testid="rpt-live-preview-filter"]', 'critical');
  await page.selectOption('[data-testid="rpt-live-preview-filter"]', 'all');
  await page.selectOption('[data-testid="rpt-live-preview-group"]', 'none');
  await page.click('[data-testid="rpt-live-preview-baseline"]');

  console.log(`PASS  Reports Live A4-A1 Preview (${seenPapers.join(', ')}, A4 pages=${a4Pages}, width=${dOverflow1.scrollWidth}/${dOverflow1.innerWidth})`);

  // 2) Data Table Keyboard Navigation & Inline Cell Editing
  await page.goto(`${BASE}/demo#tab=data`, { waitUntil: 'networkidle' });
  await dismissOnboarding(page);
  await page.waitForSelector('[data-testid="data-scroll"]', { timeout: 15000 });
  await page.waitForSelector('input[data-testid^="name-"]', { timeout: 15000 });
  await page.waitForTimeout(300);

  const firstName = page.locator('input[data-testid^="name-"]').first();
  const firstDur = page.locator('input[data-testid^="dur-"]').first();
  const secondDur = page.locator('input[data-testid^="dur-"]').nth(1);
  const origName = await firstName.inputValue();
  const origDur = await firstDur.inputValue();

  await firstName.click();
  assert.equal(await firstName.getAttribute('data-active'), 'true');
  assert.equal(await firstName.getAttribute('data-editing'), 'false');

  await page.keyboard.press('ArrowRight');
  assert.equal(await firstDur.getAttribute('data-active'), 'true', 'ArrowRight moved focus to Duration');

  await page.keyboard.press('ArrowDown');
  assert.equal(await secondDur.getAttribute('data-active'), 'true', 'ArrowDown moved focus to row 1 Duration');

  await page.keyboard.press('ArrowUp');
  assert.equal(await firstDur.getAttribute('data-active'), 'true', 'ArrowUp returned focus to row 0 Duration');

  await page.keyboard.press('Tab');
  assert.equal(await firstDur.getAttribute('data-active'), null, 'Tab moved focus out of Duration');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await firstDur.getAttribute('data-active'), 'true', 'Shift+Tab returned focus to Duration');

  // Enter starts edit -> Escape cancels without mutating
  await page.keyboard.press('Enter');
  assert.equal(await firstDur.getAttribute('data-editing'), 'true', 'Enter entered inline edit mode');
  await page.keyboard.type('99');
  await page.keyboard.press('Escape');
  assert.equal(await firstDur.getAttribute('data-editing'), 'false', 'Escape exited inline edit mode');
  assert.equal(await firstDur.inputValue(), origDur, 'Escape restored original duration without mutating');

  // F2 starts edit -> Enter commits with live recalculation & moves down
  const nextDurVal = origDur === '12' ? '14' : '12';
  await page.keyboard.press('F2');
  assert.equal(await firstDur.getAttribute('data-editing'), 'true', 'F2 entered inline edit mode');
  await page.keyboard.type(nextDurVal);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  assert.equal(await firstDur.inputValue(), nextDurVal, 'Enter committed new duration with live recalculation');
  assert.equal(await secondDur.getAttribute('data-active'), 'true', 'Enter commit moved active cell down one row');

  // Direct typing + Enter on Name cell including global shortcut letter "g"
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await firstName.getAttribute('data-active'), 'true');
  await page.keyboard.press('Enter');
  assert.equal(await firstName.getAttribute('data-editing'), 'true');
  const editedName = 'Grading Site Zone G';
  await page.keyboard.type(editedName);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  assert.equal(await firstName.inputValue(), editedName, 'Inline Name edit committed cleanly');
  assert.ok(await page.locator('[data-testid="data-scroll"]').isVisible(), 'Typing g inside editor did not trigger global shortcut');

  // Direct typing on Notes / Code cell enters edit mode immediately and commits on Enter
  const firstNotes = page.locator('input[data-testid^="notes-"]').first();
  await firstNotes.click();
  assert.equal(await firstNotes.getAttribute('data-editing'), 'false');
  await page.keyboard.type('WBS-G1');
  assert.equal(await firstNotes.getAttribute('data-editing'), 'true', 'Direct typing entered inline edit mode');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  assert.equal(await firstNotes.inputValue(), 'WBS-G1', 'Direct-typed Notes/Code committed cleanly');

  // Undo checkpoint reverts the latest inline cell edit cleanly
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
  await page.waitForTimeout(300);
  assert.equal(await firstNotes.inputValue(), '', 'Undo checkpoint reverted latest inline cell edit');

  const dOverflow2 = await checkNoHorizontalOverflow(page, 'DataTab 1440x900');
  console.log(`PASS  DataTab Keyboard Navigation & Inline Editing (dur ${origDur}->${nextDurVal}, name "${origName}"->"${editedName}", width=${dOverflow2.scrollWidth}/${dOverflow2.innerWidth})`);

  // 3) Simple Mode Reports Live Preview
  const simpleBtn = page.locator('[data-testid="simple-switch-simple"]').first();
  if (await simpleBtn.isVisible().catch(() => false)) {
    await simpleBtn.click();
    await page.waitForSelector('[data-testid="smw-tab-reports"]', { timeout: 15000 });
    await page.click('[data-testid="smw-tab-reports"]');
    await page.waitForSelector('[data-testid="smw-live-preview-root"]', { timeout: 15000 });
    const smwCardBox = await page.locator('[data-testid="smw-status-pack"]').boundingBox();
    const smwPrevBox = await page.locator('[data-testid="smw-live-preview-root"]').boundingBox();
    assert.ok(!rectsOverlap(smwCardBox, smwPrevBox), 'SimpleReportsTab status pack and LiveReportPreview must not overlap');
    await page.click('[data-testid="smw-live-preview-paper-A2"]');
    assert.equal(await page.getAttribute('[data-testid="smw-live-preview-root"]', 'data-paper'), 'A2');
    await page.click('[data-testid="smw-rep-la"]');
    await page.waitForTimeout(200);
    const sOverflow = await checkNoHorizontalOverflow(page, 'SimpleReportsTab 1440x900');
    console.log(`PASS  SimpleReportsTab Live A4-A1 Preview (A2 active, width=${sOverflow.scrollWidth}/${sOverflow.innerWidth})`);
  }

  // 4) Mobile 390x844 viewport check (Reports + DataTab, 0 overflow, 0 errors)
  const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mob = await mobCtx.newPage();
  mob.on('pageerror', (err) => pageErrors.push('mobile: ' + err.message));
  mob.on('console', (msg) => {
    if (msg.type() === 'error' && !/favicon|401|404|net::ERR_|Failed to load resource/.test(msg.text())) {
      consoleErrors.push('mobile: ' + msg.text());
    }
  });
  await mob.addInitScript(() => {
    localStorage.setItem(
      'solv.plannerOnboarding.v1',
      JSON.stringify({ welcomeDismissed: true, checklistOpen: false, role: 'p6', steps: {} }),
    );
    localStorage.setItem(
      'schedmate.onboarding.local',
      JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null }),
    );
    localStorage.setItem('solv.uiMode.v1', 'old');
  });

  await mob.goto(`${BASE}/demo#tab=report`, { waitUntil: 'networkidle' });
  await dismissOnboarding(mob);
  await mob.waitForSelector('[data-testid="rpt-live-preview-root"]', { timeout: 15000 });
  await mob.waitForTimeout(300);
  const mOverflow1 = await checkNoHorizontalOverflow(mob, 'Reports 390x844');

  await mob.goto(`${BASE}/demo#tab=data`, { waitUntil: 'networkidle' });
  await dismissOnboarding(mob);
  await mob.waitForSelector('[data-testid="data-scroll"]', { timeout: 15000 });
  await mob.waitForTimeout(300);
  const mOverflow2 = await checkNoHorizontalOverflow(mob, 'DataTab 390x844');
  console.log(`PASS  Mobile 390x844 (Reports ${mOverflow1.scrollWidth}/${mOverflow1.innerWidth}, DataTab ${mOverflow2.scrollWidth}/${mOverflow2.innerWidth})`);

  assert.equal(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join(' | ')}`);
  assert.equal(consoleErrors.length, 0, `Unexpected console errors: ${consoleErrors.join(' | ')}`);
  console.log('ALL OPS PACK 4 UI TESTS PASSED (0 page errors, 0 console errors)');
  await mobCtx.close();
  await ctx.close();
} finally {
  await browser.close();
  if (server) server.proc.kill('SIGTERM');
}
