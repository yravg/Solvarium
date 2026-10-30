// SchedMate API accounts (T-10-01): /health and register, sign-in, sign-out, organisations, invites and roles
// over real HTTP on a throwaway in-memory database. The server listens on a random port and is closed before
// exit. Usage: npm run test:server-auth
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { migrate } from '../../server/db/migrate.mjs';
import { createApp, VERSION, COMMIT } from '../../server/index.mjs';
import { buildInfo } from '../buildinfo.mjs';
import { memoryMailer } from '../../server/auth.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

console.log('schema');
{
  const db = await openTestDb();
  const tables = await db.tables();
  ok(['users', 'members', 'invites', 'sessions', 'magic_links', 'login_codes', 'password_resets', 'accounts'].every(t => tables.includes(t)), 'a fresh database migrates users, members, invites, sessions, links, codes and resets beside the accounts (organisations)');
  ok((await migrate(db)).length === 0, 'migrating again applies nothing');
  const cols = (t) => db.columns(t);
  ok((await Promise.all(['members', 'invites'].map(cols))).every(c => c.includes('account_id')), 'membership and invites are keyed by account_id (the organisation id)');
  await db.close();
}

const mailer = memoryMailer();
const db = await openTestDb();
const srv = createServer(createApp({ db, mailer }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, session) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie') || '' };
};
const linkFrom = (to, key) => { const m = [...mailer.outbox].reverse().find(x => x.to === to); const t = m && new RegExp(key + '=([\\w-]+)').exec(m.text); return t ? t[1] : ''; };
const signIn = async (email, name) => {
  await call('POST', '/api/auth/link', { email });
  const r = await call('POST', '/api/auth/signin', { token: linkFrom(email.toLowerCase(), 'signin'), name });
  return { ...r, session: (/sm_session=([^;]+)/.exec(r.cookie) || [])[1] };
};

try {
  console.log('health');
  const h = await call('GET', '/health');
  ok(h.status === 200 && h.body.ok && h.body.version === VERSION, '/health returns the app version ' + VERSION);
  ok(h.body.commit === COMMIT && /^\w{1,7}$/.test(COMMIT), '/health returns the deployed commit ' + COMMIT);
  ok(buildInfo({ SCHEDMATE_COMMIT: 'abcdef0123456' }).commit === 'abcdef0' && buildInfo({ GITHUB_SHA: '1234567890' }).commit === '1234567', 'CI sets the commit through SCHEDMATE_COMMIT or GITHUB_SHA');

  console.log('register, sign in, sign out');
  ok((await call('POST', '/api/auth/link', { email: 'not-an-email' })).status === 400, 'a bad email is refused');
  const a = await signIn('Ana@Example.com', 'Ana');
  ok(a.status === 200 && a.body.user.email === 'ana@example.com' && !!a.session, 'a new user registers through the emailed link and gets a session cookie');
  ok(/HttpOnly/.test(a.cookie) && /SameSite=Lax/.test(a.cookie), 'the session cookie is HttpOnly and SameSite=Lax');
  ok(!(await db.all('SELECT token_hash FROM sessions')).some(r => r.token_hash === a.session), 'the database stores only a hash of the session token');
  ok((await call('POST', '/api/auth/signin', { token: linkFrom('ana@example.com', 'signin') })).status === 401, 'a sign-in link works only once');
  ok((await call('GET', '/api/auth/me', null, a.session)).body.user.name === 'Ana', '/me returns the signed-in user');
  ok((await call('GET', '/api/auth/me')).status === 401, '/me without a session is refused');
  // login-page step 6: the 6-digit code the same e-mail carries is the default way in
  const codeOf = (to) => { const m = [...mailer.outbox].reverse().find(x => x.to === to && /sign-in code/i.test(x.subject)); return m && /code: (\d{6})/.exec(m.text)[1]; };
  {
    await call('POST', '/api/auth/link', { email: 'ana@example.com' });
    const code = codeOf('ana@example.com');
    ok(/^\d{6}$/.test(code || ''), 'the sign-in e-mail carries a 6-digit code');
    ok((await call('POST', '/api/auth/code', { email: 'ana@example.com', code: '000000' === code ? '111111' : '000000' })).status === 401, 'a wrong code is refused');
    ok((await db.all('SELECT attempts FROM login_codes WHERE email = ?', 'ana@example.com'))[0].attempts === 1, 'the wrong try is counted on the row');
    const c = await call('POST', '/api/auth/code', { email: 'Ana@Example.com', code });
    const cs = (/sm_session=([^;]+)/.exec(c.cookie) || [])[1];
    ok(c.status === 200 && c.body.user.email === 'ana@example.com' && !!cs, 'the right code signs in (e-mail case ignored) and sets the cookie');
    ok((await db.all('SELECT 1 AS n FROM login_codes WHERE email = ?', 'ana@example.com')).length === 0, 'the code is burnt after use');
    ok((await call('POST', '/api/auth/code', { email: 'ana@example.com', code })).status === 401, 'the same code cannot be used twice');
    await call('POST', '/api/auth/link', { email: 'ana@example.com' });
    await db.run('UPDATE login_codes SET expires_at = ? WHERE email = ?', '2000-01-01T00:00:00.000Z', 'ana@example.com');
    ok((await call('POST', '/api/auth/code', { email: 'ana@example.com', code: codeOf('ana@example.com') })).status === 401, 'an expired code is refused');
    await call('POST', '/api/auth/link', { email: 'ana@example.com' });
    await db.run('UPDATE login_codes SET attempts = 5 WHERE email = ?', 'ana@example.com');
    ok((await call('POST', '/api/auth/code', { email: 'ana@example.com', code: codeOf('ana@example.com') })).status === 401, 'a code with 5 wrong tries is burnt even when the right one is typed');
    ok((await call('POST', '/api/auth/code', { email: 'not-an-email', code: '123456' })).status === 400, 'a bad email is refused before any lookup');
  }
  // login-page step 3: the front door (Caddyfile.accounts forward_auth) asks /gate; x-solv-admin follows SCHEDMATE_ADMIN_EMAILS
  const gate = (url, session) => fetch(url + '/api/auth/gate', { headers: session ? { authorization: 'Bearer ' + session } : {} });
  const g0 = await gate(base), g1 = await gate(base, a.session);
  ok(g0.status === 401 && g1.status === 200 && g1.headers.get('x-solv-admin') === '0', '/gate: 401 without a session, 200 with one, not an admin by default');
  const adm = createServer(createApp({ db, mailer, admins: [' ANA@example.com '] }));
  await new Promise(r => adm.listen(0, '127.0.0.1', r));
  try { ok((await gate(`http://127.0.0.1:${adm.address().port}`, a.session)).headers.get('x-solv-admin') === '1', '/gate: x-solv-admin 1 for an e-mail in SCHEDMATE_ADMIN_EMAILS (case and spaces ignored)'); }
  finally { adm.close(); }

  console.log('invite-only sign-up (SCHEDMATE_SIGNUP=invite, the AUTH_MODE=accounts default)');
  {
    const iv = createServer(createApp({ db, mailer, admins: ['boss@example.com'], signup: 'invite' }));
    await new Promise(r => iv.listen(0, '127.0.0.1', r));
    const ivBase = `http://127.0.0.1:${iv.address().port}`;
    const post = async (p, body, session) => { const r = await fetch(ivBase + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
    try {
      const s1 = await post('/api/auth/signup', { email: 'stranger@example.com', password: 'longenough1', orgName: 'X' });
      ok(s1.status === 403 && /invitation/i.test(s1.body.error), 'a stranger cannot sign up: 403 with the invitation sentence');
      const sent = mailer.outbox.length;
      ok((await post('/api/auth/link', { email: 'stranger@example.com' })).body.sent === true && mailer.outbox.length === sent, 'a link request for a stranger answers the same but sends no mail');
      ok((await post('/api/auth/signup', { email: 'Boss@example.com', password: 'longenough1', orgName: 'Boss Ltd' })).status === 200, 'an instance admin (SCHEDMATE_ADMIN_EMAILS) may sign up and gets an organisation');
      await post('/api/auth/link', { email: 'ana@example.com' });
      const ana = await post('/api/auth/signin', { token: linkFrom('ana@example.com', 'signin') });
      ok(ana.status === 200, 'an existing user still signs in with a link');
      const bl = await fetch(ivBase + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'boss@example.com', password: 'longenough1' }) });
      const boss = { status: bl.status, body: await bl.json() }, bossSession = (/sm_session=([^;]+)/.exec(bl.headers.get('set-cookie') || '') || [])[1];
      ok(boss.status === 200 && !!bossSession, 'the admin signs in with the password');
      ok((await post('/api/orgs/' + boss.body.orgs[0].id + '/invites', { email: 'newbie@example.com', role: 'editor' }, bossSession)).status === 200, 'the admin invites a new member');
      ok(((await post('/api/auth/signup', { email: 'newbie@example.com', password: 'longenough1', orgName: 'Own' })).body.error || '').startsWith('You have an invite'), 'an invitee trying sign-up is told to use the e-mailed link');
      await post('/api/auth/link', { email: 'newbie@example.com' });
      const nb = await post('/api/auth/signin', { token: linkFrom('newbie@example.com', 'signin'), name: 'Newbie' });
      ok(nb.status === 200 && nb.body.user.email === 'newbie@example.com', 'an invited e-mail gets its sign-in link and its account');
      ok((await post('/api/auth/signup', { email: 'newbie2@example.com', password: 'longenough1', orgName: 'Y' })).status === 403, 'an invite for one e-mail opens nothing for another');
    } finally { iv.close(); }
  }

  console.log('password reset and Google sign-in');
  {
    const pw = 'pwuser@example.com';
    await signIn(pw, 'Pw'); // the user must exist; the sign-in itself is not under test here
    const resetOf = (to) => { const m = [...mailer.outbox].reverse().find(x => x.to === to && /password/i.test(x.subject)); const t = m && /reset=([\w-]+)/.exec(m.text); return t ? t[1] : ''; };
    const before = mailer.outbox.length;
    ok((await call('POST', '/api/auth/password/reset', { email: 'nobody@example.com' })).body.sent === true && mailer.outbox.length === before, 'a reset for an unknown address answers the same and sends no mail');
    ok((await call('POST', '/api/auth/password/reset', { email: pw })).body.sent === true, 'a reset for a real address answers');
    const t1 = resetOf(pw);
    ok(/^[\w-]{20,}$/.test(t1), 'the reset mail carries a token');
    ok((await call('POST', '/api/auth/password/set', { token: 'nope', password: 'newpass-123' })).status === 401, 'a bad reset token is refused');
    ok((await call('POST', '/api/auth/password/set', { token: t1, password: 'short' })).status === 400, 'a short password is refused');
    const set1 = await call('POST', '/api/auth/password/set', { token: t1, password: 'newpass-123' });
    ok(set1.status === 200 && !!set1.cookie && !!set1.body.user, 'the token sets the password and signs the user in');
    ok((await call('POST', '/api/auth/password/set', { token: t1, password: 'another-123' })).status === 401, 'the reset token works once');
    ok((await call('POST', '/api/auth/login', { email: pw, password: 'newpass-123' })).status === 200, 'the new password signs in');
    await call('POST', '/api/auth/password/reset', { email: pw });
    const t2 = resetOf(pw);
    ok((await call('POST', '/api/auth/password/set', { token: t2, password: 'third-pass-1' })).status === 200, 'a second reset works');
    ok((await call('POST', '/api/auth/login', { email: pw, password: 'newpass-123' })).status === 401, 'the replaced password no longer signs in');
    ok((await db.all('SELECT 1 AS n FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.email = ?', pw)).length === 1, 'the reset ends the other sessions (only the fresh one is left)');

    ok((await call('GET', '/api/auth/config')).body.google === false, 'Google is off without a client id');
    ok((await call('GET', '/api/auth/google/start')).status === 501, 'the Google start answers 501 when it is not configured');
    const g = createServer(createApp({ db, mailer, googleClientId: 'gid.apps.googleusercontent.com', googleClientSecret: 'gsec' }));
    await new Promise(r => g.listen(0, '127.0.0.1', r));
    const gb = `http://127.0.0.1:${g.address().port}`;
    try {
      ok((await (await fetch(gb + '/api/auth/config')).json()).google === true, 'Google is on with a client id');
      const st = await fetch(gb + '/api/auth/google/start');
      const sj = await st.json();
      const stateCookie = (/sm_gstate=([^;]+)/.exec(st.headers.get('set-cookie') || '') || [])[1];
      ok(st.status === 200 && /accounts\.google\.com/.test(sj.url) && /client_id=gid/.test(sj.url) && /redirect_uri=/.test(sj.url) && !!stateCookie, 'start returns the consent URL and sets the state cookie');
      const cb = await fetch(gb + '/api/auth/google/callback?code=x&state=' + stateCookie, { redirect: 'manual' });
      ok(cb.status === 302 && /^\/login\?gerr=/.test(cb.headers.get('location') || ''), 'a callback without Google is sent back to the login page with a reason');
    } finally { g.close(); }
  }

  console.log('organisations, invites, roles');
  const org = (await call('POST', '/api/orgs', { name: 'Riverside Builders' }, a.session)).body;
  ok(org.id && org.role === 'owner', 'the creator owns the new organisation');
  const inv = await call('POST', `/api/orgs/${org.id}/invites`, { email: 'bo@example.com', role: 'viewer' }, a.session);
  ok(inv.status === 200 && mailer.outbox.some(m => m.to === 'bo@example.com' && /invite=/.test(m.text)), 'the owner invites a second email; the invite is mailed');
  const inviteToken = linkFrom('bo@example.com', 'invite');
  const b = await signIn('bo@example.com', 'Bo');
  const c = await signIn('cy@example.com', 'Cy');
  ok((await call('POST', '/api/invites/accept', { token: inviteToken }, c.session)).status === 403, 'another user cannot use the invite');
  const acc = await call('POST', '/api/invites/accept', { token: inviteToken }, b.session);
  ok(acc.status === 200 && acc.body.id === org.id && acc.body.role === 'viewer', 'the invited user joins the same organisation as a viewer');
  ok((await call('GET', '/api/auth/me', null, b.session)).body.orgs.some(o => o.id === org.id), 'the invited user sees the organisation');
  ok((await call('POST', `/api/orgs/${org.id}/invites`, { email: 'x@example.com' }, b.session)).status === 403, 'a viewer cannot invite');
  ok((await call('GET', `/api/orgs/${org.id}/members`, null, c.session)).status === 404, 'an outsider gets "not found" for the member list');
  const promote = await call('PUT', `/api/orgs/${org.id}/members/${b.body.user.id}`, { role: 'editor' }, a.session);
  ok(promote.status === 200 && promote.body.role === 'editor', 'the owner changes a member role');
  ok((await call('PUT', `/api/orgs/${org.id}/members/${a.body.user.id}`, { role: 'viewer' }, a.session)).status === 409, 'the last owner cannot be demoted');

  const out = await call('POST', '/api/auth/signout', null, a.session);
  ok(out.status === 200 && /Max-Age=0/.test(out.cookie), 'sign-out clears the cookie');
  ok((await call('GET', '/api/auth/me', null, a.session)).status === 401, 'after sign-out the session no longer works');
  ok((await call('GET', '/nope')).status === 404 && (await call('DELETE', '/health')).status === 405, 'unknown routes 404, wrong methods 405');
} finally {
  await new Promise(r => srv.close(r));
  await db.close();
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exitCode = fails ? 1 : 0;
