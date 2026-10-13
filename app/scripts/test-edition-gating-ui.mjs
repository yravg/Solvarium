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
ok(lite.every(i => i.disabled), 'each is aria-disabled (E-01: focusable, not removed)');
ok(lite.every(i => /(Standard|Pro)/.test(i.text)), 'the lowest edition that has it is visible text in the entry (lock + word)');
ok(lite.every(i => /is not in your edition\. Your edition is Lite\. Included in .*Press Enter/.test(i.title)), 'and in the title, with no raw string key');
for (const ed of ['pro', null]) {
  console.log(ed ? 'Pro edition' : 'No edition set (open)');
  const items = gated(await riskMenu(ed));
  ok(items.length === 3 && items.every(i => !i.disabled && !/not in your edition/i.test(i.text + i.title)), 'the risk windows are enabled and carry no edition text');
}

// E-01 + E-02: a locked entry opens the locked screen; a signed key (made here, public key handed to the page) lifts the lock without a reload
console.log('Locked screen and licence key');
{
  const { generateLicenceKeys, signLicence } = await import('../src/workspace/logic/licenceKey.js');
  const { publicKey, privateKey } = await generateLicenceKeys();
  const token = await signLicence({ holder: 'Synthetic Civil Pty', edition: 'standard', issued: '2026-01-01', expires: '2099-12-31' }, privateKey);
  const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } });
  await ctx.addInitScript(([pk]) => { try { localStorage.setItem('airl.edition.v1', JSON.stringify({ edition: 'lite' })); localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true })); } catch {} globalThis.__SOLVARIUM_LICENCE_PUBLIC_KEY__ = pk; }, [publicKey]);
  const pg = await ctx.newPage(); pg.on('pageerror', e => errors.push(e.message));
  await pg.goto(BASE); await pg.waitForSelector('.gtop');
  await pg.click('[data-testid="switcher"]'); await pg.click('[data-testid="switch-construction"]');
  await pg.waitForSelector('[data-testid="ws-sb-edition"]', { timeout: 20000 });
  ok(/Lite/.test(await pg.textContent('[data-testid="ws-sb-edition"]')), 'status bar names the edition');
  if (await pg.isVisible('[data-testid="rb-menus-btn"]')) await pg.click('[data-testid="rb-menus-btn"]');
  await pg.click('[data-testid="bar-risk"]');
  await pg.click('[data-testid="bar-menu-risk"] [role="menuitem"][aria-disabled="true"]', { force: true });
  await pg.waitForSelector('[data-testid="ws-edition-locked"]', { timeout: 15000 });
  ok(/not in your edition/i.test(await pg.textContent('[data-testid="ws-edition-locked"] h3')), 'a locked entry opens the locked screen');
  ok(await pg.isVisible('[data-testid="ws-edition-locked"] table[aria-label]'), 'with the matrix');
  await pg.click('[data-testid="lk-key"]');
  await pg.waitForSelector('[data-testid="f97-win"]', { timeout: 15000 });
  ok(await pg.isDisabled('[data-testid="f97-activate"]'), 'Activate waits for a valid check');
  await pg.fill('[data-testid="f97-key"]', token.slice(0, -4) + 'AAAA'); await pg.click('[data-testid="f97-check"]');
  await pg.waitForSelector('[data-testid="f97-bad"]');
  ok(await pg.isDisabled('[data-testid="f97-activate"]'), 'a changed key is refused and cannot be activated');
  await pg.fill('[data-testid="f97-key"]', token); await pg.click('[data-testid="f97-check"]');
  await pg.waitForSelector('[data-testid="f97-ok"]');
  await pg.click('[data-testid="f97-activate"]');
  await pg.waitForFunction(() => /Standard/.test((document.querySelector('[data-testid="ws-sb-edition"]') || {}).textContent || ''), null, { timeout: 15000 });
  ok(/Synthetic Civil Pty/.test(await pg.textContent('[data-testid="ws-sb-edition"]')), 'status bar shows the new edition and the holder');
  await pg.waitForFunction(() => !document.querySelector('[data-testid="ws-edition-locked"]'), null, { timeout: 15000 });
  ok(true, 'the lock lifted on the open window without a reload');
  await ctx.close();
}

// E-03: Free edition over the cap: banner, delete-to-fit dialog, one commit, banner gone (synthetic: the cap is set below the demo's size, no client data)
console.log('Activity cap');
{
  const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('airl.edition.v1', JSON.stringify({ edition: 'free', cap: 5 })); localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true })); } catch {} });
  const pg = await ctx.newPage(); pg.on('pageerror', e => errors.push(e.message));
  await pg.goto(BASE); await pg.waitForSelector('.gtop');
  await pg.click('[data-testid="switcher"]'); await pg.click('[data-testid="switch-construction"]');
  await pg.waitForSelector('[data-testid="edition-banner-fit"]', { timeout: 20000 });
  ok(/Read-only/.test(await pg.textContent('[data-testid="edition-banner"]')), 'over the cap: read-only banner with its reason');
  ok(/\/ 5 activities/.test(await pg.textContent('[data-testid="ws-sb-edition"]')), 'status bar shows the activity count against the cap');
  await pg.click('[data-testid="edition-banner-fit"]');
  await pg.waitForSelector('[data-testid="cap-fit"]');
  const must = parseInt(await pg.textContent('[data-testid="cap-k-must"]'), 10);
  ok(must > 0 && await pg.isDisabled('[data-testid="cap-delete"]'), 'Delete waits for enough to be selected (' + must + ' needed)');
  await pg.click('[data-testid="cap-pick-last"]');
  ok(!(await pg.isDisabled('[data-testid="cap-delete"]')) && new RegExp('^' + must + ' of ' + must).test(await pg.textContent('[data-testid="cap-k-sel"]')), 'the quick pick selects exactly the surplus');
  await pg.click('[data-testid="cap-pick-clear"]');
  ok(await pg.isDisabled('[data-testid="cap-delete"]'), 'clearing the selection locks Delete again');
  await pg.click('[data-testid="cap-pick-notstarted"]'); await pg.click('[data-testid="cap-delete"]');
  await pg.waitForSelector('[data-testid="cap-fit"]', { state: 'detached' });
  await pg.waitForSelector('[data-testid="edition-banner-fit"]', { state: 'detached', timeout: 15000 });
  ok(/5 \/ 5 activities/.test(await pg.textContent('[data-testid="ws-sb-edition"]')), 'one commit brought the project to the cap; the banner is gone');
  await ctx.close();
}
ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
await b.close();
console.log(`\ntest-edition-gating-ui: ${fails} failed`);
process.exit(fails ? 1 : 0);
