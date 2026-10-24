// XLG-238 acceptance walk of the Solvarium for Excel add-in on the demo projects (projects/xlgDemos.js), in the workspace harness (dev server,
// UI_URL): per demo the Projects store clones it, the app opens it, F144 opens, every ribbon command of the three add-in tabs (and every
// drop-down item) is clicked, and a table prints ok / failed / not built / empty per command. Fails on failed, empty or a page error.
// Same walk as scripts/test-xlhost-ui.mjs. Synthetic data only.
// Usage: node node_modules/vite/bin/vite.js --port 3358 --strictPort &  UI_URL=http://localhost:3358 node scripts/test-xlg-addin-ui.mjs [demo ...]
import { chromium } from 'playwright';
import { TABS, COMMANDS, menuItem } from '../src/workspace/xlhost/ribbon.js';
import { XLG_DEMOS } from '../src/projects/xlgDemos.js';

const BASE = process.env.UI_URL || 'http://localhost:3358';
const ONLY = process.argv.slice(2).filter(k => XLG_DEMOS.includes(k));
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && got !== undefined ? '  [got ' + JSON.stringify(got) + ']' : '')); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const summary = [];

try {
  // one page for every demo: the next demo opens over the last, as a user opens another project (a fresh context per demo stalled the app's start)
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  let errors = [];
  pg.on('pageerror', (e) => errors.push(e.message));
  await pg.goto(BASE + '/ws-harness.html?f=F144');
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 180000 });
  for (const key of ONLY.length ? ONLY : XLG_DEMOS) {
    console.log('\n' + key);
    errors = [];
    const opened = await pg.evaluate(async (k) => {
      const app = window.__wsApp, p = await app.projApi.createProject({ from_template: 'xlg-' + k });
      await app.projLoad();
      const done = await app.projOpen(p);
      return { done, name: app.project && app.project.name, kind: app._custom && app._custom.kind, n: app.project ? app.project.activities.length : 0 };
    }, key);
    ok(opened.done && opened.n > 1, 'the demo opens: ' + opened.name + ' (' + opened.n + ' activities, ' + opened.kind + ')');
    await pg.waitForSelector(T('f144'), { timeout: 60000 });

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
    for (const tab of TABS.filter(x => x.addin)) {
      for (const c of COMMANDS.filter(x => x.tab === tab.id && x.feature)) {
        const items = c.menu ? c.menu.map(m => menuItem(c, m)) : [c];
        for (const it of items) {
          let r;
          try {
            await pg.click(T('f144-tab-' + tab.id));
            await pg.click(T('f144-cmd-' + tab.id + '-' + c.id));
            if (c.menu) { await pg.waitForSelector(T('f144-menu')); await pg.click(T('f144-mi-' + it.id.replace(/[^a-z0-9]/gi, '_'))); }
            r = await shown(it.mode);
          } catch (e) { r = 'failed'; errors.push(tab.id + ':' + it.id + ' ' + String(e.message).split('\n')[0]); }
          table.push([tab.id + ':' + it.id, it.feature, it.mode, r]);
          if (it.mode === 'dialog' && await pg.locator(T('f144-dialog')).count()) await pg.keyboard.press('Escape');
        }
      }
    }
    // the windows that need the demo's data must not show their "no data" state
    if (key === 'vessel') {
      await pg.click(T('f144-tab-sol')); await pg.click(T('f144-cmd-sol-push'));
      await pg.waitForSelector(T('f144-pane') + ' ' + T('f114'), { timeout: 15000 });
      ok(await pg.locator(T('f144-pane') + ' [data-testid="f114"][role="status"]').count() === 0, 'Push bar (F114) reads the vessel workbook (no "no book" notice)');
    }
    console.log('\n  command                      feature mode    result');
    for (const r of table) console.log('  ' + r[0].padEnd(28) + ' ' + r[1].padEnd(7) + ' ' + r[2].padEnd(7) + ' ' + r[3]);
    const count = (s) => table.filter(r => r[3] === s).length, bad = table.filter(r => r[3] === 'empty' || r[3] === 'failed');
    summary.push([key, table.length, count('ok'), count('not built'), count('failed'), count('empty'), errors.length]);
    ok(!bad.length, key + ': every command shows its window or the not-built notice', bad.map(r => r[0]));
    ok(!errors.length, key + ': no page errors', errors.slice(0, 5));
  }
  console.log('\n  demo      commands  ok  not built  failed  empty  page errors');
  for (const s of summary) console.log('  ' + s[0].padEnd(9) + ' ' + String(s[1]).padStart(8) + ' ' + String(s[2]).padStart(3) + ' ' + String(s[3]).padStart(10) + ' ' + String(s[4]).padStart(7) + ' ' + String(s[5]).padStart(6) + ' ' + String(s[6]).padStart(12));
} catch (e) { fails++; console.log('  FAIL ' + (e.stack || e)); } finally { await browser.close(); }
console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
if (fails) process.exitCode = 1;
