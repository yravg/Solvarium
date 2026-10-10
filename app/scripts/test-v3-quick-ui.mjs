// Browser proof of the header Quick strip (ui-v3 s1): default pins, right-click Pin to header from the ribbon, the pin runs the ribbon's own command,
// Unpin / Move from the pin's menu, the "+" menu, persistence across reload, an explicitly empty list stays empty, and the header never changes height.
// Usage: node scripts/test-v3-quick-ui.mjs   (dev server on :33044, or UI_URL=...)
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { chromium } = createRequire(new URL('../package.json', import.meta.url))('playwright');
import { openTab, activeTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33044';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const PINS = '[data-testid="hdr-quick"] button.qa-pin';
const ids = (pg) => pg.$$eval(PINS, bs => bs.map(b => b.dataset.testid));
const hdrH = (pg) => pg.$eval('.gtop', e => Math.round(e.getBoundingClientRect().height));

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1920, height: 900 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.goto(BASE);
await page.waitForSelector('[data-testid="hdr-quick"]');
await page.waitForSelector('[data-testid="hdr-group-plan"]');

const h0 = await hdrH(page);
let cur = await ids(page);
ok(cur.length >= 3 && cur.length <= 5, 'default pins drawn: ' + cur.join(', '));
ok(cur.includes('hdr-pin-tab-gantt') && cur.includes('hdr-pin-calc-level'), 'defaults are real ribbon commands (Gantt, Level)');
ok((await page.locator('[data-testid="hdr-pin-add"]').count()) === 1, 'dashed + button is there');
const lbl = await page.locator('[data-testid="hdr-pin-calc-level"]').getAttribute('aria-label');
ok(/\(.*\)/.test(lbl || ''), 'pin has an aria-label with its hotkey: ' + lbl);
ok(await page.locator('[data-testid="hdr-quick"]').getAttribute('data-testid') === 'hdr-quick' && (await page.locator('.gt-row .qa-lbl').innerText()).trim().toUpperCase() === 'QUICK', 'QUICK label shown at 1920 px');

// default Gantt pin opens the Gantt like the ribbon button does
await openTab(page, 'Projects');
await page.click('[data-testid="hdr-pin-tab-gantt"]');
ok(await activeTab(page) === 'Gantt', 'default Gantt pin opens the Gantt screen');

// unpin from the pin's own menu (right-click), Esc closes the menu
await page.click('[data-testid="hdr-pin-tab-gantt"]', { button: 'right' });
ok(await page.isVisible('[data-testid="hdr-pin-menu"]'), 'right-click on a pin opens its menu');
await page.keyboard.press('Escape');
ok(!(await page.isVisible('[data-testid="hdr-pin-menu"]')), 'Esc closes the pin menu');
await page.click('[data-testid="hdr-pin-tab-gantt"]', { button: 'right' });
await page.click('[data-testid="hdr-pin-menu"] >> text=Unpin from header');
cur = await ids(page);
ok(!cur.includes('hdr-pin-tab-gantt') && cur.length >= 2, 'Unpin from header removes the pin');
ok((await hdrH(page)) === h0, 'header height unchanged after unpin (' + h0 + ')');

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
ok((await hdrH(page)) === h0, 'header height unchanged after pin (' + h0 + ')');

// pin from the Icons mode as well
await page.click('[data-testid="rb-mode-icons"]');
await page.click('[data-testid="rb-gv-tl"]', { button: 'right' });
await page.click('[data-testid="rb-ctx-pin"]');
cur = await ids(page);
ok(cur[cur.length - 1] === 'hdr-pin-gv-tl', 'Icons mode right-click pins Timeline');
await page.click('[data-testid="rb-mode-ribbon"]');

// reload keeps the list (localStorage), order included
const before = await ids(page);
await page.reload();
await page.waitForSelector('[data-testid="hdr-quick"]');
ok(JSON.stringify(await ids(page)) === JSON.stringify(before), 'pins survive a reload in the same order');

// pinned Gantt pin = same effect as the ribbon button
await openTab(page, 'Projects');
await page.click('[data-testid="hdr-pin-tab-gantt"]');
ok(await activeTab(page) === 'Gantt', 'pinned Gantt opens the Gantt screen');

// move right / left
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
await page.evaluate(() => localStorage.setItem('schedmate.ribbon', JSON.stringify({ pins: ['nope:1', 5, 'tab:gantt', 'tab:gantt', null] })));
await page.reload();
await page.waitForSelector('[data-testid="hdr-quick"]');
ok(JSON.stringify(await ids(page)) === JSON.stringify(['hdr-pin-tab-gantt']), 'unknown keys are skipped, duplicates and non-strings dropped');

// explicit empty list stays empty
await page.click('[data-testid="hdr-pin-tab-gantt"]', { button: 'right' });
await page.click('[data-testid="hdr-pin-menu"] >> text=Unpin from header');
await page.reload();
await page.waitForSelector('[data-testid="hdr-quick"]');
ok((await ids(page)).length === 0 && (await page.locator('[data-testid="hdr-pin-add"]').count()) === 1, 'an emptied list stays empty after reload (defaults only when never pinned)');
ok((await hdrH(page)) === h0, 'header height unchanged with no pins');

// back to defaults, narrow window: label folds, header does not grow, strip does not overflow
await page.evaluate(() => localStorage.removeItem('schedmate.ribbon'));
await page.reload();
await page.waitForSelector('[data-testid="hdr-quick"]');
await page.screenshot({ path: join(process.env.TEMP || tmpdir(), 'v3-quick.png'), clip: { x: 0, y: 0, width: 1920, height: 190 } });
await page.setViewportSize({ width: 1500, height: 900 });
ok(await page.locator('.gt-row .qa-lbl').isVisible(), 'QUICK text stays at 1500 px, the width the mock header is drawn at');
const rowH = () => page.$eval('.gt-row', e => Math.round(e.getBoundingClientRect().height));
const fits = () => page.$eval('[data-testid="hdr-quick"]', q => { const r = q.getBoundingClientRect(), p = q.parentElement.getBoundingClientRect(); return r.right <= p.right + 1 && q.querySelector('.qa-add').getBoundingClientRect().right <= r.right; });
const withPins = await rowH();
ok(await fits(), 'at 1500 px the strip stays inside the header and keeps its + button');
ok((await page.$$eval('.qa-pins button', bs => { const box = bs[0].parentElement.getBoundingClientRect(); return bs.filter(b => b.getBoundingClientRect().bottom <= box.bottom + 1).length; })) >= 2, 'at 1500 px at least two whole pins are drawn (the rest are clipped, never cut in half)');
await page.evaluate(() => localStorage.setItem('schedmate.ribbon', JSON.stringify({ pins: [] })));
await page.reload();
await page.waitForSelector('[data-testid="hdr-quick"]');
ok(withPins === await rowH(), 'header row is as high with the strip full as with it empty at 1500 px (' + withPins + ')');
ok(await page.$eval('.gt-row', e => e.scrollWidth <= e.clientWidth), 'the header row does not overflow sideways at 1500 px');
await page.setViewportSize({ width: 1180, height: 900 });
ok(!(await page.locator('[data-testid="hdr-quick"]').isVisible()) && await page.$eval('.gt-row', e => e.scrollWidth <= e.clientWidth), 'under 1280 px the strip folds away and the row does not overflow');
ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
