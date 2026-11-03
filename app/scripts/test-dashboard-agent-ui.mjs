// DSH step 6 browser check (canvas D11) through the real chat on the Riverside demo: "make me an executive dashboard" -> the proposal card,
// nothing on the board before Accept; Accept -> the page is on the Dashboard; Undo -> gone; explain a tile; the code-tile refusal.
// Usage: UI_URL=http://localhost:33093 SHOT_DIR=<dir> node scripts/test-dashboard-agent-ui.mjs  (dev server up)
import { chromium } from 'playwright';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033', SHOTS = process.env.SHOT_DIR || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const shot = (page, n) => (SHOTS ? page.screenshot({ path: SHOTS + '/dsh-agent-' + n + '.png' }) : null);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const page = await ctx.newPage(), errors = [];
page.on('pageerror', e => errors.push(e.message));
const pageNames = () => page.$eval('[data-testid=dash-compose-bar]', el => el.innerText).catch(() => '');
const GATE = '[data-testid="login-scrim"] button:has-text("Sign in")';
const signIn = async () => { await page.waitForSelector(GATE, { timeout: 2000 }).catch(() => {}); if (await page.locator(GATE).count()) { await page.locator(GATE).last().click(); await page.waitForTimeout(400); } };
const toDash = async () => { await openTab(page, 'Dashboard'); await signIn(); await page.waitForSelector('[data-testid=dash-compose-bar]', { timeout: 60000 }); await page.waitForTimeout(400); };
const toAgent = async () => { await openTab(page, 'Agent'); await page.waitForSelector('[data-testid=agent-chat-mode]', { timeout: 60000 }); };

await page.goto(BASE + '/#tab=projects');
await page.waitForSelector('.gtop', { timeout: 60000 });
await openTab(page, 'Projects');
await page.click('[data-testid="catalog-card-DEMO-RIV"]');
await page.click('button:text-is("Just open")');
await page.waitForSelector('[data-testid="version-picker"]');
await toDash();
ok(!/Executive project summary/.test(await pageNames()), 'the Riverside board has no Executive page yet');
await toAgent();
const input = page.locator('[data-testid="agent-composer"] textarea, [data-testid="agent-composer"] [contenteditable="true"]').first();
const send = async (msg) => { await input.fill(msg); await input.press('Enter'); };
await send('make me an executive dashboard');
const card = page.locator('[data-testid=agent-proposal][data-dash]').last();
await card.waitFor({ timeout: 30000 });
const cardText = await card.innerText();
ok(/Create page "Executive project summary" from a template/.test(cardText) && /\+ page "Executive project summary"/.test(cardText), 'the proposal card: title and diff lines', cardText.slice(0, 120));
await shot(page, 'proposal');

await toDash();
ok(!/Executive project summary/.test(await pageNames()), 'nothing changes before Accept');
await toAgent();
await page.locator('[data-testid=agent-proposal][data-dash] [data-testid=agent-accept]').last().click();
await page.waitForSelector('text=One undo step: Dashboard: create page Executive project summary', { timeout: 15000 });
ok(/Applied/.test(await page.locator('[data-testid=agent-proposal][data-dash]').last().innerText()), 'Accept: the card says Applied and the reply names the undo step');
await shot(page, 'applied');

await page.locator('.ref-chip.screen', { hasText: 'Open Dashboard' }).last().click();
await signIn(); await page.waitForSelector('[data-testid=dash-compose-bar]'); await page.waitForTimeout(800);
ok(/Executive project summary/.test(await pageNames()), 'the page is on the Dashboard');
await page.locator('[data-testid=dash-compose-bar] button', { hasText: 'Executive project summary' }).first().click().catch(() => {});
await page.waitForTimeout(800);
await shot(page, 'page');

await toAgent();
await page.locator('.ref-chip.undo').last().click();
await page.waitForTimeout(600);
await toDash();
ok(!/Executive project summary/.test(await pageNames()), 'Undo removes the page again');

await toAgent();
await send('make me an executive dashboard');
await page.waitForFunction(() => document.querySelectorAll('[data-testid=agent-proposal][data-dash]').length >= 2, null, { timeout: 30000 });
await page.locator('[data-testid=agent-proposal][data-dash] [data-testid=agent-accept]').last().click();
await page.waitForTimeout(500);
await send('why is SPI red');
await page.waitForSelector('text=SPI needs earned value', { timeout: 30000 });
ok(true, 'explain: the SPI tile is explained from its values and thresholds');
await shot(page, 'explain');
await send('write me a custom javascript chart for crane lifts');
await page.waitForSelector('text=I write dashboard descriptions only, never code.', { timeout: 30000 });
ok(true, 'a code tile is refused with the add-in path');
await shot(page, 'refused');

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nAll dashboard agent UI checks passed');
process.exit(fails ? 1 : 0);
