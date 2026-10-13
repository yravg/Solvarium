// W-58 UI check: in the real app an edition that lacks a window shows it disabled in the Risk menu with the reason visible (text) and announced (title, disabled), and an edition
// that has it, or no edition (open, the default), shows it enabled. Usage: dev server up, UI_URL=http://localhost:33417 node scripts/test-edition-gating-ui.mjs
import { chromium } from 'playwright';
const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const b = await chromium.launch();
const errors = [];
async function riskMenu(edition) {
  const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } });
  await ctx.addInitScript((e) => { try { if (e) localStorage.setItem('airl.edition.v1', JSON.stringify({ edition: e })); localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } }, edition);
  const pg = await ctx.newPage(); pg.on('pageerror', e => errors.push(e.message));
  await pg.goto(BASE); await pg.waitForSelector('.gtop');
  await pg.click('[data-testid="switcher"]'); await pg.click('[data-testid="switch-construction"]');
  await pg.waitForSelector('[data-testid="rb-menus-btn"], [data-testid="bar-risk"]', { timeout: 20000 });
  if (await pg.isVisible('[data-testid="rb-menus-btn"]')) await pg.click('[data-testid="rb-menus-btn"]');
  await pg.click('[data-testid="bar-risk"]');
  await pg.waitForSelector('[data-testid="bar-menu-risk"] [role="menuitem"]');
  const read = (sel) => pg.$$eval(sel, els => els.filter(e => !e.hasAttribute('aria-haspopup')).map(e => ({ text: e.textContent.trim(), disabled: e.disabled || e.getAttribute('aria-disabled') === 'true', title: e.title })));
  // S-04: the scenario and Monte Carlo windows sit one level down, in submenus of the Risk menu
  const items = await read('[data-testid="bar-menu-risk"] [role="menuitem"]');
  for (const k of ['rk:scen', 'rk:mc']) { await pg.hover('[data-testid="bar-item-' + k + '"]'); await pg.waitForSelector('[data-testid="bar-sub-' + k + '"]'); items.push(...await read('[data-testid="bar-sub-' + k + '"] [role="menuitem"]')); }
  await ctx.close();
  return items;
}
const gated = (items) => items.filter(i => /Three scenarios window|Risk analysis \(Monte Carlo\)|Targets, buffers/.test(i.text));
console.log('Lite edition');
const lite = gated(await riskMenu('lite'));
ok(lite.length === 3, 'the three risk windows are listed');
ok(lite.every(i => i.disabled), 'each is disabled');
ok(lite.every(i => /Not in your edition/.test(i.text)), 'the reason is visible text in the entry');
ok(lite.every(i => /Not in your edition: .* is not part of the Lite edition/.test(i.title)), 'and in the title, with no raw string key');
for (const ed of ['pro', null]) {
  console.log(ed ? 'Pro edition' : 'No edition set (open)');
  const items = gated(await riskMenu(ed));
  ok(items.length === 3 && items.every(i => !i.disabled && !/Not in your edition/.test(i.text + i.title)), 'the risk windows are enabled and carry no edition text');
}
ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
await b.close();
console.log(`\ntest-edition-gating-ui: ${fails} failed`);
process.exit(fails ? 1 : 0);
