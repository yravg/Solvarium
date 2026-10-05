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
ok(box.width <= 190, 'header readout is compact (' + Math.round(box.width) + ' px)');

const on = await page.$('[data-testid^=model-ping-]');
if (!on) console.log('  SKIP Test chat and model names: no provider is connected');
else {
  const id = (await on.getAttribute('data-testid')).replace('model-ping-', '');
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
ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
