// The Skedy composer contract in a real browser: the quick prompts seat a ready-made question, the model control is a
// searchable list whose filter says "No matches" and hands the caret back on Escape, '#' seats an activity reference,
// Shift+Enter keeps a multiline draft, Enter submits one local run and empties the box, and every project owns its own
// chat log and draft (blocks live under per-project solvarium.smw.chatBlocks keys). First-run chrome is suppressed at
// the storage level before the first paint, so no onboarding button is assumed to exist.
//   BASE_URL=http://127.0.0.1:<port> node scripts/test-simple-composer.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const url = new URL('/demo?mode=simple#p=DEMO-RIV&v=Update+1&tab=home', process.env.BASE_URL || process.env.UI_URL);
assert.equal(url.hostname, '127.0.0.1');
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1520, height: 939 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ role: 'p6', welcomeDismissed: true, checklistOpen: false, checklistMinimized: true, pillHidden: true, done: {}, toursDone: {}, updatedAt: new Date().toISOString() })); } catch { /* private mode */ } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(6000);
  const button = name => page.getByRole('button', { name, exact: true });
  await page.goto(url.href);
  await page.getByTestId('smw-chat-input').waitFor();
  assert.equal(await page.getByTestId('smw-chat-input').innerText(), '');
  assert(await page.getByTestId('smw-chat-send').isDisabled());
  await button('Compare schedules').click();
  assert.equal((await page.getByTestId('smw-chat-input').innerText()).trim(), 'Compare schedules');
  await page.getByTestId('smw-chat-send').click();
  await page.getByText(/Best checked:/).waitFor();
  assert.equal(await page.getByTestId('smw-prop-apply').count(),0);
  assert.equal(await page.getByTestId('planner-checklist').count(), 0, 'returning planners can use the demo without its checklist');
  const input = page.getByTestId('smw-chat-input');
  const send = page.getByTestId('smw-chat-send');
  assert(await send.isDisabled());
  for (const [width, height] of [[1440,900],[1280,800],[1920,1080],[1520,939]]) {
    await page.setViewportSize({width,height});
    await button('Local Engine').click();
    const query = page.getByPlaceholder('Search models');
    await query.fill('xyz-no-match');
    await page.getByText('No matches', {exact:true}).waitFor();
    await query.press('Escape');
    assert(await input.evaluate(el => el === document.activeElement));
    assert(await page.locator('.smw-tools').evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth + 2));
    assert.match(await page.getByTestId('smw-health-finish').innerText(), /\d{4}-\d\d-\d\d/);
    console.log('PASS', width, height);
  }
  const turns = page.getByTestId('smw-chat-log').locator('[data-testid^="smw-msg-"]');
  await input.pressSequentially('#A2');
  await page.getByRole('option', { name: /^A2 Mobilise & site setup/ }).click();
  await input.locator('[data-mention="A2"][data-pill-kind="activity"]').waitFor();
  await input.press('Shift+Enter');
  await input.pressSequentially('baseline');
  assert.match(await input.innerText(), /^#A2\s*\nbaseline$/);
  await input.press('Enter');
  const reply = turns.nth(1).getByTestId('warp-block-summary');
  await reply.waitFor();
  assert.match(await reply.innerText(), /A2 Mobilise & site setup.*Full schedule:/);
  assert.equal(await input.innerText(), '');
  assert.equal(await turns.count(), 2);
  await button('Add a prompt').click();
  await page.locator('.smw-choices').getByText('Baseline Variance').click();
  await turns.nth(2).getByTestId('warp-block-summary').waitFor();
  assert.match(await turns.nth(2).getByTestId('warp-block-input').innerText(), /Baseline Variance/);
  await turns.nth(2).getByTestId('warp-block-status').getByText('Done', { exact: true }).waitFor();
  await input.pressSequentially('@sch');
  await page.locator('.at-popup [role="option"]').filter({ hasText: '@schedule-analyst' }).first().click();
  assert.match(await input.innerText(), /@schedule-analyst/);
  await send.click();
  await turns.nth(3).getByTestId('warp-block-input').getByText(/@schedule-analyst/).waitFor();
  await input.fill('Riverside draft');
  await page.getByTestId('smw-project-btn').click();
  await page.getByTestId('smw-demo-mfg').click();
  await page.getByRole('button', { name: /Cell 3 job-shop/ }).first().waitFor();
  assert.equal(await turns.count(), 0);
  assert.equal(await input.innerText(), '');
  await button('Compare schedules').click();
  await send.click();
  await page.getByText(/Best checked:/).waitFor();
  assert.equal(await turns.count(), 1);
  const keys = await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('solvarium.smw.chatBlocks.v1:')));
  assert(new Set(keys).size >= 2, 'each project persists a separate chat log');
  console.log('PASS Riverside to Cell 3 job-shop: isolated draft, sources and comparison');
  assert.deepEqual(errors, []);
  console.log('PASS context, multiline, local reply, quick prompt, send');
} finally { await browser.close(); }
