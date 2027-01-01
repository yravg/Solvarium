// UI smoke for the workspace foundation (W1): Project Window (U01) from the header, Projects home and F2; search + Enter; favourites;
// planned and role-gated entries; dockable windows (U02): drag to a dock hint with the snap preview, magnetic guide, tab group,
// maximise / restore / minimise / close, Esc, keyboard snap; layout kept on reload; Reset; View menu and status bar (F02); rail pin
// by drag; lazy window props, load failure and Retry through temporary descriptors registered on the dev server.
// Usage: node scripts/test-ws-w1-ui.mjs   (dev server: npx vite --port 33101, UI_URL=http://localhost:33101; SHOT_DIR=... keeps screenshots)
import { chromium } from 'playwright';

import { openTab, activeTab } from './nav-lib.mjs';
import { seedReturningPlanner } from './lib/returning-planner.ts';
const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.SHOT_DIR || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const shot = (pg, n) => (SHOTS ? pg.screenshot({ path: SHOTS + '/ws-w1-' + n + '.png' }) : null);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
const pg = await ctx.newPage();
await seedReturningPlanner(pg);
const errors = [];
pg.on('pageerror', e => { if (!/chunk missing/.test(e.message)) errors.push(e.message); }); // the F98 probe fails on purpose (React dev reports caught errors)
await pg.goto(new URL('/demo#p=DEMO-RIV&tab=gantt', BASE).href);
await pg.waitForSelector('.gtop');
await pg.waitForSelector('[data-testid="ws-status"]', { timeout: 30000 });
await pg.getByTestId('gt-row-A2').waitFor();
// the four-panel frame docks the navigator and inspector beside the centre and leaves the window zones too narrow for the half / dock geometry below: close both panels
await pg.evaluate(async () => { const P = (await import('/src/workspace/logic/panels.js')).getPanels(); P.patch('nav', { open: false }); P.patch('insp', { open: false }); });

const win = (k) => pg.locator('[data-testid="ws-win-' + k + '"]');
const layerBox = () => pg.locator('[data-testid="ws-layer"]').boundingBox();
async function grabTitle(k) {
  const b = await win(k).locator('.ws-title').first().boundingBox();
  const x = b.x + 12, y = b.y + b.height / 2;
  await pg.mouse.move(x, y); await pg.mouse.down(); await pg.mouse.move(x + 12, y + 8, { steps: 3 });
  return { x, y };
}
async function dragTitleTo(k, tx, ty, during) {
  await grabTitle(k);
  await pg.mouse.move(tx, ty, { steps: 10 });
  if (during) await during();
  await pg.mouse.up();
  await pg.waitForTimeout(150);
}
const rectOf = async (k) => win(k).boundingBox();
const viewMenu = pg.getByTestId('oe-menu-view');
const optionE = await viewMenu.isVisible();
const view = async () => {
  if (optionE) await viewMenu.press('ArrowDown');
  else await pg.getByTestId('ws-view-toggle').click();
  await pg.getByTestId(optionE ? 'oe-dropdown-view' : 'ws-view-menu').waitFor();
};
const viewItem = (current, legacy) => pg.getByTestId(optionE ? current : legacy);

try {
  // ---- U01 opens from the header, lists everything, searches ----
  await view(); await viewItem('oe-item-f-U01', 'ws-pw-open').click();
  await pg.waitForSelector('[data-testid="pw"]');
  ok(await win('U01').getAttribute('role') === 'dialog' && await win('U01').getAttribute('data-mode') === 'float', 'header button opens the Project Window as a floating window');
  ok(await pg.locator('[data-testid^="pw-cat-"]').count() === 17, '17 groups');
  await pg.click('[data-testid="pw-fold-cost"]');
  ok(await pg.locator('[data-testid="pw-entry-F32"]').count() === 0 && await pg.getAttribute('[data-testid="pw-fold-cost"]', 'aria-expanded') === 'false', 'a group folds');
  await pg.fill('[data-testid="pw-search"]', 'cost components');
  ok(await pg.locator('[data-testid="pw-entry-F32"]').count() === 1, 'a search reaches into a folded group');
  await pg.fill('[data-testid="pw-search"]', '');
  await pg.click('[data-testid="pw-fold-cost"]');
  await pg.click('[data-testid="pw-nav-calendars"]');
  ok(await pg.locator('[data-testid^="pw-cat-"]').count() === 1, 'the group column shows one group');
  await pg.click('[data-testid="pw-nav-all"]');
  ok(await pg.locator('.pw-gh svg').count() === 17, 'every group head has its icon');
  const nEntries = await pg.locator('[data-testid^="pw-entry-"]').count();
  ok(nEntries >= 87, 'every catalog entry is listed (' + nEntries + ')');
  ok(await pg.locator('[data-testid^="pw-entry-"][data-state="planned"]').count() === 0 && await pg.getAttribute('[data-testid="pw-entry-F28"]', 'aria-disabled') !== 'true', 'no screen is planned any more: every entry is built and enabled');
  await pg.click('[data-testid="pw-entry-F28"]');
  await win('F28').waitFor({ timeout: 5000 });
  ok(await win('F28').count() === 1, 'a built entry opens as a window');
  await pg.click('[data-testid="ws-close-F28"]');
  ok(/Calculation|day grid|Spider|P6/i.test(await pg.innerText('[data-testid="pw-stamp"]')), 'health strip carries the calculation stamp');
  await shot(pg, '01-project-window');
  await pg.click('[data-testid="pw-star-F02"]');
  ok(await pg.locator('[data-testid="pw-favs"] [data-testid="pw-chip-F02"]').count() === 1, 'star pins an entry to Favourites');
  await pg.click('[data-testid="pw-role-viewer"]');
  ok(await pg.isVisible('[data-testid="pw-preview-note"]'), 'role preview: viewer note shown');
  await pg.click('[data-testid="pw-role-planner"]');
  await pg.fill('[data-testid="pw-search"]', 'windows and layouts');
  ok(/match/.test(await pg.innerText('[data-testid="pw-count"]')) && await pg.locator('[data-testid="pw-entry-U02"] mark').count() === 1, 'search filters and highlights the match');
  ok(await pg.locator('[data-testid="pw-entry-U02"].sel').count() === 1, 'the first openable hit is marked for Enter');
  await pg.press('[data-testid="pw-search"]', 'Enter');
  await win('U02').waitFor();
  ok(await win('U02').isVisible(), 'Enter opens the first hit as a window');
  ok(await pg.locator('[data-testid="pw-recent"] [data-testid="pw-chip-U02"]').count() === 1, 'it shows up in Recent');

  // ---- dock by dragging U02 onto the right dock hint; preview + hints while dragging ----
  const L = await layerBox();
  let sawHints = false, sawPreview = '';
  await dragTitleTo('U02', L.x + L.width - 28, L.y + L.height / 2, async () => {
    sawHints = await pg.locator('[data-testid="ws-hint-right"]').count() === 1;
    sawPreview = await pg.locator('[data-testid="ws-snap-preview"]').getAttribute('data-kind').catch(() => '');
    await shot(pg, '02-drag-dock-right');
  });
  ok(sawHints && sawPreview === 'dock', 'while dragging: dock hints and the dock preview (' + sawPreview + ')');
  ok(await pg.locator('[data-testid="ws-dock-right"] [data-testid="ws-win-U02"]').count() === 1, 'dropped on the right hint: U02 is docked right');

  // ---- free float (Spider style): F02 dragged near the left workspace edge stays where it is dropped, then over the header rows ----
  await pg.click('[data-testid="pw-chip-F02"]');
  await win('F02').waitFor(); await pg.waitForTimeout(400); // the open animation scales the frame: measure once it settles
  const r = await rectOf('F02');
  const g0 = await grabTitle('F02');
  await pg.mouse.move(L.x + 5 + (g0.x - r.x), L.y + 60, { steps: 10 }); // near the top: well clear of the left dock hint at mid-height
  const sawPreview2 = await pg.locator('[data-testid="ws-snap-preview"]').count() > 0;
  await shot(pg, '03-free-float');
  await pg.mouse.up(); await pg.waitForTimeout(150);
  ok(!sawPreview2, 'near the workspace edge: no snap preview');
  const fx = (await rectOf('F02')).x;
  ok(fx - L.x >= 2 && fx - L.x <= 7, 'released: the window stays near 5 px from the edge, not pulled onto it (no magnetism; x ' + Math.round(fx - L.x) + ')');
  const r2 = await rectOf('F02'), g1 = await grabTitle('F02');
  await pg.mouse.move(g1.x, 4 + (g1.y - r2.y), { steps: 10 });
  await pg.mouse.up(); await pg.waitForTimeout(150);
  ok((await rectOf('F02')).y < L.y - 20, 'a float moves over the header rows');
  const onTop = await pg.evaluate(() => { const t = document.querySelector('[data-testid="ws-win-F02"] .ws-title').getBoundingClientRect(); const el = document.elementFromPoint(t.left + 30, t.top + t.height / 2); return !!(el && el.closest('[data-testid="ws-win-F02"]')); });
  ok(onTop, 'over the header the float is on top (its title takes the click)');

  // ---- tab group: drop F02 onto the docked U02 title ----
  const tb = await win('U02').locator('.ws-title').boundingBox();
  await dragTitleTo('F02', tb.x + tb.width / 2 - 40, tb.y + tb.height / 2);
  ok(await pg.locator('[data-testid="ws-dock-right"] [data-testid="ws-tab-F02"]').count() === 1 && await pg.locator('[data-testid="ws-dock-right"] [data-testid="ws-tab-U02"]').count() === 1, 'dropping on a title makes a tab group');
  // keyboard: Alt+Shift+Left snaps the focused float (the Project Window) to the left half, which uncovers the right dock
  await win('U01').locator('.ws-title').click({ position: { x: 20, y: 10 } });
  await pg.keyboard.press('Alt+Shift+ArrowLeft');
  await pg.waitForTimeout(150);
  const half = await rectOf('U01');
  ok(Math.abs(half.x - L.x) <= 1 && Math.abs(half.width - L.width / 2) <= 2, 'Alt+Shift+Left snaps to the left half');
  await pg.click('[data-testid="ws-tab-U02"]');
  await pg.waitForSelector('[data-testid="wm"]', { state: 'visible' }); await pg.waitForSelector('[data-testid="shell"]', { state: 'hidden' }); // the tab swaps the window after a render, not inside the click
  ok(await pg.isVisible('[data-testid="wm"]') && !(await pg.isVisible('[data-testid="shell"]')), 'clicking a tab shows that window');
  await shot(pg, '04-tab-group');

  // ---- dock splitter, tab tear-off, middle-click close, focus by number ----
  const dockW0 = (await pg.locator('[data-testid="ws-dock-right"]').boundingBox()).width;
  const sp = await pg.locator('[data-testid="ws-dock-right"] .ws-split').boundingBox();
  await pg.mouse.move(sp.x + 3, sp.y + sp.height / 2); await pg.mouse.down(); await pg.mouse.move(sp.x - 97, sp.y + sp.height / 2, { steps: 6 }); await pg.mouse.up();
  await pg.waitForTimeout(150);
  ok(Math.abs((await pg.locator('[data-testid="ws-dock-right"]').boundingBox()).width - dockW0 - 100) <= 3, 'dragging the dock splitter resizes the docked zone');
  const tabF02 = await pg.locator('[data-testid="ws-tab-F02"]').boundingBox();
  await pg.mouse.move(tabF02.x + 20, tabF02.y + 10); await pg.mouse.down();
  await pg.mouse.move(tabF02.x - 300, tabF02.y + 260, { steps: 12 });
  const tearPreview = await pg.locator('[data-testid="ws-ghost"]').count();
  await pg.mouse.up(); await pg.waitForTimeout(150);
  ok(tearPreview === 1 && await win('F02').getAttribute('data-mode') === 'float' && await pg.locator('[data-testid="ws-dock-right"] [data-testid="ws-win-U02"]').count() === 1, 'dragging a tab out tears it off into a float (ghost while dragging), the rest stays docked');
  await pg.keyboard.press('Control+Alt+1');
  await pg.waitForTimeout(100);
  ok(await win('U02').evaluate(e => e.classList.contains('focused')), 'Ctrl+Alt+1 focuses the first window (the docked one)');
  // join F02 back as a tab, then middle-click its tab to close it
  const tb2 = await win('U02').locator('.ws-title').boundingBox();
  await dragTitleTo('F02', tb2.x + tb2.width / 2 - 40, tb2.y + tb2.height / 2);
  await pg.locator('[data-testid="ws-tab-F02"]').click({ button: 'middle' });
  await pg.waitForTimeout(100);
  ok(!(await win('F02').count()) && !(await pg.locator('[data-testid="ws-tab-F02"]').count()), 'middle-click closes a tab');
  await pg.click('[data-testid="pw-chip-F02"]'); // back for the reload check below
  await win('F02').waitFor();
  const tb3 = await win('U02').locator('.ws-title').boundingBox();
  await dragTitleTo('F02', tb3.x + tb3.width / 2 - 40, tb3.y + tb3.height / 2);

  // ---- maximise / restore / minimise / close the Project Window ----
  await pg.click('[data-testid="ws-max-U01"]');
  ok(await win('U01').getAttribute('data-mode') === 'max', 'maximise');
  await pg.click('[data-testid="ws-max-U01"]');
  ok(await win('U01').getAttribute('data-mode') === 'float', 'restore');
  await pg.click('[data-testid="ws-min-U01"]');
  ok(!(await win('U01').isVisible()) && await pg.isVisible('[data-testid="ws-restore-U01"]'), 'minimise to the tray');
  await pg.click('[data-testid="ws-restore-U01"]');
  ok(await win('U01').isVisible(), 'restore from the tray');


  // ---- layout survives a reload ----
  await pg.reload();
  await pg.waitForSelector('[data-testid="ws-status"]', { timeout: 30000 });
  await win('U01').waitFor();
  ok(await pg.locator('[data-testid="ws-dock-right"] [data-testid="ws-tab-F02"]').count() === 1 && await win('U01').isVisible(), 'reload keeps the layout (docked tab group + float)');
  await pg.waitForSelector('[data-testid="pw-favs"]'); // the window body is a lazy chunk: wait for it
  ok(await pg.locator('[data-testid="pw-favs"] [data-testid="pw-chip-F02"]').count() === 1, 'favourites persist');
  await shot(pg, '05-after-reload');

  // ---- Esc closes the focused float; F2 opens the Project Window again ----
  await win('U01').locator('.ws-title').click({ position: { x: 20, y: 10 } });
  await pg.keyboard.press('Escape');
  ok(!(await win('U01').count()), 'Esc closes the focused floating window');
  await pg.keyboard.press('F2');
  await win('U01').waitFor();
  ok(await win('U01').isVisible(), 'F2 opens the Project Window');

  // ---- drag an entry onto the left rail to pin it ----
  await pg.locator('[data-testid="pw-entry-U02"]').scrollIntoViewIfNeeded(); // the entry sits under the viewport edge in the 900 px window: a drag started there never begins
  const src = await pg.locator('[data-testid="pw-entry-U02"]').boundingBox();
  await pg.mouse.move(src.x + 40, src.y + 10); await pg.mouse.down(); await pg.mouse.move(src.x + 60, src.y + 20, { steps: 4 });
  const slot = pg.locator('[data-testid="ws-rail-slot"]');
  await slot.waitFor({ timeout: 3000 }).catch(() => {});
  const sb = await slot.boundingBox().catch(() => null);
  if (sb) { await pg.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2, { steps: 8 }); }
  await pg.mouse.up(); await pg.waitForTimeout(200);
  ok(!!sb && await pg.locator('[data-testid="ws-rail-pin-U02"]').count() === 1, 'dragging an entry onto the rail pins it');
  await shot(pg, '06-rail-pin');

  // ---- View menu + status bar (F02) ----
  await view();
  ok(await viewItem('oe-item-view-win-U01', 'ws-view-open:U01').isVisible(), 'View menu lists the open windows');
  await shot(pg, '07-view-menu');
  await viewItem('oe-item-view-p-status', 'ws-view-panel:status').click();
  ok(!(await pg.isVisible('[data-testid="ws-status"]')) && await pg.isVisible('[data-testid="app-version"]'), 'View > Status bar hides the status bar (version strip stays)');
  await view(); await viewItem('oe-item-view-p-status', 'ws-view-panel:status').click();
  ok(await pg.isVisible('[data-testid="ws-status"]') && /selected/.test(await pg.innerText('[data-testid="ws-sb-sel"]')), 'and shows it again with the selection count');
  ok(/There are \d+ activities in the project/.test(await pg.title()), 'window title carries the activity count: ' + await pg.title());

  // ---- lazy windows: props reach the window, a failing chunk shows Retry (temporary descriptors, dev server only) ----
  const hasHook = await pg.evaluate(() => !!window.__wsApp);
  ok(hasHook, 'dev hook present');
  if (hasHook) {
    await pg.evaluate(() => {
      const R = window.__wsReact, app = window.__wsApp;
      window.__wsTries = 0;
      app.wsRegister({ id: 'F97', name: 'Probe window', category: 'help', state: 'available', minRole: 'viewer', singleton: true, keywords: [], size: { w: 420, h: 260 }, dock: null,
        load: () => Promise.resolve({ default: ({ props, win }) => R.createElement('div', { 'data-testid': 'probe', 'data-key': win.key }, props.msg || '') }) });
      app.wsRegister({ id: 'F98', name: 'Broken window', category: 'help', state: 'available', minRole: 'viewer', singleton: true, keywords: [], size: { w: 420, h: 260 }, dock: null,
        load: () => { window.__wsTries++; return Promise.reject(new Error('chunk missing')); } });
      app.wsRegister({ id: 'F96', name: 'Admin only', category: 'help', state: 'available', minRole: 'admin', singleton: true, keywords: [], size: { w: 420, h: 260 }, load: () => Promise.resolve({ default: () => null }) });
      app.wsOpen('F97', { msg: 'hello' }, 'float'); // as a float: on Home a plain open goes to the work pane, under the Project shell float
    });
    await pg.waitForSelector('[data-testid="probe"]');
    ok(await pg.innerText('[data-testid="probe"]') === 'hello', 'props reach the lazy window');
    await pg.evaluate(() => window.__wsApp.wsOpen('F97', { msg: 'again' }, 'float'));
    await pg.waitForTimeout(100);
    ok(await pg.locator('[data-testid="probe"]').count() === 1 && await pg.innerText('[data-testid="probe"]') === 'again', 'singleton: opening again re-uses the window with the new props');
    await pg.evaluate(() => window.__wsApp.wsOpen('F98', null, 'float'));
    await pg.waitForSelector('[data-testid="ws-failed-F98"]');
    ok(/chunk missing/.test(await pg.innerText('[data-testid="ws-failed-F98"]')), 'a failing window shows the error');
    await pg.click('[data-testid="ws-retry-F98"]');
    await pg.waitForTimeout(200);
    ok(await pg.evaluate(() => window.__wsTries) >= 2, 'Retry loads the chunk again');
    const r96 = await pg.evaluate(() => window.__wsApp.wsOpen('F96'));
    ok(!r96.ok && /admin/.test(r96.error) && await pg.isVisible('[data-testid="toast"]'), 'a role-gated feature does not open; the toast says why');
    ok(await pg.getAttribute('[data-testid="ws-sb-dirty"]', 'data-dirty') === '0', 'status bar: no unsaved changes yet');
    await pg.evaluate(() => window.__wsApp.wsSetExt('F97', { note: 'x' }, 'Probe note'));
    await pg.waitForTimeout(100);
    ok(await pg.getAttribute('[data-testid="ws-sb-dirty"]', 'data-dirty') === '1', 'an edit turns the status bar to unsaved changes');
    await shot(pg, '08-lazy');
  }

  // ---- Reset layout from the View menu; Projects home button ----
  await view();
  if (optionE) {
    await pg.getByTestId('oe-item-f-U02').click();
    await pg.getByTestId('wm-reset').click();
  } else await pg.getByTestId('ws-view-reset').click();
  ok(!(await pg.locator('[data-testid^="ws-win-"]').count()), 'Reset layout closes every window');
  await openTab(pg, 'Projects');
  await pg.click('[data-testid="projects-pw-open"]');
  await win('U01').waitFor();
  ok(await win('U01').isVisible(), 'Projects home opens the Project Window');
  await pg.keyboard.press('F6');
  ok(await activeTab(pg) === 'Dashboard', 'F6 cycles to the next view');

  // ---- a saved project version: code [version] in the status bar and the window title, clean after opening ----
  // The public demo intentionally bypasses the unsaved guard. Exercise the guard on the local desk with an unsaved dataset.
  await pg.goto(new URL('/#tab=gantt', BASE).href);
  await pg.getByTestId('ws-status').waitFor();
  await pg.evaluate(() => window.__wsApp.wsCloseProject());
  await openTab(pg, 'Gantt');
  await pg.getByTestId('gt-row-A2').waitFor();
  await pg.waitForFunction(() => {
    const app = window.__wsApp;
    return app.state.ready && app.state.datasetKey === 'construction' && !app.projActive() && !app.wsDirty();
  });
  const edit = await pg.evaluate(() => {
    const app = window.__wsApp;
    const project = structuredClone(app.project);
    const activity = project.activities.find(row => row.id === 'A2');
    const previous = activity.dur;
    activity.dur += 1;
    const { ok, error } = app.wsCommit(project, 'Test unsaved activity duration');
    return { ok, error, previous };
  });
  ok(edit.ok, 'a real duration edit is accepted in the unsaved dataset' + (edit.error ? ': ' + edit.error : ''));
  await pg.waitForFunction(previous => window.__wsApp.project.activities.find(row => row.id === 'A2')?.dur === previous + 1, edit.previous);
  await pg.locator('[data-testid="ws-sb-dirty"][data-dirty="1"]').waitFor();
  await openTab(pg, 'Projects');
  if (await win('U01').count()) await pg.click('[data-testid="ws-close-U01"]'); // the floating Project Window from the step above covers the project cards
  // the demo dataset has unsaved edits (above): opening a copy of another project asks first, before anything is created (F02 SP-04-10)
  const card = () => pg.click('[data-testid="catalog-card-DEMO-J30"]');
  await card();
  await pg.waitForSelector('[data-testid="ws-unsaved"]');
  ok(/unsaved edits/i.test(await pg.innerText('[data-testid="ws-unsaved-body"]')), 'opening another project with unsaved edits raises the Save / Discard / Cancel prompt');
  ok(await pg.isDisabled('[data-testid="ws-unsaved-save"]') && await pg.isVisible('[data-testid="ws-unsaved-nosave"]'), 'a dataset that is not a project cannot be saved: Save is disabled and says why');
  await pg.click('[data-testid="ws-unsaved-cancel"]');
  ok(!(await pg.locator('[data-testid="ws-unsaved"]').count()) && await pg.getAttribute('[data-testid="ws-sb-dirty"]', 'data-dirty') === '1', 'Cancel keeps the project and its edits');
  await card();
  await pg.waitForSelector('[data-testid="ws-unsaved"]');
  await pg.keyboard.press('Escape');
  ok(!(await pg.locator('[data-testid="ws-unsaved"]').count()), 'Esc cancels the prompt');
  await card();
  await pg.waitForSelector('[data-testid="ws-unsaved"]');
  await pg.click('[data-testid="ws-unsaved-discard"]');
  await pg.click('button:text-is("Just open")');
  await pg.waitForSelector('[data-testid="version-picker"]');
  await pg.waitForTimeout(400);
  const sbp = await pg.innerText('[data-testid="ws-sb-project"]');
  ok(/DEMO-J30 \[Update \d+\]/.test(sbp) && /data date/.test(await pg.innerText('[data-testid="ws-sb-date"]')), 'status bar: ' + sbp.replace(/\s+/g, ' ') + ' · ' + await pg.innerText('[data-testid="ws-sb-date"]'));
  ok(/DEMO-J30 \[Update \d+\] - .* - There are \d+ activities in the project/.test(await pg.title()), 'window title: ' + await pg.title());
  ok(await pg.getAttribute('[data-testid="ws-sb-dirty"]', 'data-dirty') === '0', 'a freshly opened version has no unsaved changes');
  ok(!(await pg.locator('[data-testid^="ws-win-"]').count()), 'the other project has its own (empty) window layout');
  await shot(pg, '09-saved-version');

  // ---- canvas alignment: menu bar, toolbar, layout chip, window keys (F02 SP-04-02 / SP-04-04, U01 Alt+0, U02 layouts) ----
  await openTab(pg, 'Gantt');
  // T-02-08 (UX-12): the 11 classic menus sit behind one '☰ Menus' button of the ribbon (was: 11 buttons in the Menus cluster)
  const openMenus = async (g) => { if (!(await pg.locator('[data-testid="rb-menus-menu"]').count())) await pg.click('[data-testid="rb-menus-btn"]'); await pg.hover('[data-testid="bar-' + g + '"]'); await pg.waitForSelector('[data-testid="bar-menu-' + g + '"]'); };
  await pg.click('[data-testid="rb-menus-btn"]');
  ok(await pg.locator('.gt-tabs [data-testid="rb-menus-btn"]').count() === 1 && await pg.locator('[data-testid="rb-menus-menu"] > [role="menuitem"][data-testid^="bar-"]').count() === 11, 'menu bar: the 11 groups (one ☰ Menus button in the tab strip)');
  await pg.keyboard.press('Escape');
  // four-panel mock: the Edit group has Undo / Redo only; Save lives in Menus > Project and Dock on the window's own title bar (ws-dock-<id>)
  ok(await pg.locator('[data-testid="bar-tb-calc-cpm"]').count() === 1 && await pg.locator('[data-testid="bar-tb-calc-costs"]').count() === 1 && await pg.locator('[data-testid="hdr-undo"]').count() === 1, 'ribbon: F9 / Ctrl+F9 / Ctrl+F8 / F8 (Schedule group), Undo (the header one)');
  await openMenus('calc');
  ok(await pg.locator('[data-testid="bar-item-calc:level"] kbd').innerText() === 'Ctrl+F9', 'Calculation menu lists Level with Ctrl+F9');
  await pg.click('[data-testid="bar-item-calc:cpm"]');
  await win('F10').waitFor();
  ok(await win('F10').isVisible(), 'Calculation > CPM runs the calculation and opens its report');
  await pg.click('[data-testid="ws-dock-F10"]');
  await pg.click('[data-testid="ws-dockto-F10-right"]');
  ok(await pg.locator('[data-testid="ws-dock-right"] [data-testid="ws-win-F10"]').count() === 1, 'Dock > Dock right docks the focused window');
  await openMenus('window');
  ok(await pg.locator('[data-testid="bar-item-w:F10"]').count() === 1, 'Window lists the open windows');
  await pg.keyboard.press('Escape'); await pg.keyboard.press('Escape'); await pg.waitForTimeout(100); // Esc closes the submenu, then the ☰ Menus dropdown
  await pg.keyboard.press('Control+Alt+F'); await pg.waitForTimeout(150);
  ok(await pg.evaluate(() => document.documentElement.classList.contains('ws-focus')), 'Ctrl+Alt+F enters focus mode (F11 is the Main window, APP-004)');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(150);
  ok(!(await pg.evaluate(() => document.documentElement.classList.contains('ws-focus'))), 'Esc leaves focus mode');
  await openTab(pg, 'Gantt');
  await pg.keyboard.press('F5'); await pg.waitForTimeout(150);
  ok(await pg.evaluate(() => document.documentElement.dataset.uimax) === '1', 'F5 maximises: rails and KPI strip fold');
  await pg.keyboard.press('F5'); await pg.waitForTimeout(150);
  ok(!(await pg.evaluate(() => document.documentElement.dataset.uimax)), 'F5 again restores them');
  await pg.keyboard.press('F2'); await win('U01').waitFor();
  ok(await win('U01').isVisible(), 'F2 opens the Project Window');
  await pg.keyboard.press('F2'); await pg.waitForTimeout(150);
  ok(!(await win('U01').count()), 'and closes it again');
  // APP-004 / KEY-002: Ctrl+Shift+P is the palette, Ctrl+Alt+U the Project Window, F11 the Main window; Window > Cascade / Tile arrange the floats
  await pg.keyboard.press('Control+Shift+P'); await pg.locator('[data-testid="wq-palette"]').waitFor();
  ok(await pg.locator('[data-testid="wq-palette"]').isVisible(), 'Ctrl+Shift+P opens the command palette'); await pg.keyboard.press('Escape'); await pg.waitForTimeout(100);
  await pg.keyboard.press('Control+Alt+u'); await win('U01').waitFor();
  ok(await win('U01').isVisible(), 'Ctrl+Alt+U opens the Project Window'); await pg.keyboard.press('F2'); await pg.waitForTimeout(150);
  await pg.evaluate(() => { window.__wsApp.wsOpen('F03'); window.__wsApp.wsOpen('F17'); }); await pg.waitForTimeout(300);
  const floats = () => pg.evaluate(() => window.__wsApp.state.ws.groups.filter(g => g.mode === 'float' && !g.min).map(g => ({ x: g.x, y: g.y, w: g.w, h: g.h })).sort((a, b) => a.x - b.x || a.y - b.y));
  await openMenus('window'); await pg.click('[data-testid="bar-item-cascade"]'); await pg.waitForTimeout(150);
  { const f = await floats(); ok(f.length >= 2 && f[1].x - f[0].x === 28 && f[1].y - f[0].y === 24, 'Window > Cascade offsets the windows by 28 / 24 px'); }
  await openMenus('window'); await pg.click('[data-testid="bar-item-tile"]'); await pg.waitForTimeout(150);
  { const f = await floats(); ok(f.length >= 2 && f[0].x === 0 && f[1].x === f[0].w && f[0].h === f[1].h, 'Window > Tile puts them side by side without overlap'); }
  await pg.keyboard.press('F11'); await pg.waitForTimeout(150);
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'projects', 'F11 returns to the main window (Projects)');
  await pg.evaluate(() => { window.__wsApp.wsClose('F03'); window.__wsApp.wsClose('F17'); }); // Close all would also close the docked report the layout checks below need
  await openTab(pg, 'Gantt');
  // layout chip: Ctrl+Alt+S names a layout, presets, restore the last auto-save
  ok(/Layout: Auto-saved/.test(await pg.getAttribute('[data-testid="ws-layout-chip"]', 'aria-label')), 'the chip names Layout: Auto-saved before any layout is named');
  await pg.keyboard.press('Control+Alt+s');
  await pg.waitForSelector('[data-testid="ws-layout-menu"]');
  await pg.fill('[data-testid="ws-layout-name"]', 'Planning');
  await pg.click('[data-testid="ws-layout-savenew"]');
  ok(/Layout: Planning/.test(await pg.getAttribute('[data-testid="ws-layout-chip"]', 'aria-label')), 'Save as new names the layout: the chip names Layout: Planning');
  await pg.keyboard.press('Control+Alt+s'); await pg.waitForTimeout(150);
  ok(!(await pg.locator('[data-testid="ws-layout-menu"]').count()), 'Ctrl+Alt+S with a named layout saves it without a menu');
  await pg.click('[data-testid="ws-layout-chip"]');
  ok(await pg.locator('[data-testid^="ws-preset-"]').count() === 5, 'Layout menu: five role presets');
  await pg.click('[data-testid="ws-preset-cost"]');
  await pg.waitForTimeout(300);
  ok(await activeTab(pg) === 'SolvaCost' && /Cost controller/.test(await pg.getAttribute('[data-testid="ws-layout-chip"]', 'aria-label')), 'the Cost controller preset opens SolvaCost (Time-Cost) and names the layout');
  await pg.click('[data-testid="ws-layout-chip"]');
  ok(await pg.locator('[data-testid="ws-layout-restore"]').count() === 1, 'the last auto-saved layout can be restored');
  await pg.click('[data-testid="ws-layout-restore"]'); await pg.waitForTimeout(200);
  ok(await win('F10').count() === 1, 'Restore brings back the layout from before the preset (the docked report)');

  // ---- SP-04-03: the Gantt and a table window docked below it show one edit together ----
  await openTab(pg, 'Gantt');
  await pg.evaluate(() => window.__wsApp.wsOpen('F09'));
  await win('F09').waitFor();
  await pg.evaluate(() => { const a = window.__wsApp, g = a.wsGroupOfKey('F09'); a.wsDock(g.gid, 'bottom'); });
  const pick = await pg.evaluate(() => { const a = window.__wsApp, x = a.project.activities.find(y => y.dur > 1 && y.dur < 40); return { id: x.id, dur: x.dur }; });
  await pg.waitForSelector('[data-testid^="f09-cell-' + pick.id + '-"]', { timeout: 15000 });
  const nd = pick.dur + 2;
  await pg.evaluate(({ id, nd }) => { const a = window.__wsApp, p = a.project; a.wsApi().commit({ ...p, activities: p.activities.map(x => (x.id === id ? { ...x, dur: nd } : x)) }, 'sync test'); }, { id: pick.id, nd });
  const t0 = Date.now();
  await pg.waitForFunction(({ id, nd }) => {
    const row = document.querySelector('[data-testid="gt-row-' + id + '"]'), cells = [...document.querySelectorAll('[data-testid^="f09-cell-' + id + '-"]')].map(c => c.textContent);
    return row && new RegExp('(^|\\D)' + nd + '(wd|d)').test(row.textContent) && cells.some(c => c.trim().startsWith(String(nd)));
  }, { id: pick.id, nd }, { timeout: 2000 }).then(() => ok(true, 'SP-04-03: an edit shows in the Gantt row and in the docked table (' + (Date.now() - t0) + ' ms)'), () => ok(false, 'SP-04-03: an edit shows in the Gantt row and in the docked table'));
  await pg.evaluate(() => window.__wsApp.wsClose('F09'));
} catch (e) { ok(false, 'threw: ' + e.message.split(String.fromCharCode(10)).slice(0, 3).join(' ') + ' @' + (e.stack.match(/w1-ui.mjs:[0-9]+/) || '')); }

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
if (fails && SHOTS) await pg.screenshot({ path: SHOTS + '/ws-w1-ui-failed.png' });
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
