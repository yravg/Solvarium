// UI verification for universal import / export menu / parity card.
// Usage: node scripts/test-io-ui.mjs   (dev server must be running on :33033)
// Client files are referenced by absolute path and never copied; only counts are printed.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { P6_DIR as P6, clientFixture } from './fixtures.mjs';
import { runAnalysisChecks } from './test-analysis-ui.mjs';
import { seedReturningPlanner } from './lib/returning-planner.ts';

import { openTab, activeTab } from './nav-lib.mjs';
const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOT = process.env.SHOT_DIR || path.join(process.env.LOCALAPPDATA || '.', 'hermes/profiles/plan-schedule-bot/cache/scratch');
const FILES = [
  ['xer-1km', P6 + 'SP Demo/1km_road_1.xer'],
  ['spj-1km', P6 + 'SP Demo/1km_road_1.json'],
  ['xlsm-client-a', clientFixture('xlsx-client-a-rev08b')],
  ['xer-client-a', clientFixture('xer-client-a')],
];
const EXPORTS = ['csv', 'xer', 'spj', 'spt', 'xlsx', 'sm'];

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
// Tabs: Simulate / How it works / Drag Lab / Validation live in the Lab ▾ menu.
const LAB = ['Simulate', 'How it works', 'Drag Lab', 'Validation'];
const tab = async (pg, name) => {
  if (LAB.includes(name)) await openTab(pg, name);
  else await openTab(pg, '' + name + '');
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
// known pre-existing warning from timelineLayout.js (parallel SS+FF links share a key) — not an IO/UI regression
page.on('console', m => { if (m.type() === 'error' && !/Encountered two children with the same key/.test(m.text())) errors.push('console: ' + m.text()); });
await page.addInitScript(() => { try { localStorage.setItem('airl.import.prefs.v1', JSON.stringify({ askSheet: false })); } catch { /* private mode */ } }); // multi-sheet workbooks import their best sheet without the picker
await seedReturningPlanner(page);
await page.goto(BASE + '#tab=projects'); // the import preview flow; Home has its own import check (test-home-tab-ui)
await page.waitForSelector('.gtop');
await page.waitForTimeout(800);

for (const [tag, file] of FILES) {
  console.log('\n== ' + tag);
  if (!fs.existsSync(file)) { console.log('  SKIP (file missing)'); continue; }
  errors.length = 0;
  const t0 = Date.now();
  await page.setInputFiles('[data-testid="import-input"]', file);
  await page.click('[data-testid="import-preview-confirm"]');
  await page.waitForSelector('[data-testid="import-panel"]', { timeout: 60000 });
  const tPanel = Date.now() - t0;
  // measure main-thread responsiveness right after import: a trivial evaluate should return quickly
  const tr0 = Date.now(); await page.evaluate(() => 1); const tResp = Date.now() - tr0;
  const panelText = await page.locator('[data-testid="import-panel"]').innerText();
  const acts = (panelText.match(/ACTIVITIES\s+(\d+)/i) || [])[1];
  ok(acts && +acts > 0, `import panel shows ${acts} activities (panel after ${tPanel} ms, main thread responsive in ${tResp} ms)`);
  const chip = await page.getByTestId('switcher-name').innerText();
  const format = (await page.getByTestId('import-panel-badge').innerText()).trim();
  const expected = tag.startsWith('xlsm') ? 'XLSX' : tag.split('-')[0].toUpperCase();
  ok(chip.trim().length > 0 && format === expected, 'the project switcher has a project name and the import panel identifies ' + expected);
  const kpi = await page.locator('[data-testid="kpi-chips"]').innerText(); // the chips read DUR and FINISH
  ok(/dur/i.test(kpi) && /finish/i.test(kpi), 'KPI strip present (Duration + Finish date)');
  const startDate = await page.locator('input[type=date]').first().inputValue({ timeout: 2000 }).catch(() => '(no date picker)');
  console.log('  start date picker = ' + startDate);
  await page.screenshot({ path: path.join(SHOT, `io-ui-${tag}-import.png`) });
  await page.locator('[data-testid="import-panel"] button[title="Close"]').click();
  // E-05: a Spider project whose organisation lists users asks who you are once it opens; the first user without a passphrase signs in
  if (await page.locator('[data-testid="login-gate"]').count()) { console.log('  login gate (E-05): signing in'); await page.click('[data-testid="login-submit"]'); }

  // Gantt activities + timeline
  const tg0 = Date.now();
  await tab(page, 'Gantt');
  await page.waitForTimeout(300);
  const tGantt = Date.now() - tg0;
  const rowsN = await page.evaluate(() => document.querySelectorAll('[data-gt-row], .gt-row').length);
  const bodyLen = (await page.locator('body').innerText()).length;
  ok(bodyLen > 500, `Gantt rendered in ~${tGantt} ms (rows found by selector: ${rowsN})`);
  await page.screenshot({ path: path.join(SHOT, `io-ui-${tag}-gantt.png`) });
  const tl = page.locator('button', { hasText: /Timeline/i }).first();
  if (await tl.count()) {
    const tt0 = Date.now(); await tl.click(); await page.waitForTimeout(300);
    ok(true, `Timeline view toggled in ~${Date.now() - tt0} ms`);
    await page.screenshot({ path: path.join(SHOT, `io-ui-${tag}-timeline.png`) });
    const back = page.locator('button', { hasText: /Activities/i }).first(); if (await back.count()) await back.click();
  }

  // Validation parity card
  await tab(page, 'Validation');
  await page.waitForSelector('[data-testid="parity-card"]', { timeout: 15000 });
  const parity = await page.locator('[data-testid="parity-card"]').innerText();
  const m1 = parity.match(/ES within ±1 d\s+([\d.]+)%/), m3 = parity.match(/ES within ±3 d\s+([\d.]+)%/);
  const mkS = parity.match(/Makespan source\s+(\d+) d/), mkO = parity.match(/Makespan ours\s+(\d+) d/);
  const nCmp = parity.match(/(\d+) activities compared/);
  ok(m1 && m3 && mkS && mkO, `parity: source ${mkS && mkS[1]} d · ours ${mkO && mkO[1]} d · ±1d ${m1 && m1[1]}% · ±3d ${m3 && m3[1]}% · n=${nCmp && nCmp[1]}`);
  await page.locator('[data-testid="parity-card"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOT, `io-ui-${tag}-parity.png`) });

  // Exports
  for (const k of EXPORTS) {
    await page.click('[data-testid="export-toggle"]');
    await page.waitForSelector('[data-testid="export-menu"]');
    const files = [];
    const count = k === 'spt' ? 2 : 1;
    let complete;
    const received = new Promise(resolve => { complete = resolve; });
    const onDownload = download => {
      files.push(download);
      if (files.length === count) complete(true);
    };
    const timer = setTimeout(() => complete(false), 60000);
    page.on('download', onDownload);
    let size = 0;
    const names = [];
    try {
      await page.click(`[data-testid="export-${k}"]`);
      if (k === 'xer') {
        const dialog = page.getByTestId('xer-export-dialog');
        const isDialog = await Promise.race([
          received.then(() => false),
          dialog.waitFor({ state: 'visible', timeout: 60000 }).then(() => true, () => false),
        ]);
        if (isDialog) await dialog.getByTestId('xer-export-go').click();
      }
      if (!(await received)) throw new Error(`expected ${count} native downloads, received ${files.length}`);
      for (const file of files) {
        size += fs.statSync(await file.path()).size;
        names.push(file.suggestedFilename());
      }
    } catch (error) {
      console.log('  download error ' + k + ': ' + error.message);
      const cancel = page.getByTestId('xer-export-cancel');
      if (await cancel.isVisible()) await cancel.click();
    } finally {
      clearTimeout(timer);
      page.off('download', onDownload);
    }
    ok(names.length === count && size > 0, `export ${k} → ${names.join(' + ') || '?'} (${size} bytes)`);
  }
  await tab(page, 'Simulate');
  ok(errors.length === 0, errors.length ? 'console/page errors: ' + errors.slice(0, 3).join(' | ') : 'no console errors');
}

// drag-and-drop overlay smoke: synthesize a dragover with Files
await page.evaluate(() => {
  const dt = new DataTransfer();
  const ev = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt });
  Object.defineProperty(ev.dataTransfer, 'types', { value: ['Files'] });
  document.querySelector('#root > div').dispatchEvent(ev);
});
await page.waitForTimeout(200);
ok(await page.locator('.drop-overlay').count() === 1, 'drop overlay appears on dragover');
await page.screenshot({ path: path.join(SHOT, 'io-ui-drop-overlay.png') });

// export a saved version to .xer → round-trip check → re-import: zero differences
await runAnalysisChecks(browser, ok, errors, ['roundtrip']);

await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL OK');
process.exit(fails ? 1 : 0);
