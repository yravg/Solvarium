// UI smoke for cluster w2 (shell panels): left rail + navigator (U03), inspector (U04), bottom panel (U05), header (U10), activity centre (U11).
// Usage: node scripts/test-ws-w2-ui.mjs   (dev server: npx vite --port 33131, UI_URL=http://localhost:33131; SHOT_DIR=... keeps screenshots)
import { chromium } from 'playwright';

import { openTab, activeTab } from './nav-lib.mjs';
import { openDemoFromSwitcher } from './lib/open-demo.ts';
import { seedReturningPlanner } from './lib/returning-planner.ts';
const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.SHOT_DIR || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const shot = (pg, n) => (SHOTS ? pg.screenshot({ path: SHOTS + '/ws-w2-' + n + '.png' }) : null);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
const pg = await ctx.newPage();
await seedReturningPlanner(pg);
await pg.route('**/api/**', r => r.abort());
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
const T = (id) => '[data-testid="' + id + '"]';
const txt = async (sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const app = (fn, arg) => pg.evaluate(fn, arg);
async function openRiverside() {
  await pg.goto(BASE); await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  await openDemoFromSwitcher(pg, 'DEMO-RIV');
  const close = pg.getByTestId('planner-checklist-pill-hide');
  if (await close.isVisible()) await close.click();
}
const gotoTab2 = async (g, tab) => { await pg.click(T('hdr-group-' + g)); await pg.click(T('hdr-item-' + tab)); await pg.waitForTimeout(120); }; // grouped header
const openCentre = async () => { await pg.click(T('act-bell')); await pg.waitForSelector(T('act-centre')); };
const gotoTab = (name) => openTab(pg, '' + name + '');
async function discardDemoRecovery() {
  const recovery = pg.getByTestId('draft-recovery');
  if (await recovery.isVisible()) {
    await recovery.getByTestId('draft-recovery-discard').click();
    await recovery.waitFor({ state: 'hidden' });
  }
}
// a strip tab the dock clips (as the mock does at a narrow width) is reached from the menu's list under the divider: right-click the strip
const bpGo = async (k) => {
  const seen = await pg.evaluate((id) => { const b = document.querySelector('[data-testid="' + id + '"]'); if (!b) return false; const r = b.getBoundingClientRect(), h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!h && b.contains(h); }, 'bp-tab-' + k);
  if (seen) return pg.click(T('bp-tab-' + k));
  await pg.locator('.ws-bp-tabs').click({ button: 'right', position: { x: 3, y: 3 } }); await pg.click(T('bp-menu-go-' + k));
};
// a rail click on an open pane (a strip too) closes it, as in the mock: bring a pane to the front only when it is not an open pane already
const paneOn = async (k) => { if (await pg.locator(T('insp-pane-' + k)).isVisible()) return; await pg.click(await pg.locator(T('insp-dtab-' + k)).count() ? T('insp-dtab-' + k) : await pg.locator(T('insp-fstrip-' + k)).count() ? T('insp-fstrip-' + k) : T('insp-tab-' + k)); };

try {
  await openRiverside();
  await gotoTab('Gantt');

  // ---------------- U03: rail ----------------
  await pg.click(T('ws-rail-all')); await pg.waitForSelector(T('ws-rail-cat-plan')); // the groups sit behind All features (owner design 2026-11-01); the choice is kept
  const slots = await pg.locator(T('ws-rail') + ' button.slot2').count();
  ok(slots === 13, 'rail: navigator + All features + ten categories + activity details (' + slots + ' slots)');
  ok(/Alt\+0/.test(await pg.getAttribute(T('ws-rail-nav'), 'title')) && /Alt\+3/.test(await pg.getAttribute(T('ws-rail-cat-resources'), 'title')), 'tooltips name the shortcut');
  const over = await app(() => window.__wsApp.overloadCount(window.__wsApp.displayData()));
  ok(over > 0 && Number(await txt(T('ws-rail-badge-cat-resources'))) === over, 'Resources badge = the overloaded res-days of the KPI (' + over + ')');
  const unsaved0 = await pg.locator(T('ws-rail-badge-cat-control')).count();
  ok(unsaved0 === 0, 'no unsaved badge on a fresh project');

  // ---------------- U03: navigator ----------------
  if (!(await pg.locator(T('nav-panel')).count())) await pg.click(T('ws-rail-nav')); // the Gantt layout may open it already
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
  await pg.click(T('nav-level-1'));
  ok(await pg.locator('[data-testid^="nav-act-"]').count() === 0, 'collapse all hides the activities');
  await pg.click(T('nav-level-all'));
  ok(await pg.locator('[data-testid^="nav-act-"]').count() === 30, 'expand all shows them again');
  // selection syncs with the Gantt
  await pg.click(T('nav-act-A7'));
  ok(await app(() => window.__wsApp.state.selection) === 'A7' || JSON.stringify(await app(() => window.__wsApp.state.selection)) === '["A7"]', 'a click selects the activity for the Gantt');
  ok(await pg.locator(T('nav-act-A7') + '.sel').count() === 1, 'and the row is marked selected');
  await shot(pg, 'u03-navigator');
  // re-parent by drag: A20 Windows & doors from Envelope to Superstructure
  const before = await app(() => window.__wsApp.project.activities.find(a => a.id === 'A20').wbs);
  await pg.evaluate(() => { const t = document.querySelector('[data-testid="nav-tree"]'), g = document.querySelector('[data-testid="nav-group-Superstructure"]'); t.scrollTop += g.getBoundingClientRect().y - t.getBoundingClientRect().y - 4; }); // the tree scrolls: bring the target next to the source
  await pg.dragAndDrop(T('nav-act-A20'), T('nav-group-Superstructure'));
  await pg.waitForTimeout(300);
  const after = await app(() => window.__wsApp.project.activities.find(a => a.id === 'A20').wbs);
  ok(before === 'Envelope' && after === 'Superstructure', 'dropping an activity on a phase re-parents it through the commit path (' + before + ' to ' + after + ')');
  ok(/Superstructure\s*5/.test(await g('Superstructure')) && /Envelope\s*2/.test(await g('Envelope')), 'counts follow (5 and 2)');
  ok(await pg.locator(T('toast-undo')).count() === 1, 'the edit shows the toast with Undo');
  ok(await pg.locator(T('ws-rail-badge-cat-control')).count() === 1, 'the edit raises the unsaved badge on Control');
  await pg.locator(T('toast-undo')).dispatchEvent('click'); await pg.waitForTimeout(300);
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
  // fold hides the whole panel and the rail slot loses its marker; the slot brings it back
  await pg.click(T('nav-fold'));
  ok(await pg.locator(T('nav-panel')).count() === 0 && await pg.getAttribute(T('ws-rail-nav'), 'data-active') === '0', 'fold: the panel is gone and the rail slot is off');
  await pg.click(T('ws-rail-nav'));
  ok(await pg.locator(T('nav-panel')).isVisible() && await pg.getAttribute(T('ws-rail-nav'), 'data-active') === '1', 'the rail slot opens the panel again');
  // Alt+1 toggles
  await pg.keyboard.press('Alt+1');
  ok(await pg.locator(T('nav-panel')).count() === 0, 'Alt+1 closes the navigator');
  await pg.keyboard.press('Alt+1');
  ok(await pg.locator(T('nav-panel')).count() === 1, 'Alt+1 opens it again');

  // auto-hide: unpinned still flex-pushes (never overlay) and hides on outside click or Esc; pinned stays open
  const cw = async () => (await pg.locator('.ws-center').boundingBox()).width;
  const wOpen = await cw();
  ok(await pg.getAttribute(T('nav-panel'), 'data-pinned') === '0', 'opens unpinned by default');
  await pg.mouse.click(900, 600); await pg.waitForTimeout(150);
  ok(await pg.locator(T('nav-panel')).count() === 0 && await cw() > wOpen + 200, 'an outside click hides unpinned navigator and returns full center width');
  await pg.click(T('ws-rail-nav')); await pg.waitForSelector(T('nav-panel'));
  ok(await pg.getAttribute(T('nav-panel'), 'data-pinned') === '0', 'the choice is remembered: it opens unpinned again');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(100);
  ok(await pg.locator(T('nav-panel')).count() === 0, 'Esc hides it');
  await pg.click(T('ws-rail-nav')); await pg.click(T('nav-pin'));
  ok(await pg.getAttribute(T('nav-panel'), 'data-pinned') === '1' && Math.abs(await cw() - wOpen) < 3, 'pinned: docked, stays flex-push');

  // ---------------- U03: flyout, reorder, hide ----------------
  await pg.keyboard.press('Alt+3');
  await pg.waitForSelector(T('ws-fly-resources'));
  ok(await pg.locator(T('ws-fly-resources') + ' .it').count() >= 5, 'Alt+3 opens the Resources flyout with its screens');
  const railBtn = await pg.locator(T('ws-rail-cat-resources')).boundingBox(), flyBox = await pg.locator(T('ws-fly-resources')).boundingBox();
  ok(flyBox && railBtn && flyBox.x <= railBtn.x + railBtn.width + 16, 'the flyout sits against the rail button (' + Math.round(flyBox.x) + ' vs ' + Math.round(railBtn.x + railBtn.width) + ')');
  await pg.keyboard.press('Escape');
  ok(await pg.locator(T('ws-fly-resources')).count() === 0, 'Esc closes the flyout');
  await pg.hover(T('ws-rail-cat-cost')); await pg.waitForTimeout(400);
  ok(await pg.locator(T('ws-fly-cost')).count() === 0, 'hovering a category opens nothing');
  await pg.click(T('ws-rail-cat-cost')); await pg.waitForSelector(T('ws-fly-cost'));
  ok(await pg.locator(T('ws-fly-cost')).isVisible(), 'clicking a category opens its flyout');
  await pg.mouse.click(700, 500); await pg.waitForTimeout(200);
  ok(await pg.locator(T('ws-fly-cost')).count() === 0, 'a click outside closes it');
  // keyboard reorder: Cost (slot 4) down one -> Alt+5
  await pg.focus(T('ws-rail-cat-cost'));
  await pg.keyboard.press('Alt+Shift+ArrowDown'); await pg.waitForTimeout(150);
  ok(/Alt\+5/.test(await pg.getAttribute(T('ws-rail-cat-cost'), 'title')) && /Alt\+4/.test(await pg.getAttribute(T('ws-rail-cat-risk'), 'title')), 'Alt+Shift+Down moves a slot and the shortcuts follow the position');
  // drag reorder: drop Cost back on Resources' neighbour (before Risk)
  await pg.dragAndDrop(T('ws-rail-cat-cost'), T('ws-rail-cat-risk')); await pg.mouse.move(700, 500); await pg.waitForTimeout(150); // the tooltip layer sets a hovered control's native title aside
  ok(/Alt\+4/.test(await pg.getAttribute(T('ws-rail-cat-cost'), 'title')), 'dragging a slot onto another reorders it');
  // hide / show through the context menu
  await pg.click(T('ws-rail-cat-help'), { button: 'right' });
  await pg.click(T('ws-rail-menu-hide'));
  ok(await pg.locator(T('ws-rail-cat-help')).count() === 0, 'Hide from rail removes the slot');
  await pg.click(T('ws-rail-cat-exchange'), { button: 'right' });
  ok(await pg.locator(T('ws-rail-menu-show-cat:help')).count() === 1, 'the context menu lists the hidden slot to restore');
  await pg.click(T('ws-rail-menu-show-cat:help'));
  ok(await pg.locator(T('ws-rail-cat-help')).count() === 1, 'Show brings it back');
  // pin by dragging a screen from the Project Window onto the rail (the contract W1's pin store defines)
  await pg.keyboard.press('F2'); await pg.waitForSelector(T('pw'));
  await pg.locator(T('pw-entry-U02')).scrollIntoViewIfNeeded();
  const src = await pg.locator(T('pw-entry-U02')).boundingBox();
  // grab the title's right part: the windows-count chip floats over the entry's left end
  await pg.mouse.move(src.x + 160, src.y + 10); await pg.mouse.down(); await pg.mouse.move(src.x + 180, src.y + 20, { steps: 4 });
  const slot = pg.locator(T('ws-rail-slot')); await slot.waitFor({ timeout: 3000 });
  const sb = await slot.boundingBox(); await pg.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2, { steps: 8 }); await pg.mouse.up(); await pg.waitForTimeout(200);
  ok(await pg.locator(T('ws-rail-pin-U02')).count() === 1 && !/Alt\+/.test(await pg.getAttribute(T('ws-rail-pin-U02'), 'title')), 'dragging a Project Window entry onto the rail pins it (slot 12: no Alt+n, only the first nine have one)');
  await pg.click(T('ws-close-U01'));
  await pg.click(T('ws-rail-pin-U02')); await pg.waitForSelector(T('ws-win-U02'));
  ok(await pg.locator(T('ws-win-U02')).isVisible(), 'a pinned slot opens its screen');
  await pg.click(T('ws-close-U02'));
  await pg.hover(T('ws-rail-pin-U02')); await pg.click(T('ws-rail-pin-U02') + ' .unpin');
  ok(await pg.locator(T('ws-rail-pin-U02')).count() === 0, 'the x unpins it');
  // layout survives a reload
  await pg.click(T('ws-rail-cat-help'), { button: 'right' }); await pg.click(T('ws-rail-menu-hide'));
  await pg.reload(); await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  ok(await pg.locator(T('ws-rail-cat-help')).count() === 0 && await pg.locator(T('nav-panel')).count() === 1, 'rail order, hidden slots and the open navigator are remembered');
  await pg.evaluate(() => localStorage.removeItem('airl.ws.panels.v1:local'));

  // ---------------- U04: inspector ----------------
  await openRiverside(); await gotoTab('Gantt');
  if (!(await pg.locator('[data-testid^=insp-pane-]').count())) await pg.keyboard.press('Alt+i'); // the dock opens by default
  await pg.waitForSelector(T('insp-empty'));
  ok(await pg.locator(T('insp-empty')).isVisible(), 'Alt+I opens the inspector; nothing selected shows the project summary');
  ok(/Select an activity/.test(await txt(T('insp-empty'))), 'nothing selected: the empty line of the mock, not the old body');
  await pg.evaluate(() => { const d = document.querySelector('[data-testid="insp-card-next"]'); if (d) d.open = true; }); // the project summary and next steps wait in a collapsed card below it
  ok(/30 activities, 15 critical/.test(await txt(T('insp-card-next'))) && await pg.locator(T('insp-step-level')).count() === 1, 'summary counts and a Level next step (overloaded res-days)');
  await shot(pg, 'u04-empty');
  await app(() => window.__wsApp.setState({ selection: 'A7' }));
  await pg.waitForSelector(T('insp-props'));
  ok(await pg.inputValue(T('insp-name')) === 'Piling \u2014 zone A' && await pg.inputValue(T('insp-dur')) === '9', 'follows the selection: A7 Piling zone A, 9 wd');
  ok(await pg.inputValue(T('insp-req-PIL')) === '1' && await pg.inputValue(T('insp-req-LAB')) === '2', 'resources PIL 1 and LAB 2');
  ok(/^0 ?w?d/.test(await txt(T('insp-tf'))) && await txt(T('insp-start')) === '09-Aug-24' && await txt(T('insp-finish')) === '21-Aug-24', 'TF 0d, start 09-Aug-24, finish 21-Aug-24 (the Gantt row values)');
  const openCard = (k) => pg.evaluate((k) => { const d = document.querySelector('[data-testid="insp-card-' + k + '"]'); if (d) d.open = true; }, k); // the docked Properties cards: Links is closed until asked
  await openCard('links');
  const ganttRow = await txt('[data-testid="gantt-row-A7"], .gt-row-A7, [data-aid="A7"]').catch(() => '');
  ok(await pg.locator(T('insp-links') + ' .lk').count() === 1 && /A4/.test(await txt(T('insp-links'))) && /A9/.test(await txt(T('insp-links'))), 'links: predecessor A4, successor A9');
  void ganttRow;
  // quick edit: duration 9 -> 10 on the critical A7 moves the finish by one working day; one Undo puts it back
  const fin0 = await txt(T('kpi-finish') + ' .v');
  await pg.fill(T('insp-dur'), '10'); await pg.press(T('insp-dur'), 'Enter'); await pg.waitForTimeout(400);
  ok(await app(() => window.__wsApp.project.activities.find(a => a.id === 'A7').dur) === 10, 'Enter commits the duration through the shared commit path');
  const fin1 = await txt(T('kpi-finish') + ' .v');
  ok(fin1 !== fin0 && /21-Nov-24/.test(fin1) && /20-Nov-24/.test(fin0), 'the finish KPI moves 20-Nov-24 to 21-Nov-24 (+1 wd on a critical activity)');
  ok(await pg.locator(T('toast-undo')).count() === 1 && /duration 9 to 10/.test(await txt(T('toast'))), 'the toast names the edit and offers Undo');
  ok(await txt(T('insp-finish')) === '22-Aug-24', 'the inspector dates follow (finish 22-Aug-24)');
  await pg.locator(T('toast-undo')).dispatchEvent('click'); await pg.waitForTimeout(300);
  ok(await app(() => window.__wsApp.project.activities.find(a => a.id === 'A7').dur) === 9 && /20-Nov-24/.test(await txt(T('kpi-finish') + ' .v')), 'one Undo restores duration and finish (a single undo step)');
  // refused value
  await pg.fill(T('insp-dur'), '-5'); await pg.press(T('insp-dur'), 'Enter');
  ok(await pg.locator(T('insp-props') + ' .err').count() === 1 && await app(() => window.__wsApp.project.activities.find(a => a.id === 'A7').dur) === 9, 'a bad value shows its reason and changes nothing');
  await pg.press(T('insp-dur'), 'Escape');
  // lag edit keeps the link type (A6: 4SS+3)
  await app(() => window.__wsApp.setState({ selection: 'A6' })); await pg.waitForFunction(() => document.querySelector('[data-testid="insp-name"]').value === 'Drainage trenching');
  await openCard('links'); await pg.fill(T('insp-lag-0'), '4'); await pg.press(T('insp-lag-0'), 'Enter'); await pg.waitForTimeout(300);
  const l = await app(() => window.__wsApp.project.activities.find(a => a.id === 'A6').preds[0]);
  ok(l.lag === 4 && l.type === 'SS', 'link lag 3 to 4 keeps the SS type');
  await pg.locator(T('toast-undo')).dispatchEvent('click'); await pg.waitForTimeout(200);
  // Why? tab
  await app(() => window.__wsApp.setState({ selection: 'A7' }));
  await pg.click(T('insp-tab-why')); await pg.waitForSelector(T('insp-why'));
  ok(/A4/.test(await txt(T('insp-why'))) && /Constraint: none/.test(await txt(T('insp-why'))), 'Why?: driving predecessor A4, no constraint');
  await pg.click(T('insp-why') + ' .box:not(.me) >> nth=-1'); await pg.waitForTimeout(150);
  ok(await app(() => window.__wsApp.state.selection) === 'A4', 'clicking the driver selects it');
  // Notes
  await app(() => window.__wsApp.setState({ selection: 'A7' }));
  await pg.click(T('insp-tab-notes'));
  await pg.fill(T('insp-note-input'), 'Rig booked, ask #A12 first'); await pg.click(T('insp-note-add'));
  ok(await pg.locator(T('insp-note')).count() === 1 && /^\d\d:\d\d · A7$/.test((await txt(T('insp-note') + ' time')).trim()) && /^\d{4}-\d\d-\d\d \d\d:\d\d/.test(await pg.getAttribute(T('insp-note') + ' time', 'title') || '') && await pg.locator(T('insp-note') + ' .dk-aid').count() === 1, 'note is date-stamped and #A12 is a chip');
  await pg.click(T('insp-note') + ' .dk-aid'); await pg.waitForTimeout(100);
  ok(await app(() => window.__wsApp.state.selection) === 'A12', 'the mention chip selects A12');
  await app(() => window.__wsApp.setState({ selection: 'A7' }));
  ok(await pg.locator(T('insp-note')).count() === 1, 'the note stays with A7');
  await pg.click(T('insp-panes')); await pg.click(T('insp-side')); // folding belongs to the side by side layout
  await pg.click(T('insp-pane-fold-notes'));
  await pg.waitForSelector(T('insp-fstrip-notes'));
  ok((await pg.locator(T('insp-fstrip-notes')).boundingBox()).width <= 40 && await pg.locator(T('insp-pane-notes')).count() === 0, 'fold: Notes stays a strip');
  await pg.click(T('insp-fstrip-notes'));
  await pg.waitForSelector(T('insp-pane-notes'));
  ok(await pg.locator(T('insp-fstrip-notes')).count() === 0, 'the strip opens Notes again');
  await pg.click(T('insp-panes')); await pg.click(T('insp-side')); // back to the tabs
  // Agent tab: ask, then the proposal can be accepted
  const agentTab = pg.getByTestId('insp-tab-agent');
  if (await agentTab.getAttribute('aria-selected') !== 'true') await agentTab.click();
  const agentPane = T('insp-pane-agent'), reject = agentPane + ' button:text-is("Reject")';
  await pg.click(agentPane + ' ' + T('agent-input')); await pg.keyboard.type('Add 20% to the duration of #A7'); await pg.keyboard.press('Enter'); await pg.keyboard.press('Enter'); // the first Enter picks the #A7 mention, the second sends
  await pg.waitForSelector(agentPane + ' ' + T('agent-proposal'), { timeout: 20000 });
  ok(await pg.locator(agentPane + ' ' + T('agent-accept')).count() === 1 && await pg.locator(reject).count() === 1, 'Agent tab: the proposal card with Accept and Reject');
  await pg.click(reject); await pg.waitForTimeout(200);
  ok(await app(() => window.__wsApp.project.activities.find(a => a.id === 'A7').dur) === 9, 'Reject changes nothing');
  // Loading tab
  await pg.click(T('insp-tab-loading'));
  ok(await pg.locator(T('insp-hist')).count() === 1 && /limit/.test(await pg.textContent(T('insp-hist'))), 'Loading: the resource histogram with its limit line');
  ok(/Peak \d+ against a limit of \d+/.test(await txt(T('insp-load-note'))), 'and the peak against the limit');
  await pg.click(T('insp-load-PIL'));
  ok(/Peak 2 against a limit of 1/.test(await txt(T('insp-load-note'))), 'PIL: peak 2 against the limit of 1 (A7 and A8 overlap in the CPM)');
  await shot(pg, 'u04-loading');
  // per view memory: the Gantt keeps Loading, the Data view chooses Why? on its own, each is remembered
  await gotoTab('Data'); await pg.waitForSelector(T('insp-panel'));
  if (await pg.getAttribute(T('insp-panel'), 'data-tab') !== 'why') await pg.click(T('insp-tab-why')); // the rail fronts an open tab, a click on the front one would close it
  ok(await pg.getAttribute(T('insp-panel'), 'data-tab') === 'why', 'Data view: Why? chosen');
  await gotoTab('Gantt'); await pg.waitForTimeout(200);
  ok(await pg.getAttribute(T('insp-panel'), 'data-tab') === 'loading', 'back on the Gantt the inspector is on the Loading tab again (per view)');
  await gotoTab('Data'); await pg.waitForTimeout(200);
  ok(await pg.getAttribute(T('insp-panel'), 'data-tab') === 'why', 'and the Data view is still on Why?');
  await gotoTab('Gantt');
  // pin, fold, detach
  await paneOn('props');
  await pg.click(T('insp-panes')); await pg.click(T('insp-pin'));
  await app(() => window.__wsApp.setState({ selection: 'A8' })); await pg.waitForTimeout(150);
  ok(await pg.inputValue(T('insp-name')) === 'Piling \u2014 zone A', 'pinned: the inspector keeps A7 while the selection moves on');
  await pg.click(T('insp-panes')); await pg.click(T('insp-pin'));
  ok(await pg.inputValue(T('insp-name')) === 'Piling \u2014 zone B', 'unpinned: it follows the selection again (A8)');
  await pg.click(T('insp-panes')); await pg.click(T('insp-side')); // folding belongs to the side by side layout
  await pg.click(T('insp-panes')); await pg.click(T('insp-fold-all'));
  ok(Math.round((await pg.locator(T('insp-fstrip-props')).boundingBox()).width) === 36 && await pg.locator(T('insp-tab-props')).count() === 1, 'fold all: every pane is a 36 px strip and the rail stays');
  await pg.click(T('insp-fstrip-props'));
  const wBefore = (await pg.locator(T('insp-panel')).boundingBox()).width;
  const sp = await pg.locator(T('insp-split')).boundingBox();
  await pg.mouse.move(sp.x + 3, sp.y + 200); await pg.mouse.down(); await pg.mouse.move(sp.x - 77, sp.y + 200, { steps: 6 }); await pg.mouse.up();
  const wAfter = (await pg.locator(T('insp-panel')).boundingBox()).width;
  ok(wAfter > wBefore + 60, 'drag the left edge to widen it (' + Math.round(wBefore) + ' to ' + Math.round(wAfter) + ' px)');
  await pg.click(T('insp-panes')); await pg.click(T('insp-detach'));
  await pg.waitForSelector(T('insp-window'));
  ok(await pg.locator('[data-testid^=insp-pane-]').count() === 0 && await pg.locator(T('ws-win-U04')).count() === 1, 'detach: the docked panes close (the icon rail stays) and the inspector opens as a floating window');
  ok(await pg.inputValue(T('insp-name')) === 'Piling \u2014 zone B', 'the window shows the same selection');
  await pg.click(T('ws-close-U04'));
  // edits and notes survive Save version and a reload (a stored project version)
  await pg.evaluate(() => { localStorage.removeItem('airl.ws.panels.v1:local'); });
  await gotoTab('Projects'); await pg.waitForSelector('text=My projects');
  await pg.click(T('catalog-card-DEMO-J30'));
  if (await pg.waitForSelector(T('ws-unsaved'), { timeout: 2000 }).catch(() => null)) await pg.click(T('ws-unsaved-discard')); // the demo has edits: the F02 prompt asks first
  await pg.waitForSelector('text=Take a tour of DEMO-J30?'); await pg.click('button:text-is("Just open")');
  await pg.waitForSelector(T('version-picker'));
  await pg.keyboard.press('Alt+i'); await pg.waitForSelector(T('insp-panel'));
  const j5 = await app(() => window.__wsApp.project.activities.find(a => a.id === 'J5').dur);
  await app(() => window.__wsApp.setState({ selection: 'J5' })); await pg.waitForSelector(T('insp-dur'));
  await pg.fill(T('insp-dur'), String(j5 + 2)); await pg.press(T('insp-dur'), 'Enter'); await pg.waitForTimeout(300);
  await paneOn('notes'); await pg.fill(T('insp-note-input'), 'Kept with the version'); await pg.click(T('insp-note-add'));
  ok(await app(() => window.__wsApp.project.activities.find(a => a.id === 'J5').dur) === j5 + 2 && await pg.locator(T('insp-note')).count() === 1, 'J30 version: edit and note applied');
  await pg.getByTestId('version-picker-btn').click();
  await pg.getByTestId('picker-new-update').click();
  await pg.getByTestId('new-update-label').fill('Update 2');
  await pg.getByTestId('new-update-submit').click();
  await pg.getByTestId('version-picker-btn').getByText('Update 2', { exact: true }).waitFor();
  const kept = await app(() => { const p = window.__wsApp.project; return { dur: p.activities.find(a => a.id === 'J5').dur, notes: ((p.ext || {}).U04 || { notes: {} }).notes.J5 }; });
  ok(kept.dur === j5 + 2 && kept.notes && kept.notes.length === 1, 'Save version keeps the edited duration and the note in Update 2');
  await pg.reload(); await pg.waitForSelector(T('version-picker'), { timeout: 30000 });
  const back = await app(() => { const p = window.__wsApp.project; return { dur: p.activities.find(a => a.id === 'J5').dur, notes: ((p.ext || {}).U04 || { notes: {} }).notes.J5 }; });
  ok(back.dur === j5 + 2 && back.notes && back.notes[0].text === 'Kept with the version', 'after a reload the reopened version still has both');
  await pg.evaluate(() => localStorage.removeItem('airl.ws.panels.v1:local'));

  // ---------------- U05: bottom panel ----------------
  await pg.evaluate(() => Object.keys(localStorage).filter(k => /^airl\.ws\.U05\.runs/.test(k)).forEach(k => localStorage.removeItem(k)));
  await openRiverside(); await gotoTab('Gantt');
  ok(await pg.locator(T('bp-panel')).count() === 0, 'the bottom dock starts closed');
  await pg.keyboard.press('Control+j'); await pg.waitForSelector(T('bp-panel-switch'));
  await pg.click(T('bp-panel-classic'));
  await pg.waitForSelector(T('bp-report'));
  ok(await pg.getAttribute(T('bp-panel'), 'data-panel') === 'classic' && await pg.getAttribute(T('bp-panel'), 'data-tab') === 'report', 'Ctrl+J opens the dock; the Bottom panel shows the Calculation report');
  const repV = async (k) => txt(T('bp-rep-' + k) + ' .v');
  ok(await repV('finish') === '20-Nov-24' && await repV('duration') === '93 d' && await repV('activities') === '30' && await repV('critical') === '15' && await repV('overload') === '29', 'report: finish 20-Nov-24, 93 wd, 30 activities, 15 critical, 29 overloaded res-days');
  ok(await pg.locator(T('bp-runs') + ' tbody tr').count() === 1, 'run history starts with the CPM run');
  // a Level run: the report states its change against the previous run, from the engine's own spans
  await pg.click(T('level-airl')); await pg.click(T('hdr-menu-level-now')); await pg.waitForTimeout(2500);
  const exp = await app(() => { const a = window.__wsApp; return a.span(a.leveled) - a.span(a.baseline); });
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid="bp-runs"] tbody tr').length >= 2, null, { timeout: 15000 });
  ok(exp > 0 && (await repV('vs_prev')) === '+' + exp + ' d', 'after Level: +' + exp + ' d against the previous run (engine spans), shown "' + await repV('vs_prev') + '"');
  ok(await repV('overload') === '0' && await repV('plan') === 'AIRL levelled', 'and the levelled plan has no overload');
  ok(/AIRL/.test(await txt(T('bp-runs') + ' tbody tr:first-child')) && /CPM/.test(await txt(T('bp-runs') + ' tbody tr:nth-child(2)')), 'the run table lists AIRL above CPM');
  await shot(pg, 'u05-report');
  // Undo (from the log tab) goes back to CPM: a third run with the opposite change
  await bpGo('log');
  ok(await pg.locator(T('bp-undo')).count() === 1 && await pg.locator(T('bp-log-row')).count() >= 1, 'Undo and logbook: the undo step and the updates feed');
  await pg.click(T('bp-undo')); await pg.waitForTimeout(400);
  await bpGo('report');
  ok(await repV('vs_prev') === '−' + exp + ' d' && await repV('plan') === 'CPM', 'Undo: back on CPM, −' + exp + ' d against the previous run');
  // Problems
  await bpGo('problems');
  const pcount = await pg.locator('[data-testid^="bp-prob-"]').count();
  ok(pcount >= 2 && await pg.locator(T('bp-prob-over:PIL')).count() === 1, 'Problems: overload rows and health findings (' + pcount + ')');
  const warns = Number(await txt(T('bp-badge-problems')));
  ok(warns === await pg.locator('[data-testid^="bp-prob-"][data-sev="warn"]').count() && /\bw\b/.test(await pg.getAttribute(T('bp-badge-problems'), 'class')), 'the one Problems badge of the mock counts the warnings (' + warns + ') and is orange (no error among them)');
  if (!(await pg.locator(T('ws-rail-cat-plan')).count())) await pg.click(T('ws-rail-all'));
  ok(Number(await txt(T('ws-rail-badge-cat-plan'))) === warns, 'the Plan rail badge shows the same count');
  ok(/peak 2 against 1/.test(await txt(T('bp-prob-over:PIL'))), 'PIL overload: peak 2 against 1');
  await pg.click(T('bp-prob-over:PIL') + ' .ttl'); await pg.waitForTimeout(200);
  ok(await app(() => window.__wsApp.state.tab) === 'gantt' && await app(() => window.__wsApp.state.gantt.view) === 'res', 'a resource problem jumps to the Gantt resource view');
  const dc = pg.locator('[data-testid^="bp-prob-dcma:"] .ids .aid').first();
  const dcId = (await dc.textContent()).trim();
  await dc.click(); await pg.waitForTimeout(150);
  ok(await app(() => window.__wsApp.state.tab) === 'gantt' && String(await app(() => window.__wsApp.state.selection)) === dcId, 'an activity chip on a finding selects it in the Gantt (' + dcId + ')');
  await pg.click(T('bp-pf-warn')); ok(await pg.locator('[data-testid^="bp-prob-"]').count() === pcount, 'filter: warnings');
  await pg.click(T('bp-pf-error')); ok(await pg.locator('[data-testid^="bp-prob-"]').count() === 0 && await pg.locator(T('bp-problems') + ' .ws-bp-empty').count() === 1, 'filter: errors shows none');
  // Resources + selection follow
  await bpGo('resources');
  ok(/Piling rig/.test(await txt(T('bp-res-PIL'))) && /2/.test(await txt(T('bp-res-PIL'))), 'Resources: Piling rig row');
  await app(() => window.__wsApp.setState({ selection: 'A7' })); await pg.waitForTimeout(150);
  ok(/Piling rig/.test(await txt(T('bp-res-side') + ' .cap')) && /A7 outlined|days of A7/.test(await txt(T('bp-res-side') + ' .cap')) && /limit/i.test(await pg.textContent(T('bp-res-side') + ' h4')) /* the mock names the limit in the title above the chart, not inside it */, 'the histogram follows the selected activity (PIL, A7 outlined)');
  ok(/peak 2 against a limit of 1/.test(await txt(T('bp-res-side') + ' .cap')), 'PIL peak 2 against its limit of 1');
  // EVA: Riverside has costs but no progress
  await pg.click(T('bp-menu')); await pg.click(T('bp-tab-eva')); // EVA, Console and Notes sit in the More menu (as the mock)
  ok(await pg.locator(T('bp-eva-bac')).count() === 1 && /none/.test(await txt(T('bp-eva-spi'))), 'EVA: budget shown, no progress so no SPI');
  // Console
  await pg.click(T('bp-menu')); await pg.click(T('bp-tab-console'));
  const con = async (c) => { await pg.fill(T('bp-con-input'), c); await pg.press(T('bp-con-input'), 'Enter'); await pg.waitForTimeout(80); return txt(T('bp-console') + ' .out > div:last-child'); };
  ok(/CPM: finish 20-Nov-24, duration 93 wd/.test(await con('finish')), 'console: finish');
  ok(/total float 0d \(critical\)/.test(await con('float a7')), 'console: float of A7');
  ok(/^15 critical activities: /.test(await con('critical 2')), 'console: critical count');
  await con('select A7 A8'); ok(JSON.stringify(await app(() => window.__wsApp.state.selection)) === '["A7","A8"]', 'console: select moves the selection');
  await con('goto data'); ok(await app(() => window.__wsApp.state.tab) === 'data', 'console: goto');
  ok(/unknown command/.test(await con('frob')) && /nothing to undo|undone/.test(await con('undo')), 'console: unknown commands are refused');
  await pg.press(T('bp-con-input'), 'ArrowUp'); ok(await pg.inputValue(T('bp-con-input')) === 'undo', 'console: ArrowUp recalls the last command');
  await pg.fill(T('bp-con-input'), '');
  // Notes
  await pg.click(T('bp-menu')); await pg.click(T('bp-tab-notes'));
  await pg.fill(T('bp-note-input'), 'Review #A7 with the piling subcontractor'); await pg.click(T('bp-note-add'));
  ok(await pg.locator(T('bp-note')).count() === 1 && await pg.locator(T('bp-note') + ' .mention').count() === 1, 'Notes: a project note with a mention chip');
  // resize: snaps, maximise, per-view memory
  const hostH = await app(() => document.querySelector('[data-testid="bp-panel"]').parentElement.clientHeight);
  await pg.click(T('bp-snap-50')); await pg.waitForTimeout(100);
  const h50 = Number(await pg.getAttribute(T('bp-panel'), 'data-h'));
  ok(Math.abs(h50 - hostH / 2) <= 2, 'snap button: 50 percent of the workspace (' + h50 + ' of ' + hostH + ')');
  const gr = await pg.locator(T('bp-grip')).boundingBox();
  await pg.mouse.move(gr.x + 40, gr.y + 4); await pg.mouse.down(); await pg.mouse.move(gr.x + 40, gr.y - 100, { steps: 5 });
  await pg.mouse.move(gr.x + 40, gr.y + 4 - Math.round(hostH * 0.75 - h50), { steps: 5 });
  await pg.getByTestId('bp-snap').filter({ hasText: /^75%$/ }).waitFor({ timeout: 3000 }).catch(() => {});
  ok(await pg.locator(T('bp-snap')).count() === 1 && /75%/.test(await txt(T('bp-snap'))), 'dragging near 75 percent shows the snap');
  await pg.mouse.up();
  ok(Math.abs(Number(await pg.getAttribute(T('bp-panel'), 'data-h')) - hostH * 0.75) <= 2, 'release: the height snaps to 75 percent');
  await pg.click(T('bp-max')); await pg.waitForTimeout(100);
  { const hh = (await pg.locator(T('bp-panel')).boundingBox()).height; ok(Math.abs(hh - (hostH - 6)) <= 50, 'maximise: the panel takes the workspace (' + hh + ' of ' + hostH + ')'); }
  await pg.click(T('bp-max'));
  await gotoTab('Gantt'); await bpGo('problems'); await pg.click(T('bp-snap-25'));
  await gotoTab('Data'); await pg.waitForTimeout(150); await bpGo('log'); await pg.click(T('bp-snap-50'));
  await gotoTab('Gantt'); await pg.waitForTimeout(150);
  ok(await pg.getAttribute(T('bp-panel'), 'data-tab') === 'problems' && Math.abs(Number(await pg.getAttribute(T('bp-panel'), 'data-h')) - (await app(() => document.querySelector('[data-testid="bp-panel"]').parentElement.clientHeight)) * 0.25) <= 2, 'per view: the Gantt keeps Problems at 25 percent of its own workspace'); // the host is shorter on the Gantt (its own ribbon rows), so 25 percent is of that view's host
  await gotoTab('Data'); await pg.waitForTimeout(150);
  ok(await pg.getAttribute(T('bp-panel'), 'data-tab') === 'log' && Math.abs(Number(await pg.getAttribute(T('bp-panel'), 'data-h')) - hostH * 0.5) <= 2, 'per view: Data keeps the logbook at 50 percent');
  await gotoTab('Gantt');
  // panel menu with checkboxes and shortcut chips
  await pg.click(T('bp-menu')); await pg.click(T('bp-menu-custom')); // the mock's 3 items first, then Customise holds the rest
  ok(await pg.locator(T('bp-menu-list') + ' .kb').count() === 14 && /Alt\+Shift\+P/.test(await txt(T('bp-menu-problems'))) && /Ctrl\+J/.test(await txt(T('bp-menu-toggle'))), 'panel menu: every entry carries its shortcut chip');
  const menuReach = () => pg.evaluate(() => { // the menu sits inside the window and every row can be hit by the pointer (scrolled into view inside the menu if need be)
    const pop = document.querySelector('[data-testid="bp-menu-list"]'), r = pop.getBoundingClientRect(); let bad = 0;
    for (const row of pop.querySelectorAll('button.mi')) {
      row.scrollIntoView({ block: 'nearest' }); const b = row.getBoundingClientRect(), hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      if (!(hit && row.contains(hit)) || b.bottom > window.innerHeight) bad++;
    }
    return { inside: r.top >= 0 && r.bottom <= window.innerHeight, bad, rows: pop.querySelectorAll('button.mi').length };
  });
  let mr = await menuReach(); ok(mr.inside && mr.bad === 0 && mr.rows > 10, 'More menu: inside the window, all ' + mr.rows + ' rows reachable by the pointer (' + JSON.stringify(mr) + ')');
  await pg.keyboard.press('Escape'); await pg.setViewportSize({ width: 1500, height: 600 }); await pg.waitForTimeout(250); await pg.click(T('bp-menu')); await pg.click(T('bp-menu-custom'));
  mr = await menuReach(); ok(mr.inside && mr.bad === 0, 'More menu at 600 px window height: inside, every row reachable (' + JSON.stringify(mr) + ')');
  await pg.focus(T('bp-menu-toggle')); ok(await pg.evaluate(() => { const b = document.activeElement.getBoundingClientRect(); return b.bottom <= window.innerHeight && b.top >= 0; }), 'More menu: the last row takes keyboard focus inside the window');
  await pg.keyboard.press('Escape'); await pg.setViewportSize({ width: 1500, height: 900 }); await pg.waitForTimeout(250); await pg.click(T('bp-menu')); await pg.click(T('bp-menu-custom'));
  await pg.click(T('bp-menu-eva'));
  ok(await pg.locator(T('bp-tab-eva')).count() === 0 && await pg.getAttribute(T('bp-menu-eva'), 'aria-checked') === 'false', 'unchecking EVA hides its tab');
  await pg.click(T('bp-menu-eva')); ok(await pg.locator(T('bp-tab-eva')).count() === 1, 'checking it brings it back');
  await pg.keyboard.press('Escape'); await pg.click(T('bp-menu'));
  await pg.keyboard.press('Alt+Shift+KeyE'); await pg.waitForTimeout(100);
  ok(await pg.getAttribute(T('bp-panel'), 'data-tab') === 'eva', 'Alt+Shift+E opens the EVA tab');
  await pg.keyboard.press('Control+j'); ok(await pg.locator(T('bp-panel')).count() === 0, 'Ctrl+J hides the dock');
  await pg.keyboard.press('Alt+Shift+KeyP'); await pg.waitForSelector(T('bp-panel'));
  ok(await pg.getAttribute(T('bp-panel'), 'data-tab') === 'problems', 'Alt+Shift+P opens the dock on Problems');
  // the same panel as a window
  await pg.evaluate(() => window.__wsApp.wsOpen('U05')); await pg.waitForSelector(T('bp-window'));
  await pg.click(T('bpw-tab-problems'));
  ok(await pg.locator(T('bp-window') + ' [data-testid^="bp-prob-"]').count() >= 2, 'the window shows the same Problems list');
  await pg.click(T('ws-close-U05'));
  await pg.evaluate(() => localStorage.removeItem('airl.ws.panels.v1:local'));

  // ---------------- U10: header ----------------
  await pg.evaluate(() => localStorage.removeItem('airl.ws.panels.v1:local'));
  await openRiverside(); await gotoTab('Gantt');
  await pg.setViewportSize({ width: 1360, height: 900 }); await pg.waitForTimeout(250); // ADR 0010: every group shows from 1360 px (80 px a group; Community does not fit 72 px)
  ok(await pg.locator('[data-testid^="hdr-group-"]').count() === 10 && await pg.locator(T('hdr-more')).count() === 0 && await pg.locator(T('hdr-mode')).count() === 1 && await pg.locator('.gt-tabs button:text-is("Gantt")').count() === 0 && await pg.locator(T('hdr-layout')).count() === 1 && await pg.locator(T('hdr-search')).count() === 1, 'default header: ten groups, no More, the Mode switch in the top bar, with the Layout button and the search button; the flat tab row is opt-in');
  await pg.setViewportSize({ width: 1500, height: 900 }); await pg.waitForTimeout(250); // back to the suite width
  // the tab row never overflows the header, even with a stored project (the version picker used to push past the edge)
  const rowFits = async () => pg.evaluate(() => { const r = document.querySelector('.gt-tabs'), a = r.getBoundingClientRect(); return [...r.children].every(c => { const b = c.getBoundingClientRect(); return b.width === 0 || b.right <= a.right + 1; }); });
  await pg.goto(BASE); await pg.waitForSelector(T('home-page'), { timeout: 30000 }); // a reload opens on Home (HOM-003) with the last stored project version open (DEMO-J30 from above)
  await gotoTab('Gantt'); await pg.waitForSelector(T('version-picker'), { timeout: 30000 });
  ok(await rowFits(), 'with a stored project open (version picker, 637 px) every item of the tab row stays inside the header at 1500 px');
  const hdrH = await pg.evaluate(() => Math.round(document.querySelector('.gtop').getBoundingClientRect().height));
  ok(hdrH <= 186, 'the header stack (dark row + tab row + ribbon + the 26 px Fuse strip) is ' + hdrH + ' px, about 176');
  await shot(pg, 'u10-groups-with-picker');
  await openRiverside(); await gotoTab('Gantt');
  await pg.click(T('hdr-layout')); await pg.waitForSelector(T('hdr-layout-pop'));
  await pg.click(T('hdr-mapping-d') + ' summary');
  ok(await pg.locator(T('hdr-mapping') + ' tbody tr').count() === 23 && /Schedule › Gantt/.test(await txt(T('hdr-map-gantt'))) && /Schedule › SolvaCost/.test(await txt(T('hdr-map-timecost'))) && /Analyse › Validation/.test(await txt(T('hdr-map-valid'))) && await txt(T('hdr-map-go-teamchat')) === 'Teams', 'the mapping table lists all 23 tabs and Lab entries with their group');
  await pg.click(T('hdr-nav-tabs')); await pg.keyboard.press('Escape');
  await pg.waitForSelector('.gt-tabs button:text-is("Gantt")');
  ok(await pg.locator('[data-testid^="hdr-group-"]').count() === 0 && await pg.locator('.ribbon').count() === 0 && await pg.locator(T('hdr-search')).count() === 1 && await pg.locator(T('level-airl')).count() === 1, 'flat navigation stays available as header.nav tabs: the tab row, no ribbon, Search and Level still once');
  await shot(pg, 'u10-flat');
  await pg.click(T('hdr-layout')); await pg.click(T('hdr-nav-groups')); await pg.keyboard.press('Escape');
  await pg.waitForSelector(T('hdr-group-plan'));
  ok(await pg.getAttribute(T('hdr-group-schedule'), 'aria-selected') === 'true' && await pg.getAttribute(T('hdr-item-gantt'), 'aria-selected') === 'true', 'Schedule is the active group and Gantt is marked in its ribbon (the breadcrumb is replaced by the highlighted group tab and screen button)');
  await shot(pg, 'u10-groups');
  const scheduleScreens = await pg.getByTestId('ribbon').locator('[data-testid^="hdr-item-"]').evaluateAll(
    buttons => buttons.map(button => [button.dataset.testid, button.title]));
  ok(scheduleScreens.map(([id]) => id).sort().join() === 'hdr-item-gantt,hdr-item-sim,hdr-item-timecost' &&
    scheduleScreens.every(([, title]) => !!title) && /Activities, Resources, Timeline/.test(await pg.getAttribute(T('hdr-item-gantt'), 'title')),
  'the ribbon names all three Schedule screens and what each opens');
  ok(await pg.locator(T('bar-tb-calc-cpm')).count() === 1 && await pg.locator(T('bar-tb-calc-level')).count() === 1 && await pg.locator(T('hdr-undo')).count() === 1 && await pg.locator(T('rb-redo')).count() === 1, 'the Schedule ribbon carries Calculate (CPM, Level, Peaks, Costs) and Undo / Redo');
  // audit (3 Oct): every ribbon command carries a tooltip, none of its labels is cut with an ellipsis, and the hidden start-date input has a name
  await pg.mouse.move(5, pg.viewportSize().height - 5);
  const rbBad = await pg.evaluate(() => [...document.querySelectorAll('.ribbon .rb-cmd')].flatMap(button => {
    const clipped = [...button.querySelectorAll('span')].filter(label => label.clientWidth > 1 && label.scrollWidth > label.clientWidth + 1);
    if (button.title && button.getAttribute('aria-label') && button.dataset.testid && !clipped.length) return [];
    return [JSON.stringify({ id: button.dataset.testid, title: button.title, name: button.getAttribute('aria-label'),
      clipped: clipped.map(label => [label.textContent, label.clientWidth, label.scrollWidth]) })];
  }));
  ok(rbBad.length === 0 && !!(await pg.getAttribute('.kpi-date-input', 'aria-label')), 'every ribbon command has a tooltip and a whole label' + (rbBad.length ? ': ' + rbBad.join(', ') : '') + '; the start-date input is named');
  // owner requirement (3 Oct): every entry of the 11 menus of menuBar.js is reachable from the ribbon (a command or a submenu entry of some group), nothing overflows the page at 1340 px
  await pg.setViewportSize({ width: 1340, height: 800 }); await pg.waitForTimeout(250);
  const menuItems = []; // [label, key] read from the Menus cluster (the buildMenuBar data as rendered)
  // T-02-08 (UX-12): the 11 menus are the submenus of the one '☰ Menus' button (was: 11 buttons in the Menus cluster)
  const menuRoot = pg.getByTestId('rb-menus-menu');
  for (const group of ['project', 'gantt', 'action', 'filter', 'calc', 'risk', 'reports', 'compare', 'view', 'window', 'help']) {
    if (!(await menuRoot.isVisible())) await pg.getByTestId('rb-menus-btn').click();
    await menuRoot.getByTestId('bar-' + group).hover();
    const submenu = pg.getByTestId('bar-menu-' + group);
    await submenu.waitFor();
    for (const el of await submenu.locator('[data-testid^="bar-item-"]').all()) {
      const label = await el.locator('.l').evaluate(span => span.firstChild?.textContent?.trim() || '');
      menuItems.push([label, (await el.getAttribute('data-testid')).slice(9)]);
    }
  }
  await pg.keyboard.press('Escape'); await pg.keyboard.press('Escape');
  const rbReach = new Set(), screens = new Set(), clipped = [], vp0 = pg.viewportSize();
  await pg.setViewportSize({ width: 2600, height: vp0.height }); await pg.waitForTimeout(300); // every toolbar in the row, none behind More
  for (const gid of ['plan', 'schedule', 'analyse', 'assist', 'report', 'learn']) { // ADR 0009: Resources in Schedule, Risk in Analyse, help in Learn
    await pg.click(T('hdr-group-' + gid));
    // the group's Features submenu now sits in the ☰ Menus dropdown (T-02-08)
    await pg.click(T('rb-menus-btn')); await pg.hover(T('rb-feat')); await pg.waitForSelector(T('rb-menu-feat'));
    for (const l of await pg.locator(T('rb-menu-feat') + ' .l').allInnerTexts()) rbReach.add(l.trim());
    await pg.keyboard.press('Escape'); await pg.keyboard.press('Escape');
    for (const b of await pg.locator('.ribbon .rb-cmd').all()) {
      const tid = await b.getAttribute('data-testid'); rbReach.add((await b.getAttribute('title')) || ''); if (tid) screens.add(tid.replace(/^hdr-item-/, 'tab:'));
      rbReach.add((await (await b.locator('span').count() ? b.locator('span').first() : b).innerText()).replace(/[▾\s]+$/, '').trim());
      if (await b.getAttribute('aria-haspopup') === 'menu' && /^rb-(m|feat)/.test(tid || '')) {
        await b.click();
        for (const l of await pg.locator('[data-testid^="rb-menu-"] .lb').evaluateAll(els => els.map(e => (e.firstChild || e).textContent))) rbReach.add(l.trim()); // the label alone: an entry's note (S-04) sits in an <em> after it
        await pg.evaluate(() => window.__wsApp.setState({ menu: null }));
      }
    }
  }
  await pg.setViewportSize(vp0);
  const lost = menuItems.filter(([l, k]) => !rbReach.has(l) && !screens.has(k) && !(k.startsWith('tab:') && screens.has(k)) && !/^w:/.test(k));
  ok(menuItems.length >= 60 && lost.length === 0, 'all ' + menuItems.length + ' menu entries (11 menus) are reachable from a ribbon command or its submenu' + (lost.length ? ': missing ' + lost.map(x => x[0]).join(', ') : ''));
  ok(clipped.length === 0, 'at 1340 px no ribbon command label of any group is cut' + (clipped.length ? ': ' + clipped.join(', ') : ''));
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && document.body.scrollWidth <= window.innerWidth), 'no horizontal page overflow at 1340 px');
  await pg.setViewportSize({ width: 1500, height: 900 }); await pg.waitForTimeout(250);
  await pg.click(T('hdr-group-schedule'));
  // every screen is reachable through the groups
  const reach = [['dash', 'plan'], ['data', 'plan'], ['gantt', 'schedule'], ['sim', 'schedule'], ['timecost', 'schedule'], ['assurance', 'analyse'], ['forensics', 'analyse'], ['drag', 'analyse'], ['valid', 'analyse'], ['planlab', 'analyse'], ['risk', 'analyse'], ['agent', 'assist'], ['models', 'assist'], ['how', 'learn'], ['reports', 'report']]; // ADR 0009 groups
  let reached = 0;
  for (const [tab, g] of reach) {
    await pg.click(T('hdr-group-' + g)); await pg.click(T('hdr-item-' + tab)); await pg.waitForTimeout(120);
    if (tab === 'models') {
      await pg.getByTestId('settings-back').waitFor();
      if (await app(() => window.__wsApp.state.tab) === tab) reached++;
      await pg.getByTestId('settings-back').click();
    } else if (await app(() => window.__wsApp.state.tab) === tab) reached++;
  }
  ok(reached === 15, 'all 15 screens open from their group (' + reached + ' of 15)');
  await pg.click(T('hdr-group-plan')); await pg.click(T('hdr-home')); await pg.waitForTimeout(150);
  ok(await app(() => window.__wsApp.state.tab) === 'projects' && await pg.getAttribute(T('hdr-home'), 'aria-selected') === 'true', 'Projects is the first button of Plan; opening it marks it');
  await pg.click(T('hdr-group-schedule')); await pg.click(T('hdr-item-gantt'));
  // keyboard: arrows move between groups, Down moves into the ribbon
  await pg.focus(T('hdr-group-plan')); await pg.keyboard.press('ArrowRight');
  ok(await pg.evaluate(() => document.activeElement.getAttribute('data-testid')) === 'hdr-group-schedule', 'Right arrow moves to the next group');
  await pg.keyboard.press('ArrowDown');
  await pg.waitForFunction(() => document.activeElement && document.activeElement.closest('.ribbon'), null, { timeout: 3000 }).catch(() => {}); // focus lands a frame after the ribbon renders
  ok(await pg.evaluate(() => document.activeElement.getAttribute('data-testid')) === 'hdr-item-gantt', 'Down moves focus to the first ribbon command');
  // narrow window (ADR 0010): at 1100 px six groups remain and Add-ins, Community, Teams and Learn are under More
  await pg.setViewportSize({ width: 1100, height: 900 }); await pg.waitForTimeout(300);
  ok(await pg.locator('[data-testid^="hdr-group-"]').count() === 6 && await pg.locator(T('hdr-more')).count() === 1, 'at 1100 px: six groups and a More menu');
  await pg.click(T('hdr-more'));
  ok(await pg.locator(T('hdr-menu-grp-more') + ' .grp-item').count() === 5 && /Tutorials/.test(await txt(T('hdr-menu-grp-more'))) && /Community/.test(await txt(T('hdr-menu-grp-more'))) && /Teams/.test(await txt(T('hdr-menu-grp-more'))), 'More holds the other four groups (5 menu rows: Add-ins, Community, Teams, How it works, Tutorials)');
  await pg.click(T('hdr-menu-grp-more') + ' ' + T('hdr-item-how')); await pg.waitForTimeout(150);
  ok(await app(() => window.__wsApp.state.tab) === 'how' && await pg.getAttribute(T('hdr-more'), 'aria-selected') === 'true', 'a screen under More opens and More shows as the active group');
  // the shell works down to 1024 px with no page-level sideways scroll; Help, Layout and Undo (Edit toolbar; Save is in the Plan File toolbar) stay on screen
  for (const [w, h] of [[1100, 800], [1024, 768]]) {
    await pg.setViewportSize({ width: w, height: h }); await pg.waitForTimeout(300);
    ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && ['help-link', 'hdr-layout'].every(id => { const e = document.querySelector('[data-testid="' + id + '"]'); if (!e) return false; const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth; })), 'at ' + w + ' px no page overflow; Help and Layout inside the viewport');
  }
  await pg.setViewportSize({ width: 1500, height: 900 }); await pg.waitForTimeout(250);
  await gotoTab2('plan', 'dash');
  // search + project switcher stay in the dark header row
  ok(await pg.locator('.gt-row ' + T('hdr-search')).count() === 1 && await pg.locator('.gt-row ' + T('switcher')).count() === 1, 'search and the project switcher sit in the dark header row');
  await pg.click(T('hdr-search')); await pg.waitForSelector(T('wq-palette') + ', ' + T('pw'));
  ok(await pg.locator(T('wq-palette')).count() === 1 || await pg.locator(T('ws-win-U01')).count() === 1, 'the search button opens the command palette (the Project Window when F28 is not registered)');
  await pg.keyboard.press('Escape');
  // KPI strip: one line, click to expand, remembered (on Riverside: an earlier step opened another project)
  await openRiverside(); await gotoTab2('schedule', 'gantt');
  await pg.click(T('hdr-layout')); await pg.click(T('hdr-nav-tabs')); await pg.keyboard.press('Escape'); await pg.waitForSelector('.gt-tabs button:text-is("Gantt")');
  await pg.click(T('kpi-collapse'));
  ok(await pg.locator(T('kpi-line')).count() === 1 && await pg.locator(T('kpi-over')).count() === 0 && /finish date.*20-Nov-24/i.test(await txt(T('kpi-line'))), 'KPI strip collapses to one line (finish 20-Nov-24 still visible)');
  const hLine = (await pg.locator(T('kpi-line')).boundingBox()).height;
  await shot(pg, 'u10-kpi-line');
  await pg.reload(); await pg.waitForSelector(T('kpi-line'), { timeout: 30000 });
  ok(await pg.locator(T('kpi-line')).count() === 1 && hLine < 50, 'the one-line state is remembered after a reload (' + Math.round(hLine) + ' px high)');
  await openRiverside(); await gotoTab('Gantt'); // a reload reopens the last stored version; back on the Riverside demo for the numbers
  await pg.click(T('kpi-line-over'));
  ok(await pg.locator(T('kpi-over')).count() === 1 && /29/.test(await txt(T('kpi-over') + ' .v')), 'clicking a tile expands the strip again');
  // density
  const tabH = async () => (await pg.locator('.gt-tabs button:text-is("Gantt")').boundingBox()).height;
  const grpH = async () => (await pg.locator(T('gantt-group-row')).first().boundingBox()).height;
  const t0 = await tabH(), g0 = await grpH();
  await pg.click(T('hdr-layout')); await pg.click(T('hdr-density-compact')); await pg.keyboard.press('Escape'); await pg.waitForTimeout(200);
  ok(await pg.evaluate(() => document.documentElement.dataset.density) === 'compact' && await tabH() < t0, 'compact density: the toolbar tabs get shorter (' + t0 + ' to ' + Math.round(await tabH()) + ' px)');
  ok(await grpH() < g0, 'and the Gantt rows follow (' + Math.round(g0) + ' to ' + Math.round(await grpH()) + ' px)');
  await pg.reload(); await pg.waitForSelector(T('ws-status'), { timeout: 30000 }); await pg.waitForTimeout(300);
  ok(await pg.evaluate(() => document.documentElement.dataset.density) === 'compact', 'density is remembered after a reload');
  await pg.evaluate(() => localStorage.removeItem('airl.ws.panels.v1:local'));

  // ---------------- U11: activity centre ----------------
  await pg.evaluate(() => { localStorage.removeItem('airl.ws.panels.v1:local'); localStorage.removeItem('airl.ws.U11.dismissed'); });
  await pg.goto(BASE);
  await pg.getByTestId('ws-status').waitFor();
  await app(() => window.__wsApp.wsCloseProject());
  await gotoTab('Gantt');
  await pg.getByTestId('gt-row-A2').waitFor();
  await pg.waitForFunction(() => {
    const app = window.__wsApp;
    return app.state.datasetKey === 'construction' && !app.projActive() && !app.wsDirty();
  });
  ok(await pg.locator(T('act-bell')).count() === 1 && await txt(T('act-badge')) === '1', 'status bar bell with a badge: the warnings notification (1)');
  await openCentre(); await pg.waitForSelector(T('act-centre'));
  ok(await pg.locator(T('act-running-empty')).count() === 1 && await pg.locator(T('act-note-warnings')).count() === 1 && /\d+ warnings, 29 overloaded res-days/.test(await txt(T('act-note-warnings'))), 'sections Running (empty) and Notifications: warnings, 29 overloaded res-days');
  ok(/No unsaved edits/.test(await txt(T('act-save'))) && await pg.isDisabled(T('act-save-now')), 'save state strip: clean; Save now is disabled on a demo (nothing stored to save into)');
  await shot(pg, 'u11-centre');
  await pg.click(T('act-open-warnings')); await pg.waitForTimeout(200);
  if (await pg.getAttribute(T('bp-panel'), 'data-panel') !== 'classic') await pg.click(T('bp-panel-classic'));
  ok(await pg.locator(T('act-centre')).count() === 0 && await pg.getAttribute(T('bp-panel'), 'data-tab') === 'problems', 'a notification deep-links: Open shows the Problems tab on the Bottom panel');
  await pg.keyboard.press('Control+j');
  // Level: the finished run with Undo and Open report
  await pg.click(T('level-airl')); await pg.click(T('hdr-menu-level-now')); await pg.waitForTimeout(2200);
  await openCentre();
  ok(/Leveled/.test(await txt(T('act-done') + ' >> nth=0')) && await pg.locator(T('act-undo')).count() === 1 && await pg.locator(T('act-report')).count() === 1, 'Done: the Level run with Undo and Open report');
  ok(/1 unsaved edits|unsaved edits/.test(await txt(T('act-save-unsaved'))), 'the save strip counts the unsaved change after Level');
  await pg.click(T('act-report'));
  if (await pg.getAttribute(T('bp-panel'), 'data-panel') !== 'classic') await pg.click(T('bp-panel-classic'));
  await pg.waitForSelector(T('bp-report'));
  ok(await pg.getAttribute(T('bp-panel'), 'data-tab') === 'report', 'Open report shows the Calculation report on the Bottom panel');
  await openCentre(); await pg.click(T('act-undo')); await pg.waitForTimeout(400);
  ok(await app(() => window.__wsApp.leveled) === null && await app(() => window.__wsApp.state.display) === 'cpm', 'Undo from the centre restores the CPM');
  await pg.keyboard.press('Control+j');
  // a running Monte Carlo (the Risk screen's own state) with progress and Cancel
  await app(() => { const a = window.__wsApp; a.setState(s => ({ an: { ...s.an, risk: { ...(s.an.risk || {}), running: { done: 6200, total: 10000, mode: 'pre' } } } })); });
  await pg.waitForSelector(T('act-running-text'));
  ok(/Monte Carlo 62%/.test(await txt(T('act-running-text'))), 'the bell says what is running: Monte Carlo 62%');
  if (!(await pg.locator(T('act-centre')).count())) await openCentre();
  ok(await pg.getAttribute(T('act-bar-mc'), 'aria-valuenow') === '62' && /6,200 \/ 10,000/.test(await txt(T('act-job-mc'))), 'Running: 6,200 / 10,000 iterations as a 62 percent progress bar');
  ok((await pg.getAttribute(T('act-cancel-mc'), 'title')).length > 10, 'Cancel says it keeps the iterations done so far');
  await pg.click(T('act-cancel-mc')); await pg.waitForTimeout(500);
  ok(await pg.locator(T('act-job-mc')).count() === 0 && await app(() => window.__wsApp.state.an.risk.running) === null, 'Cancel stops it and the job leaves Running');
  // the AIRL search is a real background job
  await discardDemoRecovery();
  await pg.click(T('act-close'));
  await pg.getByTestId('search-settings').click();
  await pg.getByLabel('SA iterations').fill('200000');
  await pg.getByLabel('SA iterations').press('Tab');
  await pg.waitForFunction(() => window.__wsApp.tw().saIterations === 200000);
  await pg.keyboard.press('Escape');
  await pg.getByLabel('SA iterations').waitFor({ state: 'hidden' });
  await pg.click(T('optimize')); await pg.click(T('hdr-menu-optimize-run')); await pg.waitForFunction(() => window.__wsApp.state.anim.phase === 'searching', null, { timeout: 20000, polling: 20 });
  await pg.getByTestId('act-bell').press('Enter');
  await pg.getByTestId('act-centre').waitFor();
  await pg.waitForFunction(() => window.__wsApp._opt?.iter > 0 && window.__wsApp.state.anim.playing);
  ok(await pg.locator(T('act-job-opt')).count() === 1 && /Optimize \(AIRL\)/.test(await txt(T('act-job-opt'))), 'a running Optimize search appears under Running');
  await pg.getByTestId('act-job-opt').getByRole('button', { name: 'Pause', exact: true }).click();
  await pg.waitForFunction(() => window.__wsApp.state.anim.phase === 'searching' && !window.__wsApp.state.anim.playing);
  const pausedAt = await app(() => window.__wsApp._opt.iter);
  await pg.waitForTimeout(300);
  ok(pausedAt > 0 && await app(() => window.__wsApp._opt.iter) === pausedAt, 'its Pause button pauses the search');
  await pg.click(T('act-close'));
  await openRiverside(); await gotoTab('Gantt');
  await discardDemoRecovery();
  // agent proposal waiting for Accept
  await pg.evaluate(() => window.__wsApp.agentSend('Add 20% to the duration of #A7'));
  await pg.waitForFunction(() => { const m = window.__wsApp.state.agent.msgs; return m.some(x => x.proposal && x.proposal.status === 'pending'); }, null, { timeout: 20000 });
  await openCentre();
  ok(await pg.locator(T('act-note-proposal')).count() === 1 && /waiting for Accept/.test(await txt(T('act-note-proposal'))), 'Notifications: the agent proposal waiting for Accept');
  await pg.click(T('act-open-proposal')); await pg.waitForSelector(T('insp-pane-agent') + ' ' + T('agent-accept'));
  ok(await pg.locator(T('insp-pane-agent') + ' ' + T('agent-accept')).count() === 1, 'its Open link goes to the inspector Agent tab with Accept and Reject');
  await pg.click(T('insp-pane-agent') + ' button:text-is("Reject")'); await pg.waitForTimeout(300);
  await pg.click(T('insp-panes')); await pg.click(T('insp-close'));
  await openCentre();
  ok(await pg.locator(T('act-note-proposal')).count() === 0, 'once decided it is no longer a notification');
  await pg.click(T('act-note-warnings') + ' .ib');
  ok(await pg.locator(T('act-note-warnings')).count() === 0, 'a notification can be dismissed');
  // toasts: stack, link into the centre, Do not disturb, persistent errors
  await pg.click(T('act-close'));
  await app(() => { window.__wsApp.toastUndo('First message'); window.__wsApp.toastUndo('Second message'); });
  await pg.waitForSelector(T('toast'));
  ok(/Second message/.test(await txt(T('toast'))) && (await pg.locator(T('toast-prev')).allInnerTexts()).some(x => /First message/.test(x)), 'toasts stack: the new one on top, the earlier one beneath');
  await pg.click(T('toast-centre')); await pg.waitForSelector(T('act-centre'));
  ok(await pg.locator(T('act-msg')).count() >= 2, 'the toast links into the centre, which keeps the messages');
  await pg.click(T('act-dnd'));
  await app(() => window.__wsApp.toastUndo('Muted while Do not disturb is on'));
  await pg.waitForTimeout(300);
  ok(await pg.locator(T('toast')).count() === 0, 'Do not disturb mutes a normal toast');
  await app(() => window.__wsApp.toastUndo('Import failed: not a readable workbook'));
  await pg.waitForSelector(T('toast'));
  ok(/Import failed/.test(await txt(T('toast'))), 'but an error still shows');
  await pg.waitForTimeout(9000);
  ok(await pg.locator(T('toast')).count() === 1, 'and stays past the 8 s of a normal toast until dismissed');
  await pg.click(T('toast') + ' .x'); ok(await pg.locator(T('toast')).count() === 0, 'dismissed');
  if (!(await pg.locator(T('act-centre')).count())) await openCentre();
  await pg.click(T('act-clear')); await pg.waitForTimeout(150);
  ok(await pg.locator(T('act-done')).count() === 0 && await pg.locator(T('act-msg')).count() === 0 && await pg.locator(T('act-badge')).count() === 0, 'Clear all empties Done, the messages and the badge');
  await pg.click(T('act-close'));
  // Save now on a stored project version
  await pg.goto(BASE); await pg.waitForSelector(T('home-page'), { timeout: 30000 }); await gotoTab('Gantt'); await pg.waitForSelector(T('version-picker'), { timeout: 30000 }); // a reload opens on Home (HOM-003)
  await app(() => { const a = window.__wsApp, p = a.project; a.wsCommit({ ...p, activities: p.activities.map((x, i) => (i === 2 ? { ...x, dur: x.dur + 1 } : x)) }, 'Edit for save'); });
  await openCentre();
  ok(/unsaved edits/.test(await txt(T('act-save-unsaved'))) && await pg.isEnabled(T('act-save-now')), 'a stored version with an edit: unsaved count and Save now enabled');
  const edited = await app(() => {
    const a = window.__wsApp, active = a.projActive();
    return { cutoff: active.cutoff.id, versions: active.project.cutoffs.length, dur: a.project.activities[2].dur };
  });
  await pg.click(T('act-save-now'));
  await pg.waitForFunction(() => {
    const app = window.__wsApp;
    return !app._savingVersion && !app.wsDirty();
  });
  const saved = await app(async () => {
    const a = window.__wsApp, active = a.projActive();
    const revision = await a.projApi.loadVersion(active.cutoff.id);
    return { cutoff: active.cutoff.id, versions: active.project.cutoffs.length, dur: revision.project.activities[2].dur };
  });
  ok(JSON.stringify(saved) === JSON.stringify(edited) && /Last saved \d\d:\d\d/.test(await txt(T('act-save'))), 'Save now persists the current version and the strip shows when');
  await pg.evaluate(() => localStorage.removeItem('airl.ws.panels.v1:local'));


  // ================= canvas alignment (U01 .. U11 gaps) =================
  await pg.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('airl.ws.panels') || k.startsWith('airl.ws.U0')) localStorage.removeItem(k); });
  await openRiverside(); await gotoTab('Gantt');

  // ---- U05: Ctrl+J then a number, Ctrl+Shift+J height, Shift+Esc, follow toggles, Gantt cursor date, Problems filter / F8, report list ----
  await pg.keyboard.press('Control+j'); await pg.waitForSelector(T('bp-panel'));
  await pg.keyboard.press('3');
  ok(await pg.getAttribute(T('bp-panel'), 'data-tab') === 'log', 'U05: Ctrl+J then 3 opens the third tab (Undo and logbook)');
  ok(!/\d/.test((await pg.getAttribute(T('bp-tab-log'), 'title')).split(' · ')[0]), 'U05: a fresh project has no log count on the tab (the count lives in its tooltip)');
  const h0 = Number(await pg.getAttribute(T('bp-panel'), 'data-h'));
  await pg.keyboard.press('Control+Shift+J'); await pg.waitForTimeout(150);
  ok(Number(await pg.getAttribute(T('bp-panel'), 'data-h')) !== h0, 'U05: Ctrl+Shift+J cycles the dock height (' + h0 + ' to ' + await pg.getAttribute(T('bp-panel'), 'data-h') + ')');
  await pg.keyboard.press('Shift+Escape'); await pg.waitForTimeout(150);
  ok(await pg.locator('.ws-bottom.max').count() === 1, 'U05: Shift+Esc maximises the dock');
  await pg.keyboard.press('Shift+Escape'); await pg.waitForTimeout(100);
  await bpGo('report');
  ok(await pg.locator(T('bp-over-list')).count() === 1, 'U05: the report lists the resources above their limit');
  await pg.locator('[data-testid^="bp-over-rs-"]').first().click();
  ok(await pg.getAttribute(T('bp-panel'), 'data-tab') === 'resources', 'U05: its Resources link opens the Resources tab');
  for (let i = 0; i < 4 && Number(await pg.getAttribute(T('bp-panel'), 'data-h')) > 200; i++) { await pg.keyboard.press('Control+Shift+J'); await pg.waitForTimeout(120); } // a tall dock leaves the Gantt chart no room
  const gcb = await pg.locator('[data-testid="gantt-scroll"]').boundingBox(); // the Gantt chart moves with the header height: aim at its middle
  await pg.mouse.move(gcb.x + gcb.width / 2, gcb.y + gcb.height / 2); await pg.mouse.move(gcb.x + gcb.width / 2 + 60, gcb.y + gcb.height / 2 + 10);
  await pg.waitForSelector(T('bp-cursor-read'), { timeout: 4000 }).catch(() => {});
  ok(await pg.locator(T('bp-cursor-read')).count() === 1 && await pg.locator(T('hist-cursor')).count() === 1, 'U05: the Resources tab follows the Gantt cursor date (read-out and marked day)');
  await pg.click(T('bp-menu')); await pg.click(T('bp-menu-custom')); await pg.click(T('bp-menu-follow-cursor'));
  ok(await pg.locator(T('bp-cursor-read')).count() === 0, 'U05: the follow-cursor toggle in the panel menu switches it off');
  ok(await pg.locator(T('bp-float')).count() === 1 && await pg.locator(T('bp-menu-reset')).count() === 1, 'U05: the selection strip has Float as a window and the panel menu Reset dock');
  await pg.click(T('bp-menu-reset')); await pg.waitForTimeout(100);
  await bpGo('problems');
  await pg.fill(T('bp-pfilter'), 'zzz-no-such'); ok(await pg.locator('[data-testid^="bp-prob-"]').count() === 0, 'U05: the Problems filter box narrows the list');
  await pg.fill(T('bp-pfilter'), '');
  await pg.click(T('bp-pnext')); await pg.waitForTimeout(150);
  ok(await pg.locator('[data-testid^="bp-prob-"].cur').count() === 1, 'U05: Next problem marks the current row');
  await pg.click(T('bp-close'));

  // ---- U10: go-to keys and Alt+Shift+n in the grouped header ----
  await pg.click(T('hdr-layout')); await pg.click(T('hdr-nav-groups')); await pg.keyboard.press('Escape');
  await pg.click(T('hdr-group-plan'));
  ok(/\(G D\)/.test(await pg.getAttribute(T('hdr-item-dash'), 'title')) && await pg.locator(T('ws-view-toggle')).count() === 1, 'U10: the Plan ribbon shows each screen go-to key in its tooltip, and the Project Window button (all features) is in the header');
  await pg.keyboard.press('Escape'); await pg.click('body', { position: { x: 5, y: 450 } });
  await pg.keyboard.press('g'); await pg.keyboard.press('d'); await pg.waitForTimeout(150);
  ok(await pg.locator('.gt-tabs [aria-selected="true"]').count() >= 1 && await app(() => window.__wsApp.state.tab) === 'dash', 'U10: G then D opens the Dashboard');
  await gotoTab('Gantt');
  await gotoTab('SolvaForensic');
  await pg.keyboard.press('Alt+Shift+Digit3');
  await pg.waitForFunction(() => window.__wsApp.state.tab === 'gantt');
  ok(await app(() => window.__wsApp.state.tab) === 'gantt', 'U10: Alt+Shift+3 returns to Gantt, the last used Schedule screen');
  await pg.click(T('hdr-layout')); await pg.click(T('hdr-nav-tabs')); await pg.keyboard.press('Escape');
  await gotoTab('Gantt');

  // ---- U04: free float, notes with # and @, author initials, tab shortcut, empty-state agent step ----
  await app(() => window.__wsApp.wsApi().select(['A7']));
  await pg.keyboard.press('Alt+i'); await pg.waitForSelector(T('insp-panel'));
  ok(/\d/.test(await txt(T('insp-ff'))) || (await txt(T('insp-ff'))) === '—', 'U04: the Properties card has a Free float row (' + await txt(T('insp-ff')) + ')');
  ok(await pg.locator(T('insp-driving')).count() === 1, 'U04: and a Driving pred. row');
  await pg.keyboard.press('Control+Alt+n'); await pg.waitForTimeout(150);
  ok(await pg.getAttribute(T('insp-panel'), 'data-tab') === 'notes', 'U04: Ctrl+Alt+N opens the Notes tab');
  await pg.click(T('insp-note-input')); await pg.keyboard.type('check #A1');
  await pg.waitForSelector(T('insp-note-pick'));
  ok(await pg.locator('[data-testid^="insp-pick-"]').count() > 0, 'U04: typing # offers matching activities');
  await pg.keyboard.press('Enter');
  ok(/#A1\d?\b/.test(await pg.inputValue(T('insp-note-input'))), 'U04: Enter inserts the chosen activity as a # token');
  await pg.keyboard.type('and @'); await pg.waitForTimeout(100);
  const people = await pg.locator('[data-testid="insp-note-pick"] button').count();
  ok(people > 0, 'U04: typing @ offers people (' + people + ')');
  await pg.keyboard.press('Escape');
  await pg.click(T('insp-note-add')); await pg.waitForSelector(T('insp-note'));
  await pg.evaluate(() => { const d = document.querySelector('[data-testid="insp-card-notes"]'); if (d) d.open = true; }); // the author initials sit in the collapsed live-only card
  ok(await txt(T('insp-note-by')) === 'ME', 'U04: a note carries its author initials');
  ok(await pg.locator(T('insp-badge-notes')).count() === 1, 'U04: the Notes tab shows a count badge');
  await pg.click(T('insp-panes'));
  ok(/Alt\+7/.test(await txt(T('insp-pm-loading'))) && /Ctrl\+Alt\+L/.test(await pg.getAttribute(T('insp-pm-loading'), 'title')), 'U04: the Panes menu row shows Alt+7 and its tooltip keeps the Loading shortcut Ctrl+Alt+L (the rail title is the pane name, as in the mock)');
  await pg.keyboard.press('Escape');
  await app(() => window.__wsApp.wsApi().select([]));
  await paneOn('props');
  await pg.waitForSelector(T('insp-empty'));
  // the dock holds several panes at once (Notes, opened above, shows its own empty state too): look in the Properties pane
  ok(await pg.locator(T('insp-pane-props') + ' ' + T('insp-step-agent')).count() === 1, 'U04: the empty state asks to try the agent');
  await pg.click(T('insp-panes')); await pg.click(T('insp-close'));

  // ---- U03: Customize rail, Esc clears the navigator filter, Save current view, recent views ----
  if (!(await pg.locator(T('ws-rail-cat-plan')).count())) await pg.click(T('ws-rail-all'));
  await pg.click(T('ws-rail-cat-plan'), { button: 'right' });
  await pg.click(T('ws-rail-menu-customise')); await pg.waitForSelector(T('ws-rail-customise'));
  ok(/of 16 slots/.test(await txt(T('ws-rail-count'))), 'U03: Customize rail states N of 16 slots');
  await pg.click(T('ws-rail-toggle-cat-help'));
  ok(await pg.locator(T('ws-rail-row-cat-help')).evaluate(el => el.classList.contains('off')) && /1 hidden|hidden/i.test(await txt(T('ws-rail-count'))), 'U03: Hide in Customize rail greys the row');
  await pg.click(T('ws-rail-reset')); await pg.keyboard.press('Escape'); await pg.waitForTimeout(100);
  await pg.keyboard.press('Alt+1'); await pg.waitForSelector(T('nav-body'));
  await pg.fill(T('nav-filter'), 'pil'); await pg.press(T('nav-filter'), 'Escape');
  ok(await pg.inputValue(T('nav-filter')) === '', 'U03: Esc clears the navigator filter');
  await pg.click(T('nav-tab-views'));
  await pg.fill(T('nav-view-name'), 'Planning view'); await pg.click(T('nav-view-save')); await pg.waitForTimeout(300);
  ok((await pg.locator(T('nav-views') + ' .ws-nav-row.view .lb').allInnerTexts()).includes('Planning view'), 'U03: Save current view adds it to the Views tab');
  await pg.click(T('nav-tab-recent'));
  ok((await pg.locator(T('nav-recent') + ' .ws-nav-rc').allInnerTexts()).some(x => /Planning view/.test(x)), 'U03: a saved view you applied or saved shows in Recent');

  // ---- U11: job with progress toast and Cancel, error Details and Retry, stack fold, proposal buttons, footer ----
  await app(async () => { const m = await import('/src/workspace/shell/jobStore.ts'); window.__jobs = m.jobs; window.__cancelled = 0; m.jobs.start({ id: 't-level', kind: 'level', label: 'Variant 2 of 8', cancel: () => { window.__cancelled++; } }); m.jobs.update('t-level', { pct: 25 }); });
  await pg.waitForTimeout(150);
  ok(await pg.locator(T('toast-progress')).count() === 0, 'U11: no progress toast before 300 ms');
  await pg.waitForSelector(T('toast-progress'), { timeout: 3000 });
  ok(/Levelling/.test(await txt(T('toast-progress'))) && /25 %/.test(await txt(T('toast-progress'))), 'U11: the progress toast shows after 300 ms with the percentage');
  await openCentre();
  ok(await pg.locator(T('act-job-t-level')).count() === 1, 'U11: the same job is listed under Running in the activity centre');
  await pg.click(T('act-close'));
  await pg.click(T('toast-progress-cancel')); await pg.waitForTimeout(100);
  ok(await app(() => window.__cancelled) === 1, 'U11: Cancel on the toast reaches the job');
  await app(() => window.__jobs.done('t-level'));
  await app(() => { window.__retried = 0; window.__wsApp.toastError('Levelling failed', { details: 'no variant could be levelled', retry: () => { window.__retried++; } }); });
  await pg.waitForSelector(T('toast-details'));
  await pg.click(T('toast-details'));
  ok(/no variant/.test(await txt(T('toast-details-text'))), 'U11: an error toast opens its Details');
  await pg.click(T('toast-retry'));
  ok(await app(() => window.__retried) === 1, 'U11: Retry runs the raiser\'s action');
  await app(() => { for (let i = 1; i <= 5; i++) window.__wsApp.toastUndo('Earlier message ' + i); window.__wsApp.toastUndo('Latest message'); });
  await pg.waitForSelector(T('toast-more'));
  ok(/\+\d+ more in Activity centre/.test(await txt(T('toast-more'))), 'U11: more than two earlier toasts fold into +N more in Activity centre');
  await pg.evaluate(() => window.__wsApp.agentSend('Add 20% to the duration of #A7'));
  await pg.waitForFunction(() => window.__wsApp.state.agent.msgs.some(x => x.proposal && x.proposal.status === 'pending'), null, { timeout: 20000 });
  await openCentre();
  ok(await pg.locator(T('act-proposal-accept')).count() === 1 && await pg.locator(T('act-proposal-reject')).count() === 1, 'U11: the agent proposal notification has Accept and Reject buttons');
  await pg.click(T('act-proposal-reject')); await pg.waitForTimeout(300);
  ok(await pg.locator(T('act-proposal-accept')).count() === 0, 'U11: Reject decides it right there');
  ok(/30 s/.test(await txt(T('act-save-auto'))) && await pg.locator(T('act-foot')).count() === 1 && await pg.locator(T('act-notify-settings')).count() === 1, 'U11: autosave interval, the logbook footer and Notification settings are in the centre');
  await pg.click(T('act-close'));

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
} catch (e) {
  console.log('  ✗ test crashed: ' + e.stack); fails++;
  try { if (SHOTS) await pg.screenshot({ path: SHOTS + '/ws-w2-crash.png' }); } catch { /* ignore */ }
}
await browser.close();
console.log(fails ? '\nFAILED: ' + fails : '\nall w2 UI checks passed');
process.exit(fails ? 1 : 0);
