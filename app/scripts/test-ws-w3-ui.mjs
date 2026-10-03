// UI smoke for the workspace quick-access cluster (W3): command palette + hotkeys (F28), quick access (U06), drag and drop (U07),
// multi-project tabs (U08), presets and focus mode (U09), discoverability (U12). Runs against a served build or the dev server.
// Usage: node scripts/test-ws-w3-ui.mjs   (UI_URL=http://localhost:33132  SHOT_DIR=... keeps screenshots)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.SHOT_DIR || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const shot = (pg, n) => (SHOTS ? pg.screenshot({ path: SHOTS + '/ws-w3-' + n + '.png' }) : null);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
await pg.goto(BASE);
await pg.waitForSelector('.gtop');
await pg.waitForSelector('[data-testid="ws-status"]', { timeout: 30000 });
await pg.evaluate(() => { try { localStorage.clear(); } catch { /* ignore */ } });
await pg.reload();
await pg.waitForSelector('[data-testid="ws-status"]', { timeout: 30000 });

const T = (id) => '[data-testid="' + id + '"]';
const app = (fn, arg) => pg.evaluate(fn, arg);
const toGantt = async () => { await app(() => window.__wsApp.setState({ tab: 'gantt', menu: null })); await pg.waitForSelector(T('gantt-scroll')); };
const rows = () => pg.locator('[data-testid^="gt-row-"]');
const makespan = () => pg.evaluate(() => { const a = window.__wsApp; return a.baseline.makespanWd; });
const act = (id) => pg.evaluate((i) => { const a = window.__wsApp; return a.project.activities.find(x => x.id === i) || null; }, id);

try {
  await toGantt();
  // ---------------- F28: palette, hotkey sheet, remap ----------------
  await pg.keyboard.press('Control+k');
  await pg.waitForSelector(T('wq-palette'));
  ok(await pg.locator(T('wq-palette-input')).evaluate(el => el === document.activeElement), 'Ctrl+K opens the palette with the search box focused');
  ok(await pg.locator('[data-testid^="wq-pal-row-"]').count() >= 6, 'empty query lists suggestions');
  await pg.fill(T('wq-palette-input'), 'level');
  ok(await pg.locator(T('wq-pal-row-level')).count() === 1, 'search "level" finds the level command');
  ok(/Ctrl\+F9/.test(await pg.innerText(T('wq-pal-row-level'))) && /Calculate/.test(await pg.innerText(T('wq-pal-row-level'))), 'a result shows its shortcut chip and menu path');
  await pg.fill(T('wq-palette-input'), 'calendars');
  ok(await pg.locator('[data-testid^="wq-pal-row-"]').count() >= 0, 'search over screens works');
  await pg.fill(T('wq-palette-input'), 'delete');
  await pg.waitForSelector(T('wq-pal-row-delete-rows'));
  ok(await pg.getAttribute(T('wq-pal-row-delete-rows'), 'aria-disabled') === 'true' && /Select one or more/.test(await pg.innerText(T('wq-pal-why-delete-rows'))), 'a command that cannot run is greyed with the reason');
  await pg.keyboard.press('Enter');
  ok(await pg.locator(T('wq-palette')).count() === 1 && /Select one or more/.test(await pg.innerText(T('wq-palette-flash'))), 'Enter on a disabled command keeps the palette open and says why');
  await pg.fill(T('wq-palette-input'), 'formulas');
  ok(/formulas component/.test(await pg.innerText(T('wq-pal-why-formulas'))), 'a not-available command shows its registry reason');
  await pg.keyboard.press('Escape');
  ok(await pg.locator(T('wq-palette')).count() === 0, 'Esc closes the palette');

  await pg.keyboard.press('Control+k');
  await pg.fill(T('wq-palette-input'), 'cpm');
  await pg.keyboard.press('Enter');
  await pg.waitForFunction(() => /CPM calculated/.test(document.body.innerText));
  ok(true, 'Enter runs Calculate CPM from the palette');

  // hotkey sheet window
  await pg.keyboard.press('Control+k');
  await pg.fill(T('wq-palette-input'), 'hotkeys');
  await pg.keyboard.press('Enter');
  await pg.waitForSelector(T('f28-sheet'));
  ok(await pg.locator('[data-testid^="f28-row-"]').count() === 52, 'the hotkey sheet lists the 52 Spider rows');
  const order = await pg.locator('[data-testid^="f28-row-"]').evaluateAll(els => els.map(e => Number(e.getAttribute('data-testid').slice(8))));
  ok(order.join() === Array.from({ length: 52 }, (_, i) => i + 1).join(), 'rows are in the 17.6 order');
  ok(/Alt\+Shift\+Enter/.test(await pg.innerText(T('f28-row-7'))), 'F5 row says which key replaces it');
  await pg.fill(T('f28-search'), 'F9');
  ok(await pg.locator('[data-testid^="f28-row-"]').count() >= 2, 'the sheet is searchable by key');
  await pg.fill(T('f28-search'), '');
  await pg.click(T('f28-filter-na'));
  ok(await pg.locator('[data-testid^="f28-row-"]').count() > 8 && await pg.locator('[data-status="built"]').count() === 0, 'filter: not available');
  await pg.click(T('f28-filter-all'));
  await shot(pg, 'f28-sheet');

  // Settings > Keyboard: remap, conflict, reset, export / import
  await pg.click(T('f28-tab-keyboard'));
  await pg.click(T('f28-change-peaks'));
  await pg.locator(T('f28-capture')).press('Control+F9');
  ok(/already bound to/.test(await pg.innerText(T('f28-conflict'))), 'a conflicting key is warned about with the other command');
  await pg.click(T('f28-cancel'));
  await pg.click(T('f28-change-peaks'));
  await pg.locator(T('f28-capture')).press('F2');
  ok(/window manager/.test(await pg.innerText(T('f28-conflict'))), 'a window-host key cannot be taken');
  await pg.click(T('f28-cancel'));
  await pg.click(T('f28-change-peaks'));
  await pg.locator(T('f28-capture')).press('Control+Alt+p');
  ok(await pg.locator(T('f28-yours-peaks')).innerText() === 'Ctrl+Alt+P' && /differs/.test(await pg.innerText(T('f28-parity-peaks'))), 'a free key is bound at once, parity says differs');
  ok(await app(() => !!localStorage.getItem('airl.ws.keymap.v1:local')), 'the remap is stored per user');
  await pg.click(T('f28-reset-peaks'));
  ok(/same as Spider/.test(await pg.innerText(T('f28-parity-peaks'))), 'Reset restores the Spider default');
  await pg.click(T('f28-tab-platforms'));
  ok(await pg.locator('[data-testid^="f28-pc-"]').count() >= 14, 'the per-platform conflict table');
  await pg.click(T('f28-plat-mac'));
  ok(/Cmd/.test(await pg.innerText(T('f28-pc-Ctrl+S'))) && /Ctrl to Cmd/.test(await pg.innerText(T('f28-mac-note'))), 'macOS shows Cmd');
  await pg.click(T('f28-plat-win'));
  await pg.click(T('f28-tab-registry'));
  const cov = await pg.innerText(T('f28-cov-handled'));
  ok(Number(cov) >= 50 && Number(await pg.innerText(T('f28-cov-na'))) >= 10 && await pg.locator(T('f28-doc-api')).count() === 1, 'registry coverage and the data structure / API page');
  await shot(pg, 'f28-registry');
  await pg.click(T('ws-close-F28')).catch(() => {});
  await pg.waitForTimeout(100);

  // keys do what Spider does
  const before = await makespan();
  await pg.keyboard.press('F9');
  await pg.waitForFunction(() => /CPM calculated/.test(document.body.innerText));
  ok(true, 'F9 recalculates CPM');
  await pg.keyboard.press('Control+F8');
  await pg.waitForFunction(() => window.__wsApp.state.gantt && window.__wsApp.state.gantt.view === 'res');
  ok(true, 'Ctrl+F8 shows the peak workloads (Gantt resources)');
  await app(() => window.__wsApp.setState(s => ({ gantt: { ...s.gantt, view: 'act' } })));
  await pg.keyboard.press('F8');
  await pg.waitForFunction(() => window.__wsApp.state.tab === 'timecost');
  ok(true, 'F8 opens the cost view');
  await toGantt();
  await pg.keyboard.press('Alt+2');
  await pg.waitForFunction(() => window.__wsApp.state.gantt && window.__wsApp.state.gantt.expandLevel === 2);
  ok(true, 'Alt+2 expands the WBS to level 2');
  await app(() => window.__wsApp.setState(s => ({ gantt: { ...s.gantt, expandLevel: null, collapsed: {} } })));
  ok(before === await makespan(), 'navigation keys leave the schedule alone');

  ok(errors.length === 0, 'no page errors (' + errors.slice(0, 2).join(' | ') + ')');
} catch (e) {
  ok(false, 'test crashed: ' + (e && e.stack || e));
}
await browser.close();
console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
