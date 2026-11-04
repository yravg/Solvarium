// AUTO-DASH A01 / A04 browser check on the Riverside demo: the generator gallery (filters, gate badge, preview, Apply = one undo step,
// keyboard), and the auto dashboard from chat ("make me a dashboard for the client": a reason per tile, nothing before Accept, Undo).
// Usage: UI_URL=http://localhost:33098 node scripts/test-dash-gallery-ui.mjs  (dev server up, SOLV_API_URL pointing nowhere)
import { chromium } from 'playwright';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const page = await ctx.newPage(), errors = [];
page.on('pageerror', e => errors.push(e.message));
const GATE = '[data-testid="login-scrim"] button:has-text("Sign in")';
const signIn = async () => { await page.waitForSelector(GATE, { timeout: 2000 }).catch(() => {}); if (await page.locator(GATE).count()) { await page.locator(GATE).last().click(); await page.waitForTimeout(400); } };
const toDash = async () => { await openTab(page, 'Dashboard'); await signIn(); await page.waitForSelector('[data-testid=dash-compose-bar]', { timeout: 60000 }); await page.waitForTimeout(400); };
const toAgent = async () => { await openTab(page, 'Agent'); await page.waitForSelector('[data-testid=agent-chat-mode]', { timeout: 60000 }); };
const titles = () => page.evaluate(() => (((window.__wsApp.project.ext || {}).DASH || {}).boards || { pages: [] }).pages.map(p => p.title));

await page.goto(BASE + '/#tab=projects');
await page.waitForSelector('.gtop', { timeout: 60000 });
await openTab(page, 'Projects');
await page.click('[data-testid="catalog-card-DEMO-RIV"]');
await page.click('button:text-is("Just open")');
await page.waitForSelector('[data-testid="version-picker"]');
await toDash();

console.log('gallery');
await page.click('[data-testid=dash-add-page]');
await page.waitForSelector('[data-testid=dash-page-empty]'); await page.waitForTimeout(600);
await page.waitForSelector('[data-testid=dash-gen]', { timeout: 30000 });
await page.selectOption('[data-testid=dash-gen-question]', 'Q07');
await page.selectOption('[data-testid=dash-gen-audience]', 'planner');
await page.selectOption('[data-testid=dash-gen-kind]', 'building');
const card = page.locator('[data-testid="dash-gen-Q07-planner-building"]');
await card.waitFor({ timeout: 30000 });
ok(await page.locator('[data-testid=dash-gen] [role=listitem]').count() === 1, 'three filters leave one card');
const badge = await page.locator('[data-testid="dash-gen-gate-Q07-planner-building"]').innerText();
ok(/Gate pass|R\d+|fit|contrast|baseline|duplicate/.test(badge), 'the card shows its gate result: ' + badge);
const prevBtn = card.locator('button[aria-expanded]');
await prevBtn.focus(); await page.keyboard.press('Enter');
ok(await prevBtn.getAttribute('aria-expanded') === 'true' && await page.locator('[data-testid="dash-gen-prev-Q07-planner-building"] li').count() >= 4, 'Preview by keyboard lists the tiles with live titles');
const before = await titles();
const pass = /Gate pass/.test(badge), go = pass ? '[data-testid="dash-gen-apply-Q07-planner-building"]' : '[data-testid="dash-gen-fix-Q07-planner-building"]';
await page.click(go); await page.waitForTimeout(800);
const after = await titles();
ok(JSON.stringify(after) !== JSON.stringify(before), (pass ? 'Apply' : 'Fix all') + ' adds the page');
await page.keyboard.press('Control+z'); await page.waitForTimeout(800);
ok(JSON.stringify(await titles()) === JSON.stringify(before), 'one Undo restores the page set');

console.log('auto dashboard from chat');
await toAgent();
const input = page.locator('[data-testid="agent-composer"] textarea, [data-testid="agent-composer"] [contenteditable="true"]').first();
await input.fill('make me a dashboard'); await input.press('Enter');
const say = page.locator('.ref-chip.say');
await say.first().waitFor({ timeout: 30000 });
ok(await say.count() === 4 && /Planner \(default\)/.test(await say.first().innerText()), 'A04: no audience known = "Who reads it?" with four choices, planner first');
await say.filter({ hasText: 'Client' }).last().click();
const pc = page.locator('[data-testid=agent-proposal][data-dash]').last();
await pc.waitFor({ timeout: 30000 });
const msgs = await page.evaluate(() => window.__wsApp.state.agent.msgs.filter(m => m.proposal && m.proposal.dash).map(m => m.text).pop() || '');
ok(/For the client/.test(msgs) && (msgs.match(/^- .+ - .+$/gm) || []).length >= 5, 'the reply gives a reason per tile');
ok(JSON.stringify(await titles()) === JSON.stringify(before), 'nothing changes before Accept');
ok(await page.evaluate(() => window.__wsApp.lessons.list().some(l => l.kind === 'dash' && l.record && l.record.audience === 'client')), 'the answer is remembered');
await pc.locator('[data-testid=agent-accept]').click();
await page.waitForSelector('text=One undo step', { timeout: 15000 });
ok((await titles()).length === before.length + 1, 'Accept adds the page');
await page.locator('.ref-chip.undo').last().click(); await page.waitForTimeout(800);
ok(JSON.stringify(await titles()) === JSON.stringify(before), 'Undo removes it');

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ').slice(0, 300) : ''));
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nAll dashboard gallery UI checks passed');
process.exit(fails ? 1 : 0);
