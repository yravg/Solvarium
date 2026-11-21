// UI smoke for the chat model controls: header readout (one green dot per connected provider, model name),
// Models tab (health strip, model names, Test chat) and the chat composer. Works on whatever is connected;
// the Test chat step needs a connected provider and SKIPS without one.
// Usage: node scripts/test-models-ui.mjs   (dev server on :33033, or UI_URL=...)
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
await page.waitForSelector('[data-testid=models-tab]', { timeout: 60000 });
await page.waitForTimeout(1500); // the saved setup arrives from the server

const pills = await page.$$eval('[data-testid=models-health] [role=img]', x => x.map(e => ({ label: e.getAttribute('aria-label'), on: e.dataset.on === '1' })));
const nOn = pills.filter(p => p.on).length;
ok(pills.length >= 8, 'Models tab: the health strip names every provider (' + pills.length + ', ' + nOn + ' connected)');
const dots = await page.$$eval('[data-testid=model-readout] [data-on]', x => x.map(e => e.dataset.on));
ok(dots.length === Math.max(1, nOn) && dots.filter(d => d === '1').length === nOn, 'header: one green dot per connected provider, one grey dot when none (' + dots.join(',') + ')');
const box = await (await page.$('[data-testid=model-readout]')).boundingBox();
ok(box.width <= 120, 'header readout is compact (' + Math.round(box.width) + ' px)');

const on = await page.$('[data-testid^=model-ping-]');
if (!on) console.log('  SKIP Test chat and model names: no provider is connected');
else {
  const id = (await on.getAttribute('data-testid')).replace('model-ping-', '');
  await page.click('[data-testid=model-row-' + id + ']'); // one provider form shows at a time
  // Card model picker: a real <select> listing the provider's models; choosing one saves it and the chat default follows
  const pick = '[data-testid=model-pick-' + id + ']';
  const opts = await page.$$eval(pick + ' option', o => o.map(x => x.value).filter(v => v && v !== '__custom__'));
  ok(opts.length > 1, 'card ' + id + ': the Model field is a dropdown with the listed models (' + opts.length + ')');
  const before = await page.$eval(pick, s => s.value);
  const other = opts.find(v => v !== before);
  await page.selectOption(pick, other);
  await page.waitForTimeout(800);
  const after = await page.$eval(pick, s => s.value);
  ok(after === other, 'card ' + id + ': picking a model saves it at once (' + before + ' → ' + after + ')');
  ok(!!(await page.$('[data-testid=model-saved-' + id + ']')), 'card ' + id + ': shows a "Model saved · time" confirmation');
  if (await page.$eval('[data-testid=models-default]', s => s.value) === id) ok(await page.$eval('[data-testid=models-default-model]', s => s.value) === other, 'chat default follows the card model (' + other + ')');
  await page.selectOption(pick, before); await page.waitForTimeout(800);
  ok(await page.$eval(pick, s => s.value) === before, 'card ' + id + ': restored to ' + before);
  await page.click('[data-testid=model-ping-' + id + ']'); // the card re-mounts on a model change, so re-query
  await page.waitForSelector('[data-testid=model-ping-msg-' + id + '][data-ok]', { timeout: 90000 });
  const msg = await page.$eval('[data-testid=model-ping-msg-' + id + ']', e => e.dataset.ok + ' ' + e.textContent);
  ok(/^1 /.test(msg), 'Test chat on ' + id + ': a real answer comes back (' + msg.slice(2, 90) + ')');
  if (await page.$eval('[data-testid=models-default]', s => s.value) === 'claude-login') {
    const names = await page.$$eval('[data-testid=models-default-model] option', o => o.map(x => x.textContent));
    ok(names.some(n => /^Claude (Opus|Sonnet)/.test(n)) && !names.some(n => /^claude-/.test(n)), 'Models tab: the model list shows names, not ids (' + names.slice(0, 4).join(', ') + ')');
  }
}
// Master and detail: every provider has a row, a pick shows its form, text typed in one form survives a pick and a tab change
{
  const rows = await page.$$('[data-testid^=model-row-]');
  ok(rows.length === pills.length, 'Connections lists every provider as a row (' + rows.length + ')');
  ok((await page.$$eval('form[data-testid^=model-card-]:not([hidden])', f => f.length)) === 1, 'one provider form shows');
  // Popular Claude (Anthropic API) and CLI login cards expose Connect / Disconnect for host CLI sign-in
  await page.click('[data-testid=model-row-claude]');
  await page.waitForSelector('[data-testid=model-card-claude]');
  ok(!!(await page.$('[data-testid=model-login-claude]')), 'Popular Claude card: CLI sign-in Connect (model-login-claude)');
  const loginRow = await page.$('[data-testid=model-row-claude-login]');
  if (loginRow) {
    await page.click('[data-testid=model-row-claude-login]');
    ok(!!(await page.$('[data-testid=model-login-claude-login]')) || !!(await page.$('[data-testid=model-logout-claude-login]')),
      'Claude login row: Connect or Disconnect for CLI sign-in');
  }
  await page.click('[data-testid=model-row-custom]');
  await page.waitForSelector('[data-testid=model-card-custom]');
  const url = page.locator('[data-testid=model-card-custom] input[name=baseUrl]'), was = await url.inputValue();
  await url.fill('https://unsaved.example/v1');
  await page.click('[data-testid=model-row-ollama]');
  ok(!(await page.isVisible('[data-testid=model-card-custom]')), 'picking a row swaps the form');
  await page.click('[data-testid=models-tab-solvers]');
  ok(await page.isVisible('[data-testid=models-solver-cpm]'), 'the Solvers tab lists the solvers');
  await page.click('[data-testid=models-tab-conn]');
  await page.click('[data-testid=model-row-custom]');
  ok((await url.inputValue()) === 'https://unsaved.example/v1', 'unsaved text survives a row pick and a tab change');
  await url.fill(was);
  await page.click('[data-testid=models-tab-agents]');
  await page.waitForSelector('[data-testid=agent-memory-plan-schedule-bot]');
  await page.click('[data-testid=agent-memory-plan-schedule-bot]');
  ok(await page.isVisible('[data-testid=agent-memory-body-plan-schedule-bot]'), 'an agent row opens its memory inline');
  await page.click('[data-testid=models-tab-bench]');
  ok(/Not run yet/.test(await page.innerText('[data-testid=models-bench]')), 'the benchmark says it has not run');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page.waitForFunction(() => /37\/37/.test(document.querySelector('[data-testid=models-bench]').innerText), null, { timeout: 30000 });
  ok(true, 'Run fills the results table');
}
// Sign-in accounts (Orca Phase A): all 11 headings, copy buttons, credential forms
{
  await page.click('[data-testid=models-tab-conn]').catch(() => {});
  await page.waitForSelector('[data-testid=acct-signin]', { timeout: 15000 });
  const headings = [
    ['acct-opencode', 'OpenCode'],
    ['acct-devin', 'Devin'],
    ['acct-claude', 'Claude'],
    ['acct-codex', 'Codex'],
    ['acct-gemini-cli', 'Gemini CLI'],
    ['acct-antigravity', 'Antigravity'],
    ['acct-opencode-go', 'OpenCode Go'],
    ['acct-minimax', 'MiniMax'],
    ['acct-grok', 'Grok'],
    ['acct-cursor', 'Cursor'],
    ['acct-glm', 'GLM'],
  ];
  for (const [tid, label] of headings) {
    const el = await page.$('[data-testid=' + tid + ']');
    ok(!!el, 'sign-in section present: ' + label);
    if (el) ok(new RegExp(label, 'i').test(await el.innerText()), 'sign-in heading: ' + label);
  }
  ok(!!(await page.$('[data-testid=acct-opencode-copy]')), 'OpenCode: Copy button');
  ok(!!(await page.$('[data-testid=acct-devin-copy]')), 'Devin: Copy button');
  ok(!!(await page.$('[data-testid=acct-opencode-go-key]')), 'OpenCode Go: API key field');
  ok(!!(await page.$('[data-testid=acct-minimax-key]')), 'MiniMax: API key field');
  ok(!!(await page.$('[data-testid=acct-glm-key]')), 'GLM: API key field');
  ok(!!(await page.$('[data-testid=acct-gemini-cli-key]')), 'Gemini: credentials switch');
  const claudeAdd = await page.$('[data-testid=acct-claude-add]');
  ok(!!claudeAdd, 'Claude: Add account button');
  if (claudeAdd) ok(!(await claudeAdd.isDisabled()), 'Claude: Add account enabled');
  const codexAdd = await page.$('[data-testid=acct-codex-add]');
  ok(!!codexAdd, 'Codex: Add account button');
  if (codexAdd) ok(!(await codexAdd.isDisabled()), 'Codex: Add account enabled');
  ok(!!(await page.$('[data-testid=acct-claude-row-system]')), 'Claude: system default row');
  ok(!!(await page.$('[data-testid=acct-codex-row-system]')), 'Codex: system default row');
  const shot = process.env.ACCOUNTS_SHOT || '/tmp/accounts-shot.png';
  await page.locator('[data-testid=acct-claude]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: shot, fullPage: false });
  ok(true, 'screenshot: ' + shot);
}
ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
