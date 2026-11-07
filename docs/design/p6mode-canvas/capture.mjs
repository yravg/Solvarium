// Captures the Before state of the P6 Mode canvas from the running app (:33103, Riverside construction demo, synthetic).
// Usage: node capture.mjs [base]   (start: node node_modules/vite/bin/vite.js --port 33103 --strictPort, from app/)
// Writes project/img/b-*.png (1600x1000, scale 1). crops.py cuts the chrome slices (c-*.png) from b-header.png.
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
const HERE = new URL('.', import.meta.url);
const { chromium } = createRequire(new URL('../../../app/package.json', HERE))('playwright');
const BASE = process.argv[2] || 'http://localhost:33103';
const IMG = fileURLToPath(new URL('project/img/', HERE));
const T = (s) => `[data-testid="${s}"]`;
const b = await chromium.launch(), errs = [];
const ctx = await b.newContext({ viewport: { width: 1015, height: 1000 }, deviceScaleFactor: 1, colorScheme: 'light' });
const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
await pg.route('**/api/auth/me', r => r.fulfill({ status: 404, body: '' })); // local mode, as the repo's UI tests
await pg.goto(BASE); await pg.waitForSelector(T('ws-status'), { timeout: 90000 });
const skip = pg.locator('button:text-is("Skip onboarding")'); if (await skip.count()) await skip.first().click().catch(() => {});
await pg.click(T('hdr-more')); await pg.waitForTimeout(400); const gtab = pg.locator(T('hdr-item-gantt')); if (await gtab.count()) { await gtab.first().click(); await pg.waitForTimeout(900); }

await pg.mouse.move(4, 996); await pg.waitForTimeout(700); // clear any tooltip left by the menu click
// 1. today's header over the Gantt, no menu (Before of PM01/PM02 and every menu board)
await pg.screenshot({ path: IMG + 'b-header.png' });
// a tall capture: the app body behind a full P6 menu needs more than 1000 px
await pg.setViewportSize({ width: 1015, height: 2600 }); await pg.waitForTimeout(800);
await pg.mouse.move(4, 2596); await pg.waitForTimeout(500);
await pg.screenshot({ path: IMG + 'b-tall.png' });
await pg.setViewportSize({ width: 1015, height: 1000 }); await pg.waitForTimeout(600);

// 2. today's command path: the Menus dropdown in the tab row (Before of the menu boards)
await pg.click(T('rb-menus-btn')); await pg.waitForTimeout(350);
const menus = await pg.evaluate(() => {
  const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
  return { btn: r(document.querySelector('[data-testid="rb-menus-btn"]')), menu: r(document.querySelector('[data-testid="rb-menus-menu"]')) || r(document.querySelector('.ws-barmenu')) };
});
await pg.screenshot({ path: IMG + 'b-menus.png' });
await pg.keyboard.press('Escape'); await pg.waitForTimeout(250);

// 3. today's keyboard reference: the Controls overlay (Before of PM12)
const ctl = pg.locator(T('rb-controls'));
if (await ctl.count()) {
  await ctl.first().click(); await pg.waitForTimeout(600);
  await pg.screenshot({ path: IMG + 'b-controls.png' });
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
}

// 4. today's P6 prompt dialog: kept from the 2026-11-07 1600x1000 run (b-confirm.png), taken by driving
//    Dock > Activity Details > Expenses > Add > Delete into the shared Confirm (P6BP-200). Not recaptured here:
//    the grid pick needs a wider window. crops.py cuts c-confirm.png from it.
console.log(JSON.stringify({ menus, errs: errs.slice(0, 4) }));
await b.close();
