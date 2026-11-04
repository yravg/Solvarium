// GDS UI walk (no Google): F188 without a client id says so; GDS-004 the Home strip lists the recent Drive files and opens F188 on one;
// GDS-008 a Community post with a Google Drive / Sheets link shows it as a link card. Usage: UI_URL=http://127.0.0.1:<port> node scripts/test-gds-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const sel = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 } });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null }));
    if (!sessionStorage.getItem('gds-seeded')) {
      localStorage.setItem('airl.ws.F188.gds.recent', JSON.stringify([{ id: 'drv_A1', name: 'Road update.xer', at: 1 }, { id: 'drv_B2', name: 'Depot.xml', at: 0 }]));
      sessionStorage.setItem('gds-seeded', '1');
    }
  } catch { /* blocked storage */ }
});
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
await pg.goto(BASE + '/#tab=home');
await pg.waitForSelector('.gtop', { timeout: 60000 });
if (await pg.locator(sel('login-gate')).count()) await pg.locator(sel('login-cancel')).evaluate(el => el.click());

console.log('GDS-004: recent Drive files on Home');
await pg.waitForSelector(sel('home-drive'), { timeout: 30000 });
ok((await pg.locator(sel('home-drive') + ' button').count()) === 2, 'two recent Drive files on Home');
await pg.click(sel('home-drive-drv_A1'));
await pg.waitForSelector(sel('f188'), { timeout: 20000 });
ok(await pg.locator(sel('f188-noconfig')).count() === 1 && await pg.locator(sel('f188-connect')).isDisabled(), 'without a client id F188 says so and Connect is off');
ok(/primary/.test(await pg.getAttribute(sel('f188-recent-drv_A1'), 'class')), 'the file picked on Home is the marked one in F188');

console.log('GDS-008: Drive links in a Community post');
await pg.evaluate(() => window.__wsApp.wsOpen('F174'));
await pg.waitForSelector(sel('cm-list'), { timeout: 30000 });
await pg.click(sel('cm-post-p6'));
await pg.waitForSelector(sel('cm-drive-links'), { timeout: 20000 });
const href = await pg.getAttribute(sel('cm-drive-links') + ' a', 'href');
ok(/^https:\/\/docs\.google\.com\/spreadsheets\/d\//.test(href) && (await pg.getAttribute(sel('cm-drive-links') + ' a', 'rel')).includes('noopener'), 'the post shows its Google Sheets link as a safe link card');

ok(!errors.length, 'no page errors: ' + errors.slice(0, 3).join(' | '));
await browser.close();
console.log(fails ? 'test-gds-ui: ' + fails + ' FAILED' : 'test-gds-ui: all passed');
process.exit(fails ? 1 : 0);
