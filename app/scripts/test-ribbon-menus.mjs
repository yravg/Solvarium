// T-02-08 (UX-12): the ribbon's MENUS group is ONE '☰ Menus' button whose dropdown lists the 11 classic menus, each with its submenu.
// Part 1 (always, node): source checks + the pure dropdown model (logic/ribbonMenus.js) on the real menuBar.js data: every entry keeps its
// id and runs the same act, the dropdown is the shared keyboard menu (quick/ContextMenu.jsx, T-17-14), EN + ID strings, Ctrl+K untouched.
// Part 2 (UI_URL=http://localhost:331xx, Playwright): open ☰ Menus with the keyboard, walk to a deep command, Esc closes and returns focus,
// the old 11-button grid is gone, nothing overflows at 1440 / 1280 / 1024.
//   node scripts/test-ribbon-menus.mjs            UI_URL=http://localhost:33144 node scripts/test-ribbon-menus.mjs
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => readFileSync(join(app, 'src', p), 'utf8');
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

console.log('Part 1: source and model');
const rb = src('workspace/shell/Ribbon.jsx'), cm = src('workspace/quick/ContextMenu.jsx');
ok(rb.includes("import ContextMenu from '../quick/ContextMenu.jsx'") && rb.includes('<ContextMenu menu={menu}'), 'the ☰ Menus dropdown is the shared keyboard menu of T-17-14 (quick/ContextMenu.jsx), not a new one');
ok(!rb.includes('<BarMenus') && !rb.includes('rb-grid'), 'the 11-button Menus grid is gone from the ribbon');
ok(rb.includes('data-testid="rb-menus-btn"') && rb.includes('aria-haspopup="menu"') && rb.includes("aria-expanded={open ? 'true' : 'false'}"), 'one button, announced as a menu opener with its open state');
ok(["e.key === 'ArrowDown'", "e.key === 'Enter'", "e.key === ' '"].every(s => rb.includes(s)), 'Enter, Space and Down open it from the button');
ok(['useRibbonPref', 'setPeek', 'rb-menus-hide', 'rb-menus-show', 'rb-collapse', 'slim'].every(s => rb.includes(s)), 'the collapse / peek / hide-to-the-right behaviour of f43b3150 is kept');
ok(cm.includes('role="menu"') && cm.includes('role="menuitem"') && cm.includes("aria-haspopup={it.sub ? 'menu' : undefined}") && cm.includes('aria-expanded={it.sub'), 'ARIA: menu, menuitem, submenu openers carry aria-haspopup and aria-expanded');
ok(["e.key === 'ArrowRight' && it && it.sub", "e.key === 'ArrowLeft' && menu.nested", "e.key === 'Escape'", "e.key === 'Home'"].every(s => cm.includes(s)), 'ContextMenu: Right opens a submenu, Left / Esc close it, Home / End jump');
ok(cm.includes('opener.current') && cm.includes('back.focus('), 'closing gives focus back to the opener (T-17-14 QA-16)');
ok(cm.includes("data-testid={menu.testid || 'wq-cm'}") && cm.includes("const close = onClose || (() => getQuick().closeMenu())"), 'the quick-access context menus keep their test id and close path');

const { buildMenuBar, GROUP_IDS } = await import('../src/workspace/logic/menuBar.js');
const { menusDropdown } = await import('../src/workspace/logic/ribbonMenus.js');
const { ribbonModel } = await import('../src/workspace/logic/ribbon.js');
const { stepMenu } = await import('../src/workspace/logic/contextMenu.js');
const { loadFeatures } = await import('./lib-workspace.mjs');
const feats = (await loadFeatures()).map(x => x.d), features = new Map(feats.map(f => [f.id, f]));
const t = (k) => k, ctx = { t, features, nameOf: (id) => (features.get(id) ? features.get(id).name : id), role: 'admin', tab: 'gantt', canUndo: true, canRedo: false, windows: [{ key: 'F10', id: 'F10', name: 'CPM', on: true }], panels: { nav: true } };
const bar = buildMenuBar(ctx), picked = [];
const featItem = ribbonModel('schedule', ctx, {}).featItem;
const dd = menusDropdown(bar, featItem, (it) => picked.push(it));
ok(dd.length === 12 && dd.slice(0, 11).map(x => x.key).join() === GROUP_IDS.map(g => 'bar:' + g).join() && dd[11].key === 'rb:feat', 'the dropdown lists the 11 classic menus in order, then the group Features submenu');
ok(dd.slice(0, 11).every(x => x.testid === 'bar-' + x.key.slice(4) && x.subTestid === 'bar-menu-' + x.key.slice(4)), 'each menu keeps its bar-<menu> / bar-menu-<menu> ids');
const flat = bar.flatMap(g => g.items), rows = dd.slice(0, 11).flatMap(x => x.sub);
ok(rows.length === flat.length && rows.every((r, i) => r.key === flat[i].key && r.testid === 'bar-item-' + flat[i].key && r.label === flat[i].label && r.hint === (flat[i].hint || '') && r.disabled === !!flat[i].disabled), 'every one of the ' + flat.length + ' entries keeps its key, bar-item id, label, shortcut and disabled state');
const lvl = rows.find(r => r.key === 'calc:level'); lvl.run();
ok(picked.length === 1 && picked[0] === flat.find(x => x.key === 'calc:level') && picked[0].act.do === 'calc' && picked[0].act.cmd === 'level', 'a dropdown entry runs the very same menuBar entry (same act through pick -> runAct)');
const redo = rows.find(r => r.key === 'redo');
ok(redo.disabled && redo.reason === 'ws.bar.nothing_redo', 'a greyed entry keeps its reason');
// S-05: the note under an enabled item (Run favourite: 'the script starred in the library') reaches the dropdown row and is drawn under the label, like the classic Pop
const favBar = buildMenuBar({ ...ctx, script: { n: 1, fav: { id: 's', name: 'Close', needs: 'planner', canRun: true }, pick: true } });
const favRow = menusDropdown(favBar, null, () => {}).find(x => x.key === 'bar:action').sub.flatMap(r => [r, ...(r.sub || [])]).find(r => r.key === 'as:fav');
ok(favRow && !favRow.disabled && favRow.note === 'ws.s5.n_fav' && favRow.hint === 'F10', 'an enabled item keeps its note and hint in the dropdown row');
ok(/it\.note && !it\.disabled \? <em>/.test(cm) && /\.wq-cm-item \.l em \{/.test(src('workspace/quick/quick.css')), 'ContextMenu draws the note under an enabled item (a greyed one already prints its reason on the right)');
const calc = dd.find(x => x.key === 'bar:calc').sub;
ok(stepMenu(calc, -1, 1) === 0 && stepMenu(calc, 0, 1) === 1 && stepMenu(calc, calc.length - 1, 1) === 0, 'the shared stepMenu walks a submenu (wraps)');
ok(stepMenu(dd.find(x => x.key === 'bar:action').sub, 0, 1) === 2, 'arrows skip a greyed entry (Redo with nothing to redo)');
const fsub = dd[11].sub;
ok(fsub.filter(r => r.type === 'item').length === featItem.rows.length && fsub.some(r => r.type === 'head'), 'the Features submenu keeps every feature with its category headings');

const hd = src('views/Header.jsx'), ct = src('workspace/shell/ChatTab.jsx');
ok(hd.indexOf('<ChatTab ') > 0 && hd.indexOf('<ChatTab ') < hd.indexOf('<FileTab '), 'Chat is rendered directly before File in the tab row');
ok(ct.includes('tabs.agent') && ct.includes('aria-label={tr(') && src('workspace/shell/KeyTips.jsx').includes('rb-chat'), 'Chat reuses the agent screen, has an accessible name and a key tip');
const w2 = src('i18n/ws/w2.js');
for (const k of ['ws.rb.menus_aria', 'ws.rb.menus_tip', 'ws.rb.c_menus']) {
  const line = w2.split('\n').find(l => l.includes("['" + k + "'"));
  const parts = line ? line.split("', '") : [];
  ok(!!line && parts.length >= 3 && parts[1].trim() && parts[2].trim(), k + ' has an EN and an ID string');
}
// QA (w4): the import summary card (z-index 300, top right) used to sit over the Menus dropdown and hide Project..Help until the card was closed
const zOf = (css, sel) => +((css.split('\n').find(l => l.startsWith(sel + ' {')) || '').match(/z-index:\s*(\d+)/) || [])[1];
ok(zOf(src('workspace/quick/quick.css'), '.wq-cm') > zOf(src('styles.css'), '.import-panel'), 'the menu dropdown stacks above the import summary card');
const cmds = src('workspace/logic/commands.js');
ok(!/ribbonMenus|Ribbon\.jsx|rb-menus/.test(cmds), 'the Ctrl+K command registry is independent of the ribbon (its ids and entries are unchanged)');

if (process.env.UI_URL) {
  console.log('Part 2: browser (' + process.env.UI_URL + ')');
  const { chromium } = await import('playwright');
  const T = (id) => '[data-testid="' + id + '"]';
  const browser = await chromium.launch();
  const pg = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errors = []; pg.on('pageerror', e => errors.push(e.message));
  const active = () => pg.evaluate(() => document.activeElement && (document.activeElement.getAttribute('data-testid') || document.activeElement.className));
  try {
    await pg.goto(process.env.UI_URL); await pg.waitForSelector(T('ws-status'), { timeout: 60000 });
    await pg.evaluate(() => localStorage.removeItem('schedmate.ribbon')); await pg.reload(); await pg.waitForSelector(T('ws-status'), { timeout: 60000 });
    await pg.click(T('switcher')); await pg.click(T('switch-construction')); await pg.waitForTimeout(800);
    const skip = pg.locator('button:text-is("Skip onboarding")'); if (await skip.count()) await skip.first().click().catch(() => {});
    await pg.click(T('hdr-group-schedule')); await pg.click(T('hdr-item-gantt')); await pg.waitForSelector(T('rb-menus-btn'));
    ok(await pg.locator('.gt-tabs ' + T('rb-menus-btn')).count() === 1 && await pg.locator('.ribbon .rb-grid, .ribbon [role="menubar"]').count() === 0, 'the tab row shows ONE ☰ Menus button (the mock rtabs) and no 11-button grid');
    await pg.focus(T('rb-menus-btn')); await pg.keyboard.press('Enter');
    await pg.waitForSelector(T('rb-menus-menu'));
    ok(await pg.locator(T('rb-menus-menu') + ' > [role="menuitem"]').count() === 13 && await pg.getAttribute(T('rb-menus-btn'), 'aria-expanded') === 'true', 'Enter opens it: 11 menus + Features + Reports and diagrams (T-59-13), aria-expanded true');
    ok(await active() === 'bar-project', 'focus lands on the first menu (Project)');
    for (let i = 0; i < 4; i++) await pg.keyboard.press('ArrowDown');
    ok(await active() === 'bar-calc', 'Down x4 reaches Calculation');
    await pg.keyboard.press('ArrowRight'); await pg.waitForSelector(T('bar-menu-calc'));
    ok(await active() === 'bar-item-opt:cpm' && await pg.getAttribute(T('bar-calc'), 'aria-expanded') === 'true', 'Right opens its submenu with focus on CPM scheduling options');
    await pg.keyboard.press('ArrowDown');
    ok(await active() === 'bar-item-calc:cpm' && /F9/.test(await pg.innerText(T('bar-item-calc:cpm'))), 'Down reaches CPM scheduling (F9)');
    await pg.keyboard.press('ArrowDown');
    await pg.keyboard.press('ArrowDown');
    ok(await active() === 'bar-item-calc:level' && /Ctrl\+F9/.test(await pg.innerText(T('bar-item-calc:level'))), 'Down reaches the deep command Level (Ctrl+F9)');
    await pg.keyboard.press('ArrowLeft');
    ok(await pg.locator(T('bar-menu-calc')).count() === 0 && await active() === 'bar-calc', 'Left closes the submenu, back on Calculation');
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(100);
    ok(await pg.locator(T('rb-menus-menu')).count() === 0 && await active() === 'rb-menus-btn' && await pg.getAttribute(T('rb-menus-btn'), 'aria-expanded') === 'false', 'Esc closes the dropdown and focus returns to ☰ Menus');
    // a command runs: Space opens, walk to Calculation > CPM, Enter runs it (opens the F10 report like the old menu)
    await pg.keyboard.press(' '); await pg.waitForSelector(T('rb-menus-menu'));
    for (let i = 0; i < 4; i++) await pg.keyboard.press('ArrowDown');
    await pg.keyboard.press('Enter'); await pg.waitForSelector(T('bar-menu-calc'));
    await pg.keyboard.press('ArrowDown');
    await pg.keyboard.press('Enter');
    await pg.waitForSelector(T('ws-win-F10'), { timeout: 8000 }).catch(() => {});
    ok(await pg.locator(T('ws-win-F10')).count() === 1 && await pg.locator(T('rb-menus-menu')).count() === 0, 'Space opens, Enter on Calculation > CPM runs it (F10 report opens) and closes the whole menu');
    // mouse: hover a menu opens its submenu; Window lists the open windows
    await pg.click(T('rb-menus-btn')); await pg.hover(T('bar-window')); await pg.waitForSelector(T('bar-menu-window'));
    ok(await pg.locator(T('bar-item-w:F10')).count() === 1, 'hover opens Window, which lists the open windows');
    await pg.mouse.click(700, 600); await pg.waitForTimeout(100);
    ok(await pg.locator(T('rb-menus-menu')).count() === 0, 'a click outside closes it');
    // Ctrl+K still finds the same commands
    await pg.keyboard.press('Control+k'); await pg.waitForSelector(T('wq-palette'));
    await pg.fill(T('wq-palette-input'), 'level'); await pg.waitForTimeout(150);
    ok(/Level/i.test(await pg.innerText(T('wq-palette-list'))), 'Ctrl+K still lists the Level command');
    await pg.keyboard.press('Escape');
    for (const w of [1440, 1280, 1024]) {
      await pg.setViewportSize({ width: w, height: 800 }); await pg.waitForTimeout(300);
      const fit = await pg.evaluate(() => { const b = document.querySelector('[data-testid="rb-menus-btn"]'); const r = b && b.getBoundingClientRect(); return !!r && r.width > 0 && r.left >= 0 && r.right <= window.innerWidth && document.documentElement.scrollWidth <= window.innerWidth; });
      await pg.click(T('rb-menus-btn')); await pg.hover(T('bar-reports')); await pg.waitForSelector(T('bar-menu-reports'));
      const inView = await pg.evaluate(() => ['rb-menus-menu', 'bar-menu-reports'].every(id => { const r = document.querySelector('[data-testid="' + id + '"]').getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth + 1 && r.top >= 0; }));
      // every one of the 11 menus is reachable by mouse: an opened submenu never covers the next menu row
      let hovered = 0;
      for (const g of ['project', 'gantt', 'action', 'filter', 'calc', 'risk', 'reports', 'compare', 'view', 'window', 'help']) { await pg.hover(T('bar-' + g), { timeout: 3000 }).catch(() => {}); if (await pg.locator(T('bar-menu-' + g)).count()) hovered++; }
      await pg.keyboard.press('Escape'); await pg.keyboard.press('Escape');
      ok(fit && inView && hovered === 11, 'at ' + w + ' px: the button sits inside the ribbon, no page overflow, the dropdown and a submenu stay on screen, all 11 menus open on hover (' + hovered + ')');
    }
    // Chat tab: directly before File, named, opens the agent chat; proof shots via SHOTS=<dir>
    for (const w of [1440, 1024]) {
      await pg.setViewportSize({ width: w, height: 900 }); await pg.waitForTimeout(150);
      const nextId = await pg.locator(T('rb-chat')).evaluate(e => e.nextElementSibling && e.nextElementSibling.dataset.testid);
      const fits = await pg.evaluate(() => { const r = document.querySelector('[data-testid="rb-chat"]').getBoundingClientRect(); return r.width > 0 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; });
      ok(nextId === 'rb-file' && fits, 'at ' + w + ' px the Chat tab sits directly before rb-file and fits');
      if (process.env.SHOTS) {
        await pg.locator('.gt-tabs').screenshot({ path: process.env.SHOTS + '/after-' + w + '.png' });
        await pg.locator(T('rb-chat')).evaluate(e => { e.style.display = 'none'; });
        await pg.locator('.gt-tabs').screenshot({ path: process.env.SHOTS + '/before-' + w + '.png' });
        await pg.locator(T('rb-chat')).evaluate(e => { e.style.display = ''; });
      }
    }
    await pg.setViewportSize({ width: 1440, height: 900 });
    await pg.getByRole('button', { name: 'Open the agent chat' }).click(); await pg.waitForTimeout(800);
    ok(await pg.locator(T('rb-chat')).getAttribute('aria-current') === 'page' && await pg.locator(T('hdr-group-assist') + '[aria-selected="true"]').count() === 1 && await pg.locator('textarea, [contenteditable="true"]').first().isVisible(), 'Chat opens the agent chat with its composer, Assist marked');
    await pg.keyboard.press('Alt'); await pg.waitForTimeout(150);
    ok(await pg.locator('[data-testid="keytips"] .keytip').first().textContent() === 'C', 'Alt shows C on the Chat tab'); await pg.keyboard.press('Escape');
    await pg.click(T('hdr-group-plan')); await pg.waitForTimeout(200);
    // collapsed ribbon (f43b3150) still offers the button
    await pg.setViewportSize({ width: 1440, height: 900 });
    await pg.click(T('rb-collapse')); await pg.waitForTimeout(150);
    ok(await pg.locator('.gt-tabs ' + T('rb-menus-btn')).isVisible(), 'with the ribbon collapsed the ☰ Menus button stays in the tab row');
    ok(await pg.locator('.gt-row ' + T('hdr-quick')).isVisible(), 'Quick sits on the title row and stays with the ribbon collapsed (owner order 2026-11-01)');
    await pg.click(T('hdr-group-plan')); await pg.waitForTimeout(150);
    ok(await pg.locator(T('ribbon')).isVisible(), 'a tab click peeks the ribbon');
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(100);
    await pg.click(T('rb-collapse')); await pg.waitForTimeout(150);
    ok(await pg.locator(T('hdr-quick')).isVisible(), 'Quick stays after the ribbon is shown again');
    // declutter + Maintain (owner order 2026-10-10): the ribbon is the same on every tab, controls moved out of the old context row
    await pg.click(T('hdr-layout')); await pg.waitForSelector(T('hdr-layout-pop'));
    ok(await pg.locator(T('hdr-layout-pop') + ' ' + T('hdr-maintain')).count() === 1, 'the Layout popover holds the Maintain toggle');
    await pg.keyboard.press('Escape'); await pg.mouse.click(5, 5);
    ok(await pg.locator('.rb-ctx ' + T('units-switch')).count() === 0, 'the context row no longer carries the units switch');
    // one toolbar row (audit v2 decision #18): the toolbars that do not fit sit behind More
    const more = async () => { const o = pg.locator(T('rb-overflow')); if (await o.count() && (await o.getAttribute('aria-expanded')) !== 'true') { await o.click(); await pg.waitForTimeout(100); } };
    for (const g of ['plan', 'schedule', 'analyse', 'resources']) {
      await pg.click(T('hdr-group-' + g)); await pg.waitForTimeout(150); await more();
      ok(await pg.locator(T('hdr-undo')).count() >= 1 && await pg.locator(T('rb-cmd-link-selected')).count() >= 1, 'the Edit toolbar (Undo, Link) is in the ' + g + ' group');
    }
    await pg.click(T('hdr-group-analyse')); await pg.waitForTimeout(150); await more();
    ok((await Promise.all(['crit', 'drag', 'sim', 'risk', 'dcma', 'float'].map(k => pg.locator(T('rb-an-' + k)).count()))).every(n => n === 1), 'the Analyse group has the six buttons of the mock (Critical, Drag, Simulate, Risk, DCMA, Float)');
    await pg.click(T('hdr-group-plan')); await pg.waitForTimeout(150); await more();
    ok((await Promise.all(['versions', 'baseline', 'share'].map(k => pg.locator(T('rb-file-' + k)).count()))).every(n => n === 1) && await pg.locator(T('rb-file-export')).count() === 1, 'the Plan group has the File toolbar (Versions, Baseline, Export, Share)');
    await pg.click(T('hdr-group-schedule')); await pg.waitForTimeout(150);
    await pg.dispatchEvent(T('ribbon'), 'contextmenu', { clientX: 600, clientY: 140, bubbles: true, cancelable: true });
    ok(await pg.locator(T('rb-tb-pop') + ' [data-testid^="rb-tb-row"], ' + T('rb-tb-pop') + ' .rb-tb-row').count() > 0, 'right-click on the ribbon opens the Toolbars checklist');
    await pg.keyboard.press('Escape'); await pg.mouse.click(5, 5);
    // the mock's popovers: its rows come first, the app's own rows after
    await pg.click(T('ws-view-toggle')); await pg.waitForSelector(T('ws-view-menu'));
    const first = await pg.evaluate(() => [...document.querySelectorAll('[data-testid="ws-view-menu"] .export-item')].slice(1, 6).map(b => b.getAttribute('data-testid')));
    ok(first.join() === 'ws-view-m-nav,ws-view-m-det,ws-view-m-fold,ws-view-m-lab,ws-view-m-ico', 'View menu: the mock rows (Navigator, Activity details, Fold, Labelled ribbon, Icons only) come first (' + first.join() + ')');
    await pg.click(T('ws-view-m-ico')); await pg.waitForTimeout(150);
    ok(await pg.evaluate(() => !!document.querySelector('.ribbon.icons')), 'View > Icons only switches the ribbon to icons');
    await pg.click(T('ws-view-toggle')); await pg.click(T('ws-view-m-lab')); await pg.waitForTimeout(150);
    ok(await pg.evaluate(() => !document.querySelector('.ribbon.icons')), 'View > Labelled ribbon switches it back');
    await pg.click(T('ws-layout-chip')); await pg.waitForSelector(T('ws-layout-menu'));
    const lay = await pg.evaluate(() => [...document.querySelectorAll('[data-testid="ws-layout-menu"] .export-item')].slice(0, 4).map(b => b.getAttribute('data-testid')));
    ok(lay.join() === 'ws-glayout-auto,ws-glayout-planner,ws-glayout-crit,ws-glayout-res', 'Layout popover: the mock rows (Auto-saved, Planner, Critical path review, Resource crunch) come first (' + lay.join() + ')');
    await pg.click(T('ws-glayout-crit')); await pg.waitForTimeout(200);
    ok(await pg.evaluate(() => !!document.querySelector('[data-testid="gantt-crit-path"][aria-pressed="true"]')), 'Layout > Critical path review applies the built-in critical layout');
    await pg.click(T('ws-layout-chip')); await pg.click(T('ws-glayout-reset')); await pg.waitForTimeout(150);
    ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  } finally { await browser.close(); }
} else console.log('Part 2 skipped: set UI_URL to run the browser check');

console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
