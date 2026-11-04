// AUTO-DASH A05 browser check on the Riverside demo: Recreate from… (no vision refused with the fix, wrong type refused, a real screenshot of
// one of our boards recreated through a recorded vision answer, consent line, spec table, match score, Accept = one undo step).
// Usage: UI_URL=http://localhost:33099 node scripts/test-dash-recreate-ui.mjs  (dev server up, SOLV_API_URL pointing nowhere)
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
const pagesOf = () => page.evaluate(() => (((window.__wsApp.project.ext || {}).DASH || {}).boards || { pages: [] }).pages);
const newPage = async () => { await page.click('[data-testid=dash-add-page]'); await page.waitForSelector('[data-testid=dash-rec]', { timeout: 30000 }); };

await page.goto(BASE + '/#tab=projects');
await page.waitForSelector('.gtop', { timeout: 60000 });
await openTab(page, 'Projects');
await page.click('[data-testid="catalog-card-DEMO-RIV"]');
await page.click('button:text-is("Just open")');
await page.waitForSelector('[data-testid="version-picker"]');
await openTab(page, 'Dashboard'); await signIn();
await page.waitForSelector('[data-testid=dash-compose-bar]', { timeout: 60000 });

console.log('reference board');
await newPage();
const card = page.locator('[data-testid=dash-gen] [role=listitem]').filter({ hasText: 'Gate pass' }).first();
await card.locator('button.primary').click(); await page.waitForTimeout(1000);
const ref = (await pagesOf()).pop();
const shot = await page.locator('[data-testid=dash-grid]').first().screenshot();
ok(ref && ref.widgets.length >= 7 && shot.length > 1000, 'one of our gated boards on screen, screenshot taken (' + ref.widgets.length + ' tiles)');
const answer = JSON.stringify({ name: ref.title, tiles: ref.widgets.map(w => ({ ...w.layout, form: w.form, title: w.title, catalogue: w.catalogue, confidence: { form: 0.9, source: w === ref.widgets[1] ? 0.4 : 0.9, period: 0.9 } })), style: { colors: [], mode: 'light' } });

console.log('no vision, wrong input');
await newPage();
ok(await page.locator('[data-testid=dash-rec-novision]').isVisible(), 'no vision model: "Model has no vision" with the fix');
await page.setInputFiles('[data-testid=dash-rec-file]', { name: 'x.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg onload="alert(1)"/>') });
ok(/PNG, JPG or WebP/.test(await page.locator('[data-testid=dash-rec-err]').innerText()), 'an SVG is refused at the boundary');
await page.setInputFiles('[data-testid=dash-rec-file]', { name: 'fake.png', mimeType: 'image/png', buffer: Buffer.from('<html><script>x</script></html>') });
ok(/not a readable image/.test(await page.locator('[data-testid=dash-rec-err]').innerText()), 'a renamed HTML file is refused by its bytes');

console.log('recreate with a recorded vision answer');
await page.evaluate((a) => { const app = window.__wsApp; app.modelChatOf = () => ({ name: 'Recorded vision', vision: true, chat: async (sys, msgs) => { window.__sent = msgs; return { text: a }; } }); app.forceUpdate(); }, answer);
await page.waitForTimeout(300);
ok(!(await page.locator('[data-testid=dash-rec-novision]').count()), 'a vision model clears the warning');
await page.setInputFiles('[data-testid=dash-rec-file]', { name: 'board.png', mimeType: 'image/png', buffer: shot });
await page.waitForSelector('[data-testid=dash-rec-consent]');
ok(/Recorded vision/.test(await page.locator('[data-testid=dash-rec-consent]').innerText()), 'consent line names the provider before sending');
const before = (await pagesOf()).length;
await page.click('[data-testid=dash-rec-send]');
await page.waitForSelector('[data-testid=dash-rec-score]', { timeout: 30000 });
ok(await page.evaluate(() => window.__sent[0].images[0].type === 'image/jpeg' && window.__sent[0].images[0].data.length > 100), 'the picture went to the model as re-encoded input');
ok(await page.locator('[data-testid=dash-rec-spec] tbody tr').count() === ref.widgets.length, 'spec table lists every tile');
ok(await page.locator('[data-testid=dash-rec-accept]').isDisabled(), 'a binding at 0.4 asks first: Accept waits');
const opt = await page.locator('[data-testid=dash-rec-ask-1] option:not([disabled])').first().getAttribute('value');
await page.selectOption('[data-testid=dash-rec-ask-1]', opt);
await page.waitForSelector('[data-testid=dash-rec-score][data-look=board]', { timeout: 15000 }).catch(() => {});
ok(await page.getAttribute('[data-testid=dash-rec-score]', 'data-look') === 'board', 'look is scored against our real board rendered to an image, not the schematic');
const score = parseFloat(await page.locator('[data-testid=dash-rec-score] b').innerText());
ok(score >= 0.6, 'match score on a real screenshot: ' + score + ' (structure × 0.7 + look × 0.3)');
console.log('  ' + (await page.locator('[data-testid=dash-rec-score]').innerText()).replace(/\s+/g, ' '));
ok((await pagesOf()).length === before, 'nothing changes before Accept');
await page.click('[data-testid=dash-rec-accept]'); await page.waitForTimeout(800);
const after = await pagesOf();
ok(after.length === before && after[after.length - 1].gen && after[after.length - 1].gen.source === 'Recreated by Skedy', 'Accept fills the new page with the recreated board');
await page.keyboard.press('Control+z'); await page.waitForTimeout(800);
ok(!(await pagesOf()).pop().widgets.length, 'one Undo empties it again');

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ').slice(0, 300) : ''));
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nAll recreate UI checks passed');
process.exit(fails ? 1 : 0);
