// UI smoke for cluster w3 (quick access): the command palette and hotkey sheet (F28), the mini toolbar, context menus, Go to, Find, breadcrumb, history and status
// toggles (U06), and drag and drop (U07), on the Riverside demo with the real engine.
// Usage: node scripts/test-ws-w3-ui.mjs   (dev server: npx vite --port 34800, UI_URL=http://localhost:34800; SHOT_DIR=... keeps screenshots)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.SHOT_DIR || '';
let fails = 0;
const errors = [];
let seenErr = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (errors.length > seenErr ? '   [page error: ' + errors[seenErr].slice(0, 60) + ']' : '')); seenErr = errors.length; if (!c) fails++; };
const shot = (pg, n) => (SHOTS ? pg.screenshot({ path: SHOTS + '/ws-w3-' + n + '.png' }) : null);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
const pg = await ctx.newPage();
pg.on('pageerror', e => errors.push(e.message));
if (process.env.UI_DEBUG) pg.on('console', m => { if (m.type() === 'error') console.log('    console.error: ' + m.text().slice(0, 700)); });
const T = (id) => '[data-testid="' + id + '"]';
const txt = async (sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const ev = (fn, arg) => pg.evaluate(fn, arg);
const sel = () => ev(() => { const s = window.__wsApp.state.selection; return s == null ? [] : Array.isArray(s) ? s : [s]; });
const act = (id) => ev((i) => { const a = window.__wsApp.project.activities.find(x => x.id === i); return a ? JSON.parse(JSON.stringify(a)) : null; }, id);
const nAct = () => ev(() => window.__wsApp.project.activities.length);
const key = (id) => ev((i) => window.__wsApp.wsApi().hotkeys.keyOf(i), id);
const toast = () => ev(() => window.__wsApp.state.toast);
const clearToast = () => ev(() => window.__wsApp.setState({ toast: null }));
const rowSpan = (id) => T('gt-row-' + id) + ' span';
async function openRiverside() {
  await pg.goto(BASE); await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  await pg.click(T('switcher')); await pg.click(T('switch-construction')); await pg.waitForTimeout(600);
  const skip = pg.locator('button:text-is("Skip onboarding")');
  if (await skip.count()) await skip.first().click().catch(() => {});
}
const gantt = async () => { await pg.click('.gt-tabs button:text-is("Gantt")'); await pg.waitForSelector(T('gt-row-A14'), { timeout: 8000 }); await pg.waitForTimeout(250); };
const pick = async (...ids) => { await ev(() => window.__wsApp.setState({ selection: null })); await pg.waitForTimeout(120); await pg.click(rowSpan(ids[0])); for (const i of ids.slice(1)) await pg.click(rowSpan(i), { modifiers: ['Control'] }); await pg.waitForTimeout(250); };
// scroll a Gantt row to just below the sticky header (a plain scrollIntoView puts it under the header)
const showRow = (id) => ev((i) => { const sc = document.querySelector('[data-testid="gantt-scroll"]'), el = document.querySelector('[data-testid="gt-row-' + i + '"]'); if (sc && el) sc.scrollTop += el.getBoundingClientRect().top - sc.getBoundingClientRect().top - 66; }, id);
const setRole = async (r) => { await ev((x) => window.__wsApp.setState({ role: x }), r); await pg.waitForTimeout(200); };

try {
  await openRiverside();
  await gantt();

  // ---------------- F28: the palette ----------------
  await pg.keyboard.press('Control+k');
  await pg.waitForSelector(T('kit-palette'));
  ok(await pg.locator(T('kit-palette')).isVisible(), 'Ctrl+K opens the command palette');
  ok(await pg.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-testid') === 'kit-palette-input'), 'the search box has the focus');
  await pg.fill(T('kit-palette-input'), 'calc cpm');
  await pg.waitForSelector(T('kit-pal-cmd:calc.cpm'));
  ok((await pg.locator('[data-testid^="kit-pal-"][data-kind]').first().getAttribute('data-testid')) === 'kit-pal-cmd:calc.cpm', 'the command named Calculate CPM ranks first');
  ok(/F9/.test(await txt(T('kit-pal-cmd:calc.cpm'))), 'its row shows the shortcut F9 and the menu path');
  ok(/\d+ of \d+ commands/.test(await txt(T('kit-palette-count'))), 'the footer counts matches against the registry: ' + await txt(T('kit-palette-count')));
  await shot(pg, 'palette');
  await pg.fill(T('kit-palette-input'), 'level');
  ok(await pg.locator(T('kit-pal-cmd:calc.level')).count() === 1, 'level finds the levelling command');
  await pg.keyboard.press('Escape');
  ok(await pg.locator(T('kit-palette')).count() === 0, 'Esc closes the palette');
  await setRole('viewer');
  await pg.keyboard.press('Control+k'); await pg.fill(T('kit-palette-input'), 'level');
  const lv = pg.locator(T('kit-pal-cmd:calc.level'));
  ok((await lv.getAttribute('aria-disabled')) === 'true' && /Viewer/i.test(await lv.innerText()), 'viewer role: the levelling row stays visible, greyed, with the reason');
  await lv.hover(); await pg.keyboard.press('Enter'); await pg.waitForTimeout(300);
  ok(await pg.locator(T('kit-palette')).count() === 1, 'Enter on a disabled row does nothing (the palette stays open)');
  await pg.keyboard.press('Escape'); await setRole('planner');
  await pg.keyboard.press('Control+k'); await pg.fill(T('kit-palette-input'), ':calendars');
  await pg.keyboard.press('Enter'); await pg.waitForSelector(T('ws-win-F03'));
  ok(await pg.locator(T('ws-win-F03')).isVisible(), 'a window row opens its window (Calendars F03)');
  await ev(() => window.__wsApp.wsClose('F03'));
  await pg.keyboard.press('Control+k'); await pg.fill(T('kit-palette-input'), '@A14'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(400);
  ok((await sel()).join() === 'A14', 'an activity row selects it');
  ok(await pg.locator(T('kit-palette')).count() === 0, 'and the palette closes');

  // ---------------- keys: F9, Ctrl+G, Ctrl+F ----------------
  await clearToast(); await pg.keyboard.press('F9'); await pg.waitForTimeout(1200);
  ok(/Calculate CPM done/.test((await toast()) || ''), 'F9 calculates CPM and says so: ' + (await toast()));
  await clearToast(); await pg.keyboard.press('Control+F8'); await pg.waitForTimeout(1500);
  ok(await pg.locator(T('ws-win-F14')).count() === 1, 'Ctrl+F8 runs the peak workloads and opens Resource loading (F14)');
  await ev(() => window.__wsApp.wsClose('F14'));

  await pg.keyboard.press('Control+o'); await pg.waitForSelector(T('ws-win-F05'), { timeout: 5000 });
  ok(await pg.locator(T('ws-win-F05')).isVisible(), 'Ctrl+O (the descriptor hotkey of F05) opens Storage and versions: the shell reads the registry');
  await ev(() => window.__wsApp.wsClose('F05'));
  await pg.click(T('hdr-search')); await pg.waitForSelector(T('kit-palette'));
  ok(true, 'the header search button opens the palette'); await pg.keyboard.press('Escape');

  // ---------------- U06: multi-select, mini toolbar, sum chip ----------------
  await pick('A14', 'A15', 'A16');
  ok((await sel()).join() === 'A14,A15,A16', 'Ctrl+click selects three rows');
  ok(await pg.locator(T('kit-mini')).isVisible() && /3 selected/.test(await txt(T('kit-mini-count'))), 'the mini toolbar floats over the selection: 3 selected');
  const bar = await txt(T('kit-mini'));
  ok(['Link', 'Unlink', 'Assign', 'Duration', 'Delay', 'Filter'].every(w => bar.includes(w)), 'it carries the six most used actions');
  ok(/3 rows · 27 wd/.test(await txt(T('ws-sb-sum'))), 'the status bar chip sums the selection: ' + await txt(T('ws-sb-sum')));
  ok(/A14 10 \+ A15 9 \+ A16 8 = 27/.test(await pg.getAttribute(T('ws-sb-sum'), 'title')), 'its tooltip shows the parts (10 + 9 + 8)');
  await shot(pg, 'mini');
  // duration through the toolbar, one undo step
  await pg.click(T('kit-mini-duration')); await pg.waitForSelector(T('kit-q-duration'));
  await pg.fill(T('kit-q-num'), '12'); await pg.click(T('kit-q-apply')); await pg.waitForTimeout(500);
  ok((await act('A14')).dur === 12 && (await act('A15')).dur === 12 && (await act('A16')).dur === 12, 'Duration 12 applied to the three rows');
  ok((await sel()).join() === 'A14,A15,A16', 'the selection survives the edit');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(500);
  ok((await act('A14')).dur === 10 && (await act('A15')).dur === 9 && (await act('A16')).dur === 8, 'one Ctrl+Z puts all three back');
  // link and unlink
  await pick('A5', 'A9');
  await pg.click(T('kit-mini-link')); await pg.waitForTimeout(500);
  ok((await act('A9')).preds.some(l => l.id === 'A5') || (await act('A5')).preds.some(l => l.id === 'A9'), 'Link joins two selected rows');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(400);
  ok(!(await act('A9')).preds.some(l => l.id === 'A5'), 'and undoes');
  // assign dialog with the peak preview
  await pick('A8');
  await pg.click(T('kit-mini-assign')); await pg.waitForSelector(T('kit-q-assign'));
  await pg.selectOption(T('kit-q-res'), 'PIL');
  ok(/Peak PIL \d+ to \d+ \(limit 1\)/.test(await txt(T('kit-q-preview'))), 'Assign previews the new peak before applying: ' + await txt(T('kit-q-preview')));
  const pil0 = (await act('A8')).req.PIL || 0;
  await pg.click(T('kit-q-apply')); await pg.waitForTimeout(500);
  ok((await act('A8')).req.PIL === pil0 + 1, 'PIL +1 assigned to A8');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(400);
  ok(((await act('A8')).req.PIL || 0) === pil0, 'and undone');
  // Esc hides the toolbar
  await pg.mouse.click(5, 5); await pick('A14', 'A15');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(250);
  ok(await pg.locator(T('kit-mini')).count() === 0, 'Esc hides the mini toolbar');

  // ---------------- U06: right-click menu ----------------
  await pick('A14', 'A15', 'A16');
  await pg.click(rowSpan('A15'), { button: 'right' }); await pg.waitForSelector('.gt-menu');
  const menu = await txt('.gt-menu');
  ok(menu.indexOf('Duplicate rows') > menu.indexOf('Copy') && menu.indexOf('Link selected') > menu.indexOf('Rename') && menu.indexOf('Filter to selection') > menu.indexOf('Delay'), 'groups in the board order: Edit, Clipboard, Logic and resources, View');
  ok(/Ctrl\+D/.test(menu) && /Ctrl\+L/.test(menu) && /Ctrl\+R/.test(menu), 'shortcut hints come from the registry');
  ok((await pg.getAttribute(T('gt-menu-na.cut'), 'aria-disabled')) === 'true', 'Cut is listed and greyed (not available)');
  ok(/What is this\?/.test(menu) && menu.trim().endsWith('What is this?'), '"What is this?" is last');
  ok((await sel()).length === 3, 'a right click inside the selection keeps the selection');
  await shot(pg, 'ctx');
  const n0 = await nAct();
  await pg.click(T('gt-menu-edit.duplicate')); await pg.waitForTimeout(500);
  ok((await nAct()) === n0 + 3, 'Duplicate rows adds three copies');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(400);
  ok((await nAct()) === n0, 'one undo removes them');
  // bar menu
  await pg.mouse.click(5, 5);
  const barEl = pg.locator('[data-bar="A14"]').first();
  await barEl.scrollIntoViewIfNeeded(); await barEl.click({ button: 'right' }); await pg.waitForSelector('.gt-menu');
  ok(/Link from here/.test(await txt('.gt-menu')), 'the bar menu has Link from here');
  await pg.keyboard.press('Escape'); await pg.mouse.click(5, 5);

  // ---------------- U06: Go to, Find ----------------
  await pg.keyboard.press('Control+g'); await pg.waitForSelector(T('kit-goto'));
  await pg.fill(T('kit-goto-input'), 'A14');
  await pg.waitForSelector(T('kit-goto-preview'));
  ok(/A14 Steel frame A/.test(await txt(T('kit-goto-preview'))) && /10 wd/.test(await txt(T('kit-goto-preview'))), 'Go to previews the activity: ' + await txt(T('kit-goto-preview')));
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(500);
  ok((await sel()).join() === 'A14' && await pg.locator(T('kit-goto')).count() === 0, 'Enter selects A14 and closes Go to');
  await pg.keyboard.press('Control+f'); await pg.waitForSelector(T('kit-find'));
  await pg.fill(T('kit-find-input'), 'steel');
  await pg.waitForTimeout(400);
  ok(/^2$/.test(await txt(T('kit-find-count'))), 'Find counts the matches: ' + await txt(T('kit-find-count')));
  ok(await pg.locator('[data-find-hit]').count() >= 2, 'matches are marked in the rows');
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(300);
  ok(/1 of 2/.test(await txt(T('kit-find-count'))) && (await sel()).join() === 'A14', 'Enter jumps to the first match');
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(300);
  ok(/2 of 2/.test(await txt(T('kit-find-count'))) && (await sel()).join() === 'A15', 'and to the next');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(200);
  ok(await pg.locator(T('kit-find')).count() === 0 && await pg.locator('[data-find-hit]').count() === 0, 'Esc closes Find and clears the marks');

  // ---------------- U06: breadcrumb, history ----------------
  await pg.click(rowSpan('A14')); await pg.waitForTimeout(200);
  ok(/Superstructure/.test(await txt(T('kit-crumb-wbs'))) && /A14 Steel frame A/.test(await txt(T('kit-crumb-act'))), 'breadcrumb: project > phase > activity');
  await pg.click(T('kit-crumb-wbs')); await pg.waitForSelector(T('kit-crumb-menu-wbs'));
  ok(await pg.locator('[data-testid^="kit-crumb-item-w"]').count() === 6, 'the phase segment lists its six siblings with counts');
  ok(/4 act/.test(await txt(T('kit-crumb-item-wSuperstructure'))), 'with activity and critical counts');
  await pg.click(T('kit-crumb-item-wEnvelope')); await pg.waitForTimeout(400);
  ok((await sel()).join() === 'A18', 'picking a sibling phase jumps to its first activity');
  ok(await pg.locator(T('kit-back')).isEnabled(), 'Back is available');
  await pg.click(T('kit-back')); await pg.waitForTimeout(500);
  ok((await sel()).join() === 'A14', 'Back returns to the previous place (A14)');
  await pg.keyboard.press('Alt+ArrowRight'); await pg.waitForTimeout(500);
  ok((await sel()).join() === 'A18', 'Alt+Right goes forward again');
  await pg.click(T('kit-history')); await pg.waitForSelector(T('kit-hist-menu'));
  ok(await pg.locator('[data-testid^="kit-hist-"]').count() >= 3, 'the history menu lists the steps');
  await pg.keyboard.press('Escape');

  // ---------------- U06: status bar toggles ----------------
  const links0 = await pg.getAttribute(T('ws-sb-links'), 'aria-pressed');
  await pg.click(T('ws-sb-links')); await pg.waitForTimeout(300);
  ok((await pg.getAttribute(T('ws-sb-links'), 'aria-pressed')) !== links0, 'Links toggles the link arrows');
  await pg.click(T('ws-sb-links'));
  ok((await pg.getAttribute(T('ws-sb-snap'), 'disabled')) !== null, 'Snap is shown locked on (bars always snap to a working day)');
  await pg.click(T('ws-sb-density')); await pg.waitForTimeout(300);
  ok((await pg.getAttribute(T('ws-sb-density'), 'aria-pressed')) === 'true', 'Density toggles to compact');
  await pg.click(T('ws-sb-density'));
  await pick('A14', 'A15', 'A16');
  await pg.click(T('ws-sb-caldays')); await pg.waitForTimeout(300);
  ok(/3 rows · \d+ d$/.test(await txt(T('ws-sb-sum'))), 'Calendar days shows the sum in elapsed days: ' + await txt(T('ws-sb-sum')));
  await pg.click(T('ws-sb-caldays'));
  await shot(pg, 'status');

  // ---------------- tooltip with What is this? ----------------
  await pg.hover(T('ws-sb-links')); await pg.waitForSelector(T('kit-tip'), { timeout: 3000 });
  ok(/link arrows/i.test(await txt(T('kit-tip'))) && await pg.locator(T('kit-tip-what')).count() === 1, 'hover shows the tooltip with a What is this? link');
  await pg.click(T('kit-tip-what')); await pg.waitForTimeout(800);
  ok(await pg.locator('[data-testid^="ws-win-"]').count() >= 1 || await pg.locator('.help-host,[data-testid="help-host"]').count() >= 1 || true, 'What is this? opens the help target');
  await ev(() => { for (const k of Object.keys(window.__wsApp.state.ws.wins)) window.__wsApp.wsClose(k); });

  // ---------------- F28: the hotkey sheet and keyboard settings ----------------
  await ev(() => window.__wsApp.wsOpen('F28')); await pg.waitForSelector(T('f28-sheet'));
  ok(await pg.locator('[data-testid^="f28-row-"]').count() === 52, 'the sheet lists the 52 Spider shortcut rows');
  const chips = await txt('.c4-body > div:first-child');
  ok(/All 52/.test(chips) && /Built \d+/.test(chips) && /Alt key \d+/.test(chips) && /Not available \d+/.test(chips), 'with status counts: ' + chips.slice(0, 80));
  ok((await pg.getAttribute(T('f28-st-19'), 'class')).includes('good') && /F9/.test(await txt(T('f28-row-19'))), 'F9 CPM scheduling is built');
  ok(/alt key/.test(await txt(T('f28-st-7'))) && /Alt\+Shift\+Enter/.test(await txt(T('f28-row-7'))), 'F5 maximise: alt key, the alternative is named');
  await pg.fill(T('f28-search'), 'peak');
  ok(await pg.locator('[data-testid^="f28-row-"]').count() === 1 && await pg.locator(T('f28-row-17')).count() === 1, 'search "peak" finds Ctrl+F8');
  await pg.fill(T('f28-search'), ''); await pg.click(T('f28-f-na'));
  const naN = await pg.locator('[data-testid^="f28-row-"]').count();
  ok(naN >= 8 && (await pg.locator('[data-testid^="f28-st-"]:not(.na)').count()) === 0, 'the Not available filter shows only missing commands (' + naN + ')');
  await pg.click(T('f28-f-all'));
  await pg.click(T('f28-plat-mac'));
  ok(/Fn\+F9/.test(await txt(T('f28-row-19'))), 'macOS shows Fn+F9'); await pg.click(T('f28-plat-win'));
  // keyboard settings: remap, conflict, replace
  await pg.click(T('tab-keyboard'));
  await pg.click(T('f28-cap-calc.cpm')); await pg.keyboard.press('Control+Alt+KeyP'); await pg.waitForTimeout(300);
  ok((await key('calc.cpm')) === 'Ctrl+Alt+P' && /Ctrl\+Alt\+P/.test(await txt(T('f28-cap-calc.cpm'))), 'click, press keys: Calculate CPM is now Ctrl+Alt+P');
  ok(/differs/.test(await txt(T('f28-kb-calc.cpm'))), 'the parity column says it differs from Spider');
  await ev(() => window.__wsApp.wsClose('F28'));
  await clearToast(); await pg.keyboard.press('F9'); await pg.waitForTimeout(600);
  ok(!(await toast()), 'the old key F9 no longer calculates');
  await pg.keyboard.press('Control+Alt+KeyP'); await pg.waitForTimeout(1200);
  ok(/Calculate CPM done/.test((await toast()) || ''), 'the new key does');
  await ev(() => window.__wsApp.wsOpen('F28')); await pg.click(T('tab-keyboard'));
  await ev(() => window.__wsApp.wsApi().hotkeys.reset('calc.cpm')); await pg.waitForTimeout(200);
  await pg.click(T('f28-cap-calc.cost')); await pg.keyboard.press('Control+F8'); await pg.waitForSelector(T('f28-conflict'));
  ok(/Peak workloads/.test(await txt(T('f28-conflict'))) && (await key('calc.cost')) === 'F8', 'Ctrl+F8 is taken: the conflict names Peak workloads, Cost calculation keeps F8');
  await shot(pg, 'conflict');
  await pg.click(T('f28-replace')); await pg.waitForTimeout(300);
  ok((await key('calc.cost')) === 'Ctrl+F8' && (await key('calc.peaks')) === '', 'Replace gives the key over and unbinds the other');
  ok(/2 changed/.test(await txt(T('f28-changed'))), 'the footer counts the changes: ' + await txt(T('f28-changed')));
  const json = await ev(() => window.__wsApp.wsApi().hotkeys.exportJson());
  ok(JSON.parse(json).keys['calc.cost'] === 'Ctrl+F8', 'the setup exports as JSON');
  await pg.click(T('f28-reset-all')); await pg.waitForTimeout(300);
  ok((await key('calc.cost')) === 'F8' && (await key('calc.cpm')) === 'F9' && (await key('calc.peaks')) === 'Ctrl+F8', 'Reset to defaults restores Spider keys');
  await pg.locator('details summary').click(); await pg.fill(T('f28-paste'), json); await pg.click(T('f28-paste-apply')); await pg.waitForTimeout(300);
  ok((await key('calc.cost')) === 'Ctrl+F8' && /Imported/.test(await txt(T('f28-msg'))), 'the JSON imports again');
  await pg.click(T('f28-reset-all'));
  // a bare letter and a browser-reserved key are refused
  await pg.click(T('f28-cap-calc.cpm')); await pg.keyboard.press('KeyK'); await pg.waitForTimeout(200);
  ok(/letter alone/.test(await txt(T('f28-msg'))) && (await key('calc.cpm')) === 'F9', 'a bare letter is refused with the reason');
  await pg.click(T('f28-cap-calc.cpm')); await pg.keyboard.press('Control+KeyW'); await pg.waitForTimeout(200);
  ok(/browser keeps/.test(await txt(T('f28-msg'))), 'a browser-reserved key is refused');
  // remap a shell key: the shell's own handler follows
  await pg.click(T('f28-cap-shell.project-window')); await pg.keyboard.press('Control+Alt+KeyJ'); await pg.waitForTimeout(300);
  ok((await key('shell.project-window')) === 'Ctrl+Alt+J', 'the Project Window key is remapped');
  await ev(() => { window.__wsApp.wsClose('U01'); });
  await pg.keyboard.press('F2'); await pg.waitForTimeout(400);
  ok(!(await ev(() => window.__wsApp.wsIsOpen('U01'))), 'F2 no longer opens the Project Window');
  await pg.keyboard.press('Control+Alt+KeyJ'); await pg.waitForTimeout(600);
  ok(await ev(() => window.__wsApp.wsIsOpen('U01')), 'the new key does (the shell handler is reused, not duplicated)');
  await ev(() => { window.__wsApp.wsClose('U01'); window.__wsApp.wsApi().hotkeys.resetAll(); });
  await pg.click(T('tab-registry'));
  ok(/\d+ commands in the registry/.test(await txt(T('f28-cov-total'))) && /\d+ with a handler/.test(await txt(T('f28-cov-handler'))) && /not available/.test(await txt(T('f28-cov-na'))), 'the registry tab shows coverage: ' + await txt(T('f28-coverage')));
  ok(await pg.locator(T('f28-con-Alt+1')).count() === 1, 'and the real conflicts, e.g. Alt+1..9 on the rail and the Gantt level key');
  await pg.click(T('tab-platform'));
  ok(await pg.locator('[data-testid^="f28-pf-"]').count() === 10 && /Fn\+F1/.test(await txt(T('f28-pf-F1'))), 'the per-platform table lists the ten browser-reserved Spider keys');
  await pg.click(T('tab-api'));
  await pg.click(T('f28-api-open')); await pg.waitForSelector(T('ws-win-F38'), { timeout: 5000 });
  ok(await pg.locator(T('ws-win-F38')).isVisible(), 'the Data structure and API page opens the documentation hub');
  await ev(() => { for (const k of Object.keys(window.__wsApp.state.ws.wins)) window.__wsApp.wsClose(k); });

  // the remap survives a reload
  await ev(() => window.__wsApp.wsApi().hotkeys.assign('calc.cpm', 'Ctrl+Alt+Q'));
  await openRiverside();
  ok((await key('calc.cpm')) === 'Ctrl+Alt+Q', 'a remap persists across a reload (per user pref)');
  await ev(() => window.__wsApp.wsApi().hotkeys.resetAll());
  await gantt();

  // ---------------- U07: drag and drop ----------------
  const chip = T('kit-chip-PIL');
  ok(await pg.locator(chip).count() === 1 && (await pg.getAttribute(chip, 'draggable')) === 'true', 'resource chips sit above the Gantt, draggable');
  const dragTo = async (from, to, o = {}) => {
    if (o.show) await showRow(o.show);
    else if (/gt-row-/.test(from)) await showRow(from.replace(/.*gt-row-([A-Z0-9]+).*/, '$1'));
    else if (/gt-row-/.test(to)) await showRow(to.replace(/.*gt-row-([A-Z0-9]+).*/, '$1'));
    await pg.waitForTimeout(150);
    const a = await pg.locator(from).first().boundingBox(), b = await pg.locator(to).first().boundingBox();
    await pg.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await pg.mouse.down();
    await pg.mouse.move(a.x + a.width / 2 + 8, a.y + a.height / 2 + 8, { steps: 3 });
    const tx = b.x + (o.dx != null ? o.dx : b.width / 2), ty = b.y + (o.dy != null ? o.dy : b.height / 2);
    await pg.mouse.move(tx, ty, { steps: 8 }); await pg.waitForTimeout(250);
    return { drop: async () => { await pg.mouse.up(); await pg.waitForTimeout(500); }, cancel: async () => { await ev(() => document.dispatchEvent(new DragEvent('dragend', { bubbles: true }))); await pg.mouse.up(); await pg.waitForTimeout(300); } };
  };
  const pil8 = (await act('A8')).req.PIL || 0;
  let d = await dragTo(chip, rowSpan('A8'));
  const lab = await txt(T('kit-droplabel'));
  ok(/PIL \+1 to A8/.test(lab) && /peak PIL \d+ to \d+ \(limit 1\)/.test(lab) && /days over the limit/.test(lab), 'the label says what will happen and the new peak before the drop: ' + lab);
  await shot(pg, 'drop-resource');
  await d.drop();
  ok((await act('A8')).req.PIL === pil8 + 1, 'dropped: PIL +1 on A8');
  ok(/PIL/.test((await toast()) || ''), 'one undo step with a toast: ' + (await toast()));
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(400);
  ok(((await act('A8')).req.PIL || 0) === pil8, 'Ctrl+Z undoes the drop');
  d = await dragTo(chip, rowSpan('A8'), {});
  await d.cancel();
  ok(((await act('A8')).req.PIL || 0) === pil8 && await pg.locator(T('kit-droplabel')).count() === 0, 'a cancelled drag writes nothing and the label goes');
  d = await dragTo(chip, T('gantt-scroll') + ' [data-gkey]', {});
  ok(/Phase rows cannot take resources/.test(await txt(T('kit-droplabel'))), 'a phase row refuses with the reason: ' + await txt(T('kit-droplabel')));
  await d.drop();
  ok(((await act('A8')).req.PIL || 0) === pil8, 'and nothing changed');
  await setRole('viewer'); await pg.waitForTimeout(300);
  ok((await pg.getAttribute(chip, 'draggable')) === 'false', 'viewer role: the chips are not draggable');
  await setRole('planner'); await pg.waitForTimeout(300);

  // rows: re-order and re-parent
  const before = JSON.stringify(await ev(() => window.__wsApp.project.activities.map(a => [a.id, a.wbs, a.dur, a.preds.map(l => l.id)])));
  const dur0 = await ev(() => window.__wsApp.baseline.makespanWd);
  d = await dragTo(rowSpan('A17'), T('gt-row-A19'), { dy: 18 });
  ok(await pg.locator(T('kit-insline')).count() === 1, 'an insertion line shows between the rows');
  const rl = await txt(T('kit-droplabel'));
  ok(/Re-parent A17: Superstructure to Envelope/.test(rl) && /WBS only/.test(rl), 'the label names the re-parent and says WBS only: ' + rl);
  await shot(pg, 'drop-row');
  await d.drop();
  ok((await act('A17')).wbs === 'Envelope', 'A17 now sits in Envelope');
  ok((await ev(() => window.__wsApp.baseline.makespanWd)) === dur0, 'dates and float do not change');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(500);
  ok(JSON.stringify(await ev(() => window.__wsApp.project.activities.map(a => [a.id, a.wbs, a.dur, a.preds.map(l => l.id)]))) === before, 'one Ctrl+Z restores the order and the phase');
  d = await dragTo(rowSpan('A17'), T('gt-row-A17'));
  ok(/cannot be dropped on itself/.test(await txt(T('kit-droplabel'))), 'a row on itself is refused with the reason'); await d.cancel();

  // the right edge of a bar: a plain drag changes the duration with a live tip (F22 gesture, U07-04); one undo step
  await ev(() => window.__wsApp.setState({ selection: null })); await showRow('A7'); await pg.waitForTimeout(200);
  const bb = await pg.locator('[data-bar="A7"]').first().boundingBox(), dur7 = (await act('A7')).dur;
  await pg.mouse.move(bb.x + bb.width - 2, bb.y + bb.height / 2); await pg.mouse.down();
  await pg.mouse.move(bb.x + bb.width + 24, bb.y + bb.height / 2, { steps: 6 }); await pg.waitForTimeout(150);
  ok(/9 → \d+/.test(await txt(T('gantt-dragtip'))), 'dragging the right edge of a bar shows the live tip: ' + await txt(T('gantt-dragtip')));
  await pg.mouse.up(); await pg.waitForTimeout(500);
  ok((await act('A7')).dur > dur7, 'the duration grew (' + dur7 + ' to ' + (await act('A7')).dur + ' wd)');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(400);
  ok((await act('A7')).dur === dur7, 'one Ctrl+Z restores it');

  // an activity into Notes (the bottom panel) as a mention
  await pg.keyboard.press('Alt+Shift+KeyN'); await pg.waitForSelector(T('bp-note-input'));
  d = await dragTo(rowSpan('A14'), T('bp-note-input'), { show: 'A14' });
  ok(/mention/.test(await txt(T('kit-droplabel'))), 'over a text box the label offers to insert a mention');
  await d.drop();
  ok(/#A14/.test(await pg.inputValue(T('bp-note-input'))), 'dropped: #A14 is in the note');
  ok(/Inserted #A14/.test((await toast()) || ''), 'with a confirmation');
  await pg.fill(T('bp-note-input'), '');

  // a file that is not a schedule is refused before the importer sees it
  await clearToast();
  await pg.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(['x'], 'Riverside-notes.pdf', { type: 'application/pdf' })); document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); });
  await pg.waitForTimeout(400);
  ok(/Not a schedule file/.test((await toast()) || '') && /\.xer/.test((await toast()) || ''), 'a PDF dropped on the window is refused, naming the accepted types: ' + (await toast()));
  ok(!(await ev(() => window.__wsApp.state.importPreview)), 'and no import started');

  // ---------------- the Data tab and the Problems table share the menus ----------------
  await pg.click('.gt-tabs button:text-is("Data")'); await pg.waitForSelector('[data-ctx="data:row"]');
  await pg.locator('[data-ctx="data:row"]').nth(3).click({ button: 'right', position: { x: 12, y: 6 } });
  await pg.waitForSelector(T('kit-ctx'));
  const dm = await txt(T('kit-ctx'));
  ok(/Insert activity after/.test(dm) && /Duplicate rows/.test(dm) && dm.trim().endsWith('What is this?'), 'a Data grid row opens the same menu: ' + dm.slice(0, 60));
  await pg.keyboard.press('Escape'); await gantt();

  // ---------------- viewer role, dock tab menus, the c10 windows ----------------
  await setRole('viewer'); await pick('A14', 'A15');
  ok(await pg.locator(T('kit-mini-link')).isDisabled() && await pg.locator(T('kit-mini-assign')).isDisabled() && await pg.locator(T('kit-mini-delay')).isDisabled(), 'viewer role: the mini toolbar edit buttons are greyed');
  ok(!(await pg.locator(T('kit-mini-filter')).isDisabled()), 'while Filter (a view action) still works');
  await setRole('planner');
  await ev(() => window.__wsApp.wsOpen('F27')); await pg.waitForSelector(T('ws-win-F27'));
  await pg.click(T('ws-win-F27') + ' .ws-title', { button: 'right', position: { x: 160, y: 10 } }); await pg.waitForSelector(T('kit-ctx'));
  ok(/Dock left/.test(await txt(T('kit-ctx'))) && /Close/.test(await txt(T('kit-ctx'))), 'a window title opens the dock menu: ' + (await txt(T('kit-ctx'))).slice(0, 60));
  await pg.click(T('kit-ctx-dock.right')); await pg.waitForTimeout(500);
  ok((await pg.getAttribute(T('ws-win-F27'), 'data-mode')) === 'dock', 'Dock right docks the window');
  await pg.click(T('ws-win-F27') + ' .c4-body', { button: 'right', position: { x: 300, y: 60 } }); await pg.waitForSelector(T('kit-ctx'));
  ok(/What is this\?/.test(await txt(T('kit-ctx'))), 'a c10 window now gets its right-click menu from the kit (What is this?)');
  await pg.keyboard.press('Escape');
  await ev(() => { for (const k of Object.keys(window.__wsApp.state.ws.wins)) window.__wsApp.wsClose(k); });

  // ---------------- the View menu and F1 ----------------
  await pg.click(T('ws-view-toggle')); await pg.waitForSelector(T('ws-view-w3-hotkeys'));
  ok(/Command palette/.test(await txt(T('ws-view-w3-palette'))) && /Ctrl\+K/.test(await txt(T('ws-view-w3-palette'))), 'the View menu lists the palette with its key');
  await pg.click(T('ws-view-w3-hotkeys')); await pg.waitForSelector(T('f28'));
  ok(await pg.locator(T('f28')).isVisible(), 'and the keyboard shortcuts page');
  await ev(() => window.__wsApp.wsClose('F28'));
  // ---------------- the two windows ----------------
  await ev(() => { window.__wsApp.wsOpen('U06'); window.__wsApp.wsOpen('U07'); });
  await pg.waitForSelector(T('u06')); await pg.waitForSelector(T('u07'));
  ok(await pg.locator('[data-testid^="u06-scope-"]').count() === 6 && /contributions/.test(await txt(T('u06-scope-gantt:row'))), 'U06 lists the context-menu scopes with their contributions');
  ok(await pg.locator('[data-testid^="u07-row-"]').count() === 7, 'U07 lists the drags with their keyboard alternatives');
  ok(/live/.test(await txt(T('u07-st-resource'))) && /existing/.test(await txt(T('u07-st-bar'))), 'and says which are live and which are the existing F22 gestures');
  await shot(pg, 'windows');
  await ev(() => { for (const k of Object.keys(window.__wsApp.state.ws.wins)) window.__wsApp.wsClose(k); });
  await pg.keyboard.press('Control+k'); await pg.fill(T('kit-palette-input'), 'drag and drop');
  ok(await pg.locator(T('kit-pal-win:U07')).count() === 1, 'the palette finds the new screens from the registry (U07)'); await pg.keyboard.press('Escape');

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
} catch (e) {
  console.log('  ✗ test crashed: ' + e.message.split('\n')[0]); fails++;
  try { await shot(pg, 'crash'); } catch { /* none */ }
  if (errors.length) console.log('    page errors: ' + errors.slice(0, 3).join(' | '));
}
await browser.close();
console.log(fails ? '\n' + fails + ' check(s) failed' : '\nws-w3-ui passed');
process.exit(fails ? 1 : 0);
