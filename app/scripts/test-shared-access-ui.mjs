// EXT-009 real-browser proof of the shared People & Access (F205) and Feedback inbox (F204) against a REAL accounts API (no mocks):
// the owner signs in on /login with e-mail + password; People & Access as admin: Add person -> passcode shown once -> New passcode
// (a fresh one); a top person signs in with that passcode and sees one line and no edit buttons, and the admin routes answer 403;
// Feedback button -> Send -> Inbox -> Open -> Mark In progress (claim) -> Mark Fixed with a commit. Asserts 0 page errors, 0 console
// errors apart from the 401/403 answers this script asks for on purpose, no horizontal overflow, no overlap of the list and the
// Right pane; screenshots to SHOTS (default: the OS temp folder).
// Usage (a throwaway database with a synthetic project index; setup in docs/handoff/shared-access-feedback.md):
//   UI_URL=http://localhost:34133 OWNER_EMAIL=owner@proof.test OWNER_PASSWORD=... node scripts/test-shared-access-ui.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.UI_URL || 'http://localhost:34133';
const OWNER = { email: process.env.OWNER_EMAIL || 'owner@proof.test', password: process.env.OWNER_PASSWORD || '' };
const SHOTS = process.env.SHOTS || join(tmpdir(), 'solv-shared-access-shots');
const W = Number(process.env.VW || 1440), H = Number(process.env.VH || 900);
mkdirSync(SHOTS, { recursive: true });
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok ' : '  FAIL ') + m + (!c && got !== undefined ? '  [got ' + JSON.stringify(got) + ']' : '')); if (!c) fails++; };
const T = (id) => `[data-testid="${id}"]`;
const SHAPE = /^[abcdefghjkmnpqrstuvwxyz23456789]{12}$/;
const browser = await chromium.launch();
const pageErrors = [], consoleErrors = [];

async function context(label) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => pageErrors.push(label + ': ' + e.message));
  pg.on('console', m => { if (m.type() === 'error') consoleErrors.push({ label, text: m.text().slice(0, 240), url: (m.location() || {}).url || '' }); });
  return { ctx, pg };
}
async function signIn(pg, email, password) {
  await pg.goto(BASE + '/login');
  await pg.waitForSelector(T('login-page'));
  if (await pg.locator(T('login-use-password')).count()) await pg.click(T('login-use-password'));
  await pg.fill('input[type="email"]', email);
  await pg.fill('input[type="password"]', password);
  await pg.press('input[type="password"]', 'Enter');
  await pg.waitForFunction(() => !location.pathname.startsWith('/login'), null, { timeout: 20000 });
  return pg.evaluate(() => fetch('/api/auth/me', { credentials: 'same-origin' }).then(r => r.status));
}
async function openScreen(pg, id, testid) {
  await pg.goto(BASE + '/#tab=home&r=' + id);
  await pg.waitForSelector(T(testid), { timeout: 30000 });
  await pg.waitForTimeout(600);
}
const fits = (pg) => pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
const box = (pg, sel) => pg.locator(sel).first().boundingBox();
const overlap = (a, b) => !!(a && b && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height);
const api = (pg, method, path) => pg.evaluate(([m, p]) => fetch(p, { method: m, credentials: 'same-origin', headers: { 'content-type': 'application/json' } }).then(r => r.status), [method, path]);

try {
  // ---- owner
  const o = await context('owner');
  ok((await signIn(o.pg, OWNER.email, OWNER.password)) === 200, 'owner signs in on /login with e-mail + password, as before (/api/auth/me 200)');
  const org = await o.pg.evaluate(() => fetch('/api/auth/me').then(r => r.json()).then(d => d.orgs[0].id));
  const idx = await o.pg.evaluate((g) => fetch(`/api/orgs/${g}/records/project/index`, { credentials: 'same-origin' }).then(r => r.status), org);
  ok(idx === 200, 'the organisation has a project index (setup seeds a synthetic one: docs/handoff/shared-access-feedback.md)', idx);
  await openScreen(o.pg, 'F205', 'people-access');
  ok(await o.pg.locator(T('pa-add')).count() === 1, 'F205 as admin: Add person shown');
  const title = await o.pg.locator('[role="dialog"], .ws-win, [data-win]').filter({ has: o.pg.locator(T('people-access')) }).first().textContent().catch(() => '');
  ok(/F205/.test(title || '') || await o.pg.locator('text=F205').count() > 0, 'the window shows its screen number F205');
  await o.pg.screenshot({ path: join(SHOTS, '1-f205-admin.png') });

  const add = async (name, email, access) => {
    await o.pg.click(T('pa-add'));
    await o.pg.fill(T('pa-name'), name);
    await o.pg.fill(T('pa-emails'), email);
    await o.pg.selectOption(T('pa-access'), access);
    await o.pg.click(T('pa-save'));
    await o.pg.waitForSelector(T('pa-pass'), { timeout: 10000 });
    return (await o.pg.textContent(T('pa-pass'))).trim();
  };
  const pAna = await add('Ana Member', 'ana@proof.test', 'member');
  ok(SHAPE.test(pAna), 'Add person: the passcode is shown once, in the shared shape', pAna.length);
  await o.pg.screenshot({ path: join(SHOTS, '2-f205-passcode-once.png') });
  await o.pg.check(T('pa-proj-all')).catch(() => {});
  await o.pg.click(T('pa-save'));
  await o.pg.waitForFunction(() => /^Saved /.test((document.querySelector('[data-testid="pa-msg"]') || {}).textContent || ''), null, { timeout: 5000 }).catch(() => {});
  ok(/^Saved /.test(await o.pg.textContent(T('pa-msg')).catch(() => '')) && !(await o.pg.locator(T('pa-err')).count()), 'Save right after Add reaches the new person (no 404)', await o.pg.textContent(T('pa-err')).catch(() => ''));
  const pTom = await add('Tom Top', 'tom@proof.test', 'top');
  ok(SHAPE.test(pTom) && pTom !== pAna, 'a second person gets a different passcode');
  const users = await o.pg.evaluate((g) => fetch('/api/admin/users?org=' + g).then(r => r.json()), org);
  const tom = users.users.find(u => u.emails[0] === 'tom@proof.test');
  ok(tom && tom.access === 'top' && tom.role === 'editor', 'top is stored as the editor role', tom && tom.role);
  ok(!JSON.stringify(users).includes(pAna) && !JSON.stringify(users).includes(pTom), 'the list answer carries no passcode');
  await o.pg.click(T('pa-edit-' + tom.id));
  ok(await o.pg.locator(T('pa-pass')).count() === 0, 'opening the person again does not show the passcode again');
  await o.pg.click(T('pa-reset'));
  await o.pg.waitForSelector(T('pa-pass'));
  const pTom2 = (await o.pg.textContent(T('pa-pass'))).trim();
  ok(SHAPE.test(pTom2) && pTom2 !== pTom, 'New passcode: a fresh passcode, shown once');
  await o.pg.screenshot({ path: join(SHOTS, '3-f205-new-passcode.png') });
  const g1 = await fits(o.pg);
  ok(g1.sw <= g1.iw + 2, `F205: no horizontal overflow (${g1.sw} <= ${g1.iw} + 2)`);
  const tb = await box(o.pg, T('pa-table')), side = await box(o.pg, T('pa-side'));
  ok(tb && side && !overlap(tb, side), 'F205: the list and the Right pane do not overlap', { tb, side });

  // ---- non-admin (top) signs in with the server-made passcode
  const n = await context('top');
  ok((await signIn(n.pg, 'tom@proof.test', pTom2)) === 200, 'the top person signs in with the new passcode');
  ok((await signIn(await (await context('old')).pg, 'tom@proof.test', pTom).catch(() => 0)) !== 200, 'the replaced passcode no longer signs in');
  await openScreen(n.pg, 'F205', 'people-access');
  ok(await n.pg.locator(T('pa-not-admin')).count() === 1, 'F205 as non-admin: one line');
  const editButtons = await n.pg.locator(['pa-add', 'pa-save', 'pa-reset', 'pa-remove', 'pa-able', 'pa-copy-all', 'pa-copy-selected'].map(T).join(',')).count();
  ok(editButtons === 0, 'F205 as non-admin: no edit buttons', editButtons);
  await n.pg.screenshot({ path: join(SHOTS, '4-f205-non-admin.png') });
  ok((await api(n.pg, 'GET', '/api/admin/users?org=' + org)) === 403, 'non-admin: GET /api/admin/users 403');
  ok((await api(n.pg, 'POST', `/api/admin/users/${tom.id}/reset?org=${org}`)) === 403, 'non-admin: POST .../reset 403');
  ok((await api(n.pg, 'DELETE', `/api/admin/users/${tom.id}?org=${org}`)) === 403, 'non-admin: DELETE 403');
  await openScreen(n.pg, 'F204', 'feedback-inbox');
  ok(await n.pg.locator('[data-testid^="fb-set-"], ' + T('f204-export-csv')).count() === 0, 'F204 as non-admin: no Mark or export buttons');
  await n.pg.screenshot({ path: join(SHOTS, '5-f204-non-admin.png') });

  // ---- Feedback button -> inbox -> claim -> mark fixed (owner)
  await o.pg.goto(BASE + '/#tab=home');
  await o.pg.waitForSelector(T('fb-button'), { timeout: 30000 });
  await o.pg.click(T('fb-button'));
  await o.pg.fill(T('fb-text'), 'Proof note: the total is off');
  await o.pg.click(T('fb-send'));
  await o.pg.waitForSelector(T('fb-sent'), { timeout: 10000 });
  await o.pg.click(T('fb-open-inbox'));
  await o.pg.waitForSelector(T('feedback-inbox'), { timeout: 30000 });
  await o.pg.waitForSelector('[data-testid^="fb-open-FB-"]', { timeout: 10000 });
  const fid = (await o.pg.getAttribute('[data-testid^="fb-open-FB-"]', 'data-testid')).slice('fb-open-'.length);
  await o.pg.click(T('fb-open-' + fid));
  await o.pg.waitForFunction(() => /Proof note/.test((document.querySelector('[data-testid="fb-md"]') || {}).textContent || ''));
  await o.pg.fill(T('fb-note'), 'claimed by the proof run');
  await o.pg.click(T('fb-set-in_progress'));
  await o.pg.waitForFunction(() => /Marked In progress/.test((document.querySelector('[data-testid="fb-msg"]') || {}).textContent || ''));
  ok(true, 'claim: Mark In progress');
  await o.pg.fill(T('fb-note'), 'fixed in the proof run');
  await o.pg.fill(T('fb-commit'), 'abc1234');
  await o.pg.click(T('fb-set-fixed'));
  await o.pg.waitForFunction(() => /Marked Fixed/.test((document.querySelector('[data-testid="fb-msg"]') || {}).textContent || ''));
  const row = await o.pg.evaluate(([g, id]) => fetch('/api/feedback?org=' + g).then(r => r.json()).then(d => d.rows.find(x => x.id === id)), [org, fid]);
  ok(row && row.status === 'fixed' && row.commit === 'abc1234' && row.note === 'fixed in the proof run', 'Mark Fixed: stored with the commit and the note', row && row.status);
  await o.pg.click(T('fb-filter-fixed'));
  ok(await o.pg.waitForSelector(T('fb-open-' + fid), { timeout: 5000 }).then(() => true, () => false), 'the note is under Fixed');
  await o.pg.screenshot({ path: join(SHOTS, '6-f204-fixed.png') });
  const g2 = await fits(o.pg);
  ok(g2.sw <= g2.iw + 2, `F204: no horizontal overflow (${g2.sw} <= ${g2.iw} + 2)`);
} catch (e) {
  ok(false, 'flow: ' + e.message.split('\n')[0]);
} finally {
  await browser.close();
}
// the 401/403 this script asks for on purpose show as "Failed to load resource" console lines; anything else counts
// known before this work (docs/handoff/desk-signin.md): /api/agents/cli (no local agent CLI service here) and the per-person session
// record 404 of a fresh account; they are counted and listed apart, not hidden
const PRE = /\/api\/agents\/cli$|\/records\/session\/u\./;
const pre = consoleErrors.filter(c => PRE.test(c.url));
const unexpected = consoleErrors.filter(c => !PRE.test(c.url) && !/Failed to load resource: the server responded with a status of (401|403)/.test(c.text));
console.log(`  (console errors known before this work: ${pre.length}: ${[...new Set(pre.map(c => c.url.replace(/^https?:\/\/[^/]+/, '')))].join(', ')})`);
ok(pageErrors.length === 0, `0 page errors (${pageErrors.length})`, pageErrors.slice(0, 3));
ok(unexpected.length === 0, `0 unexpected console errors (${unexpected.length}; ${consoleErrors.length - unexpected.length} expected 401/403)`, unexpected.slice(0, 4));
console.log('screenshots: ' + SHOTS);
console.log(fails ? `\n${fails} check(s) failed` : '\nall shared access UI checks passed');
process.exit(fails ? 1 : 0);
