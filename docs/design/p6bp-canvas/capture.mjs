// Captures the Before state of the bottom dock (U05) from the running app for the P6BP canvas, Riverside construction demo (synthetic).
// Usage: node capture.mjs [base]   (base default http://localhost:33101; start it with `npx vite --port 33101 --strictPort` in app/)
// Writes project/img/b-*.png (1600x1000, scale 1) and project/img/c-status.png; crops.py cuts the chrome slices from b-general.png.
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
const HERE = new URL('.', import.meta.url);
const { chromium } = createRequire(new URL('../../../app/package.json', HERE))('playwright');
const BASE = process.argv[2] || 'http://localhost:33101';
const IMG = fileURLToPath(new URL('project/img/', HERE));
const T = (s) => `[data-testid="${s}"]`;
const b = await chromium.launch(), errs = [];
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1, colorScheme: 'light' });
const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
await pg.route('**/api/auth/me', r => r.fulfill({ status: 404, body: '' })); // local mode, as the repo's UI tests
await pg.goto(BASE); await pg.waitForSelector(T('ws-status'), { timeout: 90000 });
await pg.click(T('switcher')); await pg.click(T('switch-construction')); await pg.waitForTimeout(800);
const skip = pg.locator('button:text-is("Skip onboarding")'); if (await skip.count()) await skip.first().click().catch(() => {});
const { openTab } = await import(new URL('../../../app/scripts/nav-lib.mjs', HERE));
await openTab(pg, 'Gantt'); await pg.waitForTimeout(800);
// A7 Piling — zone A of the Riverside demo: a critical task with predecessors, successors and two resources
const id = await pg.evaluate(() => { window.__wsApp.wsApi().select(['A7']); return 'A7'; });
// Alt+Shift+G opens the dock on General (keys.js); the focus must not sit in a box
await pg.evaluate(() => document.activeElement && document.activeElement.blur()); await pg.keyboard.press('Alt+Shift+G'); await pg.waitForSelector(T('bp-panel'), { timeout: 10000 });
// a dock tall enough to show the body (the 50 % snap)
await pg.click(T('bp-snap-50')).catch(() => {}); await pg.waitForTimeout(400);
// `node capture.mjs <base> layout`: only the layout shots for PB22 (c-app = the window behind the Open Layout dialog, b-layout = today's layout menu)
if (process.argv[3] === 'layout') {
  await pg.click(T('bp-tab-general')).catch(() => {}); await pg.waitForTimeout(400);
  await pg.screenshot({ path: IMG + 'c-app.png' });
  await pg.click(T('hdr-layouts-open')); await pg.waitForSelector(T('hdr-layouts-menu')); await pg.waitForTimeout(300);
  await pg.screenshot({ path: IMG + 'b-layout.png' });
  console.log(JSON.stringify({ layout: true, errs: errs.slice(0, 3) })); await b.close(); process.exit(0);
}
for (const k of ['general', 'status', 'assign', 'pred', 'succ']) {
  const vis = await pg.locator(T('bp-tab-' + k)).isVisible().catch(() => false);
  if (vis) await pg.click(T('bp-tab-' + k)); else { await pg.locator('.ws-bp-tabs').click({ button: 'right', position: { x: 3, y: 3 } }); await pg.click(T('bp-menu-go-' + k)); }
  await pg.waitForTimeout(500); await pg.screenshot({ path: IMG + 'b-' + k + '.png' });
}
// right-click on the strip: today's More menu with Customise open (the P6 right-click menu and Customize dialog land here)
await pg.click(T('bp-tab-general')); await pg.locator('.ws-bp-tabs').click({ button: 'right', position: { x: 3, y: 3 } }); await pg.click(T('bp-menu-custom')); await pg.waitForTimeout(300);
await pg.screenshot({ path: IMG + 'b-menu.png' });
await pg.keyboard.press('Escape');
// the real status bar, for PB21
const sb = await pg.evaluate(() => { const r = document.querySelector('[data-testid="ws-status"]').getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)]; });
await pg.screenshot({ path: IMG + 'c-status.png', clip: { x: 0, y: sb[0], width: 1600, height: sb[1] } });
console.log(JSON.stringify({ id, status: sb, errs: errs.slice(0, 3) }));
await b.close();
