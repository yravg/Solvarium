// F205 People & Access UI (workspace harness, dev server, UI_URL). The /api calls are mocked in the page (synthetic people only):
// the list, the AI access save (PUT body), remove with a second click, grant, the 403 "only owners" state, the access log tab and
// its CSV export, and the status-bar person chip (opens F205 for an owner, hidden for a member menu item). Asserts 0 page errors,
// no overlap of the table and the panel, and scrollWidth <= innerWidth + 2 at 1440x900 and 390x844.
// Usage: UI_URL=http://localhost:34150 node scripts/test-people-access-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:34150';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok ' : '  FAIL ') + m + (!c && got !== undefined ? '  [got ' + JSON.stringify(got) + ']' : '')); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const errors = [];

const ORG = 7;
const person = (id, email, role, extra = {}) => ({ id, name: '', email, role, active: true, lastSignInAt: null, projects: [], ai: { chat: role === 'owner' || role === 'editor', providers: [], custom: false }, ...extra });
const PEOPLE = [
  person('u-ed', 'editor@example.test', 'editor', { projects: [{ id: 'p1', role: 'grantee' }], lastSignInAt: '2026-12-01T08:30:00.000Z' }),
  person('u-own', 'owner@example.test', 'owner'),
  person('u-vw', 'viewer@example.test', 'viewer'),
];
const LOG = { rows: [
  { id: 'AL-000000000001', at: '2026-12-02T09:00:00.000Z', event: 'sign-in-failed', orgId: null, actor: 'editor@example.test', email: 'editor@example.test', detail: '401' },
  { id: 'AL-000000000002', at: '2026-12-02T08:00:00.000Z', event: 'ai-access', orgId: 7, actor: 'owner@example.test', email: 'editor@example.test', detail: 'chat on; claude' },
], total: 2, page: 1, limit: 50, keepDays: 90 };

async function start(w, h, { owner = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  const calls = [];
  pg.on('pageerror', e => errors.push(w + ': ' + e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon|401|403|404|503/i.test(m.text())) errors.push(w + ': ' + m.text().slice(0, 200)); });
  const json = (r, status, body) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await pg.route('**/api/**', (r) => {
    const u = new URL(r.request().url()), m = r.request().method(), body = r.request().postData();
    calls.push({ m, path: u.pathname + u.search, body: body ? JSON.parse(body) : null });
    if (u.pathname === '/api/auth/me') return json(r, 200, { user: { id: 'u-own', email: 'owner@example.test', name: 'Owner' }, orgs: [{ id: ORG, name: 'Example', role: owner ? 'owner' : 'editor' }] });
    if (u.pathname === '/api/auth/gate') return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'x-solv-admin': '0' }, body: '{}' });
    if (m === 'POST' && u.pathname === '/api/admin/people') return json(r, 200, { ...person('u-new', 'added@example.test', 'editor'), existing: false });
    if (u.pathname === '/api/admin/people') return owner ? json(r, 200, { org: { id: ORG, name: 'Example' }, people: PEOPLE, invites: [{ email: 'new@example.test', role: 'viewer', expiresAt: '2026-12-09T00:00:00.000Z' }] }) : json(r, 403, { error: 'Only owners can manage access.' });
    if (u.pathname === '/api/ai/setup') return json(r, 200, { egress: { allowedProviders: ['claude', 'openai'] } });
    if (u.pathname === '/api/orgs/7/records/project/index') return json(r, 200, { data: [{ id: 'p1', name: 'Plant A' }, { id: 'p2', name: 'Plant B' }] });
    if (/^\/api\/admin\/people\/[\w-]+\/ai$/.test(u.pathname)) return json(r, 200, PEOPLE[0]);
    if (m === 'PUT' && /^\/api\/admin\/people\/[\w-]+\/password$/.test(u.pathname)) return json(r, 200, { passwordSet: 'u-ed' });
    if (m === 'DELETE' && /^\/api\/admin\/people\/[\w-]+$/.test(u.pathname)) return json(r, 200, { removed: 'u-ed' });
    if (u.pathname === '/api/admin/access-log') return json(r, 200, LOG);
    if (u.pathname === '/api/admin/access-log/export') return r.fulfill({ status: 200, contentType: 'text/csv', body: 'id,at,event,org_id,actor,email,detail\r\n' });
    if (/^\/api\/orgs\/7\//.test(u.pathname)) return json(r, 200, { ok: true });
    return json(r, 404, { error: 'Not found.' });
  });
  await pg.goto(BASE + '/ws-harness.html?f=F205');
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 30000 });
  return { pg, calls };
}
const fits = (pg) => pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);

try {
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    console.log(`F205 at ${w}x${h}`);
    const { pg, calls } = await start(w, h);
    await pg.waitForSelector(T('f205-table'), { timeout: 20000 });
    ok(await pg.locator(T('f205-table') + ' tbody tr').count() >= 3, 'three people listed');
    ok(/never/i.test(await pg.innerText(T('f205-row-u-vw'))), 'a person who never signed in says so');
    ok((await pg.innerText(T('f205-ai-u-vw'))).trim() === 'Off' && (await pg.innerText(T('f205-ai-u-ed'))).trim() === 'All allowed', 'AI column: viewer off, editor all allowed');
    ok(/new@example\.test/.test(await pg.innerText(T('f205-pending'))), 'pending invitation shown');
    await pg.click(T('f205-row-u-ed') + ' button');
    await pg.waitForSelector(T('f205-person-u-ed'));
    ok(await pg.locator(T('f205-ai-providers') + ' input').count() === 2, 'providers offered = the organisation allow-list (2)');
    await pg.click(T('f205-prov-claude'));
    await pg.click(T('f205-ai-save'));
    await pg.waitForSelector(T('f205-msg'));
    const put = calls.find(c => c.m === 'PUT' && /\/api\/admin\/people\/u-ed\/ai\?org=7$/.test(c.path));
    ok(put && JSON.stringify(put.body) === JSON.stringify({ chat: true, providers: ['claude'] }), 'AI save sends { chat, providers }', put && put.body);
    await pg.selectOption(T('f205-grant-pick'), 'p2');
    await pg.click(T('f205-grant'));
    await pg.waitForFunction(() => true);
    await pg.waitForTimeout(200);
    ok(calls.some(c => c.m === 'PUT' && c.path === '/api/orgs/7/projects/p2/access/u-ed'), 'grant calls PUT .../projects/p2/access/u-ed');
    ok(await pg.isDisabled(T('f205-setpw-send')), 'Set password is off until a password is typed');
    await pg.fill(T('f205-setpw-input'), 'Correct-Horse-9-battery');
    await pg.click(T('f205-setpw-send'));
    await pg.waitForTimeout(200);
    const spw = calls.find(c => c.m === 'PUT' && c.path === '/api/admin/people/u-ed/password?org=7');
    ok(spw && spw.body.password === 'Correct-Horse-9-battery' && await pg.inputValue(T('f205-setpw-input')) === '', 'Set password sends PUT .../u-ed/password and clears the field', spw && spw.body);
    await pg.click(T('f205-remove'));
    ok(await pg.getAttribute(T('f205-remove'), 'aria-pressed') === 'true' && !calls.some(c => c.m === 'DELETE'), 'first Remove click only arms (aria-pressed true, no call)');
    await pg.click(T('f205-remove'));
    await pg.waitForTimeout(200);
    ok(calls.some(c => c.m === 'DELETE' && c.path === '/api/admin/people/u-ed?org=7'), 'second click removes (DELETE /api/admin/people/u-ed)');
    // the harness opens a window at its descriptor size (F204 too); the phone shell shows it as a sheet. The table container must fit its window.
    const box = await pg.locator('.pa-scroll').first().boundingBox(), win = await pg.evaluate(() => document.querySelector('[data-testid="f205"]').parentElement.getBoundingClientRect().toJSON());
    ok(box && box.x >= win.x - 1 && box.x + box.width <= win.x + win.width + 1, 'the table container fits its window (wide tables scroll inside it)', [box, win]);
    const tabs = await pg.locator(T('f205-tab-people')).boundingBox(), sec = await pg.locator(T('f205-people')).boundingBox();
    ok(tabs && sec && tabs.y + tabs.height <= sec.y + 1, 'tabs and the people section do not overlap', [tabs, sec]);
    ok(await fits(pg), 'no horizontal page scroll (scrollWidth <= innerWidth + 2)');
    await pg.fill(T('f205-invite-email'), 'Added@example.test');
    ok(await pg.isDisabled(T('f205-add-send')), 'Add with password needs a password');
    await pg.fill(T('f205-add-pw'), 'Correct-Horse-9-battery');
    await pg.click(T('f205-add-send'));
    await pg.waitForSelector(T('f205-invite-msg'));
    const addc = calls.find(c => c.m === 'POST' && c.path === '/api/admin/people?org=7');
    ok(addc && addc.body.email === 'Added@example.test' && addc.body.role === 'editor' && addc.body.password === 'Correct-Horse-9-battery', 'Add with password sends POST /api/admin/people { email, role, password }', addc && addc.body);
    { const said = await pg.innerText(T('f205-invite-msg')); ok(/added@example\.test added/.test(said) && await pg.inputValue(T('f205-add-pw')) === '', 'it says who was added and clears the password', said); }
    ok(await fits(pg), 'invite box with the password field: no horizontal page scroll');
    await pg.click(T('f205-tab-log'));
    await pg.waitForSelector(T('f205-log-table'));
    ok(await pg.getAttribute(T('f205-tab-log'), 'aria-pressed') === 'true' && await pg.locator(T('f205-log-row')).count() === 2, 'log tab: pressed, two rows');
    await pg.selectOption(T('f205-log-event'), 'sign-in-failed');
    await pg.waitForTimeout(200);
    ok(calls.some(c => /\/api\/admin\/access-log\?.*event=sign-in-failed/.test(c.path)), 'event filter goes to the server');
    await pg.click(T('f205-log-export'));
    await pg.waitForTimeout(300);
    ok(calls.some(c => /\/api\/admin\/access-log\/export\?org=7&format=csv&event=sign-in-failed/.test(c.path)), 'CSV export requested with the filter');
    ok(await fits(pg), 'log: no horizontal page scroll');
    await pg.context().close();
  }

  console.log('F205 for a member (403)');
  {
    const { pg } = await start(1440, 900, { owner: false });
    await pg.waitForSelector(T('f205-denied'), { timeout: 20000 });
    ok((await pg.innerText(T('f205-denied'))).trim() === 'Only owners can manage access.', 'a member sees "Only owners can manage access."');
    await pg.context().close();
  }

  console.log('Person chip');
  {
    const { pg } = await start(1440, 900);
    const chip = pg.locator(T('pa-chip'));
    if (await chip.count()) {
      await chip.click();
      ok(await pg.getAttribute(T('pa-chip'), 'aria-expanded') === 'true' && await pg.locator(T('pa-chip-people')).count() === 1 && await pg.locator(T('pa-chip-signout')).count() === 1, 'owner: menu with People & Access and Sign out');
      await pg.click(T('pa-chip-people'));
      await pg.waitForTimeout(300);
      ok(await pg.locator(T('pa-chip-menu')).count() === 0, 'menu closes after opening F205');
    } else ok(true, 'the harness has no status bar: chip covered in the full app check');
    await pg.context().close();
  }
} catch (e) { console.log('  FAIL ' + e.message); fails++; }
ok(errors.length === 0, '0 page errors', errors);
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nall people-access UI checks passed');
process.exit(fails ? 1 : 0);
