// test:trial (T-15-02 / T-15-03): the 14-day trial. Pure logic (workspace/logic/trial.js), the client role store with an
// expired trial, the EN / ID strings, and the sign-up route on the real server (in-memory database, random port).
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { TRIAL_DAYS, daysLeft, isExpired, isPaid, trialState, showTrialShelf, TRIAL_BANNER_SNOOZE_MS, nextTrialBannerSnooze, trialBannerSnoozed, readTrialBannerSnooze, writeTrialBannerSnooze, TRIAL_BANNER_SNOOZE_KEY } from '../src/workspace/logic/trial.js';
import { getRole, setRole, setTrial, getTrial, trialExpired, roleFromMe, trialFromMe } from '../src/projects/role.js';
import { cannotEditReason } from '../src/workspace/logic/appOps.js';
import { ROUTES } from '../src/workspace/logic/hostedApi.js';
import en from '../src/i18n/en.js';
import id from '../src/i18n/id.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const DAY = 86400000;
const T0 = Date.parse('2026-10-05T09:00:00Z');

console.log('trial.js');
{
  ok(TRIAL_DAYS === 14, 'a trial lasts 14 days');
  const end = new Date(T0 + 14 * DAY).toISOString();
  ok(daysLeft(end, T0) === 14, 'on day 0 fourteen days are left');
  ok(daysLeft(end, T0 + 13 * DAY + 3600000) === 1, 'an hour into the last day: 1 day left (rounded up, never 0 while it runs)');
  ok(daysLeft(end, T0 + 14 * DAY) === 0 && daysLeft(end, T0 + 20 * DAY) === 0, 'at the end and after it: 0, never negative');
  ok(daysLeft(null, T0) === null && daysLeft('garbage', T0) === null, 'no date or a bad date: null');
  ok(!isExpired(end, T0 + 13 * DAY) && isExpired(end, T0 + 14 * DAY) && !isExpired(null, T0), 'isExpired turns true at the end date; no date never expires');
  ok(isPaid({ plan: 'plus' }) && isPaid({ plan: 'pro' }) && isPaid({ plan: 'team' }) && !isPaid({ plan: 'free' }) && !isPaid({}), 'plus, pro and team are paid plans, free and unknown are not');
  const live = trialState({ plan: 'free', trialEndsAt: end }, T0 + 2 * DAY);
  ok(live.state === 'trial' && live.daysLeft === 12 && live.endsAt === end, 'a free organisation inside its trial: state trial, 12 days left');
  ok(trialState({ plan: 'free', trialEndsAt: end }, T0 + 15 * DAY).state === 'expired', 'past the end on a free plan: expired');
  ok(trialState({ plan: 'pro', trialEndsAt: end }, T0 + 15 * DAY).state === 'paid', 'a paid plan is never on trial or expired, whatever the date');
  ok(trialState({ plan: 'free' }, T0).state === 'none' && trialState(null, T0).state === 'none', 'no trial date (an older organisation) or no organisation: none');
  ok(trialState({ plan: 'free', trialEndsAt: end, trial_ends_at: end }, T0).state === 'trial', 'the snake_case column name is read too');
  const org = { plan: 'free', trialEndsAt: end };
  ok(showTrialShelf(org, T0 + 2 * DAY) === true, 'the Trial projects shelf shows during the free trial');
  ok(showTrialShelf({ state: 'trial', daysLeft: 12, endsAt: end }) === true, 'the shelf also reads the trial state the header already holds');
  ok(!showTrialShelf(org, T0 + 15 * DAY) && !showTrialShelf({ plan: 'pro', trialEndsAt: end }, T0) && !showTrialShelf({ plan: 'free' }, T0) && !showTrialShelf(null, T0) && !showTrialShelf({ state: 'expired', daysLeft: 0, endsAt: end }) && !showTrialShelf({ state: 'paid', daysLeft: null, endsAt: null }) && !showTrialShelf({ state: 'none', daysLeft: null, endsAt: null }), 'paid, expired, and no-trial accounts hide the shelf');
  ok(TRIAL_BANNER_SNOOZE_MS === 5 * 60 * 1000, 'the expired-trial banner reappears after 5 minutes');
  ok(nextTrialBannerSnooze(T0) === T0 + TRIAL_BANNER_SNOOZE_MS, 'dismiss stores now + 5 minutes');
  ok(trialBannerSnoozed(T0 + TRIAL_BANNER_SNOOZE_MS, T0) && !trialBannerSnoozed(T0 + TRIAL_BANNER_SNOOZE_MS, T0 + TRIAL_BANNER_SNOOZE_MS) && !trialBannerSnoozed(0, T0), 'snoozed while before the deadline, visible at and after it');
  const bag = new Map();
  const store = { getItem: (k) => (bag.has(k) ? bag.get(k) : null), setItem: (k, v) => bag.set(k, String(v)), removeItem: (k) => bag.delete(k) };
  writeTrialBannerSnooze(T0 + 1000, store);
  ok(bag.get(TRIAL_BANNER_SNOOZE_KEY) === String(T0 + 1000) && readTrialBannerSnooze(store) === T0 + 1000, 'session store keeps the snooze deadline');
  writeTrialBannerSnooze(0, store);
  ok(!bag.has(TRIAL_BANNER_SNOOZE_KEY) && readTrialBannerSnooze(store) === 0, 'clearing the snooze removes the key');
}

console.log('role store');
{
  const end = new Date(T0 + 14 * DAY).toISOString();
  const me = { user: { id: 'u' }, orgs: [{ id: 1, name: 'A', role: 'owner', plan: 'free', trialEndsAt: end }, { id: 2, name: 'B', role: 'editor', plan: 'pro', trialEndsAt: null }] };
  ok(roleFromMe(me, 1) === 'owner' && roleFromMe(me, 2) === 'editor', 'roleFromMe still reads the role of the chosen organisation');
  ok(trialFromMe(me, 1, T0).state === 'trial' && trialFromMe(me, 2, T0 + 30 * DAY).state === 'paid' && trialFromMe(null, 1, T0).state === 'none', 'trialFromMe reads the plan and trial date of the chosen organisation');
  setRole('owner'); setTrial(trialState({ plan: 'free', trialEndsAt: end }, T0));
  ok(getRole() === 'owner' && !trialExpired() && getTrial().daysLeft === 14, 'inside the trial the owner keeps the owner role');
  setTrial(trialState({ plan: 'free', trialEndsAt: end }, T0 + 20 * DAY));
  ok(trialExpired() && getRole() === 'viewer', 'after the trial the effective role is viewer (the existing read-only mechanism)');
  ok(/trial/i.test(cannotEditReason()) && /expired|ended/i.test(cannotEditReason()), 'the refusal reason names the expired trial: ' + cannotEditReason());
  setTrial(trialState({ plan: 'pro', trialEndsAt: end }, T0 + 20 * DAY));
  ok(!trialExpired() && getRole() === 'owner', 'paying restores the role');
  setTrial(trialState(null, T0));
  ok(cannotEditReason() === en['ws.cmd.reason_viewer'] || /Viewer/i.test(cannotEditReason()), 'without a trial the reason is the viewer one');
}

console.log('strings');
{
  const keys = Object.keys(en).filter(k => k.startsWith('trial.'));
  ok(keys.length >= 10, keys.length + ' trial.* strings in English');
  ok(keys.every(k => typeof id[k] === 'string' && id[k]), 'every trial.* string exists in Indonesian');
  ok(Object.keys(id).filter(k => k.startsWith('trial.')).every(k => en[k]), 'no Indonesian trial.* string without its English twin');
  ok(/\{n\}/.test(en['trial.chip']) && /\{n\}/.test(id['trial.chip']), 'the header chip takes the day count {n}');
  ok(['auth.signup_title', 'auth.password', 'auth.org_name', 'auth.start_trial', 'auth.have_account', 'auth.no_account'].every(k => en[k] && id[k]), 'the sign-up form strings exist in both languages');
}

console.log('routes');
{
  const list = ROUTES.map(r => r.method + ' ' + r.path);
  ok(list.includes('POST /api/auth/signup') && list.includes('POST /api/auth/login'), 'ROUTES lists the sign-up and the password sign-in routes');
}

console.log('server: sign-up creates the user, the organisation and a 14-day trial');
let clock = T0;
const mailer = memoryMailer();
const db = await openTestDb();
const srv = createServer(createApp({ db, mailer, now: () => clock }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, session) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie') || '', session: (/sm_session=([^;]+)/.exec(res.headers.get('set-cookie') || '') || [])[1] };
};
try {
  ok((await db.columns('accounts')).includes('trial_ends_at') && (await db.columns('users')).includes('password_hash'), 'migration 019 adds accounts.trial_ends_at and users.password_hash');
  const bad = await call('POST', '/api/auth/signup', { email: 'nope', password: 'longenough1', orgName: 'X' });
  ok(bad.status === 400, 'a bad email is refused (400)');
  ok((await call('POST', '/api/auth/signup', { email: 'ana@example.com', password: 'short', orgName: 'X' })).status === 400, 'a password that misses the rule is refused (400)');
  ok((await call('POST', '/api/auth/signup', { email: 'ana@example.com', password: 'Longenough1x', orgName: '' })).status === 400, 'a missing organisation name is refused (400)');
  const a = await call('POST', '/api/auth/signup', { email: 'Ana@Example.com', password: 'Longenough1x', orgName: 'Riverside Builders', name: 'Ana' });
  ok(a.status === 200 && a.body.user && a.body.user.email === 'ana@example.com' && !!a.session, 'sign-up answers the user and a session cookie (the user lands in the app)');
  ok(/HttpOnly/.test(a.cookie) && /SameSite=Lax/.test(a.cookie), 'the cookie is HttpOnly and SameSite=Lax like the link sign-in');
  const org = a.body.orgs && a.body.orgs[0];
  ok(org && org.name === 'Riverside Builders' && org.role === 'owner', 'the new user owns the new organisation');
  ok(org && org.plan === 'free' && org.trialEndsAt === new Date(T0 + 14 * DAY).toISOString(), 'the organisation carries plan free and trialEndsAt = now + 14 days: ' + (org && org.trialEndsAt));
  const me = await call('GET', '/api/auth/me', null, a.session);
  ok(me.status === 200 && me.body.orgs[0].trialEndsAt === org.trialEndsAt && me.body.orgs[0].plan === 'free', '/api/auth/me carries plan and trialEndsAt on every organisation (what the header chip reads)');
  const row = await db.get('SELECT password_hash FROM users WHERE email = ?', 'ana@example.com');
  ok(row && row.password_hash && !row.password_hash.includes('Longenough1x'), 'the password is stored only as a salted hash');
  ok((await call('POST', '/api/auth/signup', { email: 'ana@example.com', password: 'Longenough2x', orgName: 'Again' })).status === 409, 'the same email cannot sign up twice (409)');

  console.log('server: password sign-in and the link still work');
  const l = await call('POST', '/api/auth/login', { email: 'ANA@example.com', password: 'Longenough1x' });
  ok(l.status === 200 && !!l.session && l.body.orgs[0].trialEndsAt === org.trialEndsAt, 'email + password signs in and answers the same payload');
  ok((await call('POST', '/api/auth/login', { email: 'ana@example.com', password: 'wrong-wrong' })).status === 401, 'a wrong password is refused (401)');
  ok((await call('POST', '/api/auth/login', { email: 'nobody@example.com', password: 'Longenough1x' })).status === 401, 'an unknown email gets the same 401 (no account leak)');
  await call('POST', '/api/auth/link', { email: 'ana@example.com' });
  const m = [...mailer.outbox].reverse().find(x => x.to === 'ana@example.com'), t = m && /signin=([\w-]+)/.exec(m.text);
  const viaLink = await call('POST', '/api/auth/signin', { token: t ? t[1] : '' });
  ok(viaLink.status === 200 && viaLink.body.user.id === a.body.user.id, 'the magic link still signs the same user in');
  const legacy = await call('POST', '/api/orgs', { name: 'Older org' }, a.session);
  ok(legacy.status === 200 && (await call('GET', '/api/auth/me', null, a.session)).body.orgs.find(o => o.id === legacy.body.id).trialEndsAt === null, 'an organisation created from the menu has no trial date (state none, no chip)');

  console.log('server: after 14 days the trial is expired and the organisation is read-only');
  clock = T0 + 15 * DAY;
  const later = (await call('GET', '/api/auth/me', null, a.session)).body.orgs.find(o => o.id === org.id);
  ok(trialState(later, clock).state === 'expired', 'the client computes expired from the payload 15 days later');
  const put = await call('PUT', `/api/orgs/${org.id}/records/project/p1`, { data: { name: 'x' } }, a.session);
  ok(put.status === 403 && /trial/i.test(put.body.error), 'the server refuses a record write after the trial with a reason naming the trial: ' + put.body.error);
  ok((await call('GET', `/api/orgs/${org.id}/records/project`, null, a.session)).status === 200, 'reading records still works (viewing projects)');
  const paidPut = await call('PUT', `/api/orgs/${legacy.body.id}/records/project/p1`, { data: { name: 'x' } }, a.session);
  ok(paidPut.status === 200, 'an organisation without a trial date is not affected');
} finally {
  srv.close();
  await db.close();
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exitCode = fails ? 1 : 0; // no process.exit: it can abort libuv on Windows while handles close (UV_HANDLE_CLOSING)
