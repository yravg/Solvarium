// Chat billing UI (boards CH04-CH06) in Chromium on scripts/chat-billing/harness.html: the real components against a stubbed
// /api/ai/shell. Offline sign-in text and no numbers, wallet / org / ledger, top-up methods and the paid-only-after-polling rule, plans,
// usage and trace, key sheet (test before save, write-only key, masked hint), switch rules, gate cards verbatim, low / out cards,
// the "!" setup box, the onboarding flow (once per user, skip, Esc), focus trap and Esc on dialogs, board font sizes, Indonesian.
// Starts its own vite on 127.0.0.1 (UI_PORT, default 33152) and stops it. Usage: node scripts/test-chat-billing-ui.mjs
import { chromium } from 'playwright';
import { spawn, spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), PORT = +(process.env.UI_PORT || 33152), BASE = 'http://127.0.0.1:' + PORT;
let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const vite = spawn(process.execPath, [join(app, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: app, stdio: 'ignore' });
const stop = () => { if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(vite.pid), '/T', '/F'], { stdio: 'ignore' }); else vite.kill(); };
process.on('exit', stop);
for (let i = 0; i < 120; i++) { try { if ((await fetch(BASE + '/scripts/chat-billing/harness.html')).ok) break; } catch { /* not up yet */ } await new Promise(r => setTimeout(r, 500)); }

const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 950 } });
  const pg = await ctx.newPage(), errors = [];
  pg.on('pageerror', e => errors.push(e.message));
  const open = async (qs, clear = true) => {
    if (clear) { await pg.goto(BASE + '/scripts/chat-billing/harness.html?view=none'); await pg.evaluate(() => localStorage.clear()); }
    await pg.goto(BASE + '/scripts/chat-billing/harness.html?' + qs);
    await pg.waitForSelector('[data-testid="h-bill"]', { timeout: 60000 });
    await pg.waitForFunction(() => !document.querySelector('[data-testid="cbill-balance"][aria-busy]'));
  };
  const text = (sel) => pg.locator(sel).first().innerText();
  const log = () => pg.locator('[data-testid="h-log"]').innerText();
  const css = (sel, prop) => pg.locator(sel).first().evaluate((e, p) => getComputedStyle(e)[p], prop);

  console.log('offline (signed out): no numbers');
  await open('view=composer&me=offline');
  ok((await text('[data-testid="cbill-balance"]')) === 'Sign in to use Solvarium credits', 'balance chip says Sign in to use Solvarium credits');
  await pg.click('[data-testid="cbill-balance"]');
  const off = await text('[data-testid="cbill-wallet"]');
  ok(off.includes('Sign in to use Solvarium credits') && !/\d/.test(off), 'wallet sheet offline: the sign-in text and no number');
  ok(!(await pg.locator('[data-testid="cbill-low"], [data-testid="cbill-out"]').count()), 'no low / out card offline');

  console.log('wallet (CH04)');
  await open('view=composer&me=online');
  ok((await text('[data-testid="cbill-balance"]')) === '240 credits' && (await css('[data-testid="cbill-balance"]', 'fontSize')) === '12px', 'chip "240 credits", 12 px as the board');
  await pg.click('[data-testid="cbill-balance"]');
  const dlg = pg.locator('[data-testid="cbill-wallet"]');
  ok(await dlg.getAttribute('aria-modal') === 'true' && (await dlg.getAttribute('aria-labelledby')) && await dlg.evaluate(e => e.contains(document.activeElement)), 'wallet is a modal dialog with a name and focus inside');
  ok((await css('[data-testid="cbill-wallet"]', 'width')) === '420px' && (await css('.c-bal b', 'fontSize')) === '32px', 'sheet 420 px, balance 32 px');
  await pg.waitForSelector('[data-testid="cbill-ledger"]');
  ok(await pg.locator('[data-testid="cbill-ledger"] > div').count() === 3 && (await text('[data-testid="cbill-ledger"]')).includes('+250'), 'last changes listed with signed amounts');
  ok((await text('[data-testid="cbill-wallet"]')).includes('Starter 40 of 50 · expires in 9 days'), 'starter vs purchased legend with expiry');
  for (let i = 0; i < 12; i++) await pg.keyboard.press('Tab');
  ok(await dlg.evaluate(e => e.contains(document.activeElement)), 'Tab stays inside the sheet (focus trap)');
  await pg.keyboard.press('Escape');
  ok(!(await pg.locator('[data-testid="cbill-wallet"]').count()) && await pg.evaluate(() => document.activeElement && document.activeElement.dataset.testid === 'cbill-balance'), 'Esc closes and focus returns to the chip');

  console.log('organisation wallet');
  await open('view=composer&me=org');
  await pg.click('[data-testid="cbill-balance"]');
  await pg.click('[data-testid="cbill-scope-org"]');
  ok((await text('[data-testid="cbill-bal"]')).startsWith('1,240') && !(await pg.locator('[data-testid="cbill-usage-btn"]').count()), 'organisation balance 1,240, Top up only');

  console.log('top-up (CHS-052, 053, 057)');
  await open('view=topup&me=online');
  ok(await pg.locator('[data-testid="cbill-pack-p50"]').getAttribute('aria-checked') === 'true' && (await text('[data-testid="cbill-pay"]')) === 'Pay Rp50.000 with Xendit', 'Rp50.000 preselected, button shows the price');
  ok(await pg.locator('[data-testid="cbill-method-va"]').isDisabled(), 'virtual account off under Rp100.000');
  await pg.click('[data-testid="cbill-pack-p100"]');
  ok(!(await pg.locator('[data-testid="cbill-method-va"]').isDisabled()) && (await text('[data-testid="cbill-pack-p100"]')).includes('1.100'), 'Rp100.000 = 1.100 credits, virtual account on');
  await pg.click('[data-testid="cbill-method-va"]');
  await pg.click('[data-testid="cbill-pack-p25"]');
  ok(await pg.locator('[data-testid="cbill-method-qris"]').getAttribute('aria-checked') === 'true', 'a smaller pack moves VA back to QRIS');
  await pg.click('[data-testid="cbill-pack-p50"]');
  await pg.click('[data-testid="cbill-pay"]');
  await pg.waitForSelector('[data-testid="cbill-pending"]');
  const post = await pg.evaluate(() => window.__mock.posts[0]);
  ok(post.pack === 'p50' && post.method === 'qris' && post.scope === 'personal', 'POST topup with pack, method and scope');
  ok((await pg.evaluate(() => window.__opened)).includes('https://checkout.example/inv/ord-1'), 'the Xendit page opens in a new tab');
  await pg.waitForTimeout(2600);
  ok(await pg.locator('[data-testid="cbill-pending"]').count() === 1 && !(await log()).includes('paid'), 'still pending: no credits from the browser');
  await pg.evaluate(() => { window.__mock.topup = 'paid'; });
  await pg.click('[data-testid="cbill-check"]');
  await pg.waitForSelector('[data-testid="cbill-paid"]');
  ok((await text('[data-testid="cbill-paid"]')).includes('+525 credits added') && (await log()).includes('paid:525'), 'paid after polling: +525 credits added');
  await open('view=topup&me=online');
  await pg.click('[data-testid="cbill-pay"]');
  await pg.evaluate(() => { window.__mock.topup = 'failed'; });
  await pg.waitForSelector('[data-testid="cbill-failed"]', { timeout: 8000 });
  ok((await text('[data-testid="cbill-failed"]')).includes('No credits were charged'), 'failed: No credits were charged');
  await pg.click('[data-testid="cbill-retry"]');
  ok(await pg.locator('[data-testid="cbill-pack-p50"]').getAttribute('aria-checked') === 'true', 'Try again returns to the same pack');

  console.log('plans and usage');
  await open('view=plans&me=online');
  const plans = await text('[data-testid="cbill-plans"]');
  ok(await pg.locator('[data-testid^="cbill-plan-"]').count() === 3 && plans.includes('Rp149.000') && plans.includes('Rp399.000') && (await text('[data-testid="cbill-plan-free"]')).includes('Current plan'), 'Free current, Plus Rp149.000, Pro Rp399.000');
  ok((await text('[data-testid="cbill-plans-cli"]')).includes('Local CLI on Desktop'), 'the Local CLI note sits under the three plans, not as a fourth plan card');
  ok(await pg.locator('[data-testid="cbill-upgrade-plus"]').count() === 1 && await pg.locator('[data-testid="cbill-upgrade-free"]').count() === 0, 'Upgrade on the paid plans only');
  await open('view=usage&me=online');
  await pg.waitForSelector('[data-testid="cbill-tiles"]');
  ok((await text('[data-testid="cbill-tiles"]')).includes('312') && (await pg.locator('[data-testid="cbill-csv"]').getAttribute('href')).includes('usage.csv?period=30'), 'tiles and Export CSV for the period');
  await pg.click('[data-testid="cbill-run-0"]');
  ok((await text('[data-testid="cbill-trace"]')).includes('2 steps'), 'a row opens its trace');

  console.log('key sheet (CHS-060..062)');
  await open('view=composer&me=online');
  ok((await text('[data-testid="cbill-keychip"]')) === 'No key set', 'key chip: No key set');
  await pg.click('[data-testid="cbill-mode-byok"]');
  await pg.waitForSelector('[data-testid="cbill-keysheet"]');
  ok(await pg.locator('[data-testid="cbill-mode-credits"]').getAttribute('aria-pressed') === 'true', 'no key: the sheet opens and the mode stays on credits');
  ok(await pg.locator('[data-testid^="cbill-prov-"]').count() === 8 && (await text('[data-testid="cbill-keysheet"]')).includes('Local models (Ollama, LM Studio) and Claude login: Settings › AI Provider Accounts.'), 'eight key providers and the line to Settings');
  ok(await pg.locator('[data-testid="cbill-save-key"]').isDisabled(), 'Save key off before a test');
  await pg.fill('[data-testid="cbill-key"]', 'bad-key-000000000');
  await pg.click('[data-testid="cbill-test"]');
  await pg.waitForSelector('[data-testid="cbill-test-bad"]');
  ok((await text('[data-testid="cbill-test-bad"]')) === 'OpenRouter rejected this key. Check it and try again.' && await pg.locator('[data-testid="cbill-save-key"]').isDisabled(), 'failed test names the provider, Save stays off');
  await pg.fill('[data-testid="cbill-key"]', 'good-key-123456789');
  await pg.click('[data-testid="cbill-test"]');
  await pg.waitForSelector('[data-testid="cbill-test-ok"]');
  ok((await text('[data-testid="cbill-test-ok"]')) === 'Connected · 2 models available', 'test passed: Connected · 2 models available');
  await pg.click('[data-testid="cbill-save-key"]');
  await pg.waitForFunction(() => document.querySelector('[data-testid="h-log"]').innerText.includes('mode:byok'));
  ok(!(await pg.locator('[data-testid="cbill-keysheet"]').count()) && await pg.locator('[data-testid="cbill-mode-byok"]').getAttribute('aria-pressed') === 'true', 'Save key closes the sheet and the mode switches to the key');
  ok(!(await pg.content()).includes('good-key-123456789'), 'the key never shows in the page after saving');
  await pg.click('[data-testid="cbill-keychip"]');
  await pg.waitForSelector('[data-testid="cbill-saved"]');
  ok((await text('[data-testid="cbill-hint"]')) === 'good…6789', 'sheet shows the saved key as its hint');
  await pg.click('[data-testid="cbill-remove"]');
  ok(await pg.locator('[data-testid="cbill-remove-confirm"]').count() === 1, 'Remove asks first');
  await pg.click('[data-testid="cbill-remove-yes"]');
  await pg.waitForFunction(() => document.querySelector('[data-testid="h-log"]').innerText.includes('removed:openrouter'));
  ok(true, 'Remove key deletes it');
  await open('view=composer&me=online&streaming=1');
  await pg.click('[data-testid="cbill-mode-byok"]', { force: true });
  ok(!(await pg.locator('[data-testid="cbill-keysheet"]').count()) && !(await log()).includes('mode:'), 'locked while streaming');
  await open('view=composer&me=invalid');
  ok((await text('[data-testid="cbill-keychip"]')) === 'OpenRouter · sk-or-…a1F9 · Invalid key' && await pg.locator('[data-testid="cbill-keychip"]').getAttribute('data-tone') === 'bad', 'rejected key: red chip "Invalid key"');

  console.log('gate cards (CHS-063..067)');
  await open('view=gates&me=online');
  ok(await pg.locator('[data-testid="cbill-gate"]').count() === 5, 'five cards');
  ok((await text('[data-code="compare_limit"] p')) === 'Compare <b>limit</b> & more', 'server text shown verbatim (no HTML)');
  ok(await pg.locator('[data-code="upstream_error"] button').count() === 0 && await pg.locator('[data-code="daily_limit_reached"] button').count() === 1, 'one button from cta, none without');
  ok((await text('[data-code="compare_limit"] button')) === 'See plans', 'cta without label: the action label');
  await pg.click('[data-code="rate_limited"] button');
  ok((await log()).includes('cta:credits-once'), 'the button reports its action');
  await open('view=toast&me=online');
  ok((await text('[data-testid="cbill-gate"]')).includes('Switched to Auto'), 'model_not_in_provider is a toast');

  console.log('low balance and out of credits');
  await open('view=composer&me=low');
  ok(await pg.locator('[data-testid="cbill-low"]').count() === 1 && await pg.locator('[data-testid="cbill-balance"]').getAttribute('data-tone') === 'warn', '8 credits: banner and amber chip');
  await open('view=composer&me=out');
  ok(await pg.locator('[data-testid="cbill-out"]').count() === 1 && (await text('[data-testid="cbill-out"]')).includes('Your message is kept'), '0 credits: out-of-credits card');

  console.log('"!" setup box (CHS-012)');
  await pg.goto(BASE + '/scripts/chat-billing/harness.html?view=none');
  await pg.evaluate(() => { localStorage.clear(); localStorage.setItem('schedmate.onboarding.h@x', JSON.stringify({ done: { model: '2026-11-09T00:00:00Z', import: '2026-11-09T00:00:00Z' }, demo: false, skipped: false, finishedAt: null })); });
  await open('view=setup&me=online', false);
  ok((await text('[data-testid="cbill-setup-n"]')) === '2 of 5' && await pg.locator('[data-testid="cbill-setup"] li').count() === 5 && await pg.locator('[data-testid="cbill-setup"] li[data-done="1"]').count() === 2, '2 of 5, five items, two done');
  await pg.click('[data-testid="cbill-setup-hide"]');
  ok((await text('[data-testid="cbill-setup"]')).includes('Next: Run a health check'), 'Hide folds it to the next item');
  await pg.click('[data-testid="cbill-setup-continue"]');
  await pg.waitForSelector('[data-testid="cbill-onboarding"]');
  ok(true, 'Continue reopens the onboarding (no onContinue from the host)');

  console.log('onboarding (CH06)');
  await open('view=onboarding&me=online');
  await pg.waitForSelector('[data-testid="cbill-onboarding"][data-step="welcome"]');
  ok((await css('.ob-h', 'fontSize')) === '42px' && (await css('.ob-h', 'fontWeight')) === '700' && /Inter/.test(await css('.ob-h', 'fontFamily')), 'heading 42 px, 700, Inter as the board');
  await pg.click('[data-testid="ob-start"]');
  ok((await text('[data-testid="ob-q"]')) === 'What do you do on a project?' && (await css('.ob-o .tx b', 'fontSize')) === '15px', 'question 1, rows 15 px');
  await pg.click('[data-testid="ob-opt-planner"]');
  await pg.click('[data-testid="ob-opt-p6"]'); await pg.click('[data-testid="ob-opt-excel"]');
  ok(await pg.locator('[data-testid="ob-opt-p6"]').getAttribute('aria-checked') === 'true', 'multi-select ticks');
  await pg.click('[data-testid="ob-continue"]');
  await pg.click('[data-testid="ob-opt-health"]');
  await pg.click('[data-testid="ob-back"]');
  ok(await pg.locator('[data-testid="ob-opt-excel"]').getAttribute('aria-checked') === 'true', 'Back keeps the answers');
  await pg.click('[data-testid="ob-continue"]'); await pg.click('[data-testid="ob-continue"]');
  await pg.click('[data-testid="ob-opt-company"]');
  await pg.click('[data-testid="ob-opt-key"]');
  await pg.waitForSelector('[data-testid="cbill-keysheet"]');
  ok(await pg.locator('[data-testid="cbill-prov-claude"]').getAttribute('aria-checked') === 'true', 'own key opens the key sheet on Anthropic');
  await pg.keyboard.press('Escape');
  ok((await text('[data-testid="ob-q"]')) === 'How will you pay for AI?', 'closing the sheet stays on question 5');
  await pg.click('[data-testid="ob-opt-credits"]');
  ok(await pg.locator('[data-testid="ob-opt-m-a"]').count() === 1, 'question 6 lists Auto and the server models');
  await pg.click('[data-testid="ob-finish"]');
  await pg.waitForFunction(() => document.querySelector('[data-testid="h-log"]').innerText.includes('done:'));
  const rec = await pg.evaluate(() => JSON.parse(localStorage.getItem('schedmate.onboarding.h@x')));
  ok(rec.flow && rec.flow.answers.role === 'planner' && rec.flow.answers.tools.join() === 'p6,excel' && rec.flow.answers.team === 'company' && !rec.flow.skipped && rec.done.model, 'answers saved per user, Connect a model ticked');
  ok((await pg.evaluate(() => window.__mock.puts)).some(p => p.mode === 'credits'), 'billing mode sent to the server');
  await open('view=onboarding&me=online', false);
  await pg.waitForTimeout(300);
  ok(!(await pg.locator('[data-testid="cbill-onboarding"]').count()), 'shown once: not again for this user');
  await open('view=onboarding&me=online');
  await pg.click('[data-testid="ob-start"]');
  await pg.keyboard.press('Escape');
  await pg.waitForFunction(() => document.querySelector('[data-testid="h-log"]').innerText.includes('done:'));
  ok((await pg.evaluate(() => JSON.parse(localStorage.getItem('schedmate.onboarding.h@x')).flow.skipped)) === true, 'Esc skips and is remembered');

  console.log('Indonesian');
  await open('view=composer&me=online&lang=id');
  await pg.waitForFunction(() => /kredit/.test((document.querySelector('[data-testid="cbill-balance"]') || {}).innerText || ''), null, { timeout: 15000 }).catch(() => {});
  ok((await text('[data-testid="cbill-balance"]')) === '240 kredit' && (await text('[data-testid="cbill-mode-byok"]')) === 'Pakai kunci API saya', 'chip and switch in Indonesian');

  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
} finally { await browser.close(); }
console.log(fails ? '\n✗ ' + fails + ' of ' + n + ' failed' : '\n✓ chat billing UI passed (' + n + ' checks)');
process.exit(fails ? 1 : 0);
