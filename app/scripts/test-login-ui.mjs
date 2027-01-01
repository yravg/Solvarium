// E-05 UI smoke: the login gate on a project whose organisation has users, in the workspace harness (dev server, UI_URL), on the synthetic Riverside organisation (no client data).
// Admin sets a passphrase in F74; the gate asks on opening: wrong passphrase (text error, field keeps focus), right passphrase, summary row and role, a viewer, "Open as viewer",
// a user with no access, Cancel to Projects home, and a project without users that opens as before.
// Usage: UI_URL=http://localhost:33517 node scripts/test-login-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33517';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const browser = await chromium.launch();
const errors = [];
const sel = (id) => '[data-testid="' + id + '"]';

async function start() {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  await pg.goto(BASE + '/ws-harness.html?f=F74');
  await pg.waitForSelector('[data-ws-harness] .c11', { timeout: 30000 });
  return pg;
}
const hideWindow = (pg, on) => pg.evaluate((h) => { const w = document.querySelector('[data-ws-harness]'); if (w) w.style.display = h ? 'none' : ''; }, on);
const openProject = (pg) => pg.evaluate(() => window.__wsApp.setState({ tab: 'dash' }));
const home = (pg) => pg.evaluate(() => window.__wsApp.setState({ tab: 'projects' }));

try {
  console.log('Admin sets a passphrase');
  const pg = await start();
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'projects' }));
  // a project without users opens as before
  await openProject(pg); await pg.waitForTimeout(400);
  ok(await pg.locator(sel('login-gate')).count() === 0, 'a project without users opens with no prompt');
  await home(pg);
  await pg.click(sel('f74-demo')); await pg.waitForSelector(sel('f74-user-u1'));
  ok(/None/.test(await pg.innerText(sel('f74-pass-u2'))), 'a user has no passphrase to start with');
  await pg.selectOption(sel('f74-pw-user'), 'u2');
  await pg.fill(sel('f74-pw-in'), 'short');
  await pg.click(sel('f74-pw-set'));
  ok(/at least 8/.test(await pg.innerText(sel('f74-msg'))), 'a short passphrase is refused in text: ' + await pg.innerText(sel('f74-msg')));
  await pg.fill(sel('f74-pw-in'), 'correct horse');
  await pg.click(sel('f74-pw-set'));
  await pg.waitForFunction(() => /Set/.test((document.querySelector('[data-testid="f74-pass-u2"]') || {}).innerText || ''));
  ok(!(await pg.evaluate(() => JSON.stringify(window.__wsApp.project.ext.F74.org).includes('correct horse'))), 'the passphrase itself is not stored');
  ok(await pg.evaluate(() => !!window.__wsApp.project.ext.F74.org.users.find(u => u.id === 'u2').pass.h), 'the salted hash is');
  eq(await pg.inputValue(sel('f74-pw-in')), '', 'the field is emptied after Set');
  await pg.close();

  console.log('The gate on opening');
  const p2 = await start();
  await home(p2);
  await p2.click(sel('f74-demo')); await p2.waitForSelector(sel('f74-user-u1'));
  await p2.selectOption(sel('f74-pw-user'), 'u2'); await p2.fill(sel('f74-pw-in'), 'correct horse'); await p2.click(sel('f74-pw-set'));
  await p2.waitForFunction(() => /Set/.test((document.querySelector('[data-testid="f74-pass-u2"]') || {}).innerText || ''));
  await hideWindow(p2, true); await openProject(p2);
  await p2.waitForSelector(sel('login-gate'));
  ok(/Sign in to/.test(await p2.innerText('#login-title')), 'the dialog names the project: ' + await p2.innerText('#login-title'));
  const opts = await p2.$$eval(sel('login-user') + ' option', o => o.map(x => x.textContent));
  eq(opts, ['Ana Silva (Admin)', 'Ben Okoro (Planner)', 'Chen Wei (Viewer)', 'Dewi Putri (Planner)', 'Eko Prasetyo (Viewer)'], 'every user is listed with the role');
  ok(await p2.locator(sel('login-pass')).count() === 0 && /no passphrase/.test(await p2.innerText(sel('login-nopass'))), 'a user without a passphrase has no field, and the hint says why');
  ok(/this device only/.test(await p2.innerText(sel('login-gate'))), 'the dialog says it is a gate on this device');
  await p2.selectOption(sel('login-user'), 'u2');
  ok(await p2.locator(sel('login-pass')).count() === 1, 'the field appears for a user that has a passphrase');
  await p2.fill(sel('login-pass'), 'wrongone');
  await p2.press(sel('login-pass'), 'Enter'); // Sign in is the default action on Enter
  await p2.waitForSelector(sel('login-err'));
  ok(/does not match Ben Okoro/.test(await p2.innerText(sel('login-err'))) && (await p2.getAttribute(sel('login-err'), 'role')) === 'alert', 'a wrong passphrase is an alert in text: ' + await p2.innerText(sel('login-err')));
  eq(await p2.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-testid')), 'login-pass', 'the field keeps focus');
  ok(await p2.getAttribute(sel('login-pass'), 'aria-invalid') === 'true', 'and is marked invalid');
  eq(await p2.evaluate(() => window.__wsApi.role()), 'planner', 'nothing was signed in (the role did not change)');
  await p2.fill(sel('login-pass'), 'correct horse'); await p2.click(sel('login-submit'));
  await p2.waitForSelector(sel('login-row'));
  ok(await p2.locator(sel('login-gate')).count() === 0, 'the right passphrase closes the gate');
  eq((await p2.innerText(sel('login-who'))).replace(/\s+/g, ' '), 'Ben Okoro · Planner', 'the summary row names the user and role');
  const lv = await p2.$$eval('[data-testid^="login-lv-"]', e => e.map(x => x.textContent));
  eq(lv, ['Dates: write', 'Costs: write', 'Progress: write', 'Notes: write'], 'and the four field-group levels');
  ok(await p2.locator(sel('viewer-banner')).count() === 0, 'a planner sees no viewer banner');
  eq(await p2.evaluate(() => JSON.stringify(window.__wsApp.project.ext.F74.org.audit.map(r => r.action).filter(a => /pass/.test(a)))), '["passphrase-set"]', 'the passphrase set is in the audit; the sign-in writes nothing to the project');

  // switch user -> the gate again; a viewer
  await p2.click(sel('login-switch'));
  await p2.waitForSelector(sel('login-gate'));
  await p2.selectOption(sel('login-user'), 'u3');
  await p2.click(sel('login-submit'));
  await p2.waitForSelector(sel('login-row'));
  eq((await p2.innerText(sel('login-who'))).replace(/\s+/g, ' '), 'Chen Wei · Viewer', 'Chen Wei signs in by name (no passphrase set)');
  await p2.waitForSelector(sel('viewer-banner'));
  ok(await p2.locator(sel('viewer-banner')).count() === 1, 'a viewer gets the existing read-only banner');
  eq((await p2.innerText(sel('viewer-banner'))).replace(/\s+/g, ' ').trim(), 'Signed in as Chen Wei (Viewer). Changes are off.', 'it names the signed-in viewer');
  ok(await p2.locator(sel('viewer-banner') + ' svg').count() === 1, 'with the lock');
  ok(/5 users/.test(await p2.innerText(sel('ws-sb-users'))) && /F74 Users and rights/.test(await p2.innerText(sel('ws-sb-users'))), 'the status bar shows the user count and where rights come from: ' + await p2.innerText(sel('ws-sb-users')));
  eq(await p2.evaluate(() => window.__wsApi.role()), 'viewer', 'and every write is refused (api.role)');
  ok(/Costs: none/.test(await p2.innerText(sel('login-row'))), 'the row shows what the grants leave out: ' + (await p2.innerText(sel('login-row'))).replace(/\s+/g, ' '));

  // sign out -> Projects home, role restored
  await p2.click(sel('login-out'));
  await p2.waitForFunction(() => window.__wsApp.state.tab === 'projects');
  eq(await p2.evaluate(() => window.__wsApi.role()), 'planner', 'sign out puts the role back');
  ok(await p2.locator(sel('login-gate')).count() === 0, 'Projects home shows no gate');

  // open it again: Cancel goes to Projects home, Open as viewer opens read-only
  await openProject(p2); await p2.waitForSelector(sel('login-gate'));
  await p2.click(sel('login-cancel'));
  await p2.waitForFunction(() => window.__wsApp.state.tab === 'projects');
  ok(await p2.locator(sel('login-gate')).count() === 0, 'Cancel closes the project: back to Projects home, not opened signed-out');
  await openProject(p2); await p2.waitForSelector(sel('login-gate'));
  await p2.keyboard.press('Escape');
  await p2.waitForFunction(() => window.__wsApp.state.tab === 'projects');
  ok(true, 'Escape cancels too');
  await openProject(p2); await p2.waitForSelector(sel('login-gate'));
  await p2.click(sel('login-viewer'));
  await p2.waitForSelector(sel('login-row'));
  await p2.waitForSelector(sel('viewer-banner'));
  ok(/Viewer \(not signed in\)/.test(await p2.innerText(sel('login-who'))) && await p2.locator(sel('viewer-banner')).count() === 1, 'Open as viewer opens read-only');
  ok(/You are a viewer/.test(await p2.innerText(sel('viewer-banner'))), 'with the anonymous banner, no name');
  eq(await p2.evaluate(() => window.__wsApi.role()), 'viewer', 'and writes are refused');
  await p2.click(sel('login-switch')); await p2.waitForSelector(sel('login-gate'));

  // no access to any node: Sign in is off, the reason is text, the user is still listed
  await p2.evaluate(() => {
    const a = window.__wsApp, o = a.project.ext.F74.org, nodes = [...new Set(a.project.activities.map(x => x.wbs || ''))];
    window.__nodes = nodes; window.__org0 = o;
  });
  await p2.evaluate(() => {
    const a = window.__wsApp, o = window.__org0, org = { ...o, grants: [...o.grants, ...window.__nodes.map(n => ({ user: 'u5', node: n, group: '*', level: 'none' }))] };
    a.wsSetExt('F74', { ...a.project.ext.F74, org }, 'test');
  });
  await p2.selectOption(sel('login-user'), 'u5');
  ok(await p2.isDisabled(sel('login-submit')), 'a user with no access to any node cannot sign in');
  ok(/Eko Prasetyo has no access to .*Ask an Admin/.test(await p2.innerText(sel('login-err'))), 'the reason is visible text: ' + await p2.innerText(sel('login-err')));
  ok((await p2.$$eval(sel('login-user') + ' option', o => o.map(x => x.textContent))).some(t => /Eko Prasetyo/.test(t)), 'the user is still listed');
  ok(await p2.locator(sel('login-submit') + '.locked').count() === 1, 'the locked Sign in looks locked');
  await p2.close();

  console.log('Admin recovery and the F74 form');
  const p3 = await start();
  await home(p3);
  await p3.click(sel('f74-demo')); await p3.waitForSelector(sel('f74-user-u1'));
  await p3.selectOption(sel('f74-by'), 'u2'); // acting as a planner
  ok(await p3.isDisabled(sel('f74-pw-set')) && await p3.isDisabled(sel('f74-pw-in')), 'only an Admin sets a passphrase: the form is off for a planner');
  await p3.selectOption(sel('f74-by'), 'u1');
  await p3.selectOption(sel('f74-pw-user'), 'u3'); await p3.fill(sel('f74-pw-in'), 'viewer pass 1'); await p3.click(sel('f74-pw-set'));
  await p3.waitForFunction(() => /Set/.test((document.querySelector('[data-testid="f74-pass-u3"]') || {}).innerText || ''));
  ok(!(await p3.isDisabled(sel('f74-pw-clear'))), 'Clear is on once a passphrase is set');
  await p3.click(sel('f74-pw-clear'));
  await p3.waitForFunction(() => /None/.test((document.querySelector('[data-testid="f74-pass-u3"]') || {}).innerText || ''));
  ok(true, 'an Admin clears it: the user is picked by name again');
  const bad = await p3.evaluate(() => [...document.querySelectorAll('[data-testid="f74-pw"] button[data-testid], [data-testid="f74-pw"] input[data-testid], [data-testid="f74-pw"] select[data-testid]')].filter(e => !(e.getAttribute('data-tip') && e.getAttribute('title'))).map(e => e.getAttribute('data-testid')));
  eq(bad, [], 'every control of the form has a hover tip');
  await p3.close();
} finally {
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
  await browser.close();
}
console.log(`\ntest-login-ui: ${fails} failed`);
process.exit(fails ? 1 : 0);
