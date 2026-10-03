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
  const skip = pg.locator('button:text-is("Skip onboarding")'); // the first-run checklist floats over the bottom-left corner
  if (await skip.count()) await skip.first().click().catch(() => {});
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

  // ---------------- U04: inspector ----------------
  await openRiverside(); await gotoTab('Gantt');
  await pg.keyboard.press('Alt+i');
  await pg.waitForSelector(T('insp-panel'));
  ok(await pg.locator(T('insp-empty')).isVisible(), 'Alt+I opens the inspector; nothing selected shows the project summary');
  ok(/30 activities, 15 critical/.test(await txt(T('insp-empty'))) && await pg.locator(T('insp-step-level')).count() === 1, 'summary counts and a Level next step (overloaded res-days)');
  await shot(pg, 'u04-empty');
  await app(() => window.__wsApp.setState({ selection: 'A7' }));
  await pg.waitForSelector(T('insp-props'));
  ok(await pg.inputValue(T('insp-name')) === 'Piling \u2014 zone A' && await pg.inputValue(T('insp-dur')) === '9', 'follows the selection: A7 Piling zone A, 9 wd');
  ok(await pg.inputValue(T('insp-req-PIL')) === '1' && await pg.inputValue(T('insp-req-LAB')) === '2', 'resources PIL 1 and LAB 2');
  ok(await txt(T('insp-tf')) === '0d' && await txt(T('insp-start')) === '09-Aug-24' && await txt(T('insp-finish')) === '21-Aug-24', 'TF 0d, start 09-Aug-24, finish 21-Aug-24 (the Gantt row values)');
  const ganttRow = await txt('[data-testid="gantt-row-A7"], .gt-row-A7, [data-aid="A7"]').catch(() => '');
  ok(await pg.locator(T('insp-links') + ' .lk').count() === 1 && /A4/.test(await txt(T('insp-links'))) && /A9/.test(await txt(T('insp-links'))), 'links: predecessor A4, successor A9');
  void ganttRow;
  // quick edit: duration 9 -> 10 on the critical A7 moves the finish by one working day; one Undo puts it back
  const fin0 = await txt(T('kpi-finish') + ' .v');
  await pg.fill(T('insp-dur'), '10'); await pg.press(T('insp-dur'), 'Enter'); await pg.waitForTimeout(400);
  ok(await app(() => window.__wsApp.project.activities.find(a => a.id === 'A7').dur) === 10, 'Enter commits the duration through the shared commit path');
  const fin1 = await txt(T('kpi-finish') + ' .v');
  ok(fin1 !== fin0 && /22-Nov-24/.test(fin1) && /21-Nov-24/.test(fin0), 'the finish KPI moves 21-Nov-24 to 22-Nov-24 (+1 wd on a critical activity)');
  ok(await pg.locator(T('toast-undo')).count() === 1 && /duration 9 to 10/.test(await txt(T('toast'))), 'the toast names the edit and offers Undo');
  ok(await txt(T('insp-finish')) === '22-Aug-24', 'the inspector dates follow (finish 22-Aug-24)');
  await pg.click(T('toast-undo')); await pg.waitForTimeout(300);
  ok(await app(() => window.__wsApp.project.activities.find(a => a.id === 'A7').dur) === 9 && /21-Nov-24/.test(await txt(T('kpi-finish') + ' .v')), 'one Undo restores duration and finish (a single undo step)');
  // refused value
  await pg.fill(T('insp-dur'), 'abc'); await pg.press(T('insp-dur'), 'Enter');
  ok(await pg.locator(T('insp-props') + ' .err').count() === 1 && await app(() => window.__wsApp.project.activities.find(a => a.id === 'A7').dur) === 9, 'a bad value shows its reason and changes nothing');
  await pg.press(T('insp-dur'), 'Escape');
  // lag edit keeps the link type (A6: 4SS+3)
  await app(() => window.__wsApp.setState({ selection: 'A6' })); await pg.waitForSelector(T('insp-lag-0'));
  await pg.fill(T('insp-lag-0'), '4'); await pg.press(T('insp-lag-0'), 'Enter'); await pg.waitForTimeout(300);
  const l = await app(() => window.__wsApp.project.activities.find(a => a.id === 'A6').preds[0]);
  ok(l.lag === 4 && l.type === 'SS', 'link lag 3 to 4 keeps the SS type');
  await pg.click(T('toast-undo')); await pg.waitForTimeout(200);
  // Why? tab
  await app(() => window.__wsApp.setState({ selection: 'A7' }));
  await pg.click(T('insp-tab-why'));
  ok(/A4/.test(await txt(T('insp-why'))) && /No date constraint/.test(await txt(T('insp-why'))), 'Why?: driving predecessor A4, no constraint');
  await pg.click(T('insp-why') + ' button.row >> nth=0'); await pg.waitForTimeout(150);
  ok(await app(() => window.__wsApp.state.selection) === 'A4', 'clicking the driver selects it');
  // Notes
  await app(() => window.__wsApp.setState({ selection: 'A7' }));
  await pg.click(T('insp-tab-notes'));
  await pg.fill(T('insp-note-input'), 'Rig booked, ask #A12 first'); await pg.click(T('insp-note-add'));
  ok(await pg.locator(T('insp-note')).count() === 1 && /^\d{4}-\d\d-\d\d \d\d:\d\d/.test(await txt(T('insp-note') + ' time')) && await pg.locator(T('insp-note') + ' .mention').count() === 1, 'note is date-stamped and #A12 is a chip');
  await pg.click(T('insp-note') + ' .mention'); await pg.waitForTimeout(100);
  ok(await app(() => window.__wsApp.state.selection) === 'A12', 'the mention chip selects A12');
  await app(() => window.__wsApp.setState({ selection: 'A7' }));
  ok(await pg.locator(T('insp-note')).count() === 1, 'the note stays with A7');
  // Agent tab: ask, then the proposal can be accepted
  await pg.click(T('insp-tab-agent'));
  await pg.fill(T('insp-agent-input'), 'Add 20% to the duration of #A7'); await pg.press(T('insp-agent-input'), 'Enter');
  await pg.waitForSelector(T('insp-proposal'), { timeout: 20000 });
  ok(await pg.locator(T('insp-accept')).count() === 1 && await pg.locator(T('insp-reject')).count() === 1, 'Agent tab: the last proposal with Accept and Reject');
  await pg.click(T('insp-reject')); await pg.waitForTimeout(200);
  ok(await app(() => window.__wsApp.project.activities.find(a => a.id === 'A7').dur) === 9, 'Reject changes nothing');
  // Loading tab
  await pg.click(T('insp-tab-loading'));
  ok(await pg.locator(T('insp-hist')).count() === 1 && /limit/.test(await pg.textContent(T('insp-hist'))), 'Loading: the resource histogram with its limit line');
  ok(/Laborers|Piling rig/.test(await txt(T('insp-load-note'))), 'and the peak against the limit');
  await pg.click(T('insp-load-PIL'));
  ok(/Piling rig: peak 2 against a limit of 1/.test(await txt(T('insp-load-note'))), 'PIL: peak 2 against the limit of 1 (A7 and A8 overlap in the CPM)');
  await shot(pg, 'u04-loading');
  // per view memory: the Gantt keeps Loading, the Data view chooses Why? on its own, each is remembered
  await gotoTab('Data'); await pg.waitForSelector(T('insp-panel'));
  await pg.click(T('insp-tab-why'));
  ok(await pg.getAttribute(T('insp-panel'), 'data-tab') === 'why', 'Data view: Why? chosen');
  await gotoTab('Gantt'); await pg.waitForTimeout(200);
  ok(await pg.getAttribute(T('insp-panel'), 'data-tab') === 'loading', 'back on the Gantt the inspector is on the Loading tab again (per view)');
  await gotoTab('Data'); await pg.waitForTimeout(200);
  ok(await pg.getAttribute(T('insp-panel'), 'data-tab') === 'why', 'and the Data view is still on Why?');
  await gotoTab('Gantt');
  // pin, fold, detach
  await pg.click(T('insp-tab-props'));
  await pg.click(T('insp-pin'));
  await app(() => window.__wsApp.setState({ selection: 'A8' })); await pg.waitForTimeout(150);
  ok(await pg.inputValue(T('insp-name')) === 'Piling \u2014 zone A', 'pinned: the inspector keeps A7 while the selection moves on');
  await pg.click(T('insp-pin'));
  ok(await pg.inputValue(T('insp-name')) === 'Piling \u2014 zone B', 'unpinned: it follows the selection again (A8)');
  await pg.click(T('insp-fold'));
  ok(Math.round((await pg.locator(T('insp-strip')).boundingBox()).width) === 28, 'fold: a 28 px strip');
  await pg.click(T('insp-strip'));
  const wBefore = (await pg.locator(T('insp-panel')).boundingBox()).width;
  const sp = await pg.locator(T('insp-split')).boundingBox();
  await pg.mouse.move(sp.x + 3, sp.y + 200); await pg.mouse.down(); await pg.mouse.move(sp.x - 77, sp.y + 200, { steps: 6 }); await pg.mouse.up();
  const wAfter = (await pg.locator(T('insp-panel')).boundingBox()).width;
  ok(wAfter > wBefore + 60, 'drag the left edge to widen it (' + Math.round(wBefore) + ' to ' + Math.round(wAfter) + ' px)');
  await pg.click(T('insp-detach'));
  await pg.waitForSelector(T('insp-window'));
  ok(await pg.locator(T('insp-panel')).count() === 0 && await pg.locator(T('ws-win-U04')).count() === 1, 'detach: the docked panel closes and the inspector opens as a floating window');
  ok(await pg.inputValue(T('insp-name')) === 'Piling \u2014 zone B', 'the window shows the same selection');
  await pg.click(T('ws-close-U04'));
  // edits and notes survive Save version and a reload (a stored project version)
  await pg.evaluate(() => { localStorage.removeItem('airl.ws.panels.v1:local'); });
  await gotoTab('Projects'); await pg.waitForSelector('text=My projects');
  await pg.click(T('catalog-card-DEMO-J30')); await pg.waitForSelector('text=Take a tour of DEMO-J30?'); await pg.click('button:text-is("Just open")');
  await pg.waitForSelector(T('version-picker'));
  await pg.keyboard.press('Alt+i'); await pg.waitForSelector(T('insp-panel'));
  const j5 = await app(() => window.__wsApp.project.activities.find(a => a.id === 'J5').dur);
  await app(() => window.__wsApp.setState({ selection: 'J5' })); await pg.waitForSelector(T('insp-dur'));
  await pg.fill(T('insp-dur'), String(j5 + 2)); await pg.press(T('insp-dur'), 'Enter'); await pg.waitForTimeout(300);
  await pg.click(T('insp-tab-notes')); await pg.fill(T('insp-note-input'), 'Kept with the version'); await pg.click(T('insp-note-add'));
  ok(await app(() => window.__wsApp.project.activities.find(a => a.id === 'J5').dur) === j5 + 2 && await pg.locator(T('insp-note')).count() === 1, 'J30 version: edit and note applied');
  await pg.click(T('version-picker') + ' button:text-is("Save version")');
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid="version-picker"] option').length === 2);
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
  await pg.keyboard.press('Control+j'); await pg.waitForSelector(T('bp-panel'));
  ok(await pg.getAttribute(T('bp-panel'), 'data-tab') === 'report', 'Ctrl+J opens the dock on the Calculation report');
  const repV = async (k) => txt(T('bp-rep-' + k) + ' .v');
  ok(await repV('finish') === '21-Nov-24' && await repV('duration') === '93 wd' && await repV('activities') === '30' && await repV('critical') === '15' && await repV('overload') === '29', 'report: finish 21-Nov-24, 93 wd, 30 activities, 15 critical, 29 overloaded res-days');
  ok(await pg.locator(T('bp-runs') + ' tbody tr').count() === 1, 'run history starts with the CPM run');
  // a Level run: the report states its change against the previous run, from the engine's own spans
  await pg.click(T('level-airl')); await pg.waitForTimeout(2500);
  const exp = await app(() => { const a = window.__wsApp; return a.span(a.leveled) - a.span(a.baseline); });
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid="bp-runs"] tbody tr').length >= 2, null, { timeout: 15000 });
  ok(exp > 0 && (await repV('vs_prev')) === '+' + exp + ' wd', 'after Level: +' + exp + ' wd against the previous run (engine spans), shown "' + await repV('vs_prev') + '"');
  ok(await repV('overload') === '0' && await repV('plan') === 'AIRL levelled', 'and the levelled plan has no overload');
  ok(/AIRL/.test(await txt(T('bp-runs') + ' tbody tr:first-child')) && /CPM/.test(await txt(T('bp-runs') + ' tbody tr:nth-child(2)')), 'the run table lists AIRL above CPM');
  await shot(pg, 'u05-report');
  // Undo (from the log tab) goes back to CPM: a third run with the opposite change
  await pg.click(T('bp-tab-log'));
  ok(await pg.locator(T('bp-undo')).count() === 1 && await pg.locator(T('bp-log-row')).count() >= 1, 'Undo and logbook: the undo step and the updates feed');
  await pg.click(T('bp-undo')); await pg.waitForTimeout(400);
  await pg.click(T('bp-tab-report'));
  ok(await repV('vs_prev') === '−' + exp + ' wd' && await repV('plan') === 'CPM', 'Undo: back on CPM, −' + exp + ' wd against the previous run');
  // Problems
  await pg.click(T('bp-tab-problems'));
  const pcount = await pg.locator('[data-testid^="bp-prob-"]').count();
  ok(pcount >= 2 && await pg.locator(T('bp-prob-over:PIL')).count() === 1, 'Problems: overload rows and health findings (' + pcount + ')');
  const warns = Number(await txt(T('bp-badge-warnings')));
  ok(warns === await pg.locator('[data-testid^="bp-prob-"][data-sev="warn"]').count() && !(await pg.locator(T('bp-badge-errors')).count()), 'tab badge counts the warnings (' + warns + ') and shows no error badge');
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
  await pg.click(T('bp-tab-resources'));
  ok(/Piling rig/.test(await txt(T('bp-res-PIL'))) && /2/.test(await txt(T('bp-res-PIL'))), 'Resources: Piling rig row');
  await app(() => window.__wsApp.setState({ selection: 'A7' })); await pg.waitForTimeout(150);
  ok(/Piling rig/.test(await txt(T('bp-resources') + ' .cap')) && /A7 outlined|days of A7/.test(await txt(T('bp-resources') + ' .cap')) && /limit/.test(await pg.textContent(T('bp-hist'))), 'the histogram follows the selected activity (PIL, A7 outlined)');
  ok(/peak 2 against a limit of 1/.test(await txt(T('bp-resources') + ' .cap')), 'PIL peak 2 against its limit of 1');
  // EVA: Riverside has costs but no progress
  await pg.click(T('bp-tab-eva'));
  ok(await pg.locator(T('bp-eva-bac')).count() === 1 && /none/.test(await txt(T('bp-eva-spi'))), 'EVA: budget shown, no progress so no SPI');
  // Console
  await pg.click(T('bp-tab-console'));
  const con = async (c) => { await pg.fill(T('bp-con-input'), c); await pg.press(T('bp-con-input'), 'Enter'); await pg.waitForTimeout(80); return txt(T('bp-console') + ' .out > div:last-child'); };
  ok(/CPM: finish 21-Nov-24, duration 93 wd/.test(await con('finish')), 'console: finish');
  ok(/total float 0d \(critical\)/.test(await con('float a7')), 'console: float of A7');
  ok(/^15 critical activities: /.test(await con('critical 2')), 'console: critical count');
  await con('select A7 A8'); ok(JSON.stringify(await app(() => window.__wsApp.state.selection)) === '["A7","A8"]', 'console: select moves the selection');
  await con('goto data'); ok(await app(() => window.__wsApp.state.tab) === 'data', 'console: goto');
  ok(/unknown command/.test(await con('frob')) && /nothing to undo|undone/.test(await con('undo')), 'console: unknown commands are refused');
  await pg.press(T('bp-con-input'), 'ArrowUp'); ok(await pg.inputValue(T('bp-con-input')) === 'undo', 'console: ArrowUp recalls the last command');
  await pg.fill(T('bp-con-input'), '');
  // Notes
  await pg.click(T('bp-tab-notes'));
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
  ok(await pg.locator(T('bp-snap')).count() === 1 && /75%/.test(await txt(T('bp-snap'))), 'dragging near 75 percent shows the snap');
  await pg.mouse.up();
  ok(Math.abs(Number(await pg.getAttribute(T('bp-panel'), 'data-h')) - hostH * 0.75) <= 2, 'release: the height snaps to 75 percent');
  await pg.click(T('bp-max')); await pg.waitForTimeout(100);
  ok(Math.abs((await pg.locator(T('bp-panel')).boundingBox()).height - (hostH - 6)) <= 30, 'maximise: the panel takes the workspace');
  await pg.click(T('bp-max'));
  await gotoTab('Gantt'); await pg.click(T('bp-tab-problems')); await pg.click(T('bp-snap-25'));
  await gotoTab('Data'); await pg.waitForTimeout(150); await pg.click(T('bp-tab-log')); await pg.click(T('bp-snap-50'));
  await gotoTab('Gantt'); await pg.waitForTimeout(150);
  ok(await pg.getAttribute(T('bp-panel'), 'data-tab') === 'problems' && Math.abs(Number(await pg.getAttribute(T('bp-panel'), 'data-h')) - hostH * 0.25) <= 2, 'per view: the Gantt keeps Problems at 25 percent');
  await gotoTab('Data'); await pg.waitForTimeout(150);
  ok(await pg.getAttribute(T('bp-panel'), 'data-tab') === 'log' && Math.abs(Number(await pg.getAttribute(T('bp-panel'), 'data-h')) - hostH * 0.5) <= 2, 'per view: Data keeps the logbook at 50 percent');
  await gotoTab('Gantt');
  // panel menu with checkboxes and shortcut chips
  await pg.click(T('bp-menu'));
  ok(await pg.locator(T('bp-menu-list') + ' .kb').count() === 8 && /Alt\+Shift\+P/.test(await txt(T('bp-menu-problems'))) && /Ctrl\+J/.test(await txt(T('bp-menu-toggle'))), 'panel menu: every entry carries its shortcut chip');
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

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
} catch (e) {
  console.log('  ✗ test crashed: ' + e.message.split('\n')[0]); fails++;
  try { if (SHOTS) await pg.screenshot({ path: SHOTS + '/ws-w2-crash.png' }); } catch { /* ignore */ }
}
await browser.close();
console.log(fails ? '\nFAILED: ' + fails : '\nall w2 UI checks passed');
process.exit(fails ? 1 : 0);
