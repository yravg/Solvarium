// The Skedy composer contract in a real browser: the quick prompts seat a ready-made question, the model control is a
// searchable list whose filter says "No matches" and hands the caret back on Escape, '#' seats an activity reference,
// Shift+Enter keeps a multiline draft, Enter submits one local run and empties the box, and every project owns its own
// chat log and draft (blocks live under per-project solvarium.smw.chatBlocks keys). First-run chrome is suppressed at
// the storage level before the first paint, so no onboarding button is assumed to exist.
//   BASE_URL=http://127.0.0.1:<port> node scripts/test-simple-composer.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base = new URL('/demo?mode=simple', process.env.BASE_URL);
assert.equal(base.hostname, '127.0.0.1');
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1520, height: 939 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ role: 'p6', welcomeDismissed: true, checklistOpen: false, checklistMinimized: true, pillHidden: true, done: {}, toursDone: {}, updatedAt: new Date().toISOString() })); } catch { /* private mode */ } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(6000);
  const goto = async (hash) => { await page.goto(new URL(hash, base).href); await page.locator('.mention-editor').waitFor(); };
  const edValue = () => page.evaluate(() => document.querySelector('.mention-editor')?.innerText ?? '');
  const heads = () => page.evaluate(() => [...document.querySelectorAll('.smw-msg')].map((m) => m.innerText.replace(/\s+/g, ' ')));
  const send = () => page.getByTestId('smw-chat-send');
  await goto('#tab=home&mode=simple');
  // The composer starts empty, its log says so, and the send button refuses an empty prompt.
  assert.match((await heads()).join(' '), /daily planning playbook/);
  assert(await send().isDisabled());
  // A quick prompt seats its question, then sends as one local run and clears the box.
  await page.locator('.smw-compare').click();
  assert.equal((await edValue()).trim(), 'Compare schedules');
  await send().click();
  await page.getByText(/Best checked:/).waitFor();
  assert.equal((await edValue()).trim(), '');
  assert.equal(await page.getByTestId('smw-prop-apply').count(), 0);
  // The model control is a searchable list: an unknown term says so, Escape closes it and the caret returns to the box.
  await page.locator('.smw-engine').click();
  const query = page.getByPlaceholder('Search models');
  await query.fill('xyz-no-match');
  await page.getByText('No matches', { exact: true }).waitFor();
  await query.press('Escape');
  assert(await page.evaluate(() => document.activeElement?.classList.contains('mention-editor')));
  for (const [width, height] of [[1440, 900], [1280, 800], [1920, 1080], [1520, 939]]) {
    await page.setViewportSize({ width, height });
    await page.locator('.smw-engine').click();
    await page.getByPlaceholder('Search models').waitFor();
    await page.getByPlaceholder('Search models').press('Escape');
    assert(await page.evaluate(() => document.activeElement?.classList.contains('mention-editor')));
    assert(await page.locator('.smw-tools').evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth + 2));
    assert.match(await page.getByTestId('smw-health-finish').innerText(), /\d{4}-\d\d-\d\d/);
    console.log('PASS', width, height);
  }
  // '#' seats an activity reference; Shift+Enter keeps the draft multiline; Enter submits and clears.
  await page.locator('.mention-editor').click();
  await page.keyboard.type('#A', { delay: 20 });
  await page.locator('.mention-popup [role="option"]').filter({ hasText: 'A2' }).first().click();
  assert.match(await edValue(), /#A2\s*$/);
  await page.locator('.mention-editor').click();
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('baseline', { delay: 15 });
  assert.match(await edValue(), /#A2[\s\S]*baseline/);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => [...document.querySelectorAll('.smw-msg')].some((m) => m.innerText.includes('#A2 baseline')), null, { timeout: 6000 });
  const runs = (await heads()).join(' | ');
  assert.match(runs, /A2 First activity/);
  assert.match(runs, /Steps \(2\)/);
  assert.equal((await edValue()).trim(), '');
  // The tools trigger lists the playbooks, and the specialist mention resolves through '@' too.
  await page.locator('[title="Add a prompt"]').click();
  await page.locator('.smw-choices').getByText('Baseline Variance').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.mention-editor').click();
  await page.keyboard.type('@sch', { delay: 20 });
  await page.locator('.at-popup [role="option"]').filter({ hasText: '@schedule-analyst' }).first().click();
  assert.match(await edValue(), /@schedule-analyst/);
  await send().click();
  await page.waitForFunction(() => [...document.querySelectorAll('.smw-msg')].some((m) => m.innerText.includes('@schedule-analyst')), null, { timeout: 6000 });
  // Drafts and logs belong to the project: another blueprint starts from its own clean log.
  await goto('#p=DEMO-RIV&v=Update+1&tab=home&mode=simple');
  await page.getByRole('button', { name: /Riverside Depot/ }).first().waitFor();
  assert.match((await heads()).join(' '), /daily planning playbook/);
  assert.equal((await edValue()).trim(), '');
  await page.locator('.smw-compare').click();
  await send().click();
  await page.getByText(/Best checked:/).waitFor();
  await goto('#p=SP-ROAD-1&v=SP-ROAD-1_opt&tab=gantt&mode=simple');
  await page.getByRole('button', { name: /Bridge Demo/ }).first().waitFor();
  assert.match((await heads()).join(' '), /daily planning playbook/);
  assert.equal((await edValue()).trim(), '');
  await page.locator('.smw-compare').click();
  await send().click();
  await page.getByText(/Best checked:/).waitFor();
  // Each project keeps its own block log under its own storage key; nothing leaks across.
  const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('solvarium.smw.chatBlocks.v1')));
  assert(new Set(keys).size >= 2, 'separate per-project chat logs, got: ' + JSON.stringify(keys));
  console.log('PASS Riverside to Bridge: isolated draft, sources and comparison');
  assert.deepEqual(errors, []);
  console.log('PASS context, multiline, local reply, quick prompt, send');
} finally { await browser.close(); }
