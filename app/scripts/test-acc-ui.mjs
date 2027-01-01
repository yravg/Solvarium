// Access and edition switches UI smoke (G-15, E-02, E-05, I-06) in the workspace harness (dev server, UI_URL). Synthetic data only; the server calls are mocked in the page.
//   G-15  F37 Free edition: "Count milestones against the cap" checkbox, helper text, stored value.
//   E-02  F97 "When the key expires" select: options, helper with the recommendation, stored value.
//   E-05  login gate: Device gate / Server accounts radios, the e-mail + password form against a mocked /api/auth/*, a refused account, the choice kept.
//   I-06  F67 Web tab: Access codes / Product users radios (users disabled without a product server), the publish body carries auth and no code.
// Usage: UI_URL=http://localhost:33147 node scripts/test-acc-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33147';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok ' : '  FAIL ') + m + (!c && got !== undefined ? '  [got ' + JSON.stringify(got) + ']' : '')); if (!c) fails++; };
const browser = await chromium.launch();
const errors = [];
const T = (id) => '[data-testid="' + id + '"]';

async function start(url, prepare) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon|401|503/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  await prepare?.(pg);
  await pg.goto(BASE + url);
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 30000 });
  return pg;
}
const stored = (pg, key) => pg.evaluate((k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } }, key);

try {
  console.log('G-15 milestones against the cap (F37)');
  {
    const pg = await start('/ws-harness.html?f=F37');
    await pg.click(T('tab-viewer'), { timeout: 20000 });
    await pg.waitForSelector(T('f37-edsel'));
    ok(await pg.locator(T('f37-edsel-ms')).count() === 0, 'the checkbox is only offered for the Free edition');
    await pg.selectOption(T('f37-edsel-edition'), 'free');
    await pg.waitForSelector(T('f37-edsel-ms'));
    ok(await pg.isChecked(T('f37-edsel-ms')), 'default today: milestones count');
    const help0 = await pg.innerText(T('f37-edsel-ms-help'));
    ok(/Recommended: off/i.test(help0) && /milestone/i.test(help0), 'the helper says what is counted and what is recommended', help0);
    ok(await pg.getAttribute(T('f37-edsel-ms'), 'aria-describedby') === 'f37-edsel-ms-help', 'the helper is tied to the checkbox for screen readers');
    await pg.focus(T('f37-edsel-ms')); await pg.keyboard.press('Space');
    ok(!(await pg.isChecked(T('f37-edsel-ms'))), 'Space toggles it (keyboard operable)');
    ok((await stored(pg, 'airl.edition.v1') || {}).countMilestones === false, 'the choice is stored with the edition record');
    ok(/work activities|milestones? (are )?not/i.test(await pg.innerText(T('f37-edsel-ms-help'))), 'the helper follows the choice');
    await pg.context().close();
  }

  console.log('E-02 on expiry (F97)');
  {
    const pg = await start('/ws-harness.html?f=F97');
    await pg.waitForSelector(T('f97-onexpiry'), { timeout: 20000 });
    const opts = await pg.$$eval(T('f97-onexpiry') + ' option', o => o.map(x => x.value));
    ok(JSON.stringify(opts) === JSON.stringify(['keep', 'readonly', 'grace', 'block']), 'four behaviours offered', opts);
    ok(await pg.inputValue(T('f97-onexpiry')) === 'keep', 'default = today (keep working)');
    ok(/Recommended/i.test(await pg.innerText(T('f97-onexpiry-help'))), 'the helper names the recommendation');
    await pg.focus(T('f97-onexpiry')); await pg.selectOption(T('f97-onexpiry'), 'grace');
    ok((await stored(pg, 'airl.edition.v1') || {}).onExpiry === 'grace', 'the choice is stored with the edition record');
    await pg.waitForFunction(() => /14/.test((document.querySelector('[data-testid="f97-onexpiry-help"]') || {}).innerText || ''), null, { timeout: 5000 });
    ok(/14/.test(await pg.innerText(T('f97-onexpiry-help'))), 'the grace helper states the 14 days');
    await pg.context().close();
  }

  console.log('E-05 login gate switch (Device gate / Server accounts)');
  {
    let signedOut = 0;
    const pg = await start('/ws-harness.html?f=F74', async page => {
      await page.route('**/healthz', route => route.fulfill({ json: { authEnabled: true } }));
      await page.route('**/api/auth/me', route => route.fulfill({ json: { signedIn: false } }));
      await page.route('**/api/auth/signout', route => {
        signedOut++;
        return route.fulfill({ json: {} });
      });
      await page.route('**/api/auth/login', route => {
        const { email, password } = route.request().postDataJSON();
        return password === 'right-pass-1'
          ? route.fulfill({ json: { user: { email } } })
          : route.fulfill({ status: 401, json: { error: 'Wrong email or password.' } });
      });
    });
    await pg.evaluate(() => window.__wsApp.setState({ tab: 'projects' }));
    await pg.click(T('f74-demo')); await pg.waitForSelector(T('f74-user-u1'));
    await pg.evaluate(() => { const w = document.querySelector('[data-ws-harness]'); if (w) w.style.display = 'none'; window.__wsApp.setState({ tab: 'dash' }); });
    await pg.waitForSelector(T('login-gate'));
    ok(await pg.isChecked(T('login-mode-device')), 'default today: Device gate');
    ok(await pg.locator(T('login-user')).count() === 1, 'the device gate lists the project users');
    const h0 = await pg.innerText(T('login-mode-help'));
    ok(/Recommended/i.test(h0) && /device/i.test(h0), 'the helper says what the mode does and the recommendation', h0);
    await pg.focus(T('login-mode-server')); await pg.keyboard.press('Space');
    await pg.waitForSelector(T('login-email'));
    ok(await pg.isChecked(T('login-mode-server')) && await pg.locator(T('login-user')).count() === 0, 'Server accounts: e-mail + password replace the name list');
    ok(/Recommended: Server accounts/i.test(await pg.innerText(T('login-mode-help'))), 'a server answers here: the helper recommends Server accounts');
    const onTid = () => pg.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-testid'));
    ok(await onTid() === 'login-mode-server', 'the focus stays on the radio after the switch (the new fields do not steal it)', await onTid());
    await pg.keyboard.press('ArrowLeft'); await pg.waitForSelector(T('login-user'));
    ok(await pg.isChecked(T('login-mode-device')) && await onTid() === 'login-mode-device', 'the arrow key goes back to Device gate and keeps the focus on the radio', await onTid());
    await pg.keyboard.press('ArrowRight'); await pg.waitForSelector(T('login-email'));
    await pg.fill(T('login-email'), 'nobody@example.com'); await pg.fill(T('login-pass'), 'right-pass-1'); await pg.click(T('login-submit'));
    await pg.waitForSelector(T('login-err'));
    ok(/not a user of/i.test(await pg.innerText(T('login-err'))) && signedOut === 1, 'a server account that is not a project user is refused in text and its session ended');
    await pg.fill(T('login-email'), 'ben@riverside.example'); await pg.fill(T('login-pass'), 'wrong'); await pg.click(T('login-submit'));
    await pg.waitForFunction(() => /did not accept/i.test((document.querySelector('[data-testid="login-err"]') || {}).innerText || ''));
    ok(true, 'a wrong password is refused in text');
    ok((await pg.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-testid'))) === 'login-pass', 'focus returns to the password field');
    await pg.fill(T('login-pass'), 'right-pass-1'); await pg.click(T('login-submit'));
    await pg.waitForSelector(T('login-gate'), { state: 'detached', timeout: 10000 });
    ok(true, 'the right e-mail and password open the project');
    ok(await pg.evaluate(() => /Ben Okoro/.test(document.body.innerText)), 'the rights are those of the matching project user (Ben Okoro)');
    await pg.context().close();
  }

  console.log('I-06 web viewer sign-in switch (F67)');
  {
    const pg = await start('/ws-harness.html?f=F67&props=' + encodeURIComponent(JSON.stringify({ tab: 'web' })));
    let body = null;
    await pg.route('**/api/web-viewer', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sites: [], productUsers: false }) }));
    await pg.route('**/api/web-viewer/*', r => { if (r.request().method() === 'PUT') { body = JSON.parse(r.request().postData() || '{}'); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sites: [], productUsers: true, saved: 'x' }) }); } else r.continue(); });
    await pg.reload(); await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 30000 });
    await pg.waitForSelector(T('f67-new'), { timeout: 20000 }); await pg.click(T('f67-new'));
    await pg.waitForSelector(T('f67-hv-auth'), { timeout: 20000 });
    ok(await pg.isChecked(T('f67-hv-auth-codes')) && await pg.isDisabled(T('f67-hv-auth-users')), 'no product server: Access codes, Product users disabled');
    const h = await pg.innerText(T('f67-hv-auth-help'));
    ok(/Recommended: Access codes/i.test(h) && /SCHEDMATE_API_URL/.test(h), 'the helper says why and what is recommended', h);
    await pg.context().close();

    const p2 = await start('/ws-harness.html?f=F67&props=' + encodeURIComponent(JSON.stringify({ tab: 'web' })));
    await p2.route('**/api/web-viewer', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sites: [], productUsers: true }) }));
    await p2.route('**/api/web-viewer/*', r => { if (r.request().method() === 'PUT') { body = JSON.parse(r.request().postData() || '{}'); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sites: [], productUsers: true, saved: 'x' }) }); } else r.continue(); });
    await p2.reload(); await p2.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 30000 });
    await p2.waitForSelector(T('f67-new'), { timeout: 20000 }); await p2.click(T('f67-new'));
    await p2.waitForSelector(T('f67-hv-auth'), { timeout: 20000 });
    ok(await p2.isChecked(T('f67-hv-auth-codes')) && !(await p2.isDisabled(T('f67-hv-auth-users'))), 'hosted: Access codes stays the default (today), Product users is offered');
    ok(/Recommended: Product users/i.test(await p2.innerText(T('f67-hv-auth-help'))), 'the helper recommends Product users');
    await p2.focus(T('f67-hv-auth-users')); await p2.keyboard.press('Space');
    await p2.waitForSelector('input[data-testid^="f67-hv-mail-"]');
    ok(await p2.isChecked(T('f67-hv-auth-users')), 'Space on Product users switches to the e-mail column (keyboard)');
    const mail = await p2.locator('input[data-testid^="f67-hv-mail-"]').first();
    await mail.fill('ann@example.com');
    ok(await p2.locator('input[data-testid^="f67-hv-code-"]').count() === 0, 'no access-code column in users mode');
    await p2.click(T('f67-hv-publish'));
    await p2.waitForFunction(() => true); await p2.waitForTimeout(500);
    ok(body && body.auth === 'users' && body.users.length === 1 && body.users[0].user === 'ann@example.com' && !body.users[0].password, 'the publish body carries auth "users", the e-mail and no code', body && { auth: body.auth, users: body.users });
    await p2.focus(T('f67-hv-auth-codes')); await p2.keyboard.press('Space');
    await p2.waitForSelector('input[data-testid^="f67-hv-code-"]');
    ok(await p2.isChecked(T('f67-hv-auth-codes')), 'switching back to Access codes shows the code column (keyboard)');
    await p2.context().close();
  }
  ok(errors.length === 0, 'no page errors (' + errors.length + ')', errors.slice(0, 3));
} finally {
  await browser.close();
}
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
