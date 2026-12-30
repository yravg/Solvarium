// XLG-1..4 UI: the F114 Excel sync window on the synthetic vessel workbook (scripts/xlg-synth.mjs). Import the book, open Excel sync from the palette,
// push the jacket +5 (the HLV row turns orange, the hookup-before-paint note shows), Save workbook (the write-back report: 2 names followed, NTP
// computed), Link after clears the note, Undo brings it back. Usage: node scripts/test-xlg-ui.mjs (dev server; UI_URL, default :33033).
import { chromium } from 'playwright';
import { seedReturningPlanner } from './lib/returning-planner.ts';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { synthBook } from './xlg-synth.mjs';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fails++; };
const tid = (s) => `[data-testid="${s}"]`;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xlg-ui-')), file = path.join(dir, 'synthetic-vessels.xlsm');
fs.writeFileSync(file, new Uint8Array(synthBook().book));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, acceptDownloads: true });
const pg = await ctx.newPage();
await seedReturningPlanner(pg);
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
await pg.addInitScript(() => { try { localStorage.setItem('airl.import.prefs.v1', JSON.stringify({ askSheet: false })); } catch { /* private mode */ } });
try {
  await pg.goto(BASE);
  await pg.waitForSelector('.gtop');
  await pg.setInputFiles(tid('import-input'), file);
  await pg.getByTestId('home-imp-confirm').click();
  await pg.waitForFunction(name => window.__wsApp?.state.importSummary?.name === name && window.__wsApp.state.importSummary.status === 'ok', path.basename(file));
  await pg.keyboard.press('Control+k');
  await pg.fill(tid('wq-palette-input'), 'Excel sync');
  await pg.click(tid('wq-pal-row-open:F114'));
  await pg.waitForSelector(tid('f114-seq'), { timeout: 20000 });
  ok(/No platform breaks/.test(await pg.innerText(tid('f114-seq'))), 'after the import: no sequence note');
  const jkt = pg.locator('[data-testid^="f114-bar-"]', { hasText: 'PFAA JKT' });
  await jkt.click();
  ok(/PFAA JKT/.test(await pg.innerText(tid('f114-picked'))), 'the picked bar is named with its dates');
  await pg.fill(tid('f114-days'), '5');
  await pg.click(tid('f114-push'));
  await pg.waitForSelector(tid('f114-note'), { timeout: 10000 });
  const moved = await pg.locator('[data-testid^="f114-bar-"][data-moved="1"]').allInnerTexts();
  ok(moved.sort().join('|') === 'PFAA Hook Up|PFAA JKT|PFAA TS', 'push +5: the three HLV bars moved (orange), the CSV bar did not: ' + moved.join(', '));
  if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT });
  ok(/PFAA: Touch Up Paint PFAA starts 4 d before PFAA Hook Up ends/.test(await pg.innerText(tid('f114-note'))), 'the hookup-before-paint note with 4 d overlap');
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click(tid('f114-save'))]);
  ok(/-solvarium\.xlsm$/.test(dl.suggestedFilename()), 'Save workbook downloads ' + dl.suggestedFilename());
  const rep = await pg.innerText(tid('f114-report'));
  ok(/Names: 2 followed their bars, 2 kept/.test(rep) && /NTP: 6 formulas computed by Solvarium, 5 changed, 0 kept as cached/.test(rep), 'write-back report: names followed and NTP computed');
  await pg.click(tid('f114-link'));
  await pg.waitForFunction(() => /No platform breaks/.test(document.querySelector('[data-testid="f114-seq"]').innerText), null, { timeout: 10000 });
  ok(true, 'Link after: the paint follows the hookup, the note is gone');
  await pg.click(tid('f114-undo'));
  await pg.waitForSelector(tid('f114-note'), { timeout: 10000 });
  ok(true, 'Undo: the link is undone, the note is back');
  await pg.click(tid('f114-keep'));
  await pg.waitForFunction(() => /1 kept with a note/.test(document.querySelector('[data-testid="f114-seq"]').innerText), null, { timeout: 10000 });
  ok(!(await pg.locator(tid('f114-note')).count()), 'Keep with note: the note is hidden and counted');
  await pg.click(tid('f114-view'));
  await pg.waitForSelector(tid('f115-grid'), { timeout: 20000 });
  const tabs = await pg.locator('[data-testid^="f115-tab-"]').allInnerTexts();
  ok(tabs.length === 2 && tabs.every(s => s.endsWith(" *")), 'viewer: every sheet as a tab, the Gantt and NTP sheets marked changed: ' + tabs.join(', '));
  await pg.locator('[data-testid^="f115-tab-"]', { hasText: 'NTP' }).click();
  await pg.click('[data-testid="f115-grid"] td[data-ref="B2"]');
  const bar = await pg.innerText(tid('f115-formula'));
  ok(/^=/.test(bar) && /computed by Solvarium/.test(bar) && (await pg.getAttribute('[data-testid="f115-grid"] td[data-ref="B2"]', 'data-changed')) === '1', 'viewer: NTP B2 shows its formula, computed by Solvarium, shaded as changed');
  // XLG-7: scenarios from chat, then the viewer's Scenario book: each scenario a Gantt sheet with its own milestone sheet
  await openTab(pg, 'Agent');
  const box = pg.locator('[data-testid="agent-composer"] [contenteditable="true"]').first();
  await box.waitFor({ timeout: 15000 });
  await box.fill('Compare: gandakan HLV vs assume 30% monsoon downtime for the HLV'); await box.press('Enter');
  await pg.waitForFunction(() => /monsoon/i.test(document.body.innerText) && /SIMOPS|Finish|finish/.test(document.body.innerText), null, { timeout: 60000 });
  await pg.keyboard.press('Control+k');
  await pg.fill(tid('wq-palette-input'), 'Workbook viewer');
  await pg.click(tid('wq-pal-row-open:F115'));
  await pg.click(tid('f115-src-book'));
  await pg.waitForSelector(tid('f115-grid'), { timeout: 30000 });
  const bookTabs = await pg.locator('[data-testid^="f115-tab-"]').allInnerTexts();
  const ntpCopies = bookTabs.filter(s => /^NTP ./.test(s));
  ok(ntpCopies.length >= 3, 'scenario book: a milestone sheet per scenario (open schedule + 2 chat scenarios): ' + bookTabs.join(', '));
  if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT.replace(/\.png$/, '-book.png') });
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join('; ') : ''));
} catch (e) { ok(false, 'run: ' + e.message); }
await browser.close();
fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `test-xlg-ui: ${fails} failed` : 'test-xlg-ui: all passed');
process.exit(fails ? 1 : 0);
