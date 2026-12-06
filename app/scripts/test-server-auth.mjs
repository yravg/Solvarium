// SchedMate API accounts (T-10-01): /health and register, sign-in, sign-out, organisations, invites and roles
// over real HTTP on a throwaway in-memory database. The server listens on a random port and is closed before
// exit. Usage: npm run test:server-auth
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { migrate } from '../../server/db/migrate.mjs';
import { createApp, VERSION, COMMIT } from '../../server/index.mjs';
import { buildInfo } from '../buildinfo.mjs';
import { hashPassword, memoryMailer } from '../../server/auth.mjs';
import { mailerFromEnv } from '../../server/mail.mjs';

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
      const s1 = await post('/api/auth/signup', { email: 'stranger@example.com', password: 'Longenough1x', orgName: 'X' });
      ok(s1.status === 403 && /invitation/i.test(s1.body.error), 'a stranger cannot sign up: 403 with the invitation sentence');
      const sent = mailer.outbox.length;
      ok((await post('/api/auth/link', { email: 'stranger@example.com' })).body.sent === true && mailer.outbox.length === sent, 'a link request for a stranger answers the same but sends no mail');
      ok((await post('/api/auth/signup', { email: 'Boss@example.com', password: 'Longenough1x', orgName: 'Boss Ltd' })).status === 200, 'an instance admin (SCHEDMATE_ADMIN_EMAILS) may sign up and gets an organisation');
      await post('/api/auth/link', { email: 'ana@example.com' });
      const ana = await post('/api/auth/signin', { token: linkFrom('ana@example.com', 'signin') });
      ok(ana.status === 200, 'an existing user still signs in with a link');
      const bl = await fetch(ivBase + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'boss@example.com', password: 'Longenough1x' }) });
      const boss = { status: bl.status, body: await bl.json() }, bossSession = (/sm_session=([^;]+)/.exec(bl.headers.get('set-cookie') || '') || [])[1];
      ok(boss.status === 200 && !!bossSession, 'the admin signs in with the password');
      ok((await post('/api/orgs/' + boss.body.orgs[0].id + '/invites', { email: 'newbie@example.com', role: 'editor' }, bossSession)).status === 200, 'the admin invites a new member');
      ok(((await post('/api/auth/signup', { email: 'newbie@example.com', password: 'Longenough1x', orgName: 'Own' })).body.error || '').startsWith('You have an invite'), 'an invitee trying sign-up is told to use the e-mailed link');
      await post('/api/auth/link', { email: 'newbie@example.com' });
      const nb = await post('/api/auth/signin', { token: linkFrom('newbie@example.com', 'signin'), name: 'Newbie' });
      ok(nb.status === 200 && nb.body.user.email === 'newbie@example.com', 'an invited e-mail gets its sign-in link and its account');
      ok((await post('/api/auth/signup', { email: 'newbie2@example.com', password: 'Longenough1x', orgName: 'Y' })).status === 403, 'an invite for one e-mail opens nothing for another');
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
    ok((await call('GET', '/api/auth/config')).body.mail === true, 'mail is on with a mailer');
    { const n = createServer(createApp({ db, mailer: mailerFromEnv({}, { log: () => {} }) })); await new Promise(r => n.listen(0, '127.0.0.1', r));
      try { ok((await (await fetch(`http://127.0.0.1:${n.address().port}/api/auth/config`)).json()).mail === false, 'no MAIL_PROVIDER: mail is off, the login page opens on the password'); } finally { n.close(); } }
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

  console.log('G43 admin: last login, resend, deactivate, password rule, SSO secret');
  {
    const rule = await import('../../server/passwordRule.mjs').catch(() => null);
    const accept = rule && rule.passwordAcceptable;
    ok(typeof accept === 'function'
      && accept('Abcdefgh1!') && accept('Longenough1x') && accept('correct horse battery') && accept('abcdefghijklmnop')
      && !accept('longenough1') && !accept('short') && !accept('abcdefghij') && !accept('Abcdefghij') && !accept('abcdefghijklmno'),
    'password rule accepts and rejects hand-picked strings');
    ok(rule && String(rule.PASSWORD_RULE || '').startsWith('ASSUMED:'), 'the password rule is marked ASSUMED');
    ok((await call('POST', '/api/auth/signup', { email: 'weak-rule@example.com', password: 'longenough1', orgName: 'Weak' })).status === 400, 'sign-up refuses two character classes');
    ok((await call('POST', '/api/auth/signup', { email: 'pass-phrase@example.com', password: 'correct horse battery', orgName: 'Phrase' })).status === 200, 'a passphrase of 16 or more characters is accepted');
    await db.run('UPDATE users SET password_hash = ?, last_login_at = NULL WHERE email = ?', hashPassword('short'), 'ana@example.com').catch(() => {});
    const stamped = await call('POST', '/api/auth/login', { email: 'ana@example.com', password: 'short' });
    const stampRow = await db.get('SELECT last_login_at FROM users WHERE email = ?', 'ana@example.com').catch(() => null);
    ok(stamped.status === 200 && stampRow && stampRow.last_login_at, 'an existing short password still signs in, and last login is set');
    const members = await call('GET', `/api/orgs/${org.id}/members`, null, a.session);
    ok(Array.isArray(members.body) && members.body.some(m => m.email === 'ana@example.com' && m.lastLoginAt), 'the member list shows last login');

    ok((await call('POST', `/api/orgs/${org.id}/members/${b.body.user.id}/deactivate`, {}, b.session)).status === 403, 'a non-admin cannot deactivate');
    ok((await call('POST', `/api/orgs/${org.id}/invites/resend`, { email: 'bo@example.com' }, a.session)).status === 409, 'resend refuses an accepted invite');
    const pend = await call('POST', `/api/orgs/${org.id}/invites`, { email: 'pat@example.com', role: 'viewer' }, a.session);
    const resent = await call('POST', `/api/orgs/${org.id}/invites/resend`, { email: 'pat@example.com' }, a.session);
    ok(pend.status === 200 && resent.status === 200 && resent.body.token && resent.body.token !== pend.body.token, 'resend mails a new token for a pending invite');
    ok((await call('POST', `/api/orgs/${org.id}/invites/resend`, { email: 'pat@example.com' }, b.session)).status === 403, 'an editor cannot resend');
    await db.run('UPDATE users SET password_hash = ? WHERE email = ?', hashPassword('Longenough1x'), 'bo@example.com');
    const off = await call('POST', `/api/orgs/${org.id}/members/${b.body.user.id}/deactivate`, {}, a.session);
    ok(off.status === 200 && off.body.deactivated === true, 'the owner deactivates a member');
    ok((await call('GET', '/api/auth/me', null, b.session)).status === 401, 'a deactivated member loses the open session');
    ok((await call('POST', '/api/auth/login', { email: 'bo@example.com', password: 'wrong-wrong' })).status === 401, 'a wrong password stays 401 when the account is deactivated');
    ok((await call('POST', '/api/auth/login', { email: 'bo@example.com', password: 'Longenough1x' })).status === 403, 'a deactivated member gets 403 on sign-in');
    const still = await call('GET', `/api/orgs/${org.id}/members`, null, a.session);
    ok(Array.isArray(still.body) && still.body.some(m => m.id === b.body.user.id && m.deactivatedAt), 'the member stays on the list, with history kept');
    const on = await call('POST', `/api/orgs/${org.id}/members/${b.body.user.id}/reactivate`, {}, a.session);
    const back = await call('POST', '/api/auth/login', { email: 'bo@example.com', password: 'Longenough1x' });
    ok(on.status === 200 && back.status === 200, 'reactivate lets them sign in again');
    b.session = (/sm_session=([^;]+)/.exec(back.cookie) || [])[1];
    const trail = await db.all("SELECT action, detail, message FROM audit_log WHERE account_id = ? AND action IN ('member-deactivate', 'member-reactivate', 'invite-resend')", org.id).catch(() => []);
    ok(trail.some(r => r.action === 'member-deactivate') && trail.some(r => r.action === 'invite-resend') && !JSON.stringify(trail).includes('Longenough1x'), 'deactivate and resend are in the audit trail, with no password');

    const idp = createServer((req, res) => {
      const origin = `http://127.0.0.1:${idp.address().port}`;
      if (req.url.startsWith('/.well-known/openid-configuration')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ issuer: origin, authorization_endpoint: origin + '/authorize', token_endpoint: origin + '/token', jwks_uri: origin + '/jwks' }));
      } else { res.writeHead(404); res.end('{}'); }
    });
    await new Promise(r => idp.listen(0, '127.0.0.1', r));
    const ssoSrv = createServer(createApp({ db, mailer, sso: { allowHttp: true } }));
    await new Promise(r => ssoSrv.listen(0, '127.0.0.1', r));
    const ssoBase = `http://127.0.0.1:${ssoSrv.address().port}`;
    const SECRET = 'oidc-secret-do-not-echo';
    const sc = async (method, path, body, session) => {
      const res = await fetch(ssoBase + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
      return { status: res.status, body: await res.json().catch(() => null) };
    };
    try {
      const issuer = `http://127.0.0.1:${idp.address().port}`;
      const put = await sc('PUT', `/api/orgs/${org.id}/sso`, { issuer, clientId: 'cid-1', clientSecret: SECRET, domains: ['example.com'] }, a.session);
      const got = await sc('GET', `/api/orgs/${org.id}/sso`, null, a.session);
      const dumped = JSON.stringify(put.body) + JSON.stringify(got.body);
      ok(put.status === 200 && got.status === 200 && put.body.sso && put.body.sso.clientSecretSet === true && !dumped.includes(SECRET) && !('clientSecret' in (got.body.sso || {})), 'the SSO secret is stored and never returned');
      const keep = await sc('PUT', `/api/orgs/${org.id}/sso`, { issuer, clientId: 'cid-1', clientSecret: '   ', domains: ['example.com'] }, a.session);
      const stored = await db.get('SELECT client_secret FROM sso_config WHERE account_id = ?', org.id).catch(() => null);
      ok(keep.status === 200 && stored && stored.client_secret === SECRET && !JSON.stringify(keep.body).includes(SECRET), 'a blank secret keeps the stored one');
      const tested = await sc('POST', `/api/orgs/${org.id}/sso/test`, { issuer }, a.session);
      ok(tested.status === 200 && tested.body.ok === true && tested.body.issuer === issuer, 'the SSO test runs discovery and reports the result');
      ok((await sc('POST', `/api/orgs/${org.id}/sso/test`, { issuer }, b.session)).status === 403, 'an editor cannot test SSO');
    } finally { ssoSrv.close(); idp.close(); }
  }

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
