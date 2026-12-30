// DSH step 2 Board v2 in the real UI, on the Riverside demo (DEMO-RIV, Projects catalog, Just open): a new page from a template, the WBS filter
// changes the tile values, Edit + keyboard move / resize, drill-down to the Gantt, the overview Edit / Reset, viewer lock + personal copy,
// Export XLSX read back with an outside reader (python openpyxl when present), Present mode, 375 px without horizontal scroll.
// Usage: node scripts/test-dashboard-ui.mjs   (dev server first; UI_URL=http://localhost:33091; SHOT_DIR=<dir> keeps screenshots)
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033', SHOT = process.env.SHOT_DIR;
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
const shot = async (name) => { if (SHOT) await pg.screenshot({ path: join(SHOT, name + '.png') }); };
const GATE = '[data-testid="login-scrim"] button:has-text("Sign in")';
const signIn = async () => { await pg.waitForSelector(GATE, { timeout: 2000 }).catch(() => {}); if (await pg.locator(GATE).count()) { await pg.locator(GATE).last().click(); await pg.waitForTimeout(400); } };
const layoutOf = (id) => pg.$eval('[data-testid="dash-el-' + id + '"]', el => ['--x', '--y', '--w', '--h'].map(k => +el.style.getPropertyValue(k)));

try {
  await pg.goto(BASE + '#tab=projects');
  await pg.waitForSelector('.gtop');
  await openTab(pg, 'Projects');
  await pg.click('[data-testid="catalog-card-DEMO-RIV"]');
  await pg.click('button:text-is("Just open")');
  await pg.waitForSelector('[data-testid="version-picker"]');
  await openTab(pg, 'Dashboard'); await signIn();
  await pg.waitForSelector('[data-testid="dash-compose-bar"]');
  ok(await pg.locator('[data-testid="dash-overview"]').count() === 1, 'the fixed overview is the first page (DSH-001)');

  console.log('new page from a template');
  await pg.click('[data-testid="dash-add-page"]');
  await pg.waitForSelector('[data-testid="dash-page-empty"]');
  const pageId = await pg.$eval('[data-testid="dash-compose-bar"] [aria-selected="true"]', el => el.getAttribute('data-testid').slice(10));
  ok(await pg.locator('[data-testid^="dash-tpl-use-"]').count() === 3, 'an empty page offers three templates');
  await shot('after-empty');
  await pg.locator('[data-testid^="dash-tpl-use-"]').first().click();
  await pg.waitForSelector('[data-testid="dash-grid"] section.dshb-tile');
  const tiles = await pg.locator('[data-testid="dash-grid"] section.dshb-tile').count();
  ok(tiles >= 3, 'the template fills the page (' + tiles + ' tiles)');
  ok(/\S/.test(await pg.textContent('[data-testid="dash-data-date"]')), 'the title band shows the data date');
  await pg.waitForTimeout(300);
  await shot('after-board');

  console.log('toolbar (D01): one row at 1528 px, the old controls under More, every control keyboard reachable');
  await pg.setViewportSize({ width: 1528, height: 1000 }); await pg.waitForTimeout(300);
  const rows = await pg.$$eval('[data-testid="dash-compose-bar"] > *', els => new Set(els.filter(e => e.offsetParent && !e.hidden).map(e => Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2))).size);
  ok(rows === 1, 'the page toolbar is one row at 1528 px (' + rows + ' rows)');
  await shot('after-toolbar-1528');
  ok(await pg.locator('[data-testid="dash-recalc"]').isHidden() && await pg.getAttribute('[data-testid="dash-more"]', 'aria-expanded') === 'false', 'Recalculate, zoom and layouts are folded under More');
  await pg.focus('[data-testid="dash-more"]'); await pg.keyboard.press('Enter');
  await pg.waitForSelector('[data-testid="dash-recalc"]', { state: 'visible' });
  const reach = [];
  for (let i = 0; i < 8; i++) { await pg.keyboard.press('Tab'); reach.push(await pg.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-testid'))); }
  ok(['dash-recalc', 'dash-zoom-in', 'dash-layout-load', 'dash-layout-name', 'dash-view-shared', 'dash-view-mine'].every(id => reach.includes(id)), 'Tab walks through every folded control (' + reach.join(', ') + ')');
  ok(await pg.locator('[data-testid="dash-recalc"]').isHidden(), 'tabbing out of More closes it');
  await pg.focus('[data-testid="dash-more"]'); await pg.keyboard.press('Enter'); await pg.keyboard.press('Tab');
  await shot('after-more');
  await pg.keyboard.press('Escape');
  ok(await pg.locator('[data-testid="dash-recalc"]').isHidden() && await pg.evaluate(() => document.activeElement.getAttribute('data-testid')) === 'dash-more', 'Esc closes More and gives the focus back to it');
  await pg.setViewportSize({ width: 1500, height: 1000 });

  console.log('filters drive every tile (DSH-004)');
  const grid = () => pg.$eval('[data-testid="dash-grid"]', el => el.innerHTML);
  const before = await grid();
  await pg.click('[data-testid="dash-f-wbs-Superstructure"]');
  await pg.waitForFunction((b) => document.querySelector('[data-testid="dash-grid"]').innerHTML !== b, before);
  ok(true, 'the WBS filter changes the tiles');
  ok(await pg.getAttribute('[data-testid="dash-f-wbs-Superstructure"]', 'aria-pressed') === 'true', 'the rail marks the filter');
  if (await pg.locator('[data-testid="dash-el-C37"]').count()) {
    const sum = async () => { await pg.click('[data-testid="dash-menu-C37"]'); await pg.click('[data-testid="dash-values-C37"]'); const s = await pg.$$eval('[data-testid="dash-table-C37"] td.num', tds => tds.reduce((a, td) => a + (+td.textContent.replace(/[^\d.-]/g, '') || 0), 0)); await pg.click('[data-testid="dash-menu-C37"]'); await pg.click('[data-testid="dash-values-C37"]'); return s; };
    const part = await sum(); await pg.click('[data-testid="dash-f-wbs-All"]'); const all = await sum();
    ok(part > 0 && part < all, 'float tile: ' + part + ' activities in the WBS, ' + all + ' in the project (Show values table)');
  } else await pg.click('[data-testid="dash-f-wbs-All"]');

  console.log('Edit: keyboard move and resize (DSH-002, DSH-009)');
  await pg.click('[data-testid="dash-edit"]');
  const first = (await pg.getAttribute('[data-testid="dash-grid"] section.dshb-tile >> nth=0', 'data-testid')).slice(8);
  const narrow = await layoutOf(first);
  if (narrow[2] === 12) { await pg.focus('[data-testid="dash-grip-' + first + '"]'); await pg.keyboard.press('Shift+ArrowLeft'); await pg.waitForTimeout(150); }
  const l0 = await layoutOf(first);
  await pg.focus('[data-testid="dash-grip-' + first + '"]'); await pg.keyboard.press('ArrowRight');
  await pg.waitForFunction(([id, x]) => +document.querySelector('[data-testid="dash-el-' + id + '"]').style.getPropertyValue('--x') === x, [first, l0[0] + 1]);
  ok(true, 'ArrowRight moves the tile one column');
  await pg.focus('[data-testid="dash-grip-' + first + '"]'); await pg.keyboard.press('Shift+ArrowDown');
  await pg.waitForFunction(([id, h]) => +document.querySelector('[data-testid="dash-el-' + id + '"]').style.getPropertyValue('--h') === h, [first, l0[3] + 1]);
  ok(true, 'Shift+ArrowDown makes it one row taller');
  await shot('after-edit');

  console.log('widget editor from a tile (canvas D04): Edit widget…, Done = one undo step, Show on Gantt as a pane');
  const wOf = (id) => pg.evaluate(([p, w]) => window.__wsApp.project.ext.DASH.boards.pages.find(x => x.id === p).widgets.find(x => x.id === w), [pageId, id]);
  const lay0 = (await wOf(first)).layout;
  await pg.click('[data-testid="dash-menu-' + first + '"]'); await pg.click('[data-testid="dash-editw-' + first + '"]');
  await pg.waitForSelector('[data-testid="dash-editor"]');
  ok(new RegExp('"id": "' + first + '"').test(await pg.textContent('[data-testid="dash-ed-json"]')), 'Edit widget… opens the editor on that tile');
  await pg.click('[data-testid="dash-ed-tab-options"]'); // DFS-001: Data, Form, Options and Format are tabs
  await pg.fill('[data-testid="dash-ed-title"]', 'Edited in D04');
  await pg.check('[data-testid="dash-ed-gantt"]');
  await shot('after-tile-editor');
  await pg.click('[data-testid="dash-ed-done"]');
  await pg.waitForSelector('[data-testid="dash-editor"]', { state: 'detached' });
  const wd = await wOf(first);
  ok(wd.title === 'Edited in D04' && JSON.stringify(wd.layout) === JSON.stringify(lay0), 'Done saves the description to the shared board, same cell');
  ok(/Edited in D04/.test(await pg.textContent('[data-testid="dash-el-' + first + '"]')), 'the tile shows the edit');
  ok(await pg.evaluate((id) => ((window.__wsApp.state.gantt || {}).panels || []).some(e => e && e.desc && e.desc.id === id && e.desc.title === 'Edited in D04'), first), 'Show on Gantt as a pane: the description is a Gantt pane (panes path)');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(300);
  ok((await wOf(first)).title !== 'Edited in D04', 'one undo step takes the edit back');
  await pg.keyboard.press('Control+y'); await pg.waitForTimeout(300);
  await pg.click('[data-testid="dash-menu-' + first + '"]'); await pg.click('[data-testid="dash-editw-' + first + '"]'); await pg.waitForSelector('[data-testid="dash-editor"]');
  await pg.click('[data-testid="dash-edit"]'); await pg.click('[data-testid="dash-edit"]');
  ok(await pg.locator('[data-testid="dash-editor"]').count() === 0, 'leaving Edit closes the widget editor; Edit again does not reopen it');
  await pg.click('[data-testid="dash-edit"]');

  console.log('export XLSX (DSH-007)');
  await pg.click('[data-testid="dash-export-btn"]'); await pg.check('[data-testid="dash-x-xlsx"]');
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="dash-x-go"]')]);
  const file = join(mkdtempSync(join(tmpdir(), 'dshx-')), dl.suggestedFilename()); await dl.saveAs(file);
  ok(/\.xlsx$/.test(file), 'an .xlsx file is saved');
  const read = (code) => { try { return execFileSync('python', ['-I', '-c', code, file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n'); } catch { return null; } };
  const py = read('import sys,openpyxl;wb=openpyxl.load_workbook(sys.argv[1]);print(len(wb.sheetnames));print(wb.worksheets[0].cell(1,1).value)');
  // without openpyxl: the Python standard library opens the workbook package and reads sheet 1's first cell
  const zf = py ? null : read('import sys,zipfile,re;z=zipfile.ZipFile(sys.argv[1]);n=[x for x in z.namelist() if re.match(r"xl/worksheets/sheet\\d+\\.xml$",x)];print(len(n));print(re.search(r"<t>([^<]*)</t>",z.read("xl/worksheets/sheet1.xml").decode()).group(1))');
  const got = py || zf;
  if (got) ok(+got[0] === tiles && /Data date/.test(got[1]), (py ? 'openpyxl' : 'python zipfile (openpyxl not installed)') + ' reads ' + got[0] + ' sheets (one per widget), each with the data date header');
  else console.log('  - no python: the XLSX was not read back with an outside reader');
  await pg.click('[data-testid="dash-export-btn"]');

  console.log('export PNG: one image of the whole page (D13)');
  const style = pg.getByTestId('dash-style');
  if (await style.isHidden()) await pg.getByTestId('dash-more').click();
  await style.click();
  await pg.getByTestId('dash-style-name-A4').click();
  await pg.keyboard.press('Escape');
  await pg.locator('[data-testid="dash-grid"] [data-dstyle="A4"]').first().waitFor();
  await pg.click('[data-testid="dash-export-btn"]'); await pg.check('[data-testid="dash-x-png"]');
  const pngs = [], onDl = (d) => pngs.push(d); pg.on('download', onDl);
  await pg.click('[data-testid="dash-x-go"]'); await pg.waitForEvent('download', { timeout: 10000 }).catch(() => {}); await pg.waitForTimeout(1500); pg.off('download', onDl);
  ok(pngs.length === 1 && /\.png$/.test(pngs[0].suggestedFilename()), 'PNG: one file for the page, not one per tile (' + pngs.length + ' files)');
  if (pngs.length) {
    const pf = join(SHOT || mkdtempSync(join(tmpdir(), 'dshp-')), 'after-page-export.png'); await pngs[0].saveAs(pf);
    const buf = readFileSync(pf), gw = await pg.$eval('[data-testid="dash-grid"]', el => el.getBoundingClientRect().width), gh = await pg.$eval('[data-testid="dash-grid"]', el => el.getBoundingClientRect().height);
    const [pw, ph] = [buf.readUInt32BE(16), buf.readUInt32BE(20)];
    ok(buf.toString('latin1', 1, 4) === 'PNG' && Math.abs(pw - 2 * Math.ceil(gw)) <= 2 && ph >= 2 * Math.ceil(gh), 'the PNG is the whole grid at 2x (' + pw + ' x ' + ph + ')');
    // borders and fills inside a tile as on screen: a KPI cell's coloured left border and a tile's header rule (no text at either point)
    const pts = await pg.evaluate(() => {
      const g = document.querySelector('[data-testid="dash-grid"]').getBoundingClientRect(), at = (x, y) => [Math.round((x - g.left) * 2), Math.round((y - g.top + 30) * 2)];
      const kp = document.querySelector('[data-testid="dash-grid"] .dshb-kstrip .kp');
      const th = [...document.querySelectorAll('[data-testid="dash-grid"] section.dshb-tile .th')]
        .find(el => el.offsetHeight > 0 && parseFloat(getComputedStyle(el).borderBottomWidth) > 0);
      const k = kp && kp.getBoundingClientRect(), h = th?.getBoundingClientRect();
      const left = kp ? parseFloat(getComputedStyle(kp).borderLeftWidth) : 0;
      const bottom = th ? parseFloat(getComputedStyle(th).borderBottomWidth) : 0;
      return { kp: left > 0 ? at(k.left + left / 2, k.top + k.height / 2) : null,
        th: bottom > 0 ? at(h.left + h.width * 0.6, h.bottom - bottom / 2) : null };
    });
    const px = await pg.evaluate(async ([src, list]) => {
      const img = new Image(); img.src = src; await img.decode();
      const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const c = cv.getContext('2d'); c.drawImage(img, 0, 0);
      return list.map(p => (p ? [...c.getImageData(p[0], p[1], 1, 1).data].slice(0, 3) : null));
    }, ['data:image/png;base64,' + buf.toString('base64'), [pts.kp, pts.th]]);
    const inked = (c) => !!c && c.some(v => v < 245);
    ok(pts.kp && inked(px[0]), 'the page PNG draws the KPI cell border, as the screen (' + JSON.stringify(px[0]) + ')');
    ok(inked(px[1]), 'the page PNG draws the tile header rule (' + JSON.stringify(px[1]) + ')');
  }
  ok(await pg.locator('[data-testid="dash-x-svg"]').count() === 1, 'SVG stays one file per tile; each tile menu keeps its own PNG and SVG');
  await pg.click('[data-testid="dash-export-btn"]');

  console.log('present mode (DSH-008)');
  await pg.click('[data-testid="dash-present-btn"]');
  await pg.waitForSelector('[data-testid="dash-present"]');
  ok(await pg.locator('[data-testid="dash-present"] .dd').count() === 1 && await pg.locator('[data-testid="dash-present"] .dshb-grip').count() === 0, 'present mode keeps the data date and hides editing');
  await pg.waitForTimeout(500); await shot('after-present');
  await pg.keyboard.press('Escape');
  await pg.waitForSelector('[data-testid="dash-present"]', { state: 'detached' });
  ok(true, 'Esc leaves present mode');

  console.log('375 px');
  await pg.setViewportSize({ width: 375, height: 800 }); await pg.waitForTimeout(400);
  const over = await pg.$eval('[data-testid="dashboard"]', el => el.scrollWidth - el.clientWidth);
  ok(over <= 0, 'no horizontal scroll at 375 px (' + over + ' px over)');
  await shot('after-375');
  await pg.setViewportSize({ width: 1500, height: 1000 });

  console.log('viewer (DSH-006)');
  const back = async () => { await openTab(pg, 'Dashboard'); await pg.waitForSelector('[data-testid="dash-compose-bar"]'); await pg.click('[data-testid="dash-page-' + pageId + '"]'); await pg.waitForSelector('[data-testid="dash-board"]'); };
  await pg.evaluate(() => window.__wsApp.setState({ role: 'viewer' })); // the View preset opens the Gantt: come back to the page
  await back();
  await pg.waitForSelector('[data-testid="dash-lock"]');
  ok(await pg.isDisabled('[data-testid="dash-edit"]'), 'a viewer cannot edit (Edit is locked with the reason)');
  await pg.click('[data-testid="dash-f-wbs-Envelope"]');
  ok(await pg.getAttribute('[data-testid="dash-f-wbs-Envelope"]', 'aria-pressed') === 'true', 'filters still work for a viewer');
  await shot('after-viewer');
  await pg.click('[data-testid="dash-copy"]');
  await pg.waitForFunction(() => !document.querySelector('[data-testid="dash-edit"]').disabled);
  ok(await pg.evaluate(() => !!localStorage.getItem('solvarium.dash.personal.v1')), 'Make a personal copy: an editable copy in this browser');
  await pg.evaluate(() => window.__wsApp.setState({ role: 'planner' }));
  await back();
  ok(await pg.locator('[data-testid="dash-lock"]').count() === 0, 'a planner has no lock');

  console.log('personal copy for an editor too (DSH-006, D4): Shared / My copy, Reset to shared');
  const sharedN = () => pg.evaluate((id) => window.__wsApp.project.ext.DASH.boards.pages.find(p => p.id === id).widgets.length, pageId);
  const tilesN = () => pg.locator('[data-testid="dash-grid"] section.dshb-tile').count();
  const n0 = await sharedN();
  const view = async (k) => { if (await pg.locator('[data-testid="dash-view-' + k + '"]').isHidden()) await pg.click('[data-testid="dash-more"]'); await pg.click('[data-testid="dash-view-' + k + '"]'); };
  await pg.click('[data-testid="dash-more"]');
  ok(await pg.getAttribute('[data-testid="dash-view-shared"]', 'aria-pressed') === 'true', 'an editor opens the shared board; the Shared / My copy switch is under More (the toolbar stays one row)');
  await view('mine');
  await pg.waitForSelector('[data-testid="dash-lock"]');
  ok(await pg.getAttribute('[data-testid="dash-view-mine"]', 'aria-pressed') === 'true' && !(await pg.isDisabled('[data-testid="dash-edit"]')), 'My copy: the personal copy, editable');
  await pg.selectOption('[data-testid="dash-add-element"]', 'C25');
  await pg.waitForFunction((n) => document.querySelectorAll('[data-testid="dash-grid"] section.dshb-tile').length === n + 1, n0);
  ok(await sharedN() === n0, 'a widget added on My copy leaves the shared board unchanged (' + n0 + ' widgets)');
  await shot('after-personal-editor');
  await view('shared');
  ok(await tilesN() === n0, 'Shared shows the shared board again');
  await view('mine');
  ok(await tilesN() === n0 + 1, 'My copy keeps its edit');
  await pg.click('[data-testid="dash-reset-shared"]');
  await pg.waitForFunction((n) => document.querySelectorAll('[data-testid="dash-grid"] section.dshb-tile').length === n, n0);
  ok(await pg.locator('[data-testid="dash-reset-shared"]').count() === 1, 'Reset to shared: the copy is the shared board again, still My copy');
  await view('shared');
  ok(await pg.locator('[data-testid="dash-lock"]').count() === 0, 'back on the shared board');

  console.log('overview Edit / Reset (DSH-001) and drill-down (DSH-005)');
  await pg.click('[data-testid="dash-page-overview"]');
  await pg.click('[data-testid="dash-edit"]');
  await pg.waitForSelector('[data-testid="dash-board"] [data-testid="dash-el-ov-float"]');
  ok(await pg.locator('[data-testid="dash-overview"]').count() === 0, 'Edit turns the overview into the editable Project overview page');
  await pg.click('[data-testid="dash-menu-ov-float"]'); await pg.click('[data-testid="dash-values-ov-float"]');
  await pg.click('[data-testid="dash-table-ov-float"] button:text-is("0d (critical)")', { modifiers: ['Shift'] }); // DFS: a click cross-filters, Shift+click drills
  await pg.waitForSelector('[data-testid="dash-board"]', { state: 'detached' });
  ok(await pg.locator('[data-testid="dashboard"]').count() === 0, 'clicking the critical float bar opens the Gantt on those activities');
  await openTab(pg, 'Dashboard');
  await pg.click('[data-testid="dash-page-overview"]');
  await pg.click('[data-testid="dash-reset"]');
  await pg.waitForSelector('[data-testid="dash-overview"]');
  ok(true, 'Reset brings the fixed overview back');
} catch (e) { ok(false, 'threw: ' + e.message.split('\n')[0]); if (SHOT) await pg.screenshot({ path: join(SHOT, 'dash-failed.png') }).catch(() => {}); }
ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
