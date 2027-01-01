// W-58 UI check: in the real app an edition that lacks a window shows it disabled in the Risk menu with the reason visible (text) and announced (title, disabled), and an edition
// that has it, or no edition (open, the default), shows it enabled. Usage: dev server up, UI_URL=http://localhost:33417 node scripts/test-edition-gating-ui.mjs
import { openDemoFromSwitcher } from './lib/open-demo.ts';
import { chromium } from 'playwright';
const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
async function ribbonMode(pg, mode) {
  await pg.getByTestId('rb-style').click();
  await pg.getByTestId('rb-style-menu').getByTestId('bar-item-' + mode.toLowerCase()).click();
  await pg.locator('[data-testid="ribbon"][data-mode="' + mode.toLowerCase() + '"]').waitFor();
}
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const b = await chromium.launch();
const errors = [];
async function riskMenu(edition) {
  const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } });
  await ctx.addInitScript((e) => { try { if (e) localStorage.setItem('airl.edition.v1', JSON.stringify({ edition: e })); localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } }, edition);
  const pg = await ctx.newPage(); pg.on('pageerror', e => errors.push(e.message));
  await pg.goto(BASE); await pg.waitForSelector('.gtop');
  await openDemoFromSwitcher(pg, 'DEMO-RIV');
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
  const { generateLicenceKeys, signLicence } = await import('../src/workspace/logic/licenceKey.ts');
  const { publicKey, privateKey } = await generateLicenceKeys();
  const token = await signLicence({ holder: 'Synthetic Civil Pty', edition: 'standard', issued: '2026-01-01', expires: '2099-12-31' }, privateKey);
  const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } });
  await ctx.addInitScript(([pk]) => { try { localStorage.setItem('airl.edition.v1', JSON.stringify({ edition: 'lite' })); localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch {} globalThis.__SOLVARIUM_LICENCE_PUBLIC_KEY__ = pk; }, [publicKey]);
  const pg = await ctx.newPage(); pg.on('pageerror', e => errors.push(e.message));
  await pg.goto(BASE); await pg.waitForSelector('.gtop');
  await openDemoFromSwitcher(pg, 'DEMO-RIV');
  await pg.waitForSelector('[data-testid="ws-sb-edition"]', { timeout: 20000 });
  ok(/Lite/.test(await pg.textContent('[data-testid="ws-sb-edition"]')), 'status bar names the edition');
  await pg.getByTestId('hdr-group-analyse').click();
  for (const mode of ['Ribbon', 'Icons']) { // E-01 round 2: the lock chip is a small corner badge; shell-top.css sizes every ribbon svg 16-18 px, which once made it as wide as the button and put it over the icon
    await ribbonMode(pg, mode);
    const chips = await pg.locator('[data-testid="ribbon"] .cmd.locked:visible').evaluateAll(commands => commands.map(command => {
      const lock = command.querySelector('.rb-lock').getBoundingClientRect();
      const icon = command.querySelector('svg').getBoundingClientRect();
      return { height: lock.height, overlap: Math.min(Math.min(lock.right, icon.right) - Math.max(lock.left, icon.left), Math.min(lock.bottom, icon.bottom) - Math.max(lock.top, icon.top)) };
    }));
    ok(chips.length > 0 && chips.every(c => c.height > 0 && c.height <= 14), mode + ' mode: locked ribbon buttons carry a small lock chip (' + chips.map(c => c.height).join(', ') + ' px high)');
    ok(chips.length > 0 && chips.every(c => c.overlap <= 1), mode + ' mode: the chip does not cover the button icon');
  }
  await ribbonMode(pg, 'Ribbon');
  await pg.getByTestId('hdr-group-plan').click();
  if (await pg.isVisible('[data-testid="rb-menus-btn"]')) await pg.click('[data-testid="rb-menus-btn"]');
  await pg.click('[data-testid="bar-risk"]');
  await pg.click('[data-testid="bar-menu-risk"] [role="menuitem"][aria-disabled="true"]', { force: true });
  await pg.waitForSelector('[data-testid="ws-edition-locked"]', { timeout: 15000 });
  ok(/not in your edition/i.test(await pg.textContent('[data-testid="ws-edition-locked"] h3')), 'a locked entry opens the locked screen');
  ok(await pg.isVisible('[data-testid="ws-edition-locked"] table[aria-label]'), 'with the matrix');
  await pg.click('[data-testid="lk-key"]');
  await pg.waitForSelector('[data-testid="f97-win"]', { timeout: 15000 });
  ok(await pg.isDisabled('[data-testid="f97-activate"]'), 'Activate waits for a valid check');
  ok(/Paste a key first/.test(await pg.textContent('[data-testid="f97-why"]')), 'E-02: an empty box says "Paste a key first" next to Activate');
  ok(/Lite/.test(await pg.textContent('[data-testid="f97-edition"]')) && /No licence key/.test(await pg.textContent('[data-testid="f97-none"]')) && !/No limits apply/.test(await pg.textContent('[data-testid="f97-none"]')), 'E-02: empty summary shows the edition chip and does not claim "no limits" under Lite');
  ok(/Edition: Lite/.test(await pg.textContent('[data-testid="f97-foot"]')), 'E-02: the foot strip names the edition');
  await pg.click('[data-testid="f97-check"]'); await pg.waitForSelector('[data-testid="f97-bad"]');
  ok(/Paste a key first/.test(await pg.textContent('[data-testid="f97-bad"]')), 'E-02: Check key on an empty box says "Paste a key first"');
  await pg.fill('[data-testid="f97-key"]', token.slice(0, -4) + 'AAAA'); await pg.click('[data-testid="f97-check"]');
  await pg.waitForSelector('[data-testid="f97-bad"]');
  ok(await pg.isDisabled('[data-testid="f97-activate"]'), 'a changed key is refused and cannot be activated');
  await pg.fill('[data-testid="f97-key"]', token); await pg.click('[data-testid="f97-check"]');
  await pg.waitForSelector('[data-testid="f97-ok"]');
  ok(/Checked offline on this device|Checked by the server/.test(await pg.textContent('[data-testid="f97-via"]')), 'E-02: the foot strip says where the key was checked');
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
  await ctx.addInitScript(() => { try { localStorage.setItem('airl.edition.v1', JSON.stringify({ edition: 'free', cap: 5 })); localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch {} });
  const pg = await ctx.newPage(); pg.on('pageerror', e => errors.push(e.message));
  await pg.goto(BASE); await pg.waitForSelector('.gtop');
  await openDemoFromSwitcher(pg, 'DEMO-RIV');
  await pg.waitForSelector('[data-testid="edition-banner-fit"]', { timeout: 20000 });
  ok(/Read-only/.test(await pg.textContent('[data-testid="edition-banner"]')), 'over the cap: read-only banner with its reason');
  ok(/\/ 5 activities/.test(await pg.textContent('[data-testid="ws-sb-edition"]')), 'status bar shows the activity count against the cap');
  // E-03 locked edit tools: visible, focusable (aria-disabled, not removed), the cap refusal is read on focus and a click changes nothing
  for (const k of ['add', 'edit', 'link', 'save']) ok(await pg.getAttribute('[data-testid="edition-lock-' + k + '"]', 'aria-disabled') === 'true' && !(await pg.$eval('[data-testid="edition-lock-' + k + '"]', el => el.disabled)), 'locked tool ' + k + ' stays focusable');
  ok((await pg.textContent('[data-testid="edition-lock-why"]')) === '', 'no reason shown until a locked tool is focused');
  await pg.focus('[data-testid="edition-lock-add"]');
  ok(/This edition allows 5 activities and this project would have \d+\. Delete activities to fit the cap before editing\./.test(await pg.textContent('[data-testid="edition-lock-why"]')), 'focus shows the cap refusal text');
  const before = await pg.evaluate(() => window.__wsApp.project.activities.length);
  await pg.click('[data-testid="edition-lock-add"]', { force: true });
  ok(before === await pg.evaluate(() => window.__wsApp.project.activities.length), 'a click on a locked tool changes nothing');
  await pg.getByTestId('hdr-group-schedule').click();
  await pg.getByTestId('hdr-item-gantt').click();
  await ribbonMode(pg, 'Icons');
  const toolbarSave = pg.getByTestId('bar-tb-save');
  await toolbarSave.waitFor();
  ok(await toolbarSave.getAttribute('aria-disabled') === 'true' && /This edition allows 5/.test(await toolbarSave.getAttribute('title')), 'the toolbar Save is visible and aria-disabled with the refusal text');
  await ribbonMode(pg, 'Ribbon');
  for (const k of ['delete', 'print', 'report']) ok(await pg.locator('[data-testid="edition-tool-' + k + '"]').count() === 1 && await pg.getAttribute('[data-testid="edition-tool-' + k + '"]', 'aria-disabled') === null, 'strip: ' + k + ' stays on beside the locked tools');
  ok(/Read-only · Save is off/.test(await pg.textContent('[data-testid="ws-sb-readonly"]')), 'status bar: Read-only · Save is off');
  if (await pg.locator('[data-testid="rb-cmd-insert-row"]').count()) ok(await pg.getAttribute('[data-testid="rb-cmd-insert-row"]', 'aria-disabled') === 'true' && await pg.getAttribute('[data-testid="rb-cmd-link-selected"]', 'aria-disabled') === 'true' && await pg.locator('[data-testid="rb-cmd-delete-rows"][aria-disabled="true"]').count() === 0, 'ribbon: Add and Link are locked (focusable), Delete is not');
  if (await pg.locator('[data-testid="wq-save"]').count()) ok(await pg.getAttribute('[data-testid="wq-save"]', 'aria-disabled') === 'true', 'the top-strip Save is aria-disabled over the cap');
  await pg.click('[data-testid="edition-tool-delete"]');
  await pg.waitForSelector('[data-testid="cap-fit"]');
  const must = parseInt(await pg.textContent('[data-testid="cap-k-must"]'), 10);
  ok(must > 0 && await pg.isDisabled('[data-testid="cap-delete"]'), 'Delete waits for enough to be selected (' + must + ' needed)');
  await pg.click('[data-testid="cap-pick-last"]');
  ok(!(await pg.isDisabled('[data-testid="cap-delete"]')) && new RegExp('^' + must + ' of ' + must).test(await pg.textContent('[data-testid="cap-k-sel"]')), 'the quick pick selects exactly the surplus');
  await pg.click('[data-testid="cap-pick-clear"]');
  ok(await pg.isDisabled('[data-testid="cap-delete"]'), 'clearing the selection locks Delete again');
  // a failed commit leaves the project as it was and the dialog open with the board's red box
  await pg.click('[data-testid="cap-pick-last"]');
  await pg.evaluate(() => { window.__wsApp.__wc = window.__wsApp.wsCommit; window.__wsApp.wsCommit = () => ({ ok: false }); });
  await pg.click('[data-testid="cap-delete"]');
  ok(/Nothing was deleted\. The project is unchanged\. Try again\./.test(await pg.textContent('[data-testid="cap-err"]')) && await pg.locator('[data-testid="cap-err"] svg').count() === 1, 'delete failed: red box with its icon, nothing deleted');
  ok(before === await pg.evaluate(() => window.__wsApp.project.activities.length), 'delete failed: the project is unchanged');
  await pg.evaluate(() => { window.__wsApp.wsCommit = window.__wsApp.__wc; });
  await pg.click('[data-testid="cap-pick-clear"]');
  await pg.click('[data-testid="cap-pick-notstarted"]'); await pg.click('[data-testid="cap-delete"]');
  await pg.waitForSelector('[data-testid="cap-fit"]', { state: 'detached' });
  await pg.waitForSelector('[data-testid="edition-banner-fit"]', { state: 'detached', timeout: 15000 });
  ok(/5 \/ 5 activities/.test(await pg.textContent('[data-testid="ws-sb-edition"]')), 'one commit brought the project to the cap; the banner is gone');
  // exactly at the cap: one more activity is refused with a dialog (full bar, the refusal text)
  ok(await pg.locator('[data-testid="ws-sb-readonly"]').count() === 0, 'at the cap there is no Read-only segment');
  const refused = await pg.evaluate(() => { const a = window.__wsApp, p = a.project, x = p.activities[p.activities.length - 1]; return a.wsCommit({ ...p, activities: [...p.activities, { ...x, id: 'NEW-CAP-1' }] }).ok; });
  ok(refused === false, 'adding the 6th activity at a cap of 5 is refused');
  await pg.waitForSelector('[data-testid="cap-at"]');
  ok(/This edition allows 5 activities and this project would have 6\. Delete activities to fit the cap before editing\./.test(await pg.textContent('[data-testid="cap-at-why"]')) && await pg.getAttribute('[data-testid="cap-at"] [role="progressbar"]', 'aria-valuenow') === '5', 'at the cap: the refusal dialog carries the text and a full bar');
  await pg.keyboard.press('Escape');
  await pg.waitForSelector('[data-testid="cap-at"]', { state: 'detached' });
  await ctx.close();
}

// E-03 hint at 90 % of the cap (ASSUMED) and the loading skeleton for a big project
console.log('Cap hint and skeleton');
{
  const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } });
  const setEd = (cap) => ctx.addInitScript((c) => { try { if (!localStorage.getItem('airl.edition.v1')) localStorage.setItem('airl.edition.v1', JSON.stringify({ edition: 'free', cap: c })); localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch {} }, cap);
  await setEd(100000);
  const pg = await ctx.newPage(); pg.on('pageerror', e => errors.push(e.message));
  await pg.goto(BASE); await pg.waitForSelector('.gtop');
  await openDemoFromSwitcher(pg, 'DEMO-RIV');
  await pg.waitForSelector('[data-testid="ws-sb-edition"]', { timeout: 20000 });
  ok(!/near the cap/.test(await pg.textContent('[data-testid="ws-sb-edition"]')), 'far under the cap: the status bar shows the count only');
  const n = await pg.evaluate(() => window.__wsApp.project.activities.length);
  await pg.evaluate((n) => { localStorage.setItem('airl.edition.v1', JSON.stringify({ edition: 'free', cap: Math.floor(n * 10 / 9) })); }, n);
  await pg.reload(); await pg.waitForSelector('.gtop');
  await openDemoFromSwitcher(pg, 'DEMO-RIV');
  await pg.waitForSelector('[data-testid="ws-sb-edition"]', { timeout: 20000 });
  ok(/near the cap/.test(await pg.textContent('[data-testid="ws-sb-edition"]')) && /Near the cap: \d+ of \d+ activities/.test(await pg.getAttribute('[data-testid="ws-sb-edition"]', 'title')), 'at 90 % of the cap the status bar carries the hint');
  ok(await pg.locator('[data-testid="edition-banner"]').count() === 0, 'under the cap there is no banner');
  // 2,100 synthetic activities over a cap of 40: the dialog paints a skeleton, then the rows
  await pg.evaluate(() => { localStorage.setItem('airl.edition.v1', JSON.stringify({ edition: 'free', cap: 40 })); });
  await pg.evaluate(() => {
    const app = window.__wsApp, P = JSON.parse(JSON.stringify({ ...app.project, calendars: undefined })), cal = app.project.calendars, acts = [];
    for (let c = 0; acts.length < 2100; c++) for (const a of P.activities) if (acts.length < 2100) acts.push({ ...a, id: c + '-' + a.id, preds: a.preds.map(p => ({ ...p, id: c + '-' + p.id })) });
    app.setCustom('PRJ', 'Synthetic 2100', { ...P, calendars: cal, name: 'Synthetic 2100', activities: acts }, {});
    app.initDataset('custom', false);
  });
  await pg.waitForSelector('[data-testid="edition-banner-fit"]', { timeout: 30000 });
  await pg.evaluate(() => { window.__skel = []; new MutationObserver(() => { if (document.querySelector('[data-testid="cap-skeleton"]')) window.__skel.push(document.querySelector('[data-testid="cap-delete"]').disabled); }).observe(document.body, { childList: true, subtree: true }); });
  await pg.click('[data-testid="edition-banner-fit"]');
  await pg.waitForSelector('[data-testid="cap-fit"]');
  await pg.waitForSelector('[data-testid="cap-row-' + '0-' + (await pg.evaluate(() => window.__wsApp.project.activities[0].id.replace(/^\d+-/, ''))) + '"]', { timeout: 30000 });
  const skel = await pg.evaluate(() => window.__skel);
  ok(skel.length > 0 && skel.every(Boolean), 'a big project shows the skeleton first, with Delete locked');
  ok(await pg.locator('[data-testid="cap-skeleton"]').count() === 0, 'the skeleton is gone once the rows are in');
  await ctx.close();
}
// E-01 round 1: lock icon in the menu, tooltip on keyboard focus, icons mode, palette row, Free Viewer Save, blocked storage
console.log('E-01 round 1');
{
  const open = async (edition, init) => {
    const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } });
    await ctx.addInitScript(([e, i]) => { try { localStorage.setItem('airl.edition.v1', JSON.stringify({ edition: e })); localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); if (i) eval(i); } catch { /* none */ } }, [edition, init || '']);
    const pg = await ctx.newPage(); pg.on('pageerror', e => errors.push(e.message));
    await pg.goto(BASE); await pg.waitForSelector('.gtop');
    await openDemoFromSwitcher(pg, 'DEMO-RIV');
    await pg.waitForSelector('[data-testid="ws-sb-edition"], [data-testid="wq-save"]', { timeout: 20000 });
    return { ctx, pg };
  };
  { // Lite: menu lock icon, keyboard-focus tooltip, icons mode chips apart
    const { ctx, pg } = await open('lite');
    if (await pg.isVisible('[data-testid="rb-menus-btn"]')) await pg.click('[data-testid="rb-menus-btn"]');
    await pg.click('[data-testid="bar-risk"]');
    await pg.waitForSelector('[data-testid="bar-menu-risk"] [role="menuitem"][aria-disabled="true"]');
    ok(await pg.$$eval('[data-testid="bar-menu-risk"] [role="menuitem"][aria-disabled="true"]', els => els.length > 0 && els.every(e => e.querySelector('.ck svg'))), 'a locked menu entry shows the lock icon as well as the word');
    await pg.click('.menu-backdrop', { force: true });
    await pg.click('[data-testid="hdr-group-analyse"]');
    await ribbonMode(pg, 'Icons');
    const chips = await pg.$$eval('.ribbon .cmd.locked .rb-lock', els => els.map(e => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom]; }));
    ok(chips.length > 1 && chips.every((c, i) => chips.every((d, j) => i === j || c[1] <= d[0] + 0.5 || d[1] <= c[0] + 0.5 || c[3] <= d[2] || d[3] <= c[2])), 'icons mode: the lock chips of adjacent locked buttons do not overlap (' + chips.length + ')');
    const btn = pg.locator('.ribbon .cmd.locked').first();
    ok(/dashed/.test(await btn.evaluate(e => getComputedStyle(e).outlineStyle)), 'a locked ribbon button has a dashed outline');
    await btn.focus(); await pg.keyboard.press('Tab'); await pg.keyboard.press('Shift+Tab');
    await pg.waitForSelector('.wq-tipbubble', { timeout: 4000 }).catch(() => {});
    ok(/is not in your edition. Your edition is Lite/.test(await pg.locator('.wq-tipbubble').first().textContent().catch(() => '')), 'keyboard focus on a locked button shows the tip (the edition you have and the one that includes it)');
    await ctx.close();
  }
  { // Standard: the palette opens the locked screen for a locked window
    const { ctx, pg } = await open('standard');
    await pg.keyboard.press('Control+k');
    await pg.waitForSelector('[data-testid="wq-palette-input"]'); await pg.fill('[data-testid="wq-palette-input"]', 'funding');
    await pg.waitForSelector('[data-testid="wq-pal-row-open:F64"]');
    ok(/Pro/.test(await pg.textContent('[data-testid="wq-pal-lock-open:F64"]')) && await pg.getAttribute('[data-testid="wq-pal-row-open:F64"]', 'aria-disabled') === null, 'palette: the locked row shows the lock word and stays enabled');
    await pg.keyboard.press('Enter');
    await pg.waitForSelector('[data-testid="ws-edition-locked"]', { timeout: 15000 });
    ok(true, 'palette: Enter opens the locked screen');
    await ctx.close();
  }
  { // Free Viewer: Save stays visible, aria-disabled, the reason is its title, a click stores nothing
    const { ctx, pg } = await open('viewer');
    await pg.getByTestId('hdr-group-schedule').click();
    await pg.getByTestId('hdr-item-gantt').click();
    const sv = pg.locator('[data-testid="wq-save"]');
    ok(await sv.getAttribute('aria-disabled') === 'true' && /Free Viewer cannot save. Turn on progress entry/.test(await sv.getAttribute('title')), 'Free Viewer: Save is aria-disabled with the reason');
    const n = await pg.evaluate(() => (window.__wsApp.state.projRows || []).length);
    await sv.click({ force: true }); await pg.waitForTimeout(500);
    ok(n === await pg.evaluate(() => (window.__wsApp.state.projRows || []).length), 'Free Viewer: a click on Save stores nothing');
    await ctx.close();
  }
  { // blocked storage: F37 says the edition is kept for this session only
    const { ctx, pg } = await open('open', "const s = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'airl.edition.v1' && window.__block) throw new Error('blocked'); return s.call(this, k, v); };");
    await pg.evaluate(() => { window.__block = true; window.__wsApp.wsOpen('F37'); });
    await pg.click('[data-testid="tab-viewer"]');
    await pg.waitForSelector('[data-testid="f37-edsel-edition"]', { timeout: 15000 });
    ok(await pg.locator('[data-testid="f37-ed-held"]').count() === 0, 'storage works: no warning');
    await pg.selectOption('[data-testid="f37-edsel-edition"]', 'lite');
    await pg.waitForSelector('[data-testid="f37-ed-held"]', { timeout: 5000 });
    ok(/Edition setting could not be saved. It is kept for this session only./.test(await pg.textContent('[data-testid="f37-ed-held"]')), 'blocked storage: the user is told the edition is kept for this session only');
    await ctx.close();
  }
}
ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
await b.close();
console.log(`\ntest-edition-gating-ui: ${fails} failed`);
process.exit(fails ? 1 : 0);
