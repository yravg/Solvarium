// F187 BIM workspace browser smoke (IFC / BIM 3D step 3, docs/roadmap/ifc-bim-3d.md, board BM12 in docs/design/ifc3d-canvas) in the
// workspace dev harness, light and dark, at 1024 px: ten ribbon tabs switch, a command not built is aria-disabled with its stage, the File menu
// shows the Exchange page, View > Workspace > Windows hides a dock, Reset Layout brings it back, Export Layout downloads a file that Import
// Layout reads back through the real file chooser, a foreign file is refused by name, keyboard reaches the tabs; no page or console errors,
// no horizontal overflow. Usage: UI_URL=http://localhost:33033 node scripts/test-f187-ui.mjs   (browser only: NOT_IN_CI in scripts/ci-suites.mjs)
import fs from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const W = '[data-ws-harness="F187"] ';
const T = (t) => W + `[data-testid="${t}"]`;

const browser = await chromium.launch();
for (const scheme of ['light', 'dark']) {
  console.log(scheme);
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 900 }, colorScheme: scheme, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); if (!sessionStorage.getItem('f187-run')) { sessionStorage.setItem('f187-run', '1'); localStorage.removeItem('airl.ws.F187.layout'); } } catch { /* storage off */ } });
  const pg = await ctx.newPage(), errors = [];
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  try {
    await pg.goto(BASE + '/ws-harness.html?f=F187');
    await pg.waitForSelector(T('f187'), { timeout: 60000 });
    ok(await pg.locator(W + '.bim-rtabs [role="tab"]').count() === 10, 'ten ribbon tabs');
    ok(await pg.isVisible(T('bim-ribbon-manage')) && await pg.locator(W + '[data-testid="bim-ribbon-manage"] .bim-cmd').count() === 18, 'Manage tab first, 18 commands');
    const pi = pg.locator(T('bim-cmd-project-information'));
    ok(await pi.getAttribute('aria-disabled') === 'true' && /stage B1 \(row BIM-170\)/.test(await pi.getAttribute('title')), 'a command not built is disabled with its stage and row');
    await pg.click(T('bim-tab-cost'));
    ok(await pg.isVisible(T('bim-ribbon-cost')) && await pg.isVisible(W + '.bim-rq'), 'Cost tab with the "our best fit" mark');
    await pg.click(T('bim-file'));
    ok(await pg.isVisible(T('bim-exchange')) && await pg.locator(W + '.bim-menu li').count() === 11, 'File menu: 11 entries and the Exchange page');
    await pg.click(T('bim-menu-close'));
    await pg.click(T('bim-tab-view'));
    await pg.click(T('bim-cmd-windows'));
    await pg.uncheck(T('bim-show-left'));
    ok(await pg.locator(T('bim-left')).count() === 0, 'Windows: untick Left dock hides it');
    await pg.click(T('bim-dock-console'));
    ok(await pg.getAttribute(T('bim-dock-console'), 'aria-selected') === 'true', 'bottom dock tab Console selected');
    const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click(T('bim-cmd-export-layout'))]);
    const saved = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    ok(saved.kind === 'solvarium-bim-layout' && saved.layout.show.left === false && saved.layout.bottom === 'Console', 'Export Layout downloads the layout');
    await pg.click(T('bim-cmd-reset-layout'));
    ok(await pg.locator(T('bim-left')).count() === 1 && /Layout reset/.test(await pg.textContent(T('bim-msg'))), 'Reset Layout brings the dock back');
    const [ch] = await Promise.all([pg.waitForEvent('filechooser'), pg.click(T('bim-cmd-import-layout'))]);
    await ch.setFiles({ name: 'bim-layout.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved)) });
    await pg.waitForSelector(T('bim-msg') + ':has-text("imported")');
    ok(await pg.locator(T('bim-left')).count() === 0 && await pg.getAttribute(T('bim-dock-console'), 'aria-selected') === 'true', 'Import Layout restores it');
    const [ch2] = await Promise.all([pg.waitForEvent('filechooser'), pg.click(T('bim-cmd-import-layout'))]);
    await ch2.setFiles({ name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
    await pg.waitForSelector(T('bim-msg') + ':has-text("not a BIM layout")');
    ok(true, 'a foreign file is refused by name');
    await pg.reload(); await pg.waitForSelector(T('f187'));
    ok(await pg.locator(T('bim-left')).count() === 0, 'the layout is kept in this browser');
    await pg.focus(T('bim-tab-manage')); await pg.keyboard.press('Tab');
    ok(await pg.evaluate(() => document.activeElement && document.activeElement.dataset.testid === 'bim-tab-selection'), 'keyboard: Tab moves along the ribbon tabs');
    ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal page overflow at 1024 px');
  } catch (e) { ok(false, 'crashed: ' + (e.stack || e)); }
  ok(errors.length === 0, 'no page or console errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}
await browser.close();
console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
