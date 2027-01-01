// Favourites in the browser (UI_URL): icons under the Navigator tab, hover card, a click expands in the left panel, templates, Customise, the star, the 5 second
// suggestion, Quick templates, All features.
import { seedReturningPlanner } from './lib/returning-planner.ts';
import { chromium } from 'playwright';

const URL = process.env.UI_URL;
if (!URL) { console.log('skipped: set UI_URL'); process.exit(0); }
let bad = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) bad++; };
const T = (s) => '[data-testid="' + s + '"]';
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 900 } });
// first-run chrome (welcome modal, Start-here dock) intercepts every key/mouse probe on a fresh profile; suppress it at the storage level first, same as test-a11y-ui.mjs
await p.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ role: 'p6', welcomeDismissed: true, checklistOpen: false, checklistMinimized: true, pillHidden: true, done: {}, toursDone: {}, updatedAt: new Date().toISOString() })); } catch {} });
const errs = [];
p.on('pageerror', e => errs.push(e.message));
await seedReturningPlanner(p);
await p.goto(URL); await p.waitForSelector(T('ws-status'), { timeout: 90000 }); await p.waitForTimeout(1200);
if (await p.locator(T('demo-open')).count()) await p.click(T('demo-open'));
await p.waitForTimeout(4000);
// canonical keys are solv.* since the storage migration; clear both generations so the reset is real
await p.evaluate(() => { for (const k of ['solv.favs', 'schedmate.favs', 'solv.ribbon', 'schedmate.ribbon']) { try { localStorage.removeItem(k); } catch {} } });
await p.reload(); await p.waitForSelector(T('ws-status'), { timeout: 90000 }); await p.waitForTimeout(1500);
if (await p.locator(T('demo-open')).count()) await p.click(T('demo-open'));
await p.waitForTimeout(4000);
await p.evaluate(() => window.__wsApp.setState({ tab: 'gantt' })); await p.waitForTimeout(1500);

const box = (s) => p.locator(T(s)).boundingBox();
const nav = await box('ws-rail-nav'), fav = await box('ws-fav-tab-gantt');
ok(nav.x <= 1 && fav.x <= 1 && fav.y > nav.y, 'icons sit at the far left, under the Navigator tab');
ok(await p.locator('[data-testid^="ws-fav-tab-"], [data-testid^="ws-fav-lk-"]').count() === 20, 'twenty icons by default');
ok(await p.locator(T('ws-fav-pane')).count() === 0, 'the names list is off by default');
ok(await p.locator(T('ws-rail-cat-plan')).count() === 0 && await p.locator(T('ws-rail-all')).isVisible(), 'the ten groups sit behind All features');
await p.click(T('ws-rail-all')); await p.waitForTimeout(150);
ok(await p.locator('[data-testid^="ws-rail-cat-"]').count() >= 10, 'All features shows the groups');
await p.click(T('ws-rail-all')); await p.waitForTimeout(150);
ok(await p.locator(T('ws-rail-bottom')).isVisible(), 'the bottom panel icon stays');

await p.hover(T('ws-fav-lk-cal')); await p.waitForTimeout(300);
ok(/Calendars/.test(await p.locator(T('ws-fav-card')).innerText()), 'hover pops the name card');
ok(await p.evaluate(() => getComputedStyle(document.querySelector('.ws-favcard')).animationName) === 'ws-favcard', 'the card animates');
await p.mouse.move(800, 400); await p.waitForTimeout(150);
ok(await p.locator(T('ws-fav-card')).count() === 0, 'the card goes when the pointer leaves');

if (!await p.getByTestId('nav-panel').isVisible()) await p.getByTestId('ws-rail-nav').click();
await p.getByTestId('nav-panel').waitFor();
await p.click(T('ws-fav-lk-cal')); await p.waitForSelector(T('ws-dock-left'));
ok(await p.locator(T('ws-dock-left') + ' ' + T('ws-win-F03')).count() + await p.locator(T('ws-dock-left') + ' [data-testid^="ws-pane-"]').count() > 0, 'a favourite expands in the left panel');
ok(await p.locator(T('nav-panel')).count() === 0, 'the Navigator steps aside so the main page keeps its room');
ok(await p.locator('.ws-win:not(.ws-dock .ws-win)').count() === 0, 'nothing floats');
await p.click(T('ws-fav-lk-links')); await p.waitForTimeout(800);
ok(await p.locator(T('ws-dock-left') + ' [data-testid^="ws-pane-"]').count() === 2, 'a second favourite joins as a tab');
await p.click(T('ws-fav-lk-links')); await p.waitForTimeout(400);
await p.click(T('ws-fav-lk-cal')); await p.waitForTimeout(600);
ok(await p.locator(T('ws-dock-left')).count() === 0 && await p.locator(T('nav-panel')).count() === 1, 'a second click closes it and the Navigator comes back');

await p.click(T('ws-fav-tpl')); await p.fill(T('ws-fav-search'), 'excel'); await p.waitForTimeout(100);
ok(await p.locator('[data-testid^="ws-fav-pick-"]').count() === 1, 'the template search filters');
await p.click(T('ws-fav-pick-excel')); await p.waitForTimeout(300);
ok(/Left panel changed/.test(await p.locator(T('ws-fav-toast')).innerText()), 'a pick says so with Undo');
ok(await p.locator('[data-testid^="ws-fav-tab-"], [data-testid^="ws-fav-lk-"]').count() === 0, 'the template changes the icons');
await p.click(T('ws-fav-undo')); await p.waitForTimeout(200);
ok(await p.locator(T('ws-fav-tab-gantt')).count() === 1, 'Undo goes back');

await p.click(T('ws-fav-tpl')); await p.click(T('ws-fav-customise')); await p.waitForSelector(T('ws-fav-pane'));
await p.waitForSelector(T('ws-fav-name'));
await p.fill(T('ws-fav-name'), 'My Spider'); await p.click(T('ws-favrm-tab-gantt') , { force: true }); await p.waitForTimeout(150);
ok(await p.locator(T('ws-fav-tab-gantt')).count() === 0, 'Customise removes');
await p.click(T('ws-fav-saveas')); await p.waitForTimeout(150);
await p.click(T('ws-fav-tpl')); ok(await p.locator(T('ws-fav-pick-my1')).count() === 1, 'Save as new lists it under My templates'); await p.click(T('ws-fav-pick-spider')); await p.waitForTimeout(200);
await p.click(T('ws-fav-dismiss')).catch(() => {});
await p.click(T('ws-fav-reset')); await p.waitForTimeout(150);
ok(await p.locator(T('ws-fav-tab-gantt')).count() === 1, 'Reset brings the original back');
await p.click(T('ws-fav-done')); await p.click(T('ws-fav-pane-close')); await p.waitForTimeout(150);
ok(await p.locator(T('ws-fav-pane')).count() === 0, 'back to icons only');

await p.click(T('ws-fav-star-tab')); await p.waitForTimeout(150);
ok(await p.locator(T('ws-fav-tab-gantt')).count() === 0, 'the tab row star removes the screen'); await p.click(T('ws-fav-star-tab')); await p.waitForTimeout(150);
await p.evaluate(() => window.__wsApp.wsOpen('F66')); await p.waitForTimeout(1000);
ok(/Suggested left panel/.test(await p.locator(T('ws-fav-toast')).innerText()), 'a floating window suggests a template');
const key = await p.evaluate(() => Object.keys(window.__wsApp.state.ws.wins).find(k => window.__wsApp.state.ws.wins[k].id === 'F66'));
await p.locator(T('ws-fav-star-' + key)).click(); await p.waitForTimeout(150);
ok(await p.locator(T('ws-fav-F66')).count() === 1, 'the title bar star adds it');
const t0 = Date.now(); await p.mouse.move(800, 300); await p.locator(T('ws-fav-toast')).waitFor({ state: 'detached', timeout: 7000 });
ok(Date.now() - t0 < 6000, 'with no click the suggestion leaves within 5 seconds');
ok(await p.evaluate(() => { const raw = localStorage.getItem('solv.favs') || localStorage.getItem('schedmate.favs'); return raw ? JSON.parse(raw).left : null; }) === 'spider', 'and the template stays');
await p.locator(T('ws-fav-star-' + key)).click();
await p.evaluate(() => { const a = window.__wsApp; a.wsCloseAll && a.wsCloseAll(); }); await p.waitForTimeout(300);
await p.evaluate(() => window.__wsApp.setState({ tab: 'risk' })); await p.waitForSelector(T('ws-fav-toast'));
// UX-006: the "for ..." slot carries the screen's canonical label, never a raw tree/header tagline
const sugCopy = (await p.locator(T('ws-fav-toast') + ' .tx').innerText()).trim();
ok(/for SolvaRisk\.$/.test(sugCopy), 'the suggestion names the screen with its canonical label (' + sugCopy + ')');
ok(!/parity|Monte Carlo, inputs|compare, windows/.test(sugCopy.replace('Risk and Monte Carlo, ', '')), 'no raw keyword-index prose in the toast copy');
await p.hover(T('ws-fav-toast')); await p.waitForTimeout(5600);
ok(await p.locator(T('ws-fav-toast')).count() === 1, 'hover holds the bar');
await p.click(T('ws-fav-use')); await p.waitForTimeout(250);
ok(await p.locator(T('ws-fav-F43')).count() === 1, 'Use it applies the template');
await p.click(T('ws-fav-undo'));
await p.evaluate(() => window.__wsApp.setState({ tab: 'gantt' })); await p.waitForTimeout(800);

await p.click(T('hdr-quick-tpl')); await p.click(T('hdr-quick-tpl-six')); await p.waitForTimeout(200);
ok(await p.locator('.hdr-quick .qa-pin').count() === 6, 'Quick template Everyday six');
await p.click(T('hdr-quick-tpl')); await p.click(T('hdr-quick-tpl-spider')); await p.waitForTimeout(200);
ok(await p.locator('.hdr-quick .qa-pin').count() === 16, 'Quick template Spider toolbar');
ok(await p.locator('.gt-row .hdr-quick').isVisible(), 'Quick stays on the title row');
ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
await b.close();
console.log(bad ? bad + ' FAILED' : 'all passed');
process.exit(bad ? 1 : 0);
