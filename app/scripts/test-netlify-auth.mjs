// Netlify login gate (deploy/netlify): password hashing, signed sessions (tamper, expiry, wrong key), the email + password check,
// and the edge function end to end with a fake Netlify runtime (no cookie -> login page 401, wrong login 401, right login sets a
// cookie that lets the request through, logout clears it, an unconfigured site fails closed with 503).
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword, makeSession, readSession, checkLogin, cookieFrom, loginPage, timingSafeEqual } from '../../deploy/netlify/lib/authCore.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const EMAIL = 'owner@example.test', PASS = 'correct horse battery staple', SECRET = 'k'.repeat(32);

const h = await hashPassword(PASS, new Uint8Array(16), 20000);
ok(/^pbkdf2\$20000\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/.test(h), 'hash format');
ok(await verifyPassword(PASS, h) && !(await verifyPassword(PASS + 'x', h)) && !(await verifyPassword('', h)), 'verify right / wrong / empty');
ok(!(await verifyPassword(PASS, 'plain')) && !(await verifyPassword(PASS, 'pbkdf2$1$aa$bb')) && !(await verifyPassword(PASS, undefined)), 'malformed or weak stored hash is refused');
const h2 = await hashPassword(PASS); ok(h2 !== (await hashPassword(PASS)), 'random salt per hash');
ok(timingSafeEqual('abc', 'abc') && !timingSafeEqual('abc', 'abd') && !timingSafeEqual('abc', 'abcd'), 'timingSafeEqual');

const now = Date.UTC(2026, 9, 3);
const s = await makeSession(EMAIL, SECRET, now);
ok((await readSession(s, SECRET, now + 1000)) === EMAIL, 'a fresh session reads back');
ok((await readSession(s, SECRET, now + 8 * 24 * 3600 * 1000)) === null, 'expired after 7 days');
ok((await readSession(s, 'z'.repeat(32), now)) === null, 'wrong signing key');
const [body, sig] = s.split('.'); const forged = btoa(JSON.stringify({ e: 'evil@x.test', exp: 9999999999 })).replace(/=+$/, '');
ok((await readSession(forged + '.' + sig, SECRET, now)) === null && (await readSession(body + '.AAAA', SECRET, now)) === null && (await readSession('junk', SECRET, now)) === null && (await readSession('', SECRET, now)) === null, 'forged, bad signature and junk are refused');
ok(cookieFrom('a=1; sm_session=' + s + '; b=2') === s && cookieFrom('a=1') === '', 'cookie parsing');

const env = { AUTH_EMAIL: EMAIL, AUTH_PASS_HASH: h, AUTH_SECRET: SECRET };
ok(await checkLogin(' Owner@Example.test ', PASS, env), 'email is case-insensitive and trimmed');
ok(!(await checkLogin(EMAIL, 'nope', env)) && !(await checkLogin('other@x.test', PASS, env)) && !(await checkLogin(EMAIL, PASS, { ...env, AUTH_SECRET: '' })), 'wrong password, wrong email, no secret');
ok(/<form method="post" action="\/__login"/.test(loginPage()) && !/class="err"/.test(loginPage()) && /&lt;b&gt;/.test(loginPage({ error: '<b>', email: '<b>' })), 'login page: form, no error by default, output escaped');

// the edge function with a fake runtime
let envVars = { AUTH_EMAIL: EMAIL, AUTH_PASS_HASH: h, AUTH_SECRET: SECRET };
globalThis.Netlify = { env: { get: (k) => envVars[k] } };
const gate = (await import('../../deploy/netlify/edge-functions/auth.js')).default;
const next = async () => new Response('APP', { status: 200 });
const call = (path, init = {}) => gate(new Request('https://x.test' + path, init), { next });
const form = (e, p) => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ email: e, password: p }) });

let r = await call('/');
ok(r.status === 401 && /Sign in/.test(await r.text()), 'no cookie: login page, 401');
r = await call('/assets/app.js'); ok(r.status === 401, 'assets are gated too');
const t0 = Date.now(); r = await call('/__login', form(EMAIL, 'wrong')); ok(r.status === 401 && Date.now() - t0 >= 800 && /not right/.test(await r.text()), 'wrong login: 401 after a delay, message');
r = await call('/__login', form(EMAIL, PASS));
ok(r.status === 303 && r.headers.get('location') === '/', 'right login redirects to /');
const sc = r.headers.get('set-cookie'); ok(/HttpOnly/.test(sc) && /Secure/.test(sc) && /SameSite=Lax/.test(sc) && /Max-Age=604800/.test(sc), 'cookie flags');
const cookie = sc.split(';')[0];
r = await call('/', { headers: { cookie } }); ok(r.status === 200 && (await r.text()) === 'APP' && /private/.test(r.headers.get('cache-control')), 'cookie lets the app through');
r = await call('/', { headers: { cookie: cookie.slice(0, -2) + 'xx' } }); ok(r.status === 401, 'a damaged cookie is refused');
r = await call('/__logout'); ok(r.status === 303 && /Max-Age=0/.test(r.headers.get('set-cookie')), 'logout clears the cookie');
r = await call('/__login', { method: 'GET' }); ok(r.status === 401, 'GET /__login is just the gate');
envVars = {}; r = await call('/'); ok(r.status === 503, 'unconfigured site fails closed');

console.log('test-netlify-auth: ' + n + ' checks passed');
