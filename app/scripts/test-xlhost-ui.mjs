// XLG-231 / 232 Solvarium for Excel (F144) UI smoke in the workspace harness (dev server, UI_URL): the Excel chrome, the three add-in tabs,
// every ribbon command of every add-in tab opens its window (or the "not built yet" notice) in a pane, a dialog or a sheet tab, drop-down
// menus, native commands inert, Alt+Q command search, Esc, pane close and the overview, no page errors. Synthetic data only.
// Usage: node node_modules/vite/bin/vite.js --port 33044 --strictPort &  UI_URL=http://localhost:33044 node scripts/test-xlhost-ui.mjs
import { chromium } from 'playwright';
import { TABS, COMMANDS, menuItem } from '../src/workspace/xlhost/ribbon.js';

const BASE = process.env.UI_URL || 'http://localhost:33044';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && got !== undefined ? '  [got ' + JSON.stringify(got) + ']' : '')); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const errors = [];

try {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => errors.push(e.message));
  await pg.goto(BASE + '/ws-harness.html?f=F144');
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 90000 });
  await pg.waitForSelector(T('f144'), { timeout: 60000 });

  ok(await pg.locator('[data-testid^="f144-tab-"]').count() === TABS.length, 'the ribbon shows every tab (' + TABS.length + ')');
  ok(await pg.locator(T('f144-overview')).count() === 1, 'the overview pane opens with the host');
  ok(/Solvarium/.test(await pg.innerText(T('f144-status'))), 'the status bar shows the Solvarium sync line');
  ok(await pg.locator(T('f144-cells')).count() === 1, 'the grid shows a sheet');
  await pg.click(T('f144-tab-home'));
  ok(await pg.getAttribute(T('f144-cmd-home-paste'), 'aria-disabled') === 'true', 'a native command is shown disabled');
  await pg.click(T('f144-cmd-home-paste'), { force: true });
  ok(await pg.getAttribute(T('f144-pane'), 'data-cmd') === 'overview', 'clicking a native command opens nothing');

  // every command of every add-in tab, and every drop-down item
  const table = [];
  const shown = async (mode) => {
    const box = pg.locator(T(mode === 'dialog' ? 'f144-dialog' : mode === 'sheet' ? 'f144-sheet' : 'f144-pane')).last();
    await pg.waitForFunction(() => !document.querySelector('[data-testid="f144"] .ws-loading'), null, { timeout: 15000 }).catch(() => {});
    await pg.waitForTimeout(150);
    if (!(await box.count())) return 'empty';
    if (await box.locator(T('f144-missing')).count()) return 'not built';
    if (await box.locator('.ws-failed').count()) return 'failed';
    return (await box.innerText()).trim().length > 0 ? 'ok' : 'empty';
  };
  for (const tab of TABS.filter(x => COMMANDS.some(c => c.tab === x.id && c.feature))) { // the add-in tabs and the native commands Solvarium extends
    for (const c of COMMANDS.filter(x => x.tab === tab.id && x.feature)) {
      await pg.click(T('f144-tab-' + tab.id));
      const items = c.menu ? c.menu.map(m => menuItem(c, m)) : [c];
      for (const it of items) {
        await pg.click(T('f144-cmd-' + tab.id + '-' + c.id));
        if (c.menu) { await pg.waitForSelector(T('f144-menu')); await pg.click(T('f144-mi-' + it.id.replace(/[^a-z0-9]/gi, '_'))); }
        const r = await shown(it.mode);
        table.push([tab.id + ':' + it.id, it.feature, it.mode, r]);
        if (it.mode === 'dialog' && await pg.locator(T('f144-dialog')).count()) await pg.keyboard.press('Escape');
      }
    }
  }
  const bad = table.filter(r => r[3] === 'empty' || r[3] === 'failed');
  console.log('\n  command                      feature mode    result');
  for (const r of table) console.log('  ' + r[0].padEnd(28) + ' ' + r[1].padEnd(7) + ' ' + r[2].padEnd(7) + ' ' + r[3]);
  ok(!bad.length, 'every command shows its window or the not-built notice (' + table.length + ' commands, ' + table.filter(r => r[3] === 'ok').length + ' built)', bad.map(r => r[0]));
  ok(await pg.locator(T('f144-dialog')).count() === 0, 'Esc closes a dialog');
  ok(await pg.locator('[data-testid^="f144-st-"]').count() >= 2, 'sheet commands add sheet tabs');

  // search
  await pg.click(T('f144-st-0'));
  await pg.click(T('f144-cells'));
  await pg.keyboard.press('Alt+q');
  ok(await pg.evaluate(() => document.activeElement && document.activeElement.dataset.testid) === 'f144-search', 'Alt+Q focuses command search');
  await pg.keyboard.type('write back');
  ok(await pg.locator(T('f144-hits') + ' [role="option"]').count() >= 1, 'search lists matching commands');
  await pg.keyboard.press('Enter');
  ok((await pg.getAttribute(T('f144-dialog'), 'data-cmd')) === 'sol:writeback', 'Enter opens the first hit');
  await pg.click(T('f144-dialog-close'));
  ok(await pg.locator(T('f144-dialog')).count() === 0, 'the dialog close button closes it');
  await pg.click(T('f144-tab-sol')); await pg.click(T('f144-cmd-sol-push'));
  ok((await pg.getAttribute(T('f144-pane'), 'data-cmd')) === 'sol:push', 'Push bar opens in the task pane');
  await pg.click(T('f144-pane-close'));
  ok((await pg.getAttribute(T('f144-pane'), 'data-cmd')) === 'overview', 'closing the pane goes back to the overview');
  await pg.setViewportSize({ width: 1024, height: 800 });
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no page-wide horizontal scroll at 1024 px');
  ok(!errors.length, 'no page errors', errors.slice(0, 5));
} catch (e) { fails++; console.log('  FAIL ' + (e.stack || e)); } finally { await browser.close(); }
console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
if (fails) process.exitCode = 1;
