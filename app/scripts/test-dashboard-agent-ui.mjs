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

// a proposal that makes a new page: the "Proposed page · not applied" preview tab with the proposed widgets as ghosts; the board is unchanged
const sharedPages = () => page.evaluate(() => (((window.__wsApp.project.ext || {}).DASH || {}).boards || { pages: [] }).pages.map(p => p.title));
const preview = page.locator('[data-testid=dash-compose-bar] [role=tab]', { hasText: 'Proposed page · not applied' });
await toDash();
ok(!(await sharedPages()).includes('Executive project summary'), 'nothing changes before Accept');
ok(await preview.count() === 1 && /Executive project summary/.test(await preview.innerText()), 'the board shows a "Proposed page · not applied" tab');
await preview.click(); await page.waitForSelector('[data-testid=dash-grid] [data-ghost=add]');
const nGhost = await page.locator('[data-testid=dash-grid] [data-ghost=add]').count();
ok(nGhost >= 3 && await page.locator('[data-testid=dash-grid] [data-ghost]:not([data-ghost=add])').count() === 0, 'the preview page draws every proposed widget as a ghost (' + nGhost + ')');
ok(await page.locator('[data-testid=dash-edit]').count() === 0 && await page.locator('[data-testid=dash-grid] [data-ghost=add] svg.dshb-ch').count() > 0, 'the preview is read only and draws the charts on this project');
await page.waitForTimeout(600); await shot(page, 'proposed-page');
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

ok(await preview.count() === 0, 'Accept and Undo leave no preview tab');

await toAgent();
await send('make me an executive dashboard');
await page.waitForFunction(() => document.querySelectorAll('[data-testid=agent-proposal][data-dash]').length >= 2, null, { timeout: 30000 });
await page.locator('[data-testid=agent-proposal][data-dash] [data-testid=agent-reject]').last().click();
await toDash();
ok(await preview.count() === 0 && !(await sharedPages()).includes('Executive project summary'), 'Discard clears the preview tab, the board unchanged');
await toAgent();
await send('make me an executive dashboard');
await page.waitForFunction(() => document.querySelectorAll('[data-testid=agent-proposal][data-dash]').length >= 3, null, { timeout: 30000 });
await page.locator('[data-testid=agent-proposal][data-dash] [data-testid=agent-accept]').last().click();
await page.waitForTimeout(500);

// canvas D11: the ghost tile on the board, the "From your words" line, Change… opens the widget editor (D04), Accept places the edited widget
const nCards = await page.locator('[data-testid=agent-proposal][data-dash]').count();
await send('add a banana curve for groundworks to the executive page');
await page.waitForFunction((n) => document.querySelectorAll('[data-testid=agent-proposal][data-dash]').length > n, nCards, { timeout: 30000 });
const add = page.locator('[data-testid=agent-proposal][data-dash]').last();
const words = await add.locator('[data-testid=agent-dash-words]').innerText().catch(() => '');
ok(/From your words: "banana curve", "groundworks", "executive page"\. Values recompute from the cost data\./.test(words), 'the card names the words behind each argument', words);
ok(await add.locator('[data-testid=agent-dash-change]').count() === 1, 'the card has Accept, Change… and Discard');
await shot(page, 'words');
const toExec = async () => { await toDash(); await page.locator('[data-testid=dash-compose-bar] [role=tab]', { hasText: 'Executive project summary' }).first().click(); await page.waitForSelector('[data-testid=dash-grid]'); await page.waitForTimeout(500); };
await toExec();
const ghost = page.locator('[data-testid=dash-grid] [data-ghost=add]');
const gl = await ghost.evaluate(el => ['--x', '--y', '--w'].map(k => +el.style.getPropertyValue(k))).catch(() => null);
ok(await ghost.count() === 1 && /Proposed · not applied/.test(await ghost.innerText()) && gl && gl.join() === '1,3,12', 'the board shows the proposed widget as a dashed ghost under the KPI strip, full width', JSON.stringify(gl));
ok(await ghost.locator('svg.dshb-ch').count() === 1, 'the ghost draws the proposed chart on this project');
await shot(page, 'ghost');
await toAgent();
await add.locator('[data-testid=agent-dash-change]').click();
await page.waitForSelector('[data-testid=dash-editor]', { timeout: 15000 });
ok(/"form": "banana"/.test(await page.textContent('[data-testid=dash-ed-json]')), 'Change… opens the widget editor on the proposed widget');
await page.click('[data-testid=dash-ed-tab-form]'); // DFS-001: Data, Form, Options and Format are tabs
for (const f of ['scatter', 'timeloc', 'network', 'ganttstrip', 'distribution', 'ranked']) ok(await page.locator('[data-testid=dash-ed-form-' + f + ']').count() === 1, 'AD-70: the Form tab offers ' + f);
await page.click('[data-testid=dash-ed-form-line]');
await page.click('[data-testid=dash-ed-tab-options]');
await page.fill('[data-testid=dash-ed-title]', 'Groundworks spend');
await page.waitForTimeout(300);
ok(/"form": "line"/.test(await page.textContent('[data-testid=dash-ed-json]')) && await page.locator('[data-testid=dash-editor] svg.dshb-ch').count() === 1, 'the editor: the description and the live preview follow every field');
await shot(page, 'editor');
await page.click('[data-testid=dash-ed-done]');
await page.waitForSelector('[data-testid=dash-editor]', { state: 'detached', timeout: 10000 });
await page.locator('[data-testid=dash-compose-bar] [role=tab]', { hasText: 'Executive project summary' }).first().click(); await page.waitForTimeout(500);
ok(/Groundworks spend/.test(await ghost.innerText().catch(() => '')), 'Done: the ghost shows the edited widget, still not applied');
await toAgent();
ok(/\+ widget "Groundworks spend"/.test(await add.innerText()) && /Pending review|pending/i.test(await add.locator('[data-testid=agent-dash-state]').innerText()), 'the card shows the edited proposal, still pending');
await add.locator('[data-testid=agent-accept]').click();
await page.waitForSelector('text=One undo step: Dashboard: add Groundworks spend', { timeout: 15000 });
await toExec();
ok(await page.locator('[data-testid=dash-grid] [data-ghost]').count() === 0 && /Groundworks spend/.test(await page.textContent('[data-testid=dash-grid]')), 'Accept: the ghost becomes the tile');
await shot(page, 'accepted');
await toAgent();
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
