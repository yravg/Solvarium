// SSO (SEC-002) against a fake OpenID Connect provider, and collaboration (COL-001 part, COL-004, COL-006), over real HTTP on a
// throwaway in-memory database. The fake IdP signs RS256 id_tokens, checks PKCE, and can misbehave (wrong audience / nonce / key / domain).
// Usage: node --no-warnings scripts/test-server-collab.mjs
import { createServer } from 'node:http';
import { generateKeyPairSync, createSign, createHash, randomBytes } from 'node:crypto';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { mergeEdits, mentionsIn } from '../../server/collab.mjs';
import { verifyIdToken } from '../../server/sso.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const b64u = (b) => Buffer.from(b).toString('base64url');

// ---- fake IdP
const key = generateKeyPairSync('rsa', { modulusLength: 2048 }), other = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwkOf = (k, kid) => ({ ...k.publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' });
const sign = (claims, k = key, kid = 'k1', alg = 'RS256') => {
  const h = b64u(JSON.stringify({ alg, kid })), p = b64u(JSON.stringify(claims));
  return h + '.' + p + '.' + (alg === 'none' ? '' : b64u(createSign('RSA-SHA256').update(h + '.' + p).sign(k.privateKey)));
};
let idpBase = '', mode = {};
const codes = new Map();
const idp = createServer((req, res) => {
  const u = new URL(req.url, idpBase), send = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/.well-known/openid-configuration') return send({ issuer: idpBase, authorization_endpoint: idpBase + '/authorize', token_endpoint: idpBase + '/token', jwks_uri: idpBase + '/jwks' });
  if (u.pathname === '/jwks') return send({ keys: [jwkOf(key, 'k1')] });
  if (u.pathname === '/token') {
    let b = ''; req.on('data', d => { b += d; });
    req.on('end', () => {
      const f = new URLSearchParams(b), c = codes.get(f.get('code'));
      if (!c || b64u(createHash('sha256').update(f.get('code_verifier') || '').digest()) !== c.challenge) return send({ error: 'invalid_grant' }, 400);
      codes.delete(f.get('code'));
      send({ id_token: sign({ iss: idpBase, aud: mode.aud || 'client-1', nonce: mode.nonce || c.nonce, exp: Math.floor(Date.now() / 1000) + 300, email: mode.email || 'zed@acme.com', email_verified: mode.verified !== false, name: 'Zed' }, mode.badKey ? other : key) });
    });
    return;
  }
  send({}, 404);
});
await new Promise(r => idp.listen(0, '127.0.0.1', r));
idpBase = `http://127.0.0.1:${idp.address().port}`;
const authorize = (url) => { // what the browser does at the provider: remember the challenge, hand back a code
  const q = new URL(url).searchParams, code = randomBytes(8).toString('hex');
  codes.set(code, { challenge: q.get('code_challenge'), nonce: q.get('nonce') });
  return { code, state: q.get('state'), method: q.get('code_challenge_method') };
};

const mailer = memoryMailer();
const db = await openTestDb();
const srv = createServer(createApp({ db, mailer, sso: { allowHttp: true } }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, session) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null), cookie: res.headers.get('set-cookie') || '' };
};
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const m = [...mailer.outbox].reverse().find(x => x.to === email);
  const r = await call('POST', '/api/auth/signin', { token: /signin=([\w-]+)/.exec(m.text)[1], name: email.split('@')[0] });
  return (/sm_session=([^;]+)/.exec(r.cookie) || [])[1];
};
const REDIR = 'http://localhost:33033/sso';
const cookieOf = (r) => (/sm_session=([^;]+)/.exec(r.cookie) || [])[1];
const login = async (org) => {
  const s = await call('GET', `/api/auth/sso/start?org=${org}&redirect=${encodeURIComponent(REDIR)}`);
  if (s.status !== 200) return { start: s };
  const a = authorize(s.body.url);
  return { a, cb: await call('POST', '/api/auth/sso/callback', { state: a.state, code: a.code }) };
};

try {
  const ana = await signIn('ana@acme.com'), vi = await signIn('vi@acme.com'), bo = await signIn('bo@other.com'), ed = await signIn('ed@acme.com');
  const A = (await call('POST', '/api/orgs', { name: 'Org A' }, ana)).body.id;
  const B = (await call('POST', '/api/orgs', { name: 'Org B' }, bo)).body.id;
  for (const [email, role, who] of [['vi@acme.com', 'viewer', vi], ['ed@acme.com', 'editor', ed]]) {
    await call('POST', `/api/orgs/${A}/invites`, { email, role }, ana);
    const inv = [...mailer.outbox].reverse().find(x => x.to === email);
    await call('POST', '/api/invites/accept', { token: /invite=([\w-]+)/.exec(inv.text)[1] }, who);
  }

  console.log('SSO setup');
  const cfg = { issuer: idpBase, clientId: 'client-1', domains: ['@Acme.com'], defaultRole: 'viewer' };
  ok((await call('PUT', `/api/orgs/${A}/sso`, cfg, ed)).status === 403, 'an editor cannot configure SSO');
  ok((await call('PUT', `/api/orgs/${A}/sso`, cfg, bo)).status === 404, 'another organisation owner gets 404');
  ok((await call('PUT', `/api/orgs/${A}/sso`, { ...cfg, domains: [] }, ana)).status === 400, 'no domain is refused');
  ok((await call('PUT', `/api/orgs/${A}/sso`, { ...cfg, issuer: 'http://127.0.0.1:1' }, ana)).status === 502, 'an issuer that does not answer is refused at setup');
  const set = await call('PUT', `/api/orgs/${A}/sso`, cfg, ana);
  ok(set.status === 200 && set.body.sso.domains[0] === 'acme.com' && !('clientSecret' in set.body.sso), 'owner saves it; domain normalised; no secret stored');

  console.log('SSO sign-in');
  ok((await login(B)).start.status === 404, 'an organisation without SSO has no start');
  ok((await call('GET', `/api/auth/sso/start?org=${A}`)).status === 400, 'start needs a redirect address');
  const ok1 = await login(A);
  ok(ok1.a.method === 'S256', 'the provider is sent a PKCE S256 challenge');
  ok(ok1.cb.status === 200 && ok1.cb.body.user.email === 'zed@acme.com' && !!cookieOf(ok1.cb), 'a valid id_token signs in and sets the session cookie');
  const me = await call('GET', '/api/auth/me', null, cookieOf(ok1.cb));
  ok(me.status === 200 && me.body.orgs.some(o => o.id === A && o.role === 'viewer'), 'the first sign-in made zed a viewer of the organisation');
  ok((await call('POST', '/api/auth/sso/callback', { state: ok1.a.state, code: ok1.a.code })).status === 401, 'a state works once (replay refused)');
  mode = { email: 'ana@acme.com' };
  const again = await login(A);
  const anaMe = await call('GET', '/api/auth/me', null, cookieOf(again.cb));
  ok(anaMe.body.orgs.find(o => o.id === A).role === 'owner', 'an existing owner keeps the owner role through SSO');

  console.log('SSO refuses a bad token');
  for (const [name, m, want] of [['wrong audience', { aud: 'other-app' }, 401], ['wrong nonce', { nonce: 'x' }, 401], ['signed by an unknown key', { badKey: true }, 401],
    ['unverified e-mail', { verified: false }, 403], ['domain outside the allow-list', { email: 'mal@evil.com' }, 403]]) {
    mode = m; const r = await login(A);
    ok(r.cb.status === want && !cookieOf(r.cb), name + ' -> ' + want);
  }
  mode = {};
  ok((await call('POST', '/api/auth/sso/callback', { state: 'nope', code: 'x' })).status === 401, 'an unknown state is refused');
  const jwks = { keys: [jwkOf(key, 'k1')] }, want = { issuer: idpBase, audience: 'client-1', nonce: 'n' };
  const throws = (jwt) => { try { verifyIdToken(jwt, jwks, want); return false; } catch { return true; } };
  ok(throws(sign({ iss: idpBase, aud: 'client-1', nonce: 'n', exp: 9e9 }, key, 'k1', 'none')), 'alg "none" is refused');
  ok(throws(sign({ iss: idpBase, aud: 'client-1', nonce: 'n', exp: 1 })), 'an expired token is refused');
  ok(!throws(sign({ iss: idpBase, aud: 'client-1', nonce: 'n', exp: 9e9 })), 'a good token passes the same checker');
  ok((await call('DELETE', `/api/orgs/${A}/sso`, null, ana)).status === 200 && (await login(A)).start.status === 404, 'owner removes SSO; sign-in stops');

  console.log('comments, mentions, feed');
  const c1 = await call('POST', `/api/orgs/${A}/comments`, { project: 'RIV', target: 'activity:A1020', body: 'Check this with @vi and @ed@acme.com, not @nobody' }, ana);
  ok(c1.status === 200 && c1.body.mentions.length === 2, 'a comment names two members; an unknown handle is ignored');
  const rep = await call('POST', `/api/orgs/${A}/comments`, { project: 'RIV', target: 'activity:A1020', body: 'Done.', parentId: c1.body.id }, vi);
  ok(rep.status === 200 && rep.body.parentId === c1.body.id, 'a viewer can reply (threaded)');
  ok((await call('POST', `/api/orgs/${A}/comments`, { project: 'RIV', body: 'x', parentId: 99999 }, vi)).status === 404, 'a reply to a missing comment is refused');
  ok((await call('POST', `/api/orgs/${A}/comments`, { project: 'RIV', target: '../x', body: 'x' }, vi)).status === 400, 'a bad target is refused');
  ok((await call('POST', `/api/orgs/${A}/comments`, { project: 'RIV', body: 'x' }, bo)).status === 404, 'a stranger cannot comment');
  ok((await call('GET', `/api/orgs/${A}/comments?project=RIV`, null, bo)).status === 404, 'a stranger cannot read comments');
  ok((await call('GET', `/api/orgs/${B}/comments?project=RIV`, null, bo)).body.comments.length === 0, 'comments are per organisation');
  await call('POST', `/api/orgs/${A}/audit`, { action: 'accept', project: 'RIV', subject: 'proposal 3', message: '2 edits' }, ana);
  const feed = await call('GET', `/api/orgs/${A}/feed?project=RIV`, null, vi);
  ok(feed.body.items.some(i => i.kind === 'audit') && feed.body.items.filter(i => i.kind === 'comment').length === 2, 'the feed merges comments and audit rows');
  ok(feed.body.items.find(i => i.id === c1.body.id && i.kind === 'comment').mentionsYou, 'the feed flags the comment that mentions you');
  ok((await call('DELETE', `/api/orgs/${A}/comments/${c1.body.id}`, null, ed)).status === 403, "an editor cannot delete another author's comment");
  ok((await call('DELETE', `/api/orgs/${A}/comments/${c1.body.id}`, null, ana)).status === 200 && (await call('GET', `/api/orgs/${A}/comments?project=RIV`, null, ana)).body.comments.length === 0, 'the author deletes it with its replies');

  console.log('access requests');
  const nina = await signIn('nina@acme.com');
  ok((await call('POST', `/api/orgs/${A}/access-requests`, { role: 'owner' }, nina)).status === 400, 'owner cannot be requested');
  ok((await call('POST', `/api/orgs/${A}/access-requests`, { role: 'editor' }, vi)).status === 409, 'a member cannot ask');
  const rq = await call('POST', `/api/orgs/${A}/access-requests`, { role: 'editor', note: 'new planner' }, nina);
  ok(rq.status === 200 && rq.body.status === 'pending', 'a stranger asks for access');
  ok((await call('POST', `/api/orgs/${A}/access-requests`, {}, nina)).status === 409, 'a second pending request is refused');
  ok((await call('GET', `/api/orgs/${A}/access-requests`, null, ed)).status === 403, 'an editor does not see requests');
  ok((await call('GET', `/api/orgs/${A}/access-requests`, null, ana)).body.requests.length === 1, 'the owner sees one');
  ok((await call('POST', `/api/orgs/${A}/access-requests/${rq.body.id}/approve`, {}, ed)).status === 403, 'an editor cannot approve');
  const ap = await call('POST', `/api/orgs/${A}/access-requests/${rq.body.id}/approve`, { role: 'viewer' }, ana);
  ok(ap.body.status === 'approved' && ap.body.role === 'viewer', 'the owner approves with a lower role');
  ok((await call('GET', '/api/auth/me', null, nina)).body.orgs.some(o => o.id === A && o.role === 'viewer'), 'nina is now a viewer');
  ok((await call('POST', `/api/orgs/${A}/access-requests/${rq.body.id}/refuse`, {}, ana)).status === 409, 'a decided request cannot be decided again');

  console.log('presence');
  await call('POST', `/api/orgs/${A}/presence`, { project: 'RIV', focus: 'activity:A1020' }, ana);
  const pr = await call('POST', `/api/orgs/${A}/presence`, { project: 'RIV' }, vi);
  ok(pr.body.present.length === 2 && pr.body.present.some(p => p.focus === 'activity:A1020'), 'two members on one schedule see each other');
  ok((await call('GET', `/api/orgs/${A}/presence?project=OTHER`, null, ana)).body.present.length === 0, 'presence is per schedule');
  ok((await call('GET', `/api/orgs/${A}/presence?project=RIV`, null, bo)).status === 404, 'a stranger cannot see who is present');

  console.log('merge of two edit sets');
  const base0 = { A: { dur: 5, name: 'a' } };
  const r = mergeEdits(base0, { A: { dur: 8 }, B: { dur: 2 } }, { A: { name: 'a2' }, C: { dur: 1 } });
  ok(r.conflicts.length === 0 && r.merged.A.dur === 8 && r.merged.A.name === 'a2' && r.merged.B.dur === 2 && r.merged.C.dur === 1, 'disjoint fields merge');
  const cf = mergeEdits(base0, { A: { dur: 8 } }, { A: { dur: 9 } });
  ok(cf.conflicts.length === 1 && cf.conflicts[0].base === 5 && cf.conflicts[0].mine === 8 && cf.conflicts[0].theirs === 9 && !cf.merged.A, 'the same field with two values is a listed conflict, not overwritten');
  ok(mergeEdits(base0, { A: { dur: 8 } }, { A: { dur: 8 } }).conflicts.length === 0, 'the same value on both sides is no conflict');
  ok(mentionsIn('hi @ANA.', [{ user_id: 'u1', email: 'ana@acme.com' }]).join() === 'u1', 'mentions are case-insensitive and ignore trailing dots');
} finally {
  srv.close(); idp.close(); await db.close();
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
