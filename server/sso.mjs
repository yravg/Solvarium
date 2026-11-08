// SSO (SEC-002): OpenID Connect sign-in per organisation, authorization code flow with PKCE (S256).
//   owner configures  { issuer, clientId, domains: ['acme.com'], defaultRole }   PUT /api/orgs/:org/sso
//   browser           GET  /api/auth/sso/start?org=<id>&redirect=<url>  -> { url } to the provider
//   after the provider POST /api/auth/sso/callback { state, code }      -> session cookie, like a magic link
// The provider is trusted only through its issuer's discovery document; the id_token must verify against its JWKS
// (RS256), match issuer, audience, nonce and expiry, carry a verified e-mail inside an allowed domain. A first sign-in
// creates the user and a member with defaultRole; an existing member keeps their role. Entra ID is an OIDC provider
// (issuer https://login.microsoftonline.com/<tenant>/v2.0); SAML is not built.
// Tests use a fake IdP: `allowHttp` lets an http issuer through (never set in production), `fetchImpl` is injectable.
import { randomBytes, randomUUID, createHash, createPublicKey, createVerify } from 'node:crypto';
import { HttpError } from './auth.mjs';
import { publicUrlGuard } from './guard.mjs';

const STATE_MIN = 10, SESSION_DAYS = 30;
const b64u = (b) => Buffer.from(b).toString('base64url');
const sha = (t) => createHash('sha256').update(String(t)).digest('hex');
const jsonPart = (s) => { try { return JSON.parse(Buffer.from(s, 'base64url').toString('utf8')); } catch { throw new HttpError(401, 'The identity provider sent a malformed token.'); } };

/** Verify a compact RS256 JWT against a JWKS; returns the claims or throws HttpError(401). */
export function verifyIdToken(jwt, jwks, { issuer, audience, nonce, now = Date.now() }) {
  const parts = String(jwt || '').split('.');
  if (parts.length !== 3) throw new HttpError(401, 'The identity provider sent a malformed token.');
  const head = jsonPart(parts[0]), claims = jsonPart(parts[1]);
  if (head.alg !== 'RS256') throw new HttpError(401, 'Only RS256 tokens are accepted.'); // never 'none', never HMAC with a public key
  const jwk = (jwks.keys || []).find(k => k.kid === head.kid && k.kty === 'RSA');
  if (!jwk) throw new HttpError(401, 'The token is signed with an unknown key.');
  const v = createVerify('RSA-SHA256').update(parts[0] + '.' + parts[1]);
  if (!v.verify(createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(parts[2], 'base64url'))) throw new HttpError(401, 'The token signature is wrong.');
  const aud = [].concat(claims.aud || []);
  if (claims.iss !== issuer) throw new HttpError(401, 'The token is from another issuer.');
  if (!aud.includes(audience)) throw new HttpError(401, 'The token is for another application.');
  if (claims.nonce !== nonce) throw new HttpError(401, 'The token does not belong to this sign-in.');
  if (!(claims.exp * 1000 > now)) throw new HttpError(401, 'The token has expired.');
  return claims;
}

export function createSso({ db, auth, audit = null, now = () => Date.now(), allowHttp = false, fetchImpl: rawFetch = (...a) => fetch(...a), lookup }) {
  // a network failure is the provider's problem (502), never a 500
  // QA-03: the issuer, its token endpoint and JWKS are owner-supplied URLs: each must resolve to a public address (allowHttp, tests only, skips it),
  // and a redirect is never followed to an unchecked host.
  const urlGuard = allowHttp ? null : publicUrlGuard({ allowPrivate: process.env.SCHEDMATE_ALLOW_PRIVATE_SSO === '1', requireHttps: true, lookup, what: 'The identity provider address' });
  const fetchImpl = async (url, init = {}) => {
    if (urlGuard) await urlGuard(url);
    try { return await rawFetch(url, { ...init, redirect: 'manual' }); } catch { throw new HttpError(502, 'The identity provider could not be reached.'); }
  };
  const iso = (plusMs = 0) => new Date(now() + plusMs).toISOString();
  const owner = async (user, org) => {
    const r = await auth.roleIn(user.id, org);
    if (!r) throw new HttpError(404, 'Not found.');
    if (r !== 'owner') throw new HttpError(403, 'Only an owner can change single sign-on.');
    return Number(org);
  };
  const okUrl = (u) => { try { const x = new URL(u); return x.protocol === 'https:' || (allowHttp && x.protocol === 'http:'); } catch { return false; } };
  const getJson = async (url) => {
    if (!okUrl(url)) throw new HttpError(400, 'The identity provider must be an https address.');
    const r = await fetchImpl(url, { headers: { accept: 'application/json' } });
    if (!r.ok) throw new HttpError(502, 'The identity provider did not answer (' + r.status + ').');
    return r.json();
  };
  const discover = async (issuer) => {
    const d = await getJson(issuer.replace(/\/$/, '') + '/.well-known/openid-configuration');
    if (d.issuer !== issuer) throw new HttpError(502, 'The discovery document names another issuer.');
    for (const k of ['authorization_endpoint', 'token_endpoint', 'jwks_uri']) if (!okUrl(d[k])) throw new HttpError(502, 'The discovery document has no usable ' + k + '.');
    return d;
  };
  const cfgOut = (c) => c && { issuer: c.issuer, clientId: c.client_id, domains: JSON.parse(c.domains), defaultRole: c.default_role, enabled: !!c.enabled, clientSecretSet: !!c.client_secret };
  const trail = async (user, org, row) => { if (audit) await audit.systemAdd(user, Number(org), row); };

  const sso = {
    async getConfig(user, org) { return { sso: cfgOut(await db.get('SELECT * FROM sso_config WHERE account_id = ?', await owner(user, org))) || null }; },

    async setConfig(user, org, body = {}) {
      const a = await owner(user, org);
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Give the single sign-on settings.');
      const issuer = String(body.issuer || '').trim(), clientId = String(body.clientId || '').trim();
      const domains = [...new Set([].concat(body.domains || []).map(d => String(d).trim().toLowerCase().replace(/^@/, '')).filter(Boolean))];
      const role = body.defaultRole || 'viewer';
      if (body.clientSecret != null && typeof body.clientSecret !== 'string') throw new HttpError(400, 'The client secret must be text.');
      const given = typeof body.clientSecret === 'string' ? body.clientSecret.trim() : '';
      if (issuer.length > 300 || clientId.length > 200) throw new HttpError(400, 'The issuer or client id is too long.');
      if (given.length > 512) throw new HttpError(400, 'The client secret is too long.');
      if (!issuer || !clientId) throw new HttpError(400, 'Give the issuer and the client id.');
      if (!domains.length || domains.length > 20 || !domains.every(d => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d) && d.length <= 200)) throw new HttpError(400, 'Give at least one e-mail domain, such as acme.com.');
      if (!['editor', 'viewer'].includes(role)) throw new HttpError(400, 'Default role must be editor or viewer.');
      await discover(issuer); // fails here, in the owner's face, not at the first sign-in
      // a blank secret keeps the stored one (NULL on insert means "none yet")
      await db.run(`INSERT INTO sso_config (account_id, issuer, client_id, client_secret, domains, default_role, enabled, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (account_id) DO UPDATE SET issuer = excluded.issuer, client_id = excluded.client_id, client_secret = COALESCE(excluded.client_secret, sso_config.client_secret), domains = excluded.domains, default_role = excluded.default_role, enabled = excluded.enabled, updated_at = excluded.updated_at`,
        a, issuer, clientId, given || null, JSON.stringify(domains), role, body.enabled === false ? 0 : 1, iso());
      await trail(user, a, { action: 'sso-set', subject: issuer, result: 'ok', detail: { clientId, domains, clientSecretSet: !!given || undefined } });
      return sso.getConfig(user, org);
    },

    /** Discovery only. The owner sees whether the issuer answers. Nothing is saved. */
    async testDiscovery(user, org, body = {}) {
      const a = await owner(user, org);
      let issuer = String((body && body.issuer) || '').trim();
      if (!issuer) {
        const c = await db.get('SELECT issuer FROM sso_config WHERE account_id = ?', a);
        if (!c) throw new HttpError(400, 'Give the issuer to test.');
        issuer = c.issuer;
      }
      if (issuer.length > 300) throw new HttpError(400, 'The issuer address is too long.');
      try {
        const d = await discover(issuer);
        await trail(user, a, { action: 'sso-test', subject: issuer, result: 'ok' });
        return { ok: true, issuer: d.issuer };
      } catch (e) {
        await trail(user, a, { action: 'sso-test', subject: issuer, result: 'error', message: e instanceof HttpError ? e.message : 'The identity provider could not be reached.' });
        throw e;
      }
    },

    async removeConfig(user, org) {
      const a = await owner(user, org);
      await db.run('DELETE FROM sso_config WHERE account_id = ?', a);
      await trail(user, a, { action: 'sso-remove', result: 'ok' });
      return { removed: true };
    },

    /** Step 1 (no session yet): the provider URL to send the browser to. */
    async start(org, redirect) {
      const cfg = await db.get('SELECT * FROM sso_config WHERE account_id = ? AND enabled = 1', Number(org));
      if (!cfg) throw new HttpError(404, 'Single sign-on is not set up for this organisation.');
      const d = await discover(cfg.issuer);
      const state = b64u(randomBytes(24)), verifier = b64u(randomBytes(32)), nonce = b64u(randomBytes(16));
      const cb = String(redirect || '');
      if (!okUrl(cb)) throw new HttpError(400, 'Give the redirect address registered with the identity provider.');
      await db.run('DELETE FROM sso_state WHERE expires_at < ?', iso());
      await db.run('INSERT INTO sso_state (state, account_id, verifier, nonce, redirect, expires_at) VALUES (?, ?, ?, ?, ?, ?)', sha(state), Number(org), verifier, nonce, cb, iso(STATE_MIN * 60000));
      const u = new URL(d.authorization_endpoint);
      Object.entries({ response_type: 'code', client_id: cfg.client_id, redirect_uri: cb, scope: 'openid email profile', state, nonce, code_challenge: b64u(createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256' }).forEach(([k, v]) => u.searchParams.set(k, v));
      return { url: u.toString() };
    },

    /** Step 2: code + state -> verified id_token -> user, member and session. */
    async callback({ state, code }) {
      if (!state || !code) throw new HttpError(400, 'Missing state or code.');
      const st = await db.tx(async (t) => { // one use: a replayed state finds nothing
        const r = await t.get('SELECT * FROM sso_state WHERE state = ?' + t.forUpdate, sha(state));
        if (r) await t.run('DELETE FROM sso_state WHERE state = ?', r.state);
        return r;
      });
      if (!st || st.expires_at < iso()) throw new HttpError(401, 'This sign-in expired or was already used. Start again.');
      const cfg = await db.get('SELECT * FROM sso_config WHERE account_id = ? AND enabled = 1', st.account_id);
      if (!cfg) throw new HttpError(404, 'Single sign-on is not set up for this organisation.');
      const d = await discover(cfg.issuer);
      const tokenBody = { grant_type: 'authorization_code', code: String(code), redirect_uri: st.redirect, client_id: cfg.client_id, code_verifier: st.verifier };
      if (cfg.client_secret) tokenBody.client_secret = cfg.client_secret; // server-side only; never written to a response or a log
      const tr = await fetchImpl(d.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(tokenBody) });
      if (!tr.ok) throw new HttpError(401, 'The identity provider refused the sign-in.');
      const tok = await tr.json();
      const claims = verifyIdToken(tok.id_token, await getJson(d.jwks_uri), { issuer: cfg.issuer, audience: cfg.client_id, nonce: st.nonce, now: now() });
      const email = String(claims.email || '').trim().toLowerCase();
      if (!email || claims.email_verified === false) throw new HttpError(403, 'The provider did not give a verified e-mail address.');
      if (!JSON.parse(cfg.domains).includes(email.split('@')[1])) throw new HttpError(403, 'This e-mail domain is not allowed for this organisation.');
      return db.tx(async (t) => {
        await t.run('INSERT INTO users (id, email, name, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (email) DO NOTHING', randomUUID(), email, String(claims.name || '').slice(0, 120), iso());
        const user = await t.get('SELECT * FROM users WHERE email = ?', email);
        await t.run('INSERT INTO members (account_id, user_id, role, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (account_id, user_id) DO NOTHING', st.account_id, user.id, cfg.default_role, iso());
        if (auth.noteSignIn) await auth.noteSignIn(t, user.id);
        const session = randomBytes(32).toString('base64url');
        await t.run('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', sha(session), user.id, iso(SESSION_DAYS * 86400000));
        return { session, user, org: st.account_id };
      });
    },
  };
  return sso;
}

export function ssoRoutes(sso, { cookie }) {
  return [
    ['GET', /^\/api\/orgs\/([\w-]+)\/sso$/, ({ user, m }) => sso.getConfig(user, m[1]), true],
    ['PUT', /^\/api\/orgs\/([\w-]+)\/sso$/, ({ user, m, body }) => sso.setConfig(user, m[1], body), true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/sso\/test$/, ({ user, m, body }) => sso.testDiscovery(user, m[1], body), true],
    ['DELETE', /^\/api\/orgs\/([\w-]+)\/sso$/, ({ user, m }) => sso.removeConfig(user, m[1]), true],
    ['GET', /^\/api\/auth\/sso\/start$/, ({ req }) => { const q = new URL(req.url, 'http://x').searchParams; return sso.start(q.get('org'), q.get('redirect')); }],
    ['POST', /^\/api\/auth\/sso\/callback$/, async ({ body, res }) => {
      const { session, user, org } = await sso.callback(body);
      res.setHeader('set-cookie', cookie(session, res));
      return { user: { id: user.id, email: user.email, name: user.name }, org };
    }],
  ];
}
