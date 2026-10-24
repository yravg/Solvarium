// XLG-235 report panes UI smoke in the add-in host (dev server, UI_URL): every Report menu item, PDF and Deck open F116 on their view and report,
// sections untick, pages / slides page; Export center downloads an XER and lists it as a recent file; Activity log shows the edit, the export and
// undoes to a step. Usage: node node_modules/vite/bin/vite.js --port 3352 --strictPort &  UI_URL=http://localhost:3352 node scripts/test-xlg-reportpanes-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33044';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && got !== undefined ? '  [got ' + JSON.stringify(got) + ']' : '')); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const errors = [];

try {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => errors.push(e.message));
  await pg.goto(BASE + '/ws-harness.html?f=F144');
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 90000 });
  await pg.waitForSelector(T('f144'), { timeout: 60000 });
  const cmd = async (id, item) => {
    if (await pg.locator(T('f144-dialog')).count()) { await pg.keyboard.press('Escape'); await pg.waitForSelector(T('f144-dialog'), { state: 'detached' }); }
    await pg.click(T('f144-tab-sol'));
    await pg.click(T('f144-cmd-sol-' + id));
    if (item) { await pg.waitForSelector(T('f144-menu')); await pg.click(T('f144-mi-' + id + '_' + item)); }
  };
  const f116 = () => pg.locator(T('f116')).last();

  for (const [item, type] of [['builder', 'health'], ['health', 'health'], ['dcma', 'dcma14'], ['vessel', 'vessel'], ['scenario', 'scenario']]) {
    await cmd('report', item);
    await pg.waitForSelector(T('f116'));
    ok(await f116().getAttribute('data-view') === 'builder' && await f116().locator(T('f116-type-' + type)).getAttribute('aria-checked') === 'true', 'Report > ' + item + ' opens the builder on ' + type);
    if (type === 'vessel') ok(/vessel|kapal/i.test(await f116().locator(T('f116-off')).innerText()), 'a report the schedule cannot build says why (no vessel workbook)');
  }
  await cmd('report', 'health');
  await pg.waitForSelector(T('f116-sec-1'));
  const n0 = await f116().locator('[data-testid^="f116-sec-"]').count();
  await f116().locator(T('f116-sec-1')).uncheck();
  ok(/\d/.test(await f116().locator(T('f116-sections')).locator('legend').innerText()) && !(await f116().locator(T('f116-sec-1')).isChecked()), 'unticking a section (' + n0 + ' listed)');

  await cmd('pdf');
  await pg.waitForSelector(T('f116-page-of'));
  ok(await f116().getAttribute('data-view') === 'pdf' && await f116().locator('[data-testid^="f116-page-"]').count() >= 5, 'PDF opens the page preview with one page per section');
  await f116().locator(T('f116-page-2')).click();
  ok(/^2\D/.test((await f116().locator(T('f116-page-of')).innerText()).replace(/\s+/g, ' ').match(/\d.*/)[0]), 'picking page 2 shows page 2', await f116().locator(T('f116-page-of')).innerText());

  await cmd('deck');
  await pg.waitForSelector(T('f116-slide-of'));
  ok(await f116().getAttribute('data-view') === 'deck' && await f116().locator(T('f116-slide')).count() === 1, 'Deck opens the slide preview');
  const dl = pg.waitForEvent('download', { timeout: 15000 });
  await f116().locator(T('f116-dl-pptx')).click();
  ok(/\.pptx$/.test((await dl).suggestedFilename()), 'Download PPTX from the deck');

  await cmd('export');
  await pg.waitForSelector(T('f159'));
  ok(await pg.locator('[data-testid^="f159-group-"]').count() === 4, 'Export center lists four groups of writers');
  const dx = pg.waitForEvent('download', { timeout: 15000 });
  await pg.click(T('f159-run-xer'));
  const xer = (await dx).suggestedFilename();
  await pg.waitForSelector(T('f159-recent'));
  ok(/\.xer$/.test(xer) && (await pg.innerText(T('f159-recent'))).includes(xer), 'Download XER writes ' + xer + ' and lists it as a recent file');
  ok(!/Never|Belum/.test(await pg.innerText(T('f159-w-xer'))), 'the XER writer shows its last run');

  await pg.evaluate(() => { const a = window.__wsApi, p = a.project(), x = p.activities[1]; a.commit({ ...p, activities: p.activities.map(y => (y.id === x.id ? { ...y, dur: y.dur + 2 } : y)) }, 'Duration ' + x.id); });
  await cmd('log');
  await pg.waitForSelector(T('f160-table'));
  const log = await pg.innerText(T('f160-table'));
  ok(log.includes(xer) && /Duration /.test(log), 'Activity log shows the export and the edit');
  const before = await pg.evaluate(() => window.__wsApp.project.activities[1].dur);
  await pg.locator('[data-testid^="f160-row-s"]').first().click();
  await pg.click(T('f160-undo'));
  await pg.click(T('f160-undo-yes'));
  await pg.waitForSelector(T('f160-msg'));
  ok(await pg.evaluate(() => window.__wsApp.project.activities[1].dur) === before - 2, 'Undo to here reverts the edit');
  ok(errors.length === 0, 'no page errors', errors);
} catch (e) {
  console.error(e); fails++;
} finally {
  await browser.close();
}
console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
