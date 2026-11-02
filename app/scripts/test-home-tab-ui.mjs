// Home tab step 2 in the browser (docs/roadmap/home-tab.md; PRD HOM-001, 002, 003, 008, 009; board HM15): the app opens on Home, Home is the
// first group, the page has its menu bar and side menu and no ribbon, document row or Navigator, a menu item runs its command, leaving Home
// brings the ribbon back, 1024 px folds Help and Quick access into More with no sideways scroll, and a deep link still lands on its screen.
// Needs a dev server on UI_URL (default http://127.0.0.1:33033). Run from app/: node scripts/test-home-tab-ui.mjs
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const BASE = process.env.UI_URL || 'http://127.0.0.1:33033';
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) bad++; console.log((c ? '  ok  ' : '  FAIL ') + m); };
const b = await chromium.launch();
const fresh = async (width, height, hash = '') => {
  const ctx = await b.newContext({ viewport: { width, height } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(BASE + '/' + hash); await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 40000 }).catch(() => {});
  return { ctx, pg, errs };
};
const count = (pg, sel) => pg.locator(sel).count();

// ---- wide window, fresh start
{
  const { ctx, pg, errs } = await fresh(1600, 1000);
  await pg.waitForSelector('[data-testid=home-page]', { timeout: 20000 }).catch(() => {});
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'home', 'HOM-003: a fresh start opens Home');
  await pg.waitForTimeout(600);
  ok(/tab=home/.test(await pg.evaluate(() => location.hash)), 'the address says #tab=home');
  const first = await pg.locator('[data-testid^="hdr-group-"]').first().getAttribute('data-testid').catch(() => null);
  ok(first === 'hdr-group-home', 'HOM-001: Home is the first group of the tab row (' + first + ')');
  ok((await pg.locator('[data-testid=home-greeting]').innerText()).trim().length > 3, 'the greeting shows');
  ok(await count(pg, '[data-testid=ribbon]') === 0 && await count(pg, '[data-testid=wq-toprow]') === 0, 'HOM-002: no ribbon and no document row on Home');
  ok(await count(pg, '[data-testid=home-menubar]') === 1, 'the Home menu bar takes the ribbon place');
  ok(await pg.locator('[data-testid=home-mt-file]').getAttribute('aria-selected') === 'true', 'File is the open menu tab');
  await pg.locator('[data-testid=home-mt-file]').focus(); await pg.keyboard.press('ArrowRight');
  ok(await pg.locator('[data-testid=home-mt-conn]').getAttribute('aria-selected') === 'true', 'HOM-009: ArrowRight moves to Connections');
  ok(await pg.evaluate(() => document.activeElement && document.activeElement.dataset.testid) === 'home-mt-conn', 'and the focus moves with it');
  ok(await count(pg, '[data-testid=home-side]') === 1, 'HOM-008: the side menu is open at this width');
  await pg.locator('[data-testid=home-side-projects]').focus(); await pg.keyboard.press('Escape'); await pg.waitForTimeout(200);
  ok(await count(pg, '[data-testid=home-side]') === 0, 'HOM-009: Esc closes the side menu');
  ok(await pg.evaluate(() => document.activeElement && document.activeElement.dataset.testid) === 'home-side-toggle', 'and the focus returns to its toggle');
  await pg.locator('[data-testid=home-side-toggle]').click();
  ok(await count(pg, '[data-testid=home-side]') === 1, 'the toggle opens it again');
  await pg.locator('[data-testid=home-mt-file]').click();
  const save = pg.locator('[data-testid=home-mi-file-save_version]');
  ok(await save.getAttribute('aria-disabled') === 'true' && /schedule/i.test(await save.getAttribute('title') || ''), 'HOM-041: Save version without a schedule is greyed and says why');
  await pg.locator('[data-testid=home-mt-conn]').click(); await pg.locator('[data-testid=home-mi-conn-models]').click(); await pg.waitForTimeout(800);
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'models', 'HOM-007: Connections > Models runs its command and opens Models');
  await pg.waitForTimeout(800);
  ok(await count(pg, '[data-testid=ribbon]') + await count(pg, '.rb-row') > 0, 'leaving Home brings the ribbon row back');
  await pg.locator('[data-testid=hdr-group-home]').click(); await pg.waitForTimeout(600);
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'home', 'the Home tab opens Home again');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// ---- 1024 px
{
  const { ctx, pg, errs } = await fresh(1024, 768);
  await pg.waitForSelector('[data-testid=home-page]', { timeout: 20000 }).catch(() => {});
  ok(await count(pg, '[data-testid=home-mt-more]') === 1 && await count(pg, '[data-testid=home-mt-help]') === 0, 'HOM-009: at 1024 px Help and Quick access sit in More');
  ok(await count(pg, '[data-testid=home-side]') === 0, 'the side menu starts closed at 1024 px');
  ok(await count(pg, 'button[data-testid=home-mi-file-close_project]') === 1 && await count(pg, 'button[data-testid=home-mi-file-print]') === 1, 'groups past the third fold under More and stay real buttons (no control removed)');
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll at 1024 px');
  await pg.locator('[data-testid=home-mt-more]').click();
  ok(await count(pg, '[data-testid=home-mt-help]') === 1, 'More lists Help');
  ok(errs.length === 0, 'no page errors at 1024 px' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// ---- step 5, drop and import (HOM-020 to 027, HOM-080; boards HM02, HM03). Synthetic files only.
const SM = readFileSync(fileURLToPath(new URL('../public/uploads/j12051_2.sm', import.meta.url))); // repo demo file
const JSON_FILE = Buffer.from(JSON.stringify({ name: 'Synthetic', activities: [{ id: 'A', name: 'A', dur: 2 }, { id: 'B', name: 'B', dur: 3, preds: ['A'] }] }));
const snap = (pg) => pg.evaluate(() => JSON.stringify(window.__wsApp.project));
{
  const { ctx, pg, errs } = await fresh(1528, 900);
  await pg.waitForSelector('[data-testid=home-page]', { timeout: 20000 }).catch(() => {});
  ok(await pg.locator('[data-testid=home-drop] .ui-dzc__area').isVisible().catch(() => false), 'HOM-027: the B1 Dropzone shows at 1528 px');
  ok(await pg.locator('[data-testid=home-drop] input[type=file]').getAttribute('accept') === '.xer,.xlsx,.xlsm,.json,.xml,.p6xml,.sprj,.sm,.txt,.csv', 'HOM-021: its picker accepts every importer format, .sprj included');
  await pg.evaluate(() => window.__wsApp.setState({ dropOver: true })); await pg.waitForTimeout(150);
  ok(await count(pg, '.drop-overlay') === 0 && await count(pg, '[data-testid=home-drop][data-over]') === 1, 'HOM-020: with dropOver on Home the Dropzone is the target and the global overlay is absent');
  await pg.evaluate(() => window.__wsApp.setState({ dropOver: false }));
  const before = await snap(pg);
  await pg.locator('[data-testid=home-drop] input[type=file]').setInputFiles({ name: 'demo.sm', mimeType: 'text/plain', buffer: SM });
  await pg.waitForSelector('[data-testid=import-preview]', { timeout: 15000 }).catch(() => {});
  ok(await count(pg, '[data-testid=import-preview]') === 1, 'HOM-021: a .sm set on the Dropzone opens the import preview');
  ok(await count(pg, '[data-testid=home-drop] .ui-dzc__row') === 1, 'HOM-027: the file has one Dropzone row');
  await pg.locator('[data-testid=import-preview-cancel]').click(); await pg.waitForTimeout(300);
  ok(await count(pg, '[data-testid=import-preview]') === 0 && await snap(pg) === before, 'HOM-023: Cancel leaves the open project unchanged, byte for byte');
  await pg.locator('[data-testid=home-drop] input[type=file]').setInputFiles([
    { name: 'one.json', mimeType: 'application/json', buffer: JSON_FILE }, { name: 'two.sm', mimeType: 'text/plain', buffer: SM }, { name: 'three.sm', mimeType: 'text/plain', buffer: SM }]);
  await pg.waitForSelector('[data-testid=import-preview]', { timeout: 15000 }).catch(() => {});
  ok(/2 other files were not imported/.test(await pg.locator('[data-testid=home-drop-note]').innerText().catch(() => '')), 'HOM-025: three files, the note says 2 were left out');
  ok(await count(pg, '[data-testid=import-preview]') === 1, 'the first file (a .json) opens the import preview');
  await pg.locator('[data-testid=import-preview-cancel]').click(); await pg.waitForTimeout(300);
  ok(await snap(pg) === before, 'and Cancel again leaves the project unchanged');
  const calls = await pg.evaluate(async (text) => { // HOM-020: a drop on the greeting, outside the Dropzone, counts and imports once
    const a = window.__wsApp, orig = a.importFile; let n = 0; a.importFile = function (...x) { n++; return orig.apply(this, x); };
    const dt = new DataTransfer(); dt.items.add(new File([text], 'page.sm'));
    document.querySelector('[data-testid=home-greeting]').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    await new Promise(r => setTimeout(r, 1500)); a.importFile = orig; return n;
  }, SM.toString('latin1'));
  ok(calls === 1 && await count(pg, '[data-testid=import-preview]') === 1, 'HOM-020: a drop anywhere on Home imports once and opens the preview (' + calls + ' call)');
  await pg.locator('[data-testid=import-preview-cancel]').click(); await pg.waitForTimeout(300);
  ok(await snap(pg) === before, 'Cancel after a page drop leaves the project unchanged');
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'gantt', dropOver: true })); await pg.waitForTimeout(400);
  ok(await count(pg, '.drop-overlay') === 1, 'HOM-020: other tabs keep the global drop overlay');
  await pg.evaluate(() => window.__wsApp.setState({ dropOver: false }));
  ok(errs.length === 0, 'no page errors on drop and import' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}
{
  const { ctx, pg, errs } = await fresh(1024, 768);
  await pg.waitForSelector('[data-testid=home-page]', { timeout: 20000 }).catch(() => {});
  ok(!(await pg.locator('[data-testid=home-drop] .ui-dzc__area').isVisible().catch(() => false)), 'HOM-080: no Dropzone at 1024 px');
  await pg.locator('[data-testid=home-drop] input[type=file]').setInputFiles({ name: 'demo.sm', mimeType: 'text/plain', buffer: SM });
  await pg.waitForSelector('[data-testid=import-preview]', { timeout: 15000 }).catch(() => {});
  ok(await count(pg, '[data-testid=import-preview]') === 1, 'HOM-080: a file still imports at 1024 px');
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll at 1024 px with the drop area');
  ok(errs.length === 0, 'no page errors at 1024 px on import' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// ---- a deep link keeps working (HOM-003)
{
  const { ctx, pg } = await fresh(1600, 1000, '#tab=models');
  await pg.waitForTimeout(1500);
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'models', '#tab=models lands on Models, not Home');
  await ctx.close();
}

await b.close();
console.log(`test-home-tab-ui: ${n - bad}/${n} passed`); process.exit(bad ? 1 : 0);
