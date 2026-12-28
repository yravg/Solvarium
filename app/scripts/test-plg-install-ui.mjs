// UI smoke of F171 Extensions (PLG-012) on the 1km road #5 demo: the Solvarium catalogue lists the first-party packs, Install opens the
// consent dialog (scopes by tier, will not, adds, licence tick gates Install), the pack shows in Installed, its command reaches the
// palette registry (app.wsFeatures) and its layout the Gantt layout store, Uninstall removes both and the project is as before. Dev server up: UI_URL (default http://localhost:34111).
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

await pg.evaluate(() => window.__wsApp.wsOpen('F171', { nav: 'installed' }));
await pg.waitForSelector(sel('f171'), { timeout: 30000 });
ok(await has('f171-empty'), 'nothing installed at first');
await pg.click(sel('f171-nav-all'));
await pg.waitForSelector(sel('f171-get-' + KEY), { timeout: 20000 });
ok(await has('f171-get-solvarium.offshore-calendars') && await has('f171-get-solvarium.dcma-strict') && await has('f171-get-solvarium.cp-watcher'), 'the catalogue lists the first-party packs, the example mod Critical path watcher among them');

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
const CMD = 'x:' + KEY + ':slip-week';
const feat = (id) => (window.__wsApp.wsFeatures() || []).some(f => f.id === id);
const layout = () => { try { return JSON.stringify(JSON.parse(localStorage.getItem('schedmate.gantt.layouts.v1') || 'null')).includes('Three-week look-ahead'); } catch { return false; } };
ok(await pg.waitForFunction(feat, CMD, { timeout: 10000 }).then(() => true, () => false), 'its command is in the palette registry');
ok(await pg.evaluate(layout), 'its layout is in the Gantt layout store');

// the command on the real app: dry run, Accept = one undo step on the app's own history, Undo gives the project back byte for byte
const preCmd = await pg.evaluate(() => JSON.stringify(window.__wsApp.project));
const actId = await pg.evaluate(() => { const A = window.__wsApp.project.activities; return (A.find(a => a.id === 'brr') || A.find(a => (a.dur || 0) > 0)).id; });
await pg.evaluate(([id, act]) => window.__wsApp.wsOpen(id, { activity: act }), [CMD, actId]);
await pg.waitForSelector(sel('x-cmd-run'), { timeout: 20000 });
await pg.click(sel('x-cmd-run'));
await pg.waitForSelector(sel('x-cmd-row-0'), { timeout: 20000 });
ok(await pg.evaluate(() => JSON.stringify(window.__wsApp.project)) === preCmd, 'the dry run shows a proposal and writes nothing');
await pg.click(sel('x-cmd-accept'));
await pg.waitForFunction((pre) => JSON.stringify(window.__wsApp.project) !== pre, preCmd, { timeout: 10000 });
ok(true, 'Accept writes the proposal');
await pg.evaluate(() => window.__wsApp.undo());
ok(await pg.waitForFunction((pre) => JSON.stringify(window.__wsApp.project) === pre, preCmd, { timeout: 10000 }).then(() => true, () => false), 'one Undo on the app restores the project byte for byte');

await pg.click(sel('f171-un-' + KEY));
await pg.waitForSelector(sel('app-dialog-confirm'));
await pg.click(sel('app-dialog-confirm'));
await pg.waitForSelector(sel('f171-empty'), { timeout: 20000 });
ok(/uninstalled/i.test(await pg.innerText(sel('f171-msg'))), 'Uninstall removes it');
ok(await pg.waitForFunction((id) => !(window.__wsApp.wsFeatures() || []).some(f => f.id === id), CMD, { timeout: 10000 }).then(() => true, () => false), 'and its command leaves the palette registry');
ok(!(await pg.evaluate(layout)), 'and its layout leaves the layout store');
ok(await pg.evaluate(() => JSON.stringify(window.__wsApp.project)) === before, 'the project is as before');
ok(!errors.length, 'no page error: ' + errors.join(' | '));

await browser.close();
console.log(fails ? 'FAIL ' + fails : 'ok');
process.exit(fails ? 1 : 0);
