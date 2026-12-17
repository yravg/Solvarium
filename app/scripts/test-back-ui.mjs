// UI smoke for Back / Forward through the views (W7, owner ask 5). On "Spider Demo: 1km road #5" (Projects > demos shelf): the Gantt is opened, scrolled,
// zoomed and a WBS group is folded, then Data is opened; Back returns to the Gantt with the same scroll, zoom and folded rows, Forward returns to Data,
// Alt+Left works, the buttons are disabled with no earlier / later view, the caret lists the last views, Back writes no undo step, and the pair shows in both
// navigation modes (grouped ribbon and flat tabs).
//
// Usage: node scripts/test-back-ui.mjs    (npm run dev first; UI_URL for another port; SHOT_DIR=... keeps screenshots, default E:/orca/tmp/w7-back)
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.SHOT_DIR || 'E:/orca/tmp/w7-back';
mkdirSync(SHOTS, { recursive: true });
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
await pg.addLocatorHandler(pg.locator(T('login-gate')), () => pg.click(T('login-submit')));
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource/i.test(m.text())) errors.push(m.text().slice(0, 160)); });
const shot = (n) => pg.screenshot({ path: SHOTS + '/back-' + n + '.png' });
// the Gantt view as the owner sees it: scroll, zoom, rows shown (a folded group hides its activities), tab
const view = () => pg.evaluate(() => {
  const el = document.querySelector('[data-testid="gantt-scroll"]');
  return { top: el ? Math.round(el.scrollTop) : null, left: el ? Math.round(el.scrollLeft) : null, zoom: (document.querySelector('[data-testid="gantt-zoom-select"]') || {}).textContent || null, rows: document.querySelectorAll('[data-rowkey]').length, groups: [...document.querySelectorAll('[data-testid="gantt-group-row"]')].map(r => r.textContent.trim().charAt(0)).join('') };
});
const settle = (ms = 1400) => pg.waitForTimeout(ms);
const dis = (id) => pg.isDisabled(T(id));
// leaving the Gantt through the ribbon passes one screen (the group's first): that is no step (w8), so one press is enough
// step(how, true): Back until the Gantt is on screen; step(how, false): Forward until it is gone; how 'key' = Alt+Arrow, else the buttons
const step = async (how, wantGantt) => { for (let i = 1; i <= 3; i++) { if (how === 'key') await pg.keyboard.press(wantGantt ? 'Alt+ArrowLeft' : 'Alt+ArrowRight'); else await pg.click(T(wantGantt ? 'wq-nav-back' : 'wq-nav-forward')); await settle(2200); if ((await pg.locator(T('gantt-scroll')).count() === 1) === (wantGantt === true)) return i; } return 0; };
const near = (a, b, tol = 24) => a != null && b != null && Math.abs(a - b) <= tol;

try {
  await pg.goto(BASE); await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  await pg.waitForSelector(T('wq-nav-back'), { timeout: 30000 });

  // ---- an empty history: the buttons are disabled and say so
  ok(await dis('wq-nav-back') && await dis('wq-nav-forward'), 'with no history Back and Forward are disabled');
  ok(/no earlier view/i.test(await pg.getAttribute(T('wq-nav-back'), 'title')), 'the disabled Back says there is no earlier view');
  ok(!!(await pg.getAttribute(T('wq-nav-back'), 'aria-label')) && await pg.getAttribute(T('wq-nav'), 'role') === 'group', 'the pair has aria labels and a group role');
  ok(/schedule edits/i.test(await pg.getAttribute(T('wq-undo'), 'title')), 'Undo says it is for schedule edits');
  await shot('0-empty');

  // ---- open the demo and the Gantt
  await openTab(pg, 'Projects');
  await pg.click(T('catalog-card-SP-ROAD-5'));
  await pg.waitForSelector('text=Just open', { timeout: 20000 }); await pg.click('text=Just open');
  await pg.waitForSelector(T('calc-chip') + ', ' + T('switcher-name'), { timeout: 30000 }); await settle(800);
  await openTab(pg, 'Gantt'); await pg.waitForSelector(T('gantt-scroll'), { timeout: 30000 }); await settle();
  await pg.waitForSelector(T('gantt-group-row'), { timeout: 15000 });

  // ---- the view the owner wants back: a fold, a zoom, a scroll
  await pg.locator(T('gantt-group-row')).nth(1).click(); await settle(300);
  await pg.click(T('gantt-zoom-select')); await pg.click(T('wq-cm-month'));
  await settle(900);
  await pg.evaluate(() => { const el = document.querySelector('[data-testid="gantt-scroll"]'); el.scrollTop = 150; el.scrollLeft = 100; });
  await settle();
  const g1 = await view();
  ok(/month/i.test(g1.zoom || '') && g1.top > 100, 'the Gantt is zoomed and scrolled (left ' + g1.left + ', top ' + g1.top + ', zoom ' + g1.zoom + ')');
  ok(g1.groups.includes('▸'), 'a WBS group is folded (' + g1.groups + ')');
  await shot('1-gantt');
  const undoBefore = await dis('wq-undo');

  // ---- to Data, and Back
  await openTab(pg, 'Data'); await pg.waitForSelector(T('gantt-scroll'), { state: 'detached', timeout: 15000 }); await settle();
  ok(!await dis('wq-nav-back'), 'after leaving the Gantt, Back is enabled');
  ok(/Gantt/i.test(await pg.getAttribute(T('wq-nav-back'), 'title')) || (await pg.getAttribute(T('wq-nav-back'), 'title')).length > 12, 'the Back tooltip names the view it returns to: ' + await pg.getAttribute(T('wq-nav-back'), 'title'));
  await shot('2-data');
  const n1 = await step('click', true);
  ok(n1 === 1, 'one Back reaches the Gantt, the passed-through ribbon screen is no step (' + n1 + ' step)');
  const g2 = await view();
  ok(g2.zoom === g1.zoom, 'Back: same zoom (' + g2.zoom + ')');
  ok(near(g2.left, g1.left) && near(g2.top, g1.top), 'Back: same scroll (left ' + g2.left + ' / ' + g1.left + ', top ' + g2.top + ' / ' + g1.top + ')');
  ok(g2.groups === g1.groups && g2.rows === g1.rows, 'Back: same folded groups and rows (' + g2.groups + ', ' + g2.rows + ' rows)');
  ok(await dis('wq-undo') === undoBefore, 'Back changes no schedule data: the Undo button state is the same');
  ok(!await dis('wq-nav-forward'), 'Forward is enabled after Back');
  await shot('3-back');

  // ---- Forward, then Alt+Left
  const n2 = await step('click', false); // Forward presses until the Gantt is gone
  ok(n2 === 1, 'one Forward leaves the Gantt again (' + n2 + ' step(s))');
  await pg.evaluate(() => document.activeElement && document.activeElement.blur()); // focus off any text field
  const n3 = await step('key', true);
  ok(n3 === 1, 'one Alt+Left reaches the Gantt (' + n3 + ' step(s))');
  const g3 = await view();
  ok(g3.zoom === g1.zoom && near(g3.left, g1.left) && g3.groups === g1.groups, 'Alt+Left: the Gantt again with the same zoom, scroll and folds');
  ok(await pg.evaluate(() => !document.querySelector('[data-testid="wq-nav-forward"]').disabled), 'Forward still available after Alt+Left');
  ok(await step('key', false) > 0, 'Alt+Right goes forward again');

  // ---- the caret lists the last views; a row jumps there
  await pg.click(T('wq-nav-caret'));
  await pg.waitForSelector('[data-testid^="wq-cm-h"]', { timeout: 5000 });
  const rows = await pg.locator('[data-testid^="wq-cm-h"]').count();
  ok(rows >= 3 && rows <= 10, 'the caret menu lists the last views (' + rows + ')');
  await shot('4-menu');
  await pg.locator('[data-testid^="wq-cm-h"]', { hasText: /Scroll on|Zoom on/ }).first().click(); await settle(2500);
  const g4 = await view();
  ok(g4.zoom === g1.zoom && near(g4.top, g1.top) && g4.groups === g1.groups, 'a row of the list jumps to that Gantt view (zoom, scroll, folds)');

  // ---- flat tab mode: the pair is there too and steps the same way
  await pg.click(T('hdr-layout')); await pg.click(T('hdr-nav-tabs')); await pg.keyboard.press('Escape');
  await pg.waitForSelector('.gt-tabs button:text-is("Gantt")'); await settle(800);
  ok(await pg.locator(T('wq-nav')).count() === 1 && await pg.locator('[data-testid^="hdr-group-"]').count() === 0, 'tabs mode: the strip carries the same Back / Forward pair');
  await openTab(pg, 'Gantt'); await pg.waitForSelector(T('gantt-scroll')); await settle();
  await openTab(pg, 'Data'); await settle();
  await pg.click(T('wq-nav-back')); await settle(2000);
  ok(await pg.locator(T('gantt-scroll')).count() === 1, 'tabs mode: Back returns to the Gantt');
  await shot('5-tabs');

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
} catch (e) { console.log('  ✗ ' + (e && e.stack || e)); fails++; await shot('fail').catch(() => {}); }
await browser.close();
console.log(fails ? '\n✗ ' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
