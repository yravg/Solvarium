// UI smoke for cluster w2 (shell panels): left rail + navigator (U03), inspector (U04), bottom panel (U05), header (U10), activity centre (U11).
// Usage: node scripts/test-ws-w2-ui.mjs   (dev server: npx vite --port 33131, UI_URL=http://localhost:33131; SHOT_DIR=... keeps screenshots)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.SHOT_DIR || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const shot = (pg, n) => (SHOTS ? pg.screenshot({ path: SHOTS + '/ws-w2-' + n + '.png' }) : null);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
const T = (id) => '[data-testid="' + id + '"]';
const txt = async (sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const app = (fn, arg) => pg.evaluate(fn, arg);
async function openRiverside() {
  await pg.goto(BASE); await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  await pg.click(T('switcher')); await pg.click(T('switch-construction')); await pg.waitForTimeout(500);
}
const gotoTab = (name) => pg.click('.gt-tabs button:text-is("' + name + '")');

try {
  await openRiverside();
  await gotoTab('Gantt');

  // ---------------- U03: rail ----------------
  const slots = await pg.locator(T('ws-rail') + ' button.slot2').count();
  ok(slots === 11, 'rail: navigator + ten categories (' + slots + ' slots)');
  ok(/Alt\+1/.test(await pg.getAttribute(T('ws-rail-nav'), 'title')) && /Alt\+3/.test(await pg.getAttribute(T('ws-rail-cat-resources'), 'title')), 'tooltips name the shortcut');
  const over = await app(() => window.__wsApp.overloadCount(window.__wsApp.displayData()));
  ok(over > 0 && Number(await txt(T('ws-rail-badge-cat-resources'))) === over, 'Resources badge = the overloaded res-days of the KPI (' + over + ')');
  const unsaved0 = await pg.locator(T('ws-rail-badge-cat-control')).count();
  ok(unsaved0 === 0, 'no unsaved badge on a fresh project');

  // ---------------- U03: navigator ----------------
  await pg.click(T('ws-rail-nav'));
  await pg.waitForSelector(T('nav-tree'));
  ok(await pg.locator(T('nav-panel')).isVisible(), 'Navigator opens from its rail slot');
  const g = async (name) => txt(T('nav-group-' + name));
  ok(/Groundworks & foundations\s*10/.test(await g('Groundworks & foundations')), 'phase row shows its activity count (10)');
  ok(await pg.locator('[data-testid^="nav-group-"]').count() === 7, 'root + six phases');
  ok(await pg.locator('[data-testid^="nav-act-"]').count() === 30, 'all 30 activities listed');
  const critN = await app(() => window.__wsApp.critSet(window.__wsApp.displayData()).size);
  ok(await pg.locator('[data-testid^="nav-act-"][data-crit="1"]').count() === critN, 'critical dots = the critical set of the plan on screen (' + critN + ')');
  // filter
  await pg.fill(T('nav-filter'), 'piling');
  ok(await pg.locator('[data-testid^="nav-act-"]').count() === 2, 'filter keeps the two piling activities');
  await pg.fill(T('nav-filter'), '');
  // collapse / expand all
  await pg.click(T('nav-collapse-all'));
  ok(await pg.locator('[data-testid^="nav-act-"]').count() === 0, 'collapse all hides the activities');
  await pg.click(T('nav-expand-all'));
  ok(await pg.locator('[data-testid^="nav-act-"]').count() === 30, 'expand all shows them again');
  // selection syncs with the Gantt
  await pg.click(T('nav-act-A7'));
  ok(await app(() => window.__wsApp.state.selection) === 'A7' || JSON.stringify(await app(() => window.__wsApp.state.selection)) === '["A7"]', 'a click selects the activity for the Gantt');
  ok(await pg.locator(T('nav-act-A7') + '.sel').count() === 1, 'and the row is marked selected');
  await shot(pg, 'u03-navigator');
  // re-parent by drag: A20 Windows & doors from Envelope to Superstructure
  const before = await app(() => window.__wsApp.project.activities.find(a => a.id === 'A20').wbs);
  await pg.dragAndDrop(T('nav-act-A20'), T('nav-group-Superstructure'));
  await pg.waitForTimeout(300);
  const after = await app(() => window.__wsApp.project.activities.find(a => a.id === 'A20').wbs);
  ok(before === 'Envelope' && after === 'Superstructure', 'dropping an activity on a phase re-parents it through the commit path (' + before + ' to ' + after + ')');
  ok(/Superstructure\s*5/.test(await g('Superstructure')) && /Envelope\s*2/.test(await g('Envelope')), 'counts follow (5 and 2)');
  ok(await pg.locator(T('toast-undo')).count() === 1, 'the edit shows the toast with Undo');
  ok(await pg.locator(T('ws-rail-badge-cat-control')).count() === 1, 'the edit raises the unsaved badge on Control');
  await pg.click(T('toast-undo')); await pg.waitForTimeout(300);
  ok(await app(() => window.__wsApp.project.activities.find(a => a.id === 'A20').wbs) === 'Envelope' && /Envelope\s*3/.test(await g('Envelope')), 'Undo puts it back');
  // OBS tab
  await pg.click(T('nav-tab-obs'));
  ok(/Laborers\s*18/.test(await txt(T('nav-group-Laborers'))), 'OBS: Laborers 18 (hand count)');
  // Views + Recent
  await pg.click(T('nav-tab-views'));
  ok(await pg.locator('[data-testid^="nav-view-"]').count() >= 5, 'Views: the built-in Gantt layouts');
  await pg.click(T('nav-tab-recent'));
  ok(await pg.locator(T('nav-recent-A7')).count() === 1, 'Recent: the activity selected earlier');
  await pg.click(T('nav-tab-wbs'));
  // fold to a strip and back
  await pg.click(T('nav-fold'));
  const sw = (await pg.locator(T('nav-strip')).boundingBox()).width;
  ok(Math.round(sw) === 28 && /NAVIGATOR/.test(await txt(T('nav-strip'))), 'fold: a 28 px strip with the vertical label');
  await pg.click(T('nav-strip'));
  ok(await pg.locator(T('nav-panel')).isVisible(), 'the strip unfolds the panel');
  // Alt+1 toggles
  await pg.keyboard.press('Alt+1');
  ok(await pg.locator(T('nav-panel')).count() === 0, 'Alt+1 closes the navigator');
  await pg.keyboard.press('Alt+1');
  ok(await pg.locator(T('nav-panel')).count() === 1, 'Alt+1 opens it again');

  // ---------------- U03: flyout, reorder, hide ----------------
  await pg.keyboard.press('Alt+3');
  await pg.waitForSelector(T('ws-fly-resources'));
  ok(await pg.locator(T('ws-fly-resources') + ' .it').count() >= 5, 'Alt+3 opens the Resources flyout with its screens');
  await pg.keyboard.press('Escape');
  ok(await pg.locator(T('ws-fly-resources')).count() === 0, 'Esc closes the flyout');
  await pg.hover(T('ws-rail-cat-cost')); await pg.waitForSelector(T('ws-fly-cost'));
  ok(await pg.locator(T('ws-fly-cost')).isVisible(), 'hovering a category previews it');
  await pg.mouse.move(700, 500); await pg.waitForTimeout(400);
  // keyboard reorder: Cost (slot 4) down one -> Alt+5
  await pg.focus(T('ws-rail-cat-cost'));
  await pg.keyboard.press('Alt+Shift+ArrowDown'); await pg.waitForTimeout(150);
  ok(/Alt\+5/.test(await pg.getAttribute(T('ws-rail-cat-cost'), 'title')) && /Alt\+4/.test(await pg.getAttribute(T('ws-rail-cat-risk'), 'title')), 'Alt+Shift+Down moves a slot and the shortcuts follow the position');
  // drag reorder: drop Cost back on Resources' neighbour (before Risk)
  await pg.dragAndDrop(T('ws-rail-cat-cost'), T('ws-rail-cat-risk')); await pg.waitForTimeout(150);
  ok(/Alt\+4/.test(await pg.getAttribute(T('ws-rail-cat-cost'), 'title')), 'dragging a slot onto another reorders it');
  // hide / show through the context menu
  await pg.click(T('ws-rail-cat-help'), { button: 'right' });
  await pg.click(T('ws-rail-menu-hide'));
  ok(await pg.locator(T('ws-rail-cat-help')).count() === 0, 'Hide from rail removes the slot');
  await pg.click(T('ws-rail-cat-exchange'), { button: 'right' });
  ok(await pg.locator(T('ws-rail-menu-show-cat:help')).count() === 1, 'the context menu lists the hidden slot to restore');
  await pg.click(T('ws-rail-menu-show-cat:help'));
  ok(await pg.locator(T('ws-rail-cat-help')).count() === 1, 'Show brings it back');
  // layout survives a reload
  await pg.click(T('ws-rail-cat-help'), { button: 'right' }); await pg.click(T('ws-rail-menu-hide'));
  await pg.reload(); await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  ok(await pg.locator(T('ws-rail-cat-help')).count() === 0 && await pg.locator(T('nav-panel')).count() === 1, 'rail order, hidden slots and the open navigator are remembered');
  await pg.evaluate(() => localStorage.removeItem('airl.ws.panels.v1:local'));

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
} catch (e) {
  console.log('  ✗ test crashed: ' + e.message.split('\n')[0]); fails++;
  try { if (SHOTS) await pg.screenshot({ path: SHOTS + '/ws-w2-crash.png' }); } catch { /* ignore */ }
}
await browser.close();
console.log(fails ? '\nFAILED: ' + fails : '\nall w2 UI checks passed');
process.exit(fails ? 1 : 0);
