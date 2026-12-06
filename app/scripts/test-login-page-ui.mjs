// The /login page (src/landing/LoginPage.jsx) against GET /api/auth/config, /api calls mocked in the page (dev server, UI_URL).
// mail: false (no MAIL_PROVIDER, e.g. the Tailscale desk) -> the password form first, no code, no e-mailed reset, no "use a code";
// mail: true -> the 6-digit code first, as before. Asserts 0 page errors and scrollWidth <= innerWidth + 2 at 1440x900 and 390x844.
// Usage: UI_URL=http://localhost:34150 node scripts/test-login-page-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:34150';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok ' : '  FAIL ') + m + (!c && got !== undefined ? '  [got ' + JSON.stringify(got) + ']' : '')); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();

async function open(w, h, mail) {
  const pg = await (await browser.newContext({ viewport: { width: w, height: h } })).newPage();
  const errors = [];
  pg.on('pageerror', e => errors.push(e.message));
  await pg.route('**/api/**', (r) => {
    const u = new URL(r.request().url());
    const json = (status, body) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (u.pathname === '/api/auth/config') return json(200, { google: false, mail });
    return json(401, { error: 'Sign in first.' });
  });
  await pg.goto(BASE + '/login');
  await pg.waitForSelector(T('signin-email'), { timeout: 30000 });
  await pg.waitForTimeout(300);
  return { pg, errors };
}

try {
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    console.log(`/login at ${w}x${h}`);
    const a = await open(w, h, false);
    await a.pg.waitForSelector(T('signin-password'), { timeout: 5000 }).catch(() => null);
    ok(await a.pg.isVisible(T('signin-password')), 'no mail: the password field shows first');
    ok(!(await a.pg.isVisible(T('login-use-code'))) && !(await a.pg.isVisible(T('login-forgot'))), 'no mail: no "use a code" and no e-mailed reset');
    ok(!(await a.pg.$('.lg-back')), 'no mail: no back arrow on the first form');
    ok(a.errors.length === 0, '0 page errors', a.errors);
    ok(await a.pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), 'no horizontal page scroll');
    await a.pg.context().close();
    const b = await open(w, h, true);
    ok(!(await b.pg.isVisible(T('signin-password'))) && await b.pg.isVisible(T('login-use-password')), 'mail on: the code form first, password one click away');
    ok(b.errors.length === 0, 'mail on: 0 page errors', b.errors);
    await b.pg.context().close();
  }
} catch (e) { console.log('  FAIL ' + e.message.split('\n')[0]); fails++; }
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nall login page checks passed');
process.exit(fails ? 1 : 0);
