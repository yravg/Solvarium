// Browser proof of the header Quick strip (ui-v3 s1): default pins, right-click Pin to header from the ribbon, the pin runs the ribbon's own command,
// Unpin / Move from the pin's menu, the "+" menu, persistence across reload, an explicitly empty list stays empty, and the header never changes height.
// Usage: node scripts/test-v3-quick-ui.mjs   (dev server on :33044, or UI_URL=...)
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { chromium } = createRequire(new URL('../package.json', import.meta.url))('playwright');
import { openTab, activeTab } from './nav-lib.mjs';
import { seedReturningPlanner } from './lib/returning-planner.ts';

const BASE = process.env.UI_URL || 'http://localhost:33044';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const PINS = '[data-testid="hdr-quick"] button.qa-pin';
const ids = (pg) => pg.$$eval(PINS, bs => bs.map(b => b.dataset.testid));
const hdrH = (pg) => pg.$eval('.gtop', e => Math.round(e.getBoundingClientRect().height));

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1920, height: 900 } })).newPage();
await seedReturningPlanner(page);
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.goto(BASE);
await page.waitForSelector('[data-testid="hdr-quick"]');
await page.waitForSelector('[data-testid="hdr-group-plan"]');

const h0 = await hdrH(page);
const row0 = await page.$eval('.gt-row', e => Math.round(e.getBoundingClientRect().height)); // the header row itself; the ribbon below it follows its own fold state
let cur = await ids(page);
await page.evaluate(() => { localStorage.setItem('solv.favs', JSON.stringify({ quick: 'six' })); }); await page.reload(); await page.waitForSelector('[data-testid="hdr-quick"]'); await page.waitForTimeout(800); cur = await ids(page); // a template: the default is the Spider toolbar, tested in test-favs-ui
ok(JSON.stringify(cur) === JSON.stringify(['hdr-pin-cmd-insert-row', 'hdr-pin-cmd-link-selected', 'hdr-pin-cmd-critical-path', 'hdr-pin-cmd-data-date', 'hdr-pin-f-F66', 'hdr-pin-f-F47']), 'default pins are the mock six (Add, Link, Critical path, Data date, Monte Carlo, Export): ' + cur.join(', '));
ok((await page.locator('[data-testid="hdr-pin-add"]').count()) === 1, 'dashed + button is there');
const lbl = await page.locator('[data-testid="hdr-pin-cmd-link-selected"]').getAttribute('aria-label');
ok(/\(Ctrl\+L\)/.test(lbl || ''), 'pin has an aria-label with its real hotkey: ' + lbl);
const TITLES = { 'hdr-pin-cmd-critical-path': 'Critical path only (Alt+C)', 'hdr-pin-cmd-data-date': 'Go to data date (Alt+T)', 'hdr-pin-f-F66': 'Run Monte Carlo (Alt+M)', 'hdr-pin-f-F47': 'Export report (Ctrl+E)' };
for (const [id, t] of Object.entries(TITLES)) ok((await page.locator('[data-testid="' + id + '"]').getAttribute('title')) === t, 'mock title on ' + id + ': ' + t);
// the keys run what the pin runs (not while typing)
await page.click('body', { position: { x: 5, y: 400 } });
await page.keyboard.press('Alt+t');
await page.waitForFunction(() => document.querySelector('[data-testid="gantt-toolbar"]'), null, { timeout: 4000 }).catch(() => {});
ok(await activeTab(page) === 'Gantt', 'Alt+T runs the Go to data date pin (opens the Gantt)');
const wins = () => page.locator('[data-ws-gid]').count();
let w0 = await wins();
await page.keyboard.press('Alt+m');
await page.waitForTimeout(600);
ok((await wins()) > w0, 'Alt+M opens Run Monte Carlo like its pin');
w0 = await wins();
await page.keyboard.press('Control+e');
await page.waitForTimeout(600);
ok((await wins()) > w0, 'Ctrl+E opens Export report like its pin');
await page.keyboard.press('Escape');
await openTab(page, 'Projects');
ok(await page.locator('[data-testid="hdr-quick"]').getAttribute('data-testid') === 'hdr-quick' && (await page.locator('.hdr-quick .qa-lbl').textContent()).trim().toUpperCase() === 'QUICK', 'QUICK label shown at 1920 px');

// the Go to data date pin opens the Gantt from the data date
await openTab(page, 'Projects');
await page.click('[data-testid="hdr-pin-cmd-data-date"]');
ok(await activeTab(page) === 'Gantt', 'the data-date pin opens the Gantt screen');
await page.waitForSelector('#wq-tool-slot [data-testid="gantt-toolbar"]'); const hG = await hdrH(page); // the Gantt adds its 40 px tool row to the strip, so its header is taller than the other screens' (mock row 5)

// unpin from the pin's own menu (right-click), Esc closes the menu
await page.click('[data-testid="hdr-pin-cmd-data-date"]', { button: 'right' });
await page.getByTestId('hdr-pin-menu').waitFor();
ok(await page.isVisible('[data-testid="hdr-pin-menu"]'), 'right-click on a pin opens its menu');
await page.keyboard.press('Escape');
ok(!(await page.isVisible('[data-testid="hdr-pin-menu"]')), 'Esc closes the pin menu');
await page.click('[data-testid="hdr-pin-cmd-data-date"]', { button: 'right' });
await page.click('[data-testid="hdr-pin-menu"] >> text=Unpin from header');
cur = await ids(page);
ok(!cur.includes('hdr-pin-cmd-data-date') && cur.length >= 2, 'Unpin from header removes the pin');
ok((await hdrH(page)) === hG, 'header height unchanged after unpin (' + hG + ')');

// ribbon right-click -> Pin to header (Ribbon mode)
await openTab(page, 'Projects');
await page.click('[data-testid="hdr-group-schedule"]');
await page.click('[data-testid="hdr-item-gantt"]', { button: 'right' });
ok(await page.isVisible('[data-testid="rb-ctx-pin"]'), 'ribbon right-click offers the pin item');
await page.click('[data-testid="rb-ctx-pin"]');
cur = await ids(page);
ok(cur[cur.length - 1] === 'hdr-pin-tab-gantt', 'Pin to header adds the Gantt pin at the end');
await page.click('[data-testid="hdr-item-gantt"]', { button: 'right' });
ok((await page.innerText('[data-testid="rb-ctx-pin"]')).includes('Unpin'), 'a pinned item offers Unpin from header');
await page.keyboard.press('Escape');
ok((await hdrH(page)) === hG, 'header height unchanged after pin (' + hG + ')');

// pin from the Icons mode as well
await page.click('[data-testid="rb-style"]'); await page.click('[data-testid="bar-item-icons"]');
const viewMenu = page.getByTestId('oe-menu-view');
if (await viewMenu.isVisible()) await viewMenu.click();
else if (await page.getByTestId('ribbon').getAttribute('data-group') !== 'schedule') await page.getByTestId('hdr-group-schedule').click();
await page.locator('[data-testid="ribbon"][data-mode="icons"][data-group="schedule"]').waitFor();
const timeline = page.locator('[data-testid="ribbon"] [data-pin="gv:tl"]');
if (!(await timeline.count())) {
  await page.getByTestId('rb-tb-menu-schedule-display').click();
  const choices = page.getByTestId('rb-tb-pop').getByRole('menuitemcheckbox');
  const chooseTimeline = choices.filter({ hasText: /^Timeline$/ });
  if (!(await chooseTimeline.count())) console.log('Display toolbar choices: ' + (await choices.allInnerTexts()).join(', '));
  await chooseTimeline.click();
  await page.keyboard.press('Escape');
}
await timeline.click({ button: 'right' });
await page.click('[data-testid="rb-ctx-pin"]');
cur = await ids(page);
ok(cur[cur.length - 1] === 'hdr-pin-gv-tl', 'Icons mode right-click pins Timeline');
await page.click('[data-testid="rb-style"]'); await page.click('[data-testid="bar-item-ribbon"]');

// reload keeps the list (localStorage), order included
const before = await ids(page);
await page.reload();
await page.waitForSelector('[data-testid="hdr-quick"]');
ok(JSON.stringify(await ids(page)) === JSON.stringify(before), 'pins survive a reload in the same order');

// pinned Gantt pin = same effect as the ribbon button
await openTab(page, 'Projects');
const ganttPin = page.getByTestId('hdr-pin-tab-gantt');
if (await ganttPin.isVisible()) await ganttPin.click();
else {
  await page.getByTestId('hdr-pin-more').click();
  await page.getByTestId('hdr-pin-more-tab-gantt').click();
}
ok(await activeTab(page) === 'Gantt', 'pinned Gantt opens the Gantt screen');

// move right / left
if (!(await ganttPin.isVisible())) await page.setViewportSize({ width: 2400, height: 980 });
await page.click('[data-testid="hdr-pin-tab-gantt"]', { button: 'right' });
await page.click('[data-testid="hdr-pin-menu"] >> text=Move left');
const moved = await ids(page);
ok(moved.indexOf('hdr-pin-tab-gantt') === before.indexOf('hdr-pin-tab-gantt') - 1, 'Move left swaps with the pin before it');
await page.click('[data-testid="hdr-pin-tab-gantt"]', { button: 'right' });
await page.click('[data-testid="hdr-pin-menu"] >> text=Move right');
ok(JSON.stringify(await ids(page)) === JSON.stringify(before), 'Move right puts it back');

// "+" menu lists every group's commands and pins one
await page.click('[data-testid="hdr-pin-add"]');
ok(await page.isVisible('[data-testid="hdr-pin-menu"]') && (await page.locator('[data-testid="hdr-pin-menu"] [role=menuitem]').count()) > 15, 'the + menu lists the commands of every group');
await page.keyboard.press('Escape');
const had = (await ids(page)).includes('hdr-pin-f-F43');
await page.click('[data-testid="hdr-pin-add"]');
await page.click('[data-testid="hdr-pin-menu"] [data-testid="hdr-pin-menu-f-F43"]');
ok((await ids(page)).includes('hdr-pin-f-F43') === !had, 'a command picked in the + menu is toggled (Monte Carlo ' + (had ? 'unpinned' : 'pinned') + ')');
await page.click('[data-testid="hdr-pin-add"]');
await page.click('[data-testid="hdr-pin-menu"] [data-testid="hdr-pin-menu-f-F43"]');
ok((await ids(page)).includes('hdr-pin-f-F43') === had, 'and toggled back');

// stale or hostile storage never throws
await page.evaluate(() => { localStorage.removeItem('solv.favs'); localStorage.setItem('solv.ribbon', JSON.stringify({ pins: ['nope:1', 5, 'tab:gantt', 'tab:gantt', null] })); }); // no Quick template, so the saved list is the one in use
await page.reload();
await page.waitForSelector('[data-testid="hdr-quick"]');
ok(JSON.stringify(await ids(page)) === JSON.stringify(['hdr-pin-tab-gantt']), 'unknown keys are skipped, duplicates and non-strings dropped');

// explicit empty list stays empty
await page.click('[data-testid="hdr-pin-tab-gantt"]', { button: 'right' });
await page.click('[data-testid="hdr-pin-menu"] >> text=Unpin from header');
await page.reload();
await page.waitForSelector('[data-testid="hdr-quick"]');
ok((await ids(page)).length === 0 && (await page.locator('[data-testid="hdr-pin-add"]').count()) === 1, 'an emptied list stays empty after reload (defaults only when never pinned)');
{ const at = await activeTab(page), rh = await page.$eval('.gt-row', e => Math.round(e.getBoundingClientRect().height)); ok(rh === row0, 'header row height unchanged with no pins (' + rh + ' on ' + at + ', first seen ' + row0 + ')'); }

// back to defaults, narrow window: label folds, header does not grow, strip does not overflow
await page.evaluate(() => localStorage.removeItem('solv.ribbon'));
await page.reload();
await page.waitForSelector('[data-testid="hdr-quick"]');
await page.screenshot({ path: join(process.env.TEMP || tmpdir(), 'v3-quick.png'), clip: { x: 0, y: 0, width: 1920, height: 190 } });
await page.setViewportSize({ width: 1500, height: 900 });
const rowH = () => page.$eval('.gt-row', e => Math.round(e.getBoundingClientRect().height));
const fits = () => page.$eval('[data-testid="hdr-quick"]', q => { const r = q.getBoundingClientRect(), p = q.parentElement.getBoundingClientRect(); return r.right <= p.right + 1 && q.querySelector('.qa-add').getBoundingClientRect().right <= r.right; });
const withPins = await rowH();
ok(await fits(), 'at 1500 px the strip stays inside the header and keeps its + button');
ok(await page.$$eval('.hdr-quick .qa-pin:not([hidden])', bs => { const row = bs.length ? bs[0].closest('.gt-row, .rb-row').getBoundingClientRect() : null; return !row || bs.every(b => b.getBoundingClientRect().right <= row.right + 1); }), 'at 1500 px every pin still drawn is whole inside the row (the rest are shed to the chevron menu)');
await page.evaluate(() => localStorage.setItem('solv.ribbon', JSON.stringify({ pins: [] })));
await page.reload();
await page.waitForSelector('[data-testid="hdr-quick"]');
ok(withPins === await rowH(), 'header row is as high with the strip full as with it empty at 1500 px (' + withPins + ')');
ok(await page.$eval('.gt-row', e => e.scrollWidth <= e.clientWidth), 'the header row does not overflow sideways at 1500 px');
await page.evaluate(() => localStorage.removeItem('solv.ribbon'));
await page.setViewportSize({ width: 1280, height: 800 });
await page.reload();
await page.waitForSelector('[data-testid="hdr-quick"]');
if (await activeTab(page) !== 'Gantt') await page.keyboard.press('Alt+t');
await page.getByTestId('kpi-chips').waitFor();
ok(await page.$eval('.gt-row', e => e.scrollWidth <= e.clientWidth), 'at 1280 px the header row does not overflow sideways');
ok(await page.$$eval('[data-testid="kpi-chips"] .kc', ks => ks.length >= 4 && ks.every(k => k.offsetWidth > 0)), 'at 1280 px every KPI chip is drawn (Δ CPM shows only when not zero)');
ok((await page.locator('[data-testid="hdr-search"] .t').isVisible()) && (await page.locator('[data-testid="share-toggle"] .hdr-lbl').isVisible()), 'at 1280 px Search and Share keep their labels');
ok(await page.$eval('.hdr-quick', q => { const pins = [...q.querySelectorAll('.qa-pin')], shed = pins.filter(b => b.hidden).length; return pins.length >= 6 && (shed === 0 || q.querySelector('.qa-more').offsetWidth > 0); }), 'at 1280 px every pin is drawn or reachable from the chevron');
// layout pill: names the layout (Today first), Presenting hides the rail and the folded inspector strip, Esc brings back the name and the panels
const layoutPill = page.getByTestId('hdr-layouts-next');
ok((await layoutPill.innerText()) === 'Today', 'the layout pill reads Today at the start');
for (const next of ['Planner', 'Reviewer', 'Presenting']) {
  await layoutPill.click();
  const layoutNamed = layoutPill.filter({ hasText: new RegExp('^' + next + '$') });
  const discard = page.getByTestId('hdr-layout-save-no');
  await layoutNamed.or(discard).waitFor();
  if (await discard.isVisible()) await discard.click();
  await layoutNamed.waitFor();
}
ok((await page.innerText('[data-testid="hdr-layouts-next"]')) === 'Presenting' && !(await page.locator('[data-testid="ws-rail"]').isVisible()) && !(await page.locator('.ws-insp-closed').isVisible()), 'Presenting hides the left rail and the inspector strip');
await page.keyboard.press('Escape');
ok((await page.innerText('[data-testid="hdr-layouts-next"]')) === 'Reviewer' && (await page.locator('[data-testid="ws-rail"]').isVisible()), 'Esc restores the layout name and the rail');
ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
