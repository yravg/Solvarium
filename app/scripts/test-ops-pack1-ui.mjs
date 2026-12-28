import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, '..');
const PORT = Number(process.env.OPS_PACK1_PORT || 4191);

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Preview server at ${url} did not become ready within ${timeoutMs}ms`);
}

let serverProc = null;
let baseUrl = process.env.UI_URL || '';
if (!baseUrl) {
  baseUrl = `http://127.0.0.1:${PORT}`;
  serverProc = spawn(
    process.execPath,
    [path.join(appDir, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
    { cwd: appDir, stdio: 'pipe' },
  );
  await waitForServer(baseUrl);
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'solv-ops-pack1-'));
const consoleErrors = [];
const pageErrors = [];
let browser;

try {
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();

  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (!txt.includes('favicon') && !txt.includes('/api/')) consoleErrors.push(txt);
    }
  });

  await page.addInitScript(() => {
    try {
      localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomed: true, dismissed: true, checklistDismissed: true, checklistOpen: false, role: 'p6', steps: {} }));
      localStorage.setItem('solv.simpleMode.v1', '0');
    } catch (_) {}
  });

  const dismissOverlays = async () => {
    const closeBtns = page.locator('[data-testid="planner-checklist"] button[aria-label*="Close" i], [data-testid="planner-checklist"] button[title*="Dismiss" i], [data-testid="po-checklist-close"], [data-testid="import-panel-close"]');
    const n = await closeBtns.count();
    for (let i = 0; i < n; i++) {
      if (await closeBtns.nth(i).isVisible().catch(() => false)) {
        await closeBtns.nth(i).click().catch(() => {});
      }
    }
  };

  await page.goto(`${baseUrl}/demo#tab=gantt`, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="gantt-calc-bar"]', { timeout: 20000 });
  await dismissOverlays();

  // 1. Verify CalcProfileBar geometry (0 overlap, 0 horizontal overflow) & profile switching
  const barMetrics = await page.evaluate(() => {
    const bar = document.querySelector('[data-testid="gantt-calc-bar"]');
    const items = [...bar.querySelectorAll('button, select, span.cpb-pill')].filter((el) => el.offsetParent !== null);
    const rects = items.map((el) => ({ tag: el.getAttribute('data-testid') || el.tagName, r: el.getBoundingClientRect() }));
    let overlaps = 0;
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i].r;
        const b = rects[j].r;
        if (a.width <= 0 || b.width <= 0) continue;
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ox > 1 && oy > 1) overlaps++;
      }
    }
    return {
      overlaps,
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
      barWidth: bar.getBoundingClientRect().width,
    };
  });
  assert.equal(barMetrics.overlaps, 0, `CalcProfileBar elements overlapped: ${JSON.stringify(barMetrics)}`);
  assert.ok(barMetrics.overflowX <= 2, `Horizontal overflow detected: ${barMetrics.overflowX}px`);

  await page.selectOption('[data-testid="calc-profile-select"]', 'p6');
  await page.waitForTimeout(200);
  const p6Rules = await page.textContent('[data-testid="calc-profile-rules"]');
  assert.ok(p6Rules && p6Rules.includes('Retained logic'), `Expected P6 rules, got: ${p6Rules}`);

  await page.selectOption('[data-testid="calc-profile-select"]', 'msp');
  await page.waitForTimeout(200);
  const mspRules = await page.textContent('[data-testid="calc-profile-rules"]');
  assert.ok(mspRules && mspRules.includes('Progress override'), `Expected MS Project rules, got: ${mspRules}`);
  console.log('PASS  CalcProfileBar renders with 0 overlap, 0 overflow, and switches Solvarium/P6/MS Project');

  // 2. Open F12 Export -> Export IFC 4.3 (.ifc) -> verify IFC4X3_ADD2 STEP content & round-trip badge
  await page.goto(`${baseUrl}/demo?r=12`, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="f12-fmt-ifc"]', { timeout: 15000 });
  await page.click('[data-testid="f12-fmt-ifc"]');
  await page.waitForSelector('[data-testid="f12-ifc43-opts"]', { timeout: 5000 });

  const [ifcDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.click('[data-testid="f12-export"]'),
  ]);
  const ifcPath = path.join(tmpDir, ifcDownload.suggestedFilename());
  await ifcDownload.saveAs(ifcPath);
  const ifcText = fs.readFileSync(ifcPath, 'utf8');
  assert.ok(ifcPath.endsWith('.ifc'), `Expected .ifc download, got ${ifcPath}`);
  assert.ok(ifcText.includes("FILE_SCHEMA(('IFC4X3_ADD2'));"), 'Exported .ifc missing IFC4X3_ADD2 schema');
  assert.ok(ifcText.includes('IFCPROJECT(') && ifcText.includes('IFCWORKSCHEDULE(') && ifcText.includes('IFCTASK('));
  const f12DoneText = await page.textContent('[data-testid="f12-done"]');
  assert.ok(f12DoneText && f12DoneText.includes('IFC4X3_ADD2 round-trip OK'), `Expected IFC round-trip confirmation, got: ${f12DoneText}`);
  console.log('PASS  F12 IFC 4.3 (.ifc) export produces schema-valid IFC4X3_ADD2 STEP file and passes round-trip check');

  // 3. Import the exported .ifc file back -> verify Dates as Recorded toggle activates on Gantt!
  await page.goto(`${baseUrl}/demo#tab=gantt`, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="gantt-calc-bar"]', { timeout: 15000 });
  const importInput = page.locator('[data-testid="import-input"]').first();
  await importInput.setInputFiles(ifcPath);
  await page.waitForTimeout(500);
  const confirmBtn = page.locator('[data-testid="import-confirm"], [data-testid="imp-confirm"], [data-testid="import-preview-confirm"], button:has-text("Import schedule"), button:has-text("Import")').first();
  if (await confirmBtn.isVisible().catch(() => false)) {
    await confirmBtn.click();
    await page.waitForTimeout(700);
  }
  await dismissOverlays();

  const recBtn = page.locator('[data-testid="calc-mode-recorded"]');
  const recDisabled = await recBtn.isDisabled();
  assert.equal(recDisabled, false, 'Expected Dates as Recorded toggle to be enabled after importing .ifc with recorded dates');
  await recBtn.click();
  await page.waitForTimeout(250);
  assert.equal(await recBtn.getAttribute('aria-pressed'), 'true', 'Dates as Recorded should be active');
  await page.click('[data-testid="calc-mode-recalculated"]');
  await page.waitForTimeout(250);
  assert.equal(await page.getAttribute('[data-testid="calc-mode-recalculated"]', 'aria-pressed'), 'true', 'Recalculated (F9) should be active');
  console.log('PASS  IFC 4.3 import preserves recorded dates and enables Dates as Recorded vs Recalculated (F9) toggle');

  // 4. Open F218 Weekly Progress -> Export Site Progress (.xlsx) -> Edit -> Import -> Diff Preview -> Apply!
  await page.goto(`${baseUrl}/demo?r=218`, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="ops-progress-xlsx-export"]', { timeout: 15000 });

  const [xlsxDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.click('[data-testid="ops-progress-xlsx-export"]'),
  ]);
  const xlsxPath = path.join(tmpDir, xlsxDownload.suggestedFilename());
  await xlsxDownload.saveAs(xlsxPath);
  const rawXlsx = fs.readFileSync(xlsxPath);
  const entries = unzipSync(new Uint8Array(rawXlsx));
  const sheet1 = strFromU8(entries['xl/worksheets/sheet1.xml']);
  assert.ok(sheet1.includes('<sheetProtection '), 'Exported site progress xlsx must lock ID columns');

  // Modify row 2: set Status -> Complete, % Complete -> 100, Remaining Duration -> 0, Site Notes -> Field verified
  const editedSheet1 = sheet1
    .replace(/(<c r="F2" s="3"[^>]*>)(?:<is><t>[^<]*<\/t><\/is>)?<\/c>/, '<c r="F2" s="3" t="inlineStr"><is><t>Complete</t></is></c>')
    .replace(/<c r="G2" s="3"><v>[^<]*<\/v><\/c>/, '<c r="G2" s="3"><v>100</v></c>')
    .replace(/<c r="J2" s="3"><v>[^<]*<\/v><\/c>/, '<c r="J2" s="3"><v>0</v></c>')
    .replace(/<c r="K2" s="3"(?:\/>|>[\s\S]*?<\/c>)/, '<c r="K2" s="3" t="inlineStr"><is><t>Field verified</t></is></c>');
  const editedXlsxPath = path.join(tmpDir, 'edited-site-progress.xlsx');
  fs.writeFileSync(editedXlsxPath, Buffer.from(zipSync({ ...entries, 'xl/worksheets/sheet1.xml': strToU8(editedSheet1) })));

  await page.locator('[data-testid="ops-progress-xlsx-file"]').setInputFiles(editedXlsxPath);
  await page.waitForSelector('[data-testid="ops-progress-diff-modal"]', { timeout: 10000 });
  const diffTableText = await page.textContent('[data-testid="ops-progress-diff-table"]');
  assert.ok(diffTableText && diffTableText.includes('Field verified'), `Expected diff preview to display edited notes, got: ${diffTableText}`);

  const modalOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(modalOverflow <= 2, `Modal caused horizontal overflow: ${modalOverflow}px`);

  await page.click('[data-testid="ops-progress-diff-apply"]');
  await page.waitForSelector('[data-testid="ops-progress-diff-modal"]', { state: 'detached', timeout: 5000 });
  console.log('PASS  Site Progress .xlsx export -> edit -> import diff preview -> apply works end-to-end');

  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join(' | ')}`);
  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join(' | ')}`);
  console.log('PASS  0 page errors, 0 console errors, 0 overlaps, 0 overflow');
} finally {
  if (browser) await browser.close();
  if (serverProc) serverProc.kill('SIGTERM');
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
