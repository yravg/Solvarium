// AGT-003 browser check: the Apply toggle in the composer and the Models tab (real selects), one auto-applied edit on the demo project, Undo,
// and the switch back to Accept required. Usage: UI_URL=http://localhost:33055 node scripts/test-agent-apply-ui.mjs  (dev server up).
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const page = await ctx.newPage(), errors = [];
page.on('pageerror', e => errors.push(e.message));

await page.goto(BASE + '/#tab=models');
await page.waitForSelector('[data-testid=models-tab-agents]', { timeout: 60000 });
await page.click('[data-testid=models-tab-agents]'); // #tab=models opens Settings on AI Provider Accounts; Agent apply is on Agents
await page.waitForSelector('[data-testid=models-apply-mode]', { timeout: 10000 });
ok((await page.$eval('[data-testid=models-apply-mode]', s => s.tagName + ':' + s.value)) === 'SELECT:accept', 'Models tab: a real <select>, default Accept required');
await page.selectOption('[data-testid=models-apply-mode]', 'auto');
await page.waitForTimeout(300);
ok((await page.evaluate(() => localStorage.getItem('airl.ws.agent.apply'))) === '"auto"', 'the choice is stored per user (airl.ws.agent.apply)');

await page.goto(BASE + '/#tab=agent');
await page.waitForSelector('[data-testid=agent-chat-mode]', { timeout: 60000 });
ok((await page.$eval('[data-testid=agent-apply-mode]', s => s.tagName + ':' + s.value)) === 'SELECT:auto', 'composer: the Apply select next to the mode select shows the same setting');
await page.selectOption('[data-testid=agent-chat-mode]', 'plan');
await page.waitForTimeout(200);
ok(!(await page.$('[data-testid=agent-apply-mode]')), 'the Apply select shows only in Agent mode');
await page.selectOption('[data-testid=agent-chat-mode]', 'agent');

const kpi = () => page.$$eval('[data-testid^=kpi-]', x => x.map(e => e.innerText.replace(/\s+/g, ' ')).join(' | '));
const kpi0 = await kpi();
const input = page.locator('[data-testid="agent-composer"] textarea, [data-testid="agent-composer"] [contenteditable="true"]').first();
const send = async (msg) => { await input.fill(msg); await input.press('Enter'); };
await send('Add 20% to the duration of all #Piling activities');
await page.waitForSelector('[data-testid=agent-auto-tag]', { timeout: 30000 });
ok(true, 'the proposal is applied at once and the card carries the auto tag');
const txt = await page.evaluate(() => document.body.innerText);
ok(/Applied automatically/.test(txt), 'the reply says "Applied automatically (auto-apply is on)"');
ok(!(await page.$('[data-testid=agent-accept]')), 'no Accept button is left on the card');
const kpi1 = await kpi();
ok(kpi1 !== kpi0, 'the KPI strip shows the changed schedule (' + kpi0.slice(0, 40) + ' → ' + kpi1.slice(0, 40) + ')');
const undoChip = await page.$('.ref-chip.undo');
ok(!!undoChip, 'an Undo chip is on the reply');
await undoChip.click();
await page.waitForTimeout(700);
ok((await kpi()) === kpi0, 'Undo restores the schedule before the auto-apply');

const back = await page.$('.ref-chip.apply');
ok(!!back, 'a "Switch back to Accept required" chip is on the reply');
await back.click(); await page.waitForTimeout(300);
ok((await page.$eval('[data-testid=agent-apply-mode]', s => s.value)) === 'accept', 'the chip switches the setting back to Accept required');
await send('Add 10% to the duration of all #Piling activities');
await page.waitForSelector('[data-testid=agent-accept]', { timeout: 30000 });
ok(true, 'the next proposal waits for Accept');

// The page's folds: reply steps stay listed until folded, the composer's secondary actions sit behind its ... menu, a pane tab swaps its list
const stepsBtn = page.getByRole('button', { name: /^\d+ steps · /i }).last();
ok((await stepsBtn.getAttribute('aria-expanded')) === 'true' && await page.locator('text=Processing query').last().isVisible(), 'reply steps are listed by default');
await stepsBtn.click();
ok((await stepsBtn.getAttribute('aria-expanded')) === 'false', 'the steps fold on request');
await stepsBtn.click();
await page.click('[data-testid=agent-more]');
ok((await page.$$eval('[data-testid=agent-more-menu] [role=menuitem]', x => x.map(e => e.textContent))).join() === 'Copy prompt,Save .md,New,Clear', 'the ... menu holds Copy prompt, Save .md, New and Clear');
ok((await page.evaluate(() => document.activeElement.textContent)) === 'Copy prompt', 'the menu takes the focus');
await page.keyboard.press('Escape');
await page.waitForSelector('[data-testid=agent-more-menu]', { state: 'detached' });
ok((await page.evaluate(() => document.activeElement.dataset.testid)) === 'agent-more', 'Escape closes it and returns the focus');
await page.click('[data-testid=agent-left-analysis]');
ok(await page.isVisible('[data-testid=agent-analysis-presets]') && !(await page.$('[data-testid=agent-presets]')), 'the Analysis tab swaps the left list');
await page.click('[data-testid=agent-right-model]');
await page.waitForSelector('[data-testid=agent-open-models]');
ok(true, 'the Model tab holds Set up models');
await page.setViewportSize({ width: 1024, height: 640 });
await page.waitForFunction(() => document.querySelector('[data-testid=rail-agent-left]')?.dataset.collapsed === '1');
ok((await page.evaluate(() => localStorage.getItem('airl.rail.agent-left'))) !== '1', 'a narrow page folds the panes without touching the stored state');
await page.click('[data-testid=rail-agent-left]');
ok(await page.isVisible('[data-testid=agent-analysis-presets]'), 'a folded pane still opens, over the thread');
ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
