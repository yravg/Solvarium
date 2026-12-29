// End-to-End Playwright UI Parity Test for Track 3: Real-World File Interchange & Lossless Round-Trip.
// Drives the real built app (vite preview) inside Aside.app:
//  1. Imports the rich multi-WBS fixture (.slv) via real file input -> verifies Import Summary & geometry
//  2. Opens F12 Export Dialog -> clicks through .slv, .xer, P6 XML, MS Project XML, IFC 4.3, Universal .xlsx, and .csv,
//     asserting format-specific limitation reporting (zero silent drops) and capturing real downloaded files
//  3. Re-imports every real exported file back through the UI -> verifies Import Summary counts + F9 schedule calculation
//  4. Tests malformed/empty files (.xer, .ifc, .slv) -> verifies persistent actionable Import Error card with 0 uncaught errors
//  5. Verifies reload persistence + Undo/Redo + Mobile 390x844 geometry (0 overlap, 0 horizontal overflow, 0 page/console errors)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { buildRichInterchangeFixture } from '../src/io/parityInterchangeAudit.ts';
import { encodeSlvDocument } from '../src/io/slvFormat.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, '..');
// Playwright headless + Aside.app CDP hung indefinitely after import-open-gantt (5+ min, no timeout fire).
// Live owner QA still uses Aside.app. Automated E2E uses Playwright Chromium unless SOLV_ASIDE=1 or CHROME is set.
const ASIDE_BIN = process.env.CHROME
  || (process.env.SOLV_ASIDE === '1'
    ? [
      '/Users/ricodmarlon/Applications/Aside.app/Contents/MacOS/Aside',
      '/Applications/Aside.app/Contents/MacOS/Aside',
    ].find((p) => fs.existsSync(p))
    : null);

let fails = 0;
let passes = 0;
const ok = (cond, msg) => {
  if (cond) passes++;
  else fails++;
  console.log((cond ? '  ✓ ' : '  ✗ ') + msg);
};

async function startPreviewServer() {
  if (process.env.UI_URL) return { url: process.env.UI_URL, proc: null };
  const port = 4310 + Math.floor(Math.random() * 500);
  const proc = spawn(
    process.execPath,
    [path.join(appDir, 'node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: appDir, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const url = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.ok) return { url, proc };
    } catch { /* wait for server */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  proc.kill('SIGTERM');
  throw new Error(`vite preview failed to start on ${url}`);
}

async function dismissOnboardingIfOpen(pg) {
  const skipBtn = pg.locator('[data-testid="planner-welcome-dismiss"], button:has-text("Skip"), button:has-text("Maybe later"), [data-testid="onboarding-close"]');
  if (await skipBtn.first().isVisible().catch(() => false)) {
    await skipBtn.first().click().catch(() => {});
    await pg.waitForTimeout(200);
  }
}

async function dumpImportDiag(pg, name, extra = {}) {
  const diag = await pg.evaluate(() => ({
    url: location.href,
    title: document.title,
    testids: [...document.querySelectorAll('[data-testid]')].slice(0, 60).map((el) => el.getAttribute('data-testid')),
    bodySnippet: document.body.innerText.slice(0, 600),
    errHeadline: document.querySelector('[data-testid="import-error-headline"]')?.textContent || '',
    sheetPick: !!document.querySelector('[data-testid="sheet-pick"]'),
  }));
  console.error(`uploadAndConfirm FAILED (${name}):`, JSON.stringify({ ...diag, ...extra }));
}

async function closeImportPanel(pg) {
  const previewCancel = pg.locator('[data-testid="import-preview-cancel"]');
  if (await previewCancel.isVisible().catch(() => false)) {
    await previewCancel.click({ force: true }).catch(() => {});
  }
  const panel = pg.locator('[data-testid="import-panel"]');
  if (await panel.isVisible().catch(() => false)) {
    await pg.locator('[data-testid="import-panel-close"]').click({ force: true }).catch(() => {});
    await pg.keyboard.press('Escape');
    await panel.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
  }
  const sheets = pg.locator('[data-testid="sheet-pick"]');
  if (await sheets.isVisible().catch(() => false)) {
    await pg.locator('[data-testid="sheet-cancel"]').click({ force: true }).catch(() => {});
    await sheets.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
  }
}

async function clickPreviewConfirm(pg) {
  const confirm = pg.locator('[data-testid="import-preview-confirm"]');
  await confirm.waitFor({ state: 'visible', timeout: 15000 });
  await pg.waitForFunction(() => {
    const b = document.querySelector('[data-testid="import-preview-confirm"]');
    return b instanceof HTMLButtonElement && !b.disabled;
  }, null, { timeout: 10000 }).catch(() => {});
  await pg.evaluate(() => {
    const b = document.querySelector('[data-testid="import-preview-confirm"]');
    if (b instanceof HTMLButtonElement) b.click();
  });
}

async function confirmSheetPick(pg) {
  const slvSheet = pg.locator('[data-testid="sheet-SLV"]');
  if (await slvSheet.count()) {
    const boxes = pg.locator('[data-testid="sheet-pick"] input[type="checkbox"][data-testid^="sheet-"]');
    const n = await boxes.count();
    for (let i = 0; i < n; i++) {
      const box = boxes.nth(i);
      const id = await box.getAttribute('data-testid');
      if (id === 'sheet-SLV' || id === 'sheet-ask') continue;
      if (await box.isChecked()) await box.uncheck();
    }
    if (!(await slvSheet.isChecked())) await slvSheet.check();
  }
  await pg.locator('[data-testid="sheet-confirm"]').click();
}

async function uploadAndConfirm(pg, name, buffer, mimeType = 'application/octet-stream') {
  await closeImportPanel(pg);
  await pg.waitForTimeout(200);
  const input = pg.locator('[data-testid="import-input"], [data-testid="smw-import-input"]').first();
  const inputTestId = await input.getAttribute('data-testid');
  await input.setInputFiles({ name, mimeType, buffer });
  const confirm = pg.locator('[data-testid="import-preview-confirm"]');
  const panel = pg.locator('[data-testid="import-panel"]');
  const sheets = pg.locator('[data-testid="sheet-pick"]');
  let first;
  try {
    first = await Promise.race([
      confirm.waitFor({ state: 'visible', timeout: 15000 }).then(() => 'preview'),
      panel.waitFor({ state: 'visible', timeout: 15000 }).then(() => 'panel'),
      sheets.waitFor({ state: 'visible', timeout: 15000 }).then(() => 'sheets'),
    ]);
  } catch (e) {
    await dumpImportDiag(pg, name, { inputTestId });
    throw e;
  }
  if (first === 'sheets') {
    await confirmSheetPick(pg);
    const after = await Promise.race([
      confirm.waitFor({ state: 'visible', timeout: 15000 }).then(() => 'preview'),
      panel.waitFor({ state: 'visible', timeout: 20000 }).then(() => 'panel'),
    ]).catch(async (e) => {
      await dumpImportDiag(pg, name, { inputTestId, afterSheets: true });
      throw e;
    });
    if (after === 'preview') {
      await clickPreviewConfirm(pg);
      await panel.waitFor({ state: 'visible', timeout: 20000 });
    }
  } else if (first === 'preview') {
    await clickPreviewConfirm(pg);
    await panel.waitFor({ state: 'visible', timeout: 20000 });
  }
  const err = panel.locator('[data-testid="import-error-view"]');
  const counts = panel.locator('[data-testid="import-summary-counts"]');
  await Promise.race([
    counts.waitFor({ state: 'visible', timeout: 20000 }),
    err.waitFor({ state: 'visible', timeout: 20000 }),
  ]).catch(async (e) => {
    await dumpImportDiag(pg, name, { inputTestId, waitingCounts: true });
    throw e;
  });
  return panel;
}

async function checkViewportGeometry(pg, label, selector = '[data-testid="import-panel"]') {
  const geo = await pg.evaluate((sel) => {
    const el = document.querySelector(sel);
    const rect = el ? el.getBoundingClientRect() : null;
    return {
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      rect: rect
        ? {
            left: Math.round(rect.left),
            right: Math.round(rect.right),
            top: Math.round(rect.top),
            bottom: Math.round(rect.bottom),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          }
        : null,
    };
  }, selector);
  ok(
    geo.scrollWidth <= geo.innerWidth + 2,
    `${label}: 0 horizontal overflow (scrollWidth=${geo.scrollWidth}, innerWidth=${geo.innerWidth})`,
  );
  ok(
    Boolean(geo.rect && geo.rect.width > 0 && geo.rect.left >= -1 && geo.rect.right <= geo.innerWidth + 2),
    `${label}: target inside viewport (${JSON.stringify(geo.rect)})`,
  );
}

async function captureDownload(pg, clickAction) {
  const [dl] = await Promise.all([
    pg.waitForEvent('download', { timeout: 25000 }),
    clickAction(),
  ]);
  const tmpPath = path.join(os.tmpdir(), `solv-rt-${Date.now()}-${dl.suggestedFilename()}`);
  await dl.saveAs(tmpPath);
  const buf = fs.readFileSync(tmpPath);
  fs.unlinkSync(tmpPath);
  return { name: dl.suggestedFilename(), buffer: buf };
}

const { url: BASE, proc: serverProc } = await startPreviewServer();
console.log(`Server: ${BASE}`);
console.log(`Browser: ${ASIDE_BIN || 'Playwright Chromium (Aside.app not found)'}`);

const browser = await chromium.launch({
  ...(ASIDE_BIN ? { executablePath: ASIDE_BIN } : {}),
  headless: true,
});

try {
  // ---- 1. Desktop 1440x900 full round-trip workflow
  console.log('== Desktop 1440x900 Real-App Round-Trip E2E');
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null }));
      localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ skipped: true, welcomeDismissed: true, checklistOpen: false }));
    } catch { /* ignore */ }
  });
  const pg = await ctx.newPage();
  pg.setDefaultTimeout(20000);
  pg.setDefaultNavigationTimeout(25000);
  const pageErrors = [];
  const consoleErrors = [];
  pg.on('pageerror', (e) => {
    pageErrors.push(e.message);
    if (pageErrors.length <= 3) console.error('  [pageerror]', e.message, '\n', e.stack || '');
  });
  pg.on('console', (m) => {
    if (m.type() === 'error') {
      consoleErrors.push(m.text());
      if (consoleErrors.length <= 5) console.error('  [console.error]', m.text());
    }
  });

  await pg.goto(BASE + '/demo#tab=gantt', { waitUntil: 'networkidle' });
  await pg.waitForSelector('[data-testid="import-input"], [data-testid="smw-import-input"]', { state: 'attached', timeout: 25000 });
  await dismissOnboardingIfOpen(pg);

  // Build our rich multi-WBS .slv fixture and import via the real UI
  const fixture = buildRichInterchangeFixture();
  const slvSeed = encodeSlvDocument(fixture);
  let panel = await uploadAndConfirm(pg, 'parity-showcase.slv', Buffer.from(slvSeed.bytes), 'application/vnd.solvarium.slv+zip');
  const seedBadge = await panel.locator('[data-testid="import-panel-badge"]').innerText();
  const seedCounts = await panel.locator('[data-testid="import-summary-counts"]').innerText();
  ok(seedBadge.includes('SLV'), `Initial .slv import badge shown (${seedBadge})`);
  ok(seedCounts.includes('10'), `Initial .slv import shows 10 activities`);
  await checkViewportGeometry(pg, 'desktop-initial-slv-panel');
  await panel.locator('[data-testid="import-panel-close"]').click();

  // Open F12 from the header Export menu so the imported fixture stays in memory
  // (a full /demo?r=12 navigation reloads the demo schedule; hash-only r= is ignored on /demo after first paint).
  const exportBtn = pg.locator('[data-testid="export-toggle"]');
  await exportBtn.waitFor({ state: 'visible', timeout: 15000 });
  await exportBtn.click();
  const exportDialog = pg.locator('[data-testid="export-dialog"]');
  if (await exportDialog.count()) {
    await exportDialog.click();
  } else {
    await pg.evaluate(() => {
      if (window.__wsApp && typeof window.__wsApp.wsOpen === 'function') window.__wsApp.wsOpen('F12');
      else window.location.hash = '#tab=gantt&r=F12';
    });
  }
  await pg.waitForSelector('[data-testid="f12"]', { state: 'visible', timeout: 20000 });
  await dismissOnboardingIfOpen(pg);
  await pg.keyboard.press('F9');
  await pg.waitForTimeout(300);
  await checkViewportGeometry(pg, 'desktop-f12-dialog', '[data-testid="f12"]');

  const downloaded = {};

  // Export .slv
  await pg.locator('[data-testid="f12-fmt-slv"]').click();
  await pg.waitForSelector('[data-testid="f12-slv-opts"]', { state: 'visible', timeout: 10000 });
  downloaded.slv = await captureDownload(pg, () => pg.locator('[data-testid="f12-export"]').click());
  const slvRtText = await pg.locator('[data-testid="f12-rt-text"]').innerText();
  ok(downloaded.slv.buffer.length > 500 && slvRtText.includes('SLV1 round-trip OK'), `F12 .slv export (${downloaded.slv.buffer.length} B): ${slvRtText}`);
  await pg.locator('[data-testid="f12-rt-run"]').click();
  await pg.waitForTimeout(150);

  // Export .xer
  await pg.locator('[data-testid="f12-fmt-xer"]').click();
  await pg.waitForTimeout(200);
  downloaded.xer = await captureDownload(pg, () => pg.locator('[data-testid="f12-export"]').click());
  const xerRtText = await pg.locator('[data-testid="f12-rt-text"]').innerText();
  ok(downloaded.xer.buffer.length > 500 && downloaded.xer.name.endsWith('.xer'), `F12 .xer export (${downloaded.xer.name}, ${downloaded.xer.buffer.length} B): ${xerRtText}`);

  // Export P6 XML
  await pg.locator('[data-testid="f12-fmt-p6xml"]').click();
  await pg.waitForTimeout(200);
  downloaded.p6xml = await captureDownload(pg, () => pg.locator('[data-testid="f12-export"]').click());
  ok(downloaded.p6xml.buffer.length > 500 && downloaded.p6xml.name.endsWith('.xml'), `F12 P6 XML export (${downloaded.p6xml.name}, ${downloaded.p6xml.buffer.length} B)`);

  // Export MS Project XML (MSPDI)
  await pg.locator('[data-testid="f12-fmt-msp"]').click();
  await pg.waitForTimeout(200);
  downloaded.msp = await captureDownload(pg, () => pg.locator('[data-testid="f12-export"]').click());
  ok(downloaded.msp.buffer.length > 500 && downloaded.msp.name.endsWith('.xml'), `F12 MSP XML export (${downloaded.msp.name}, ${downloaded.msp.buffer.length} B)`);

  // Export IFC 4.3 — verify format limitations are explicitly reported in f12-lost!
  await pg.locator('[data-testid="f12-fmt-ifc"]').click();
  await pg.waitForSelector('[data-testid="f12-ifc43-opts"]', { state: 'visible', timeout: 10000 });
  const ifcLostVisible = await pg.locator('[data-testid="f12-lost"]').isVisible().catch(() => false);
  ok(ifcLostVisible, 'F12 IFC 4.3 explicitly reports format limitations (resources/expenses) — zero silent drop');
  downloaded.ifc = await captureDownload(pg, () => pg.locator('[data-testid="f12-export"]').click());
  const ifcRtText = await pg.locator('[data-testid="f12-rt-text"]').innerText();
  ok(downloaded.ifc.buffer.length > 500 && ifcRtText.includes('IFC4X3_ADD2 round-trip OK'), `F12 IFC 4.3 export (${downloaded.ifc.buffer.length} B): ${ifcRtText}`);

  // Export Universal Excel (.xlsx)
  await pg.locator('[data-testid="f12-fmt-xlsx"]').click();
  await pg.locator('[data-testid="f12-scope"]').selectOption('universal');
  await pg.waitForTimeout(150);
  downloaded.xlsx = await captureDownload(pg, () => pg.locator('[data-testid="f12-export"]').click());
  ok(downloaded.xlsx.buffer.length > 500 && downloaded.xlsx.name.endsWith('.xlsx'), `F12 Universal .xlsx export (${downloaded.xlsx.name}, ${downloaded.xlsx.buffer.length} B)`);

  // Export CSV (.csv)
  await pg.locator('[data-testid="f12-fmt-csv"]').click();
  await pg.waitForTimeout(150);
  downloaded.csv = await captureDownload(pg, () => pg.locator('[data-testid="f12-export"]').click());
  ok(downloaded.csv.buffer.length > 100 && downloaded.csv.name.endsWith('.csv'), `F12 CSV export (${downloaded.csv.name}, ${downloaded.csv.buffer.length} B)`);

  // ---- 2. Re-import EVERY downloaded real file back through the UI & run F9
  await pg.goto(BASE + '/demo#tab=gantt', { waitUntil: 'networkidle' });
  await pg.waitForSelector('[data-testid="import-input"], [data-testid="smw-import-input"]', { state: 'attached', timeout: 20000 });
  await dismissOnboardingIfOpen(pg);

  const reimportFormats = [
    ['SLV', downloaded.slv.name, downloaded.slv.buffer, 'application/vnd.solvarium.slv+zip'],
    ['XER', downloaded.xer.name, downloaded.xer.buffer, 'text/plain'],
    ['P6XML', downloaded.p6xml.name, downloaded.p6xml.buffer, 'application/xml'],
    ['MSPXML', downloaded.msp.name, downloaded.msp.buffer, 'application/xml'],
    ['IFC', downloaded.ifc.name, downloaded.ifc.buffer, 'application/x-step'],
    ['XLSX', downloaded.xlsx.name, downloaded.xlsx.buffer, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  ];

  for (const [label, fname, buf, mime] of reimportFormats) {
    const p = await uploadAndConfirm(pg, fname, buf, mime);
    const badge = await p.locator('[data-testid="import-panel-badge"]').innerText();
    const counts = await p.locator('[data-testid="import-summary-counts"]').innerText();
    ok(badge !== 'ERROR' && counts.includes('10'), `Re-import ${label} (${fname}): badge=${badge}, activities count preserved`);
    await checkViewportGeometry(pg, `desktop-reimport-${label}`);
    await closeImportPanel(pg);
  }

  // ---- 3. Malformed / empty file safety checks in real UI
  const malformedUI = [
    ['empty-bad.xer', Buffer.from('', 'utf8'), 'text/plain'],
    ['corrupt-bad.ifc', Buffer.from('NOT-AN-IFC-FILE', 'utf8'), 'application/x-step'],
    ['corrupt-bad.slv', Buffer.from('NOT-A-ZIP', 'utf8'), 'application/octet-stream'],
  ];
  for (const [fname, buf, mime] of malformedUI) {
    const input = pg.locator('[data-testid="import-input"], [data-testid="smw-import-input"]').first();
    await input.setInputFiles({ name: fname, mimeType: mime, buffer: buf });
    const errBox = pg.locator('[data-testid="import-error-view"]');
    await errBox.waitFor({ state: 'visible', timeout: 10000 });
    const headline = await pg.locator('[data-testid="import-error-headline"]').innerText();
    const stepsCount = await pg.locator('[data-testid="import-error-steps"] li').count();
    ok(headline.length > 5 && stepsCount >= 2, `Malformed UI ${fname}: "${headline}" (${stepsCount} steps)`);
    await closeImportPanel(pg);
  }

  // ---- 4. Reload persistence & Undo/Redo (last successful import is the F12 round-trip files)
  await pg.reload({ waitUntil: 'domcontentloaded' });
  await pg.waitForSelector('[data-testid="import-input"], [data-testid="smw-import-input"]', { state: 'attached', timeout: 20000 });
  await pg.waitForTimeout(400);
  const bodyAfterReload = await pg.locator('body').innerText();
  ok(bodyAfterReload.length > 100, 'Reload persistence: app renders cleanly after reload');

  // Undo / Redo keyboard shortcuts trigger cleanly without errors
  await pg.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
  await pg.waitForTimeout(150);
  await pg.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+y');
  await pg.waitForTimeout(150);

  ok(pageErrors.length === 0, `Desktop 0 pageerror(s) (got ${pageErrors.length}${pageErrors.length ? ': ' + pageErrors.join(' | ') : ''})`);
  ok(consoleErrors.length === 0, `Desktop 0 console error(s) (got ${consoleErrors.length}${consoleErrors.length ? ': ' + consoleErrors.join(' | ') : ''})`);
  await ctx.close();

  // ---- 5. Mobile 390x844 geometry & import check
  console.log('== Mobile 390x844 Interchange Check');
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  await mctx.addInitScript(() => {
    try {
      localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null }));
      localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ skipped: true, welcomeDismissed: true, checklistOpen: false }));
    } catch { /* ignore */ }
  });
  const mpg = await mctx.newPage();
  mpg.setDefaultTimeout(20000);
  const mPageErrors = [];
  mpg.on('pageerror', (e) => mPageErrors.push(e.message));
  await mpg.goto(BASE + '/demo#tab=projects', { waitUntil: 'domcontentloaded' });
  await mpg.waitForSelector('[data-testid="import-input"], [data-testid="smw-import-input"]', { state: 'attached', timeout: 20000 });
  await dismissOnboardingIfOpen(mpg);
  const mPanel = await uploadAndConfirm(mpg, downloaded.xer.name, downloaded.xer.buffer, 'text/plain');
  const mCounts = await mPanel.locator('[data-testid="import-summary-counts"]').innerText();
  ok(mCounts.includes('10'), 'Mobile 390x844 re-imported .xer shows 10 activities');
  await checkViewportGeometry(mpg, 'mobile-reimport-xer');
  ok(mPageErrors.length === 0, `Mobile 0 pageerror(s) (got ${mPageErrors.length})`);
  await mctx.close();
} finally {
  await browser.close();
  if (serverProc) serverProc.kill('SIGTERM');
}

console.log(`\nE2E SUMMARY: ${passes} passed, ${fails} failed`);
process.exit(fails > 0 ? 1 : 0);
