// F187 BIM workspace browser smoke (IFC / BIM 3D step 3, docs/roadmap/ifc-bim-3d.md, board BM12 in docs/design/ifc3d-canvas) in the
// workspace dev harness, light and dark, at 1024 px: ten ribbon tabs switch, a command not built is aria-disabled with its stage, the File menu
// shows the Exchange page, View > Workspace > Windows hides a dock, Reset Layout brings it back, Export Layout downloads a file that Import
// Layout reads back through the real file chooser, a foreign file is refused by name, keyboard reaches the tabs; no page or console errors,
// no horizontal overflow. Usage: UI_URL=http://localhost:33033 node scripts/test-f187-ui.mjs   (browser only: NOT_IN_CI in scripts/ci-suites.mjs)
import fs from 'node:fs';
import { chromium } from 'playwright';
import { frame } from './lib/ifc-frame.mjs';
import { IFC_WORKER_CSP } from '../../deploy/serve.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const W = '[data-ws-harness="F187"] ';
const T = (t) => W + `[data-testid="${t}"]`;

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] }); // software WebGL in headless runs
for (const scheme of ['light', 'dark']) {
  console.log(scheme);
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 900 }, colorScheme: scheme, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); if (!sessionStorage.getItem('f187-run')) { sessionStorage.setItem('f187-run', '1'); localStorage.removeItem('airl.ws.F187.layout'); } } catch { /* storage off */ } });
  const pg = await ctx.newPage(), errors = [];
  pg.on('pageerror', e => errors.push(e.message));
  // dev only: under the worker policy the Vite live-reload socket inside the IFC worker is refused; production serves no Vite client
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|^\[vite\] failed to connect to websocket/.test(m.text())) errors.push(m.text()); });
  try {
    await pg.goto(BASE + '/ws-harness.html?f=F187');
    await pg.waitForSelector(T('f187'), { timeout: 60000 });
    ok(await pg.locator(W + '.bim-rtabs [role="tab"]').count() === 10, 'ten ribbon tabs');
    ok(await pg.isVisible(T('bim-ribbon-manage')) && await pg.locator(W + '[data-testid="bim-ribbon-manage"] .bim-cmd').count() === 18, 'Manage tab first, 18 commands');
    const pi = pg.locator(T('bim-cmd-element-colors'));
    ok(await pi.getAttribute('aria-disabled') === 'true' && /stage B2 \(row BIM-171\)/.test(await pi.getAttribute('title')), 'a command not built is disabled with its stage and row');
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

    // step 3a: File > New from IFC opens the synthetic frame (scripts/lib/ifc-frame.mjs) through the real chooser and draws it
    if (fs.existsSync(new URL('../public/cadcraft/ifc/api.js', import.meta.url))) {
      // the engine worker answers with the production worker policy (deploy/serve.mjs), so wasm runs under it as it will live
      await pg.route(/\/ifc\.worker(-[\w-]+)?\.js/, async (route) => { const r = await route.fetch(); await route.fulfill({ response: r, headers: { ...r.headers(), 'content-security-policy': IFC_WORKER_CSP } }); });
      ok(await pg.getAttribute(T('bim-cmd-fit-to-bounds'), 'aria-disabled') === 'true', 'view tools wait for a model');
      await pg.click(T('bim-file'));
      const [c3] = await Promise.all([pg.waitForEvent('filechooser'), pg.click(T('bim-menu-new-from-ifc'))]);
      await c3.setFiles({ name: 'bad.ifc', mimeType: 'application/octet-stream', buffer: Buffer.from("ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4X1'));\nENDSEC;") });
      await pg.waitForSelector(T('bim-err'));
      ok(/bad\.ifc not opened: unsupported schema IFC4X1/.test(await pg.textContent(T('bim-err'))), 'an unsupported schema is refused by name, nothing drawn');
      const [c4] = await Promise.all([pg.waitForEvent('filechooser'), pg.click(T('bim-open-ifc'))]);
      await c4.setFiles({ name: 'frame.ifc', mimeType: 'application/octet-stream', buffer: Buffer.from(frame('IFC4')) });
      await pg.waitForFunction((s) => Number(document.querySelector(s)?.dataset.tris) > 0, W + '[data-testid="bim-3d"]', { timeout: 60000 });
      ok(await pg.locator(T('bim-err')).count() === 0 && /frame\.ifc, 1 elements/.test(await pg.getAttribute(T('bim-canvas'), 'aria-label')), 'the wall is drawn with WebGL, error cleared');
      ok(/Apache-2\.0/.test(await pg.textContent(T('bim-credit'))), 'the engine licence credit shows with the model');
      ok(pg.workers().some(x => /ifc\.worker/.test(x.url())) && !(await pg.evaluate(() => performance.getEntriesByType('resource').some(e => /cadcraft\/ifc\/api\.js/.test(e.name)))), 'the engine runs in its worker (under the worker policy), never on the page');
      const v3 = T('bim-3d');
      await pg.click(T('bim-cmd-predefined-views')); await pg.click(T('bim-view3d-top'));
      ok(await pg.getAttribute(v3, 'data-view') === 'Top', 'Predefined Views > Top');
      const cb = await pg.locator(T('bim-canvas')).boundingBox();
      await pg.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2); await pg.mouse.down(); await pg.mouse.move(cb.x + cb.width / 2 + 80, cb.y + cb.height / 2 + 30, { steps: 5 }); await pg.mouse.up();
      ok(await pg.getAttribute(v3, 'data-view') === '', 'a left drag orbits the camera off the named view');
      await pg.click(T('bim-cmd-fit-to-bounds'));
      ok(await pg.getAttribute(v3, 'data-view') === 'Fit', 'Fit to Bounds');
      await pg.mouse.click(cb.x + cb.width / 2, cb.y + cb.height / 2);
      await pg.waitForSelector(T('bim-msg') + ':has-text("selected")');
      ok(/Element #40 selected/.test(await pg.textContent(T('bim-msg'))), 'a click on the wall picks it');
      await pg.click(T('bim-cmd-render-mode')); await pg.click(T('bim-render-wireframe'));
      ok(await pg.getAttribute(v3, 'data-render') === 'Wireframe', 'Render Mode > Wireframe');
      await pg.click(T('bim-cmd-opacity')); await pg.fill(T('bim-opacity'), '40');
      ok(await pg.getAttribute(v3, 'data-opacity') === '40', 'Opacity 40 %');
      await pg.click(T('bim-cmd-pan'));
      ok(await pg.getAttribute(T('bim-cmd-pan'), 'aria-pressed') === 'true' && await pg.getAttribute(v3, 'data-mode') === 'pan', 'Pan mode pressed');
      await pg.focus(T('bim-canvas')); await pg.keyboard.press('Home');
      ok(await pg.getAttribute(v3, 'data-view') === 'Isometric', 'keyboard: Home on the view is Isometric');
      ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no overflow with the model open');

      // step 4: Building Explorer and Properties on the two-wall frame (type, system), linked to the 3D selection
      await pg.click(T('bim-tab-view')); await pg.click(T('bim-cmd-reset-layout'));
      await pg.click(T('bim-file'));
      const [c5] = await Promise.all([pg.waitForEvent('filechooser'), pg.click(T('bim-menu-new-from-ifc'))]);
      await c5.setFiles({ name: 'two-walls.ifc', mimeType: 'application/octet-stream', buffer: Buffer.from(frame('IFC4', { more: true })) });
      await pg.waitForSelector(T('bim-be-tree'));
      const rowsN = () => pg.getAttribute(T('bim-be-tree'), 'data-rows').then(Number);
      ok(await pg.isVisible(T('bim-be-row-wall')) && /\(2\)/.test(await pg.textContent(T('bim-be-row-wall'))), 'Elements tab: category Wall (2)');
      ok(await pg.textContent(T('bim-props-body')).then(t => /Select an element/.test(t)), 'Properties asks for a selection');
      await pg.click(T('bim-be-expand'));
      ok(await rowsN() === 5, 'Expand all: Structure > Wall > Basic Wall 200 > Wall A, Wall B');
      await pg.click(T('bim-be-row-wall-a'));
      await pg.waitForSelector(T('bim-props-body') + ' :text("REI60")');
      ok(/Pset_WallCommon/.test(await pg.textContent(T('bim-props-body'))) && /Qto_WallBaseQuantities/.test(await pg.textContent(T('bim-props-body'))), 'a row click shows its property and quantity sets');
      ok(await pg.getAttribute(T('bim-be-row-wall-a'), 'aria-selected') === 'true' && /Element #40 selected/.test(await pg.textContent(T('bim-msg'))), 'the row is selected in the tree and the status says so');
      await pg.click(T('bim-be-row-wall-b') + ' [data-testid="bim-be-dot"]');
      ok(await pg.getAttribute(T('bim-be-row-wall-b'), 'data-dot') === 'hidden' && await pg.getAttribute(T('bim-be-row-wall'), 'data-dot') === 'partial', 'dot: Wall B hidden, Wall partly visible');
      await pg.click(T('bim-be-show'));
      ok(await pg.getAttribute(T('bim-be-row-wall-b'), 'data-dot') === 'hidden', 'Show acts on the selection (Wall A) only');
      await pg.click(T('bim-be-row-wall'));
      ok(/2 elements selected: select one/.test(await pg.textContent(T('bim-props-body'))), 'a category selects its elements; properties ask for one');
      await pg.click(T('bim-be-isolate'));
      ok(await pg.getAttribute(T('bim-be-row-wall'), 'data-dot') === 'visible', 'Isolate the category: both walls visible');
      await pg.fill(T('bim-be-filter'), 'wall b');
      ok(await rowsN() === 4, 'filter keeps Wall B and its parents');
      await pg.fill(T('bim-be-filter'), '');
      await pg.click(T('bim-be-tab-spatial-structure'));
      ok(await pg.isVisible(T('bim-be-row-synthetic-project')), 'Spatial Structure tab from the project');
      await pg.click(T('bim-be-tab-systems')); await pg.click(T('bim-be-expand'));
      ok(await pg.isVisible(T('bim-be-row-partition-system')) && await rowsN() === 3, 'Systems tab: Partition system > Wall A');
      await pg.click(T('bim-be-tab-workset-structure'));
      ok(/no worksets/.test(await pg.textContent(T('bim-be-empty'))), 'Workset Structure says why it is empty');
      await pg.click(T('bim-be-tab-elements')); await pg.click(T('bim-be-collapse'));
      await pg.focus(T('bim-be-tree')); await pg.keyboard.press('Home'); await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('Enter');
      ok(/2 elements selected/.test(await pg.textContent(T('bim-msg'))), 'keyboard: Home, Right opens, Down, Enter selects the category');
      await pg.click(T('bim-be-collapse'));
      await pg.click(T('bim-cmd-predefined-views')); await pg.click(T('bim-view3d-front'));
      const cb2 = await pg.locator(T('bim-canvas')).boundingBox();
      await pg.click(T('bim-cmd-navigation-mode'));
      await pg.mouse.click(cb2.x + cb2.width / 2, cb2.y + cb2.height / 2);
      await pg.waitForSelector(T('bim-msg') + ':has-text("Element #")');
      const picked = (await pg.textContent(T('bim-msg'))).match(/#(\d+)/)[1];
      const row = picked === '40' ? 'bim-be-row-wall-a' : 'bim-be-row-wall-b';
      ok(await pg.isVisible(T(row)) && await pg.getAttribute(T(row), 'aria-selected') === 'true', 'a 3D pick opens the tree to the element and selects it (#' + picked + ')');
      ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no overflow with the explorer open');

      // step 4, rest: title, Project Information, Rename Project, Find Elements, the explorer menu, Lock, Settings (dialogs portal to <body>)
      const D = (t) => `[data-testid="${t}"]`;
      ok(await pg.textContent(T('bim-title')) === 'Synthetic project : two-walls.ifc', 'title: BIM project : model file');
      await pg.click(T('bim-tab-manage')); await pg.click(T('bim-cmd-project-information'));
      ok(/two-walls\.ifc/.test(await pg.textContent(D('bim-info-body'))), 'Project Information > General names the source');
      await pg.click(D('bim-info-statistics'));
      const stats = await pg.textContent(D('bim-info-body'));
      ok(/Elements2/.test(stats) && /Buildings \/ storeys1 \/ 1/.test(stats) && /Systems1/.test(stats), 'Statistics: 2 elements, 1 building, 1 storey, 1 system');
      await pg.keyboard.press('Escape');
      ok(await pg.locator(D('bim-info')).count() === 0, 'Escape closes the dialog');
      await pg.click(T('bim-cmd-rename-project'));
      await pg.fill(D('bim-rename-input'), '  ');
      ok(await pg.getAttribute(D('bim-rename-ok'), 'aria-disabled') === 'true', 'Rename: an empty name is refused');
      await pg.fill(D('bim-rename-input'), 'Tower A'); await pg.click(D('bim-rename-ok'));
      ok(await pg.textContent(T('bim-title')) === 'Tower A : two-walls.ifc', 'Rename Project changes the title');
      await pg.click(T('bim-tab-selection')); await pg.click(T('bim-cmd-find-elements'));
      await pg.fill(D('bim-find-value'), 'wall b'); await pg.click(D('bim-find-go'));
      await pg.waitForSelector(D('bim-find-res'));
      ok(/1 found/.test(await pg.textContent(D('bim-find-res'))) && /Element #45 selected/.test(await pg.textContent(T('bim-msg'))), 'Find by name selects Wall B in every view');
      await pg.click(D('bim-find-new'));
      await pg.selectOption(D('bim-find-field'), 'Property'); await pg.fill(D('bim-find-prop'), 'FireRating'); await pg.selectOption(D('bim-find-op'), 'equals'); await pg.fill(D('bim-find-value'), 'REI60');
      await pg.click(D('bim-find-go')); await pg.waitForSelector(D('bim-find-res') + ':has-text("1 found")');
      ok(/Element #40 selected/.test(await pg.textContent(T('bim-msg'))), 'Find by property value (worker) selects Wall A');
      await pg.keyboard.press('Escape');
      await pg.click(T('bim-be-expand'));
      await pg.click(T('bim-be-row-wall-b'), { button: 'right' });
      ok(await pg.isVisible(D('bim-be-menu')), 'right-click opens the node menu');
      await pg.click(D('bim-be-m-zoom-to'));
      ok(await pg.getAttribute(T('bim-3d'), 'data-view') === 'Zoom To', 'Zoom To frames the element');
      await pg.click(T('bim-be-row-wall'), { button: 'right' }); await pg.click(D('bim-be-m-hide'));
      ok(await pg.getAttribute(T('bim-be-row-wall'), 'data-dot') === 'hidden', 'menu Hide');
      await pg.click(T('bim-be-row-wall'), { button: 'right' }); await pg.click(D('bim-be-m-show'));
      ok(await pg.getAttribute(T('bim-be-row-wall'), 'data-dot') === 'visible', 'menu Show');
      await pg.focus(T('bim-be-tree')); await pg.keyboard.press('Shift+F10');
      ok(await pg.isVisible(D('bim-be-menu')) && await pg.evaluate(() => document.activeElement && document.activeElement.getAttribute('role') === 'menuitem'), 'Shift+F10 opens the menu with focus on its first item');
      await pg.keyboard.press('Escape');
      ok(await pg.locator(D('bim-be-menu')).count() === 0, 'Escape closes the menu');
      await pg.click(T('bim-be-row-wall-a')); await pg.click(T('bim-be-lock'));
      ok(await pg.isVisible(T('bim-be-row-wall-a') + ' ' + D('bim-be-locked')), 'Lock marks the row');
      await pg.click(T('bim-cmd-predefined-views')); await pg.click(T('bim-view3d-front')); await pg.click(T('bim-cmd-navigation-mode'));
      const cb3 = await pg.locator(T('bim-canvas')).boundingBox();
      await pg.mouse.click(cb3.x + cb3.width / 2, cb3.y + cb3.height / 2);
      await pg.waitForSelector(T('bim-msg') + ':has-text("Element #45")');
      ok(true, 'a click passes through the locked Wall A to Wall B');
      await pg.mouse.move(cb3.x + cb3.width / 2 + 3, cb3.y + cb3.height / 2 + 3);
      await pg.waitForSelector(T('bim-tip'));
      ok(/Wall A · IfcWall/.test(await pg.textContent(T('bim-tip'))), 'tooltip names the element under the pointer');
      await pg.click(T('bim-tab-settings')); await pg.click(T('bim-cmd-units'));
      await pg.selectOption(D('bim-set-system'), 'Imperial'); await pg.click(D('bim-set-ok'));
      await pg.click(T('bim-be-row-wall-a'));
      await pg.waitForSelector(T('bim-props-body') + ' :text("13.12 ft")');
      ok(/84\.76 ft³/.test(await pg.textContent(T('bim-props-body'))), 'Units: Imperial shows 13.12 ft and 84.76 ft³');
      await pg.click(T('bim-cmd-viewport-settings')); await pg.selectOption(D('bim-set-background'), 'Dark'); await pg.click(D('bim-set-ok'));
      ok(/bg-dark/.test(await pg.getAttribute(T('bim-3d'), 'class')), 'Viewport Settings: dark background');
      await pg.click(T('bim-cmd-units')); await pg.selectOption(D('bim-set-system'), 'Metric'); await pg.click(D('bim-set-ok'));
      await pg.click(T('bim-cmd-viewport-settings')); await pg.selectOption(D('bim-set-background'), 'Gradient'); await pg.click(D('bim-set-ok'));

      // step 5 (BM05): Schedule Editor bottom dock, link / unlink, both-way highlight, Link by Rule
      ok(await pg.isVisible(T('bim-se')) && /0 of 2 elements linked/.test(await pg.textContent(T('bim-se-sum'))), 'Schedule Editor lists the activities; nothing linked yet');
      const first = pg.locator(W + '[data-testid^="bim-se-row-"]').first(), actId = (await first.getAttribute('data-act'));
      ok(await pg.getAttribute(T('bim-se-link'), 'aria-disabled') === 'true', 'Link Selection is off until a task and elements are chosen');
      await first.click();
      ok(await first.getAttribute('aria-selected') === 'true', 'a click picks the task');
      await pg.click(T('bim-be-row-wall-a')); await pg.click(T('bim-se-link'));
      ok(/1 of 2 elements linked/.test(await pg.textContent(T('bim-se-sum'))) && await pg.textContent(T('bim-se-n-' + actId)) === '1', 'Link Selection links Wall A to the task');
      ok(/hl/.test(await first.getAttribute('class') || ''), 'the selected element marks its task (element to task)');
      await pg.click(T('bim-be-row-wall-b')); await first.click();
      ok(/Element #40 selected/.test(await pg.textContent(T('bim-msg'))) && await pg.getAttribute(T('bim-be-row-wall-a'), 'aria-selected') === 'true', 'a task click selects its elements in the tree and 3D (task to element)');
      await first.focus(); await pg.keyboard.press('Enter');
      ok(await first.getAttribute('aria-selected') === 'true', 'a task row works from the keyboard');
      await pg.click(T('bim-se-unlink'));
      ok(/0 of 2 elements linked/.test(await pg.textContent(T('bim-se-sum'))) && !(await pg.textContent(T('bim-se-n-' + actId))), 'Unlink');
      await pg.click(T('bim-se-rule'));
      ok(await pg.isVisible(D('bim-rule-preview')) && await pg.locator(D('bim-rule-preview') + ' tr').count() > 0, 'Link by Rule shows a preview with every activity');
      await pg.selectOption(D('bim-rule-field1'), 'Element name'); await pg.click(D('bim-rule-two'));
      ok(await pg.locator(D('bim-rule-c2')).count() === 0, 'the second condition can be turned off');
      await pg.keyboard.press('Escape');
      ok(await pg.locator(D('bim-rule')).count() === 0 && /0 of 2/.test(await pg.textContent(T('bim-se-sum'))), 'Cancel leaves the links as they were');
      await pg.fill(T('bim-se-find'), actId);
      ok(await pg.locator(W + '[data-testid^="bim-se-row-"]').count() >= 1 && await first.isVisible(), 'Find In narrows the task list');
      await pg.fill(T('bim-se-find'), '');
    } else console.log('  skip 3D: no app/public/cadcraft (node scripts/build-cadcraft.mjs)');
  } catch (e) { ok(false, 'crashed: ' + (e.stack || e)); }
  ok(errors.length === 0, 'no page or console errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}
await browser.close();
console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
