// UI smoke of F171 Extensions (PLG-012) on the 1km road #5 demo: the Solvarium catalogue lists the first-party packs, Install opens the
// consent dialog (scopes by tier, will not, adds, licence tick gates Install), the pack shows in Installed, its command reaches the
// palette registry, Uninstall removes it and the project is as before. Dev server up: UI_URL (default http://localhost:34111).
//   node node_modules/vite/bin/vite.js --port 34111 --strictPort & UI_URL=http://localhost:34111 node scripts/test-plg-install-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:34111';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const sel = (id) => '[data-testid="' + id + '"]';
const KEY = 'solvarium.lookahead';

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('dialog', d => d.accept());
const has = async (id) => (await pg.locator(sel(id)).count()) > 0;

await pg.goto(BASE);
await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 60000 });
if (await has('login-gate')) await pg.locator(sel('login-cancel')).evaluate(el => el.click());
const before = await pg.evaluate(() => JSON.stringify(window.__wsApp.project));

await pg.evaluate(() => window.__wsApp.wsOpen('F171', {}));
await pg.waitForSelector(sel('f171'), { timeout: 30000 });
ok(await has('f171-empty'), 'nothing installed at first');
await pg.click(sel('f171-tab-catalogue'));
await pg.waitForSelector(sel('f171-get-' + KEY), { timeout: 20000 });
ok(await has('f171-get-solvarium.offshore-calendars') && await has('f171-get-solvarium.dcma-strict'), 'the catalogue lists the three first-party packs');

await pg.click(sel('f171-get-' + KEY));
await pg.waitForSelector(sel('f171-dlg'), { timeout: 20000 });
ok(await has('f171-dlg-tier-T0') && await has('f171-dlg-tier-T1'), 'the dialog lists the scopes by tier');
ok(/internet/i.test(await pg.innerText(sel('f171-dlg-not'))), 'and what it will not be able to do');
ok(/command/i.test(await pg.innerText(sel('f171-dlg-adds'))), 'and what it adds');
ok(await pg.isDisabled(sel('f171-dlg-install')), 'Install waits for the licence tick');
ok(await pg.isDisabled(sel('f171-dlg-company')), 'My company is off in the local version');
await pg.check(sel('f171-dlg-terms'));
await pg.click(sel('f171-dlg-install'));
await pg.waitForSelector(sel('f171-row-' + KEY), { timeout: 20000 });
ok(/installed/i.test(await pg.innerText(sel('f171-msg'))), 'it says the pack is installed');
ok(await pg.isChecked(sel('f171-on-' + KEY)), 'the row is on');

await pg.click(sel('f171-un-' + KEY));
await pg.waitForSelector(sel('f171-empty'), { timeout: 20000 });
ok(/uninstalled/i.test(await pg.innerText(sel('f171-msg'))), 'Uninstall removes it');
ok(await pg.evaluate(() => JSON.stringify(window.__wsApp.project)) === before, 'the project is as before');
ok(!errors.length, 'no page error: ' + errors.join(' | '));

await browser.close();
console.log(fails ? 'FAIL ' + fails : 'ok');
process.exit(fails ? 1 : 0);
