// Demo and benchmark project in the browser, on a clean profile (empty localStorage): the Projects home, the landing page link, the
// tutorial and the Benchmark button all lead to Solvarium Bridge #5; the Demo project switch brings Riverside Depot 30 back and persists.
// Times the first open of the 9 MB file (fetch + parse + store) and checks the progress state is shown while it runs.
// Screenshots go to SHOTS (default E:/orca/tmp/w7-demo). Usage: node scripts/test-demo-ui.mjs   (UI_URL=http://127.0.0.1:<port> on a dev server)
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { openTab as openTab0 } from './nav-lib.mjs';
// E-05: the Spider file lists users, so the project asks who you are once it is open; the first user has no passphrase
const openTab = async (p, n) => { const g = p.locator('[data-testid="login-submit"]'); if (await g.count()) await g.click(); return openTab0(p, n); };

const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.SHOTS || 'E:/orca/tmp/w7-demo';
mkdirSync(SHOTS, { recursive: true });
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })));
const pg = await ctx.newPage();
const errs = [];
pg.on('pageerror', e => errs.push(e.message));
pg.on('dialog', d => d.dismiss().catch(() => {}));
const openedCode = () => pg.evaluate(() => { const t = document.body.innerText; return /SP-ROAD-5/.test(t) ? 'SP-ROAD-5' : /DEMO-RIV/.test(t) ? 'DEMO-RIV' : ''; });
// open = the status bar names the saved version ("SP-ROAD-5 [Update 1] ..."); the Projects home lists the code too, so the plain text is no proof
const isOpen = (c) => !!document.querySelector('[data-testid="ws-sb-calc"]') && document.body.innerText.includes(c + ' [Update') && !document.querySelector('[data-testid="demo-loading"]');
const waitOpen = (p, code, ms = 120000) => p.waitForFunction(isOpen, code, { timeout: ms });

console.log('first run, clean profile');
await pg.goto(BASE + '/#tab=projects', { waitUntil: 'domcontentloaded' });
await pg.waitForSelector('[data-testid="demo-feature"]', { timeout: 30000 });
ok((await pg.locator('[data-testid="demo-feature"] .project-name').innerText()).includes('Solvarium Bridge #5'), 'the featured card on the Projects home is Solvarium Bridge #5');
ok((await pg.locator('[data-testid="demo-choice"]').inputValue()) === 'spider', 'switch Demo project defaults to 1km road #5 (Recommended)');
ok((await pg.locator('[data-testid="demo-choice"] option').allInnerTexts()).join('|') === '1km road #5 (Recommended)|Riverside Depot 30', 'switch offers 1km road #5 (Recommended) and Riverside Depot 30');
const first = await pg.locator('#projects-demos [data-testid^="catalog-card-"]').first();
ok((await first.getAttribute('data-testid')) === 'catalog-card-SP-ROAD-5' && (await first.locator('[data-testid="demo-badge"]').count()) === 1, 'Demos shelf leads with Solvarium Bridge #5, marked "Demo and benchmark project"');
ok((await pg.locator('[data-testid="catalog-card-TUT-ROAD5"]').count()) === 1 && (await pg.locator('[data-testid="catalog-card-TUT1"]').count()) === 0, 'Templates shelf offers the Solvarium Bridge #5 tutorial, not the Riverside one');
await pg.screenshot({ path: SHOTS + '/1-projects-home.png' });

console.log('Open demo (9 MB file, timed)');
const t0 = Date.now();
await pg.click('[data-testid="demo-open"]');
const sawLoading = await pg.waitForSelector('[data-testid="demo-loading"]', { timeout: 5000 }).then(() => true, () => false);
if (sawLoading) await pg.screenshot({ path: SHOTS + '/2-loading.png' });
await waitOpen(pg, 'SP-ROAD-5');
const ms = Date.now() - t0;
console.log('  open time: ' + ms + ' ms (first open: fetch, parse, store); progress state seen: ' + sawLoading);
ok(sawLoading || ms < 1000, 'a visible progress state while it loads (or it opened in under 1 s)');
ok((await openedCode()) === 'SP-ROAD-5', 'the opened project is SP-ROAD-5');
await pg.locator('[data-testid="login-submit"]').click({ timeout: 10000 }).catch(() => {}); // E-05 sign-in prompt of a project that lists users (first user, no passphrase)
const onSpider = await pg.waitForFunction(() => document.body.textContent.includes('Calculation: Spider minute CPM'), null, { timeout: 15000 }).then(() => true, () => false);
ok(onSpider, 'the demo opens on the Spider calculation profile (Spider source ready)');
await pg.screenshot({ path: SHOTS + '/3-demo-open.png' });

console.log('Benchmark');
await openTab(pg, 'Projects');
await pg.waitForSelector('[data-testid="demo-benchmark"]');
const t1 = Date.now();
await pg.click('[data-testid="demo-benchmark"]');
await pg.waitForSelector('[data-testid="bench-table"]', { timeout: 120000 });
const bench = await pg.locator('[data-testid="bench-summary"]').innerText();
console.log('  Benchmark table: ' + bench);
ok(/Spider export/.test(bench) && await pg.locator('[data-testid="bench-row"]').count() > 0, 'Benchmark opens the per-activity table against the Spider export (audit v2 F5)');
await pg.click('[data-testid="bench-valid"]');
await pg.waitForSelector('[data-testid="spider-parity-card"]', { timeout: 120000 });
await pg.waitForSelector('[data-testid="spider-parity-state"]');
const st = await pg.locator('[data-testid="spider-parity-state"]').getAttribute('data-state');
console.log('  parity card after ' + (Date.now() - t1) + ' ms, state: ' + st);
ok(['passed', 'failed', 'edited', 'stale', 'nothing'].includes(st), 'Validation tab shows the Spider parity card (state ' + st + ')');
ok(st === 'passed', 'parity card: every checked field matches the values Spider stored in the file');
await pg.screenshot({ path: SHOTS + '/4-benchmark.png', fullPage: false });

console.log('Tutorial');
await openTab(pg, 'Projects');
await pg.click('[data-testid="demo-tutorial"]');
const tour = await pg.waitForSelector('.dialog.tour', { timeout: 120000 }).then(() => true, () => false);
ok(tour && /TUT-ROAD5/.test(await pg.locator('.dialog.tour h3').innerText()), 'Tutorial offers the guided tour on the Solvarium Bridge #5 clone');
await pg.screenshot({ path: SHOTS + '/5-tutorial.png' });
await pg.click('.dialog.tour .actions button');

console.log('landing page link (fresh profile)');
const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const l = await ctx2.newPage();
await l.goto(BASE + '/?landing', { waitUntil: 'domcontentloaded' });
await l.waitForSelector('[data-testid="landing-demo"]');
await l.screenshot({ path: SHOTS + '/6-landing.png' });
await l.click('[data-testid="landing-demo"]');
await l.waitForFunction(isOpen, 'SP-ROAD-5', { timeout: 120000 });
await l.waitForFunction(() => !/[?&]demo/.test(location.search), null, { timeout: 5000 }).catch(() => {});
ok(!/[?&]demo\b/.test(l.url()), 'landing "Open the demo project" opens Solvarium Bridge #5 in the app (and drops ?demo from the address)');
await ctx2.close();

console.log('switch back to Riverside Depot 30');
await openTab(pg, 'Projects');
await pg.selectOption('[data-testid="demo-choice"]', 'riverside');
ok((await pg.locator('[data-testid="demo-feature"] .project-name').innerText()).includes('Riverside'), 'featured card follows the switch');
await pg.reload({ waitUntil: 'domcontentloaded' });
await pg.waitForSelector('[data-testid="demo-choice"]', { timeout: 30000 });
ok((await pg.locator('[data-testid="demo-choice"]').inputValue()) === 'riverside', 'the switch survives a reload');
ok((await pg.locator('[data-testid="catalog-card-TUT1"]').count()) === 1, 'Riverside tutorial is back on the Templates shelf');
await pg.screenshot({ path: SHOTS + '/7-riverside-choice.png' });

ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? '\nFAILED ' + fails : '\nOK');
process.exit(fails ? 1 : 0);
