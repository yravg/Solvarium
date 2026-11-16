// OAuth 2.1 for the HTTP bridge (BRG-15), the MCP authorization profile, so connector hosts (claude.ai, ChatGPT, Cursor ...) attach with a sign-in:
//   GET  /.well-known/oauth-protected-resource   RFC 9728: the resource (<base>/mcp), its authorization server, the scopes (= toolsets)
//   GET  /.well-known/oauth-authorization-server RFC 8414: endpoints; code flow only, PKCE S256 only, public clients (no client secret)
//   POST /register                               RFC 7591 dynamic registration: https redirect URIs, or http on loopback; no fragment
//   GET  /authorize -> consent page; POST /authorize { nonce, key } -> 302 redirect_uri?code&state&iss
//   POST /token   authorization_code (+ code_verifier) | refresh_token (rotating; reuse is refused)      POST /revoke  RFC 7009
// Consent: the person pastes an existing solv_ key. The tokens act for that key: its tenant workspace, plan quota and toolsets, cut down to
// the scopes granted; revoking the key kills them. Stored: client records and sha256 of tokens only (SOLV_OAUTH_FILE); codes and consent
// nonces live in memory (60 s / 10 min, single use). Every redirect_uri is matched exactly against the registration before any redirect.
// (server/sso.mjs is the other direction: Solvarium as an OIDC client of an organisation's identity provider.)
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs';

const sha = s => createHash('sha256').update(String(s)).digest('hex');
const b64 = s => createHash('sha256').update(String(s)).digest('base64url');
const rnd = (prefix, n = 32) => prefix + randomBytes(n).toString('base64url');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LOOP = /^(localhost|127\.0\.0\.1|\[::1\])$/;
export function redirectOk(u) {
  try { if (String(u).length > 2048) return false; const x = new URL(u); return !x.hash && !x.username && !x.password && (x.protocol === 'https:' || (x.protocol === 'http:' && LOOP.test(x.hostname))); } catch { return false; }
}
const VERIFIER = /^[A-Za-z0-9\-._~]{43,128}$/;
const notice = t => '<!doctype html><html lang="en"><meta charset="utf-8"><title>Solvarium</title><p>' + esc(t) + '</p></html>';

export function oauthServer({ file, keys, toolsets, now = () => Date.now(), accessTtl = 3600, refreshTtl = 30 * 86400, maxClients = 500 }) {
  // read once, kept in memory (one process owns the file); used = consumed refresh hashes, so a replay revokes its whole sign-in (OAuth 2.1 reuse detection)
  let state = null;
  const load = () => { if (!state) { try { const j = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}; state = { clients: j.clients || [], tokens: j.tokens || [], used: j.used || [] }; } catch { state = { clients: [], tokens: [], used: [] }; } } return state; };
  const save = s => { s.tokens = s.tokens.filter(t => t.exp > now()); s.used = s.used.filter(t => t.exp > now()); state = s; writeFileSync(file + '.tmp', JSON.stringify(s)); renameSync(file + '.tmp', file); };
  const pending = new Map(), codes = new Map(), fails = new Map(), regs = new Map(); // consent nonces, auth codes, failed consents / registrations per IP
  const views = new Map(), MAX_PENDING = 1000; // consent page views per IP
  const sweep = m => { for (const [k, v] of m) if (v.exp <= now()) m.delete(k); };
  const tooMany = (m, ip, cap, ms) => { sweep(m); const h = m.get(ip); if (!h || h.exp <= now()) { m.set(ip, { n: 1, exp: now() + ms }); return false; } return ++h.n > cap; };

  const scopesOf = (want, key) => { // granted = asked ∩ the key's toolsets; nothing asked = the key's own toolsets
    const all = key.toolsets.includes('*'), asked = String(want || '').split(/\s+/).filter(Boolean);
    return asked.length ? asked.filter(s => all || key.toolsets.includes(s)) : key.toolsets;
  };
  function issue(s, { keyId, clientId, scope, family = rnd('f', 9) }) {
    const access = rnd('solvat_'), refresh = rnd('solvrt_');
    s.tokens.push({ hash: sha(access), kind: 'access', keyId, clientId, scope, family, exp: now() + accessTtl * 1000 },
      { hash: sha(refresh), kind: 'refresh', keyId, clientId, scope, family, exp: now() + refreshTtl * 1000 });
    save(s);
    return { access_token: access, token_type: 'Bearer', expires_in: accessTtl, refresh_token: refresh, scope: scope.join(' ') };
  }

  const metadata = base => ({
    resource: { resource: base + '/mcp', authorization_servers: [base], scopes_supported: ['*', ...toolsets], bearer_methods_supported: ['header'], resource_name: 'Solvarium scheduling engine' },
    server: { issuer: base, authorization_endpoint: base + '/authorize', token_endpoint: base + '/token', registration_endpoint: base + '/register', revocation_endpoint: base + '/revoke',
      response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'], scopes_supported: ['*', ...toolsets], authorization_response_iss_parameter_supported: true },
  });

  function page(q, client, nonce, error) {
    const scope = String(q.scope || '').trim() || 'every tool your key allows';
    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect to Solvarium</title>'
      + '<style>body{font:15px/1.5 system-ui,sans-serif;max-width:420px;margin:48px auto;padding:0 16px;color:#1d2433}h1{font-size:20px}code{background:#eef1f6;padding:1px 4px;border-radius:3px}'
      + 'input{width:100%;box-sizing:border-box;padding:8px;font:inherit;border:1px solid #9aa4b5;border-radius:6px}button{padding:8px 16px;font:inherit;border-radius:6px;border:1px solid #1d4ed8;margin-right:8px;cursor:pointer}'
      + '.go{background:#1d4ed8;color:#fff}.no{background:#fff;color:#1d4ed8}.err{color:#b42318}</style></head><body><main><h1>Connect ' + esc(client.name) + ' to Solvarium</h1>'
      + '<p><b>' + esc(client.name) + '</b> asks to use the Solvarium scheduling tools for: <code>' + esc(scope) + '</code>. After you allow it, your browser goes to <code>' + esc(q.redirect_uri) + '</code>.</p>'
      + '<p><b>Solvarium did not check this app\'s name.</b> Allow only if you started this sign-in yourself from that app and the address above is its own.</p>'
      + (error ? '<p class="err" role="alert">' + esc(error) + '</p>' : '')
      + '<form method="post" action="/authorize"><input type="hidden" name="nonce" value="' + nonce + '"><label for="key">Your Solvarium key (<code>solv_…</code>, from <code>solv key add</code>)</label>'
      + '<p><input id="key" name="key" type="password" autocomplete="off" required></p><button class="go" name="action" value="allow">Allow</button><button class="no" name="action" value="deny" formnovalidate>Deny</button></form>'
      + '<p>The connection acts with this key\'s projects, plan and tools. Revoke it any time: <code>solv key revoke</code> or POST /revoke.</p></main></body></html>';
  }
  const html = (res, code, body) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'" }); res.end(body); return true; };
  const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); return true; };
  const oerr = (res, code, error, d) => json(res, code, { error, error_description: d });
  async function body(req) {
    const chunks = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > 65536) throw new Error('body too large'); chunks.push(c); }
    const t = Buffer.concat(chunks).toString('utf8');
    if (/json/.test(req.headers['content-type'] || '')) { try { const j = JSON.parse(t || '{}'); return j && typeof j === 'object' ? j : {}; } catch { return {}; } }
    return Object.fromEntries(new URLSearchParams(t));
  }

  function checkAuthorize(q, s) {
    const client = s.clients.find(c => c.id === q.client_id);
    if (!client) return 'unknown client_id';
    if (!client.redirects.includes(q.redirect_uri)) return 'redirect_uri is not registered for this client';
    if (q.response_type !== 'code') return 'response_type must be code';
    if (q.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(q.code_challenge || '')) return 'PKCE with code_challenge_method S256 is required';
    if (q.resource && q.resource !== q.base + '/mcp') return 'resource must be ' + q.base + '/mcp';
    const bad = String(q.scope || '').split(/\s+/).filter(x => x && x !== '*' && !toolsets.includes(x));
    if (bad.length) return 'unknown scope ' + bad.join(', ');
    return client;
  }
  function newNonce(q) { sweep(pending); while (pending.size >= MAX_PENDING) pending.delete(pending.keys().next().value); const nonce = rnd('', 18); pending.set(nonce, { q, exp: now() + 600000 }); return nonce; }

  /** Handles an OAuth path and returns true; false when the path is not one. base = public origin (no trailing slash). */
  async function route(req, res, base, ip) {
    const url = new URL(req.url, 'http://x'), p = url.pathname, m = metadata(base);
    if (req.method === 'GET' && (p === '/.well-known/oauth-protected-resource' || p === '/.well-known/oauth-protected-resource/mcp')) return json(res, 200, m.resource);
    if (req.method === 'GET' && p === '/.well-known/oauth-authorization-server') return json(res, 200, m.server);
    if (!['/register', '/authorize', '/token', '/revoke'].includes(p)) return false;
    if (p !== '/authorize' && req.method !== 'POST') return oerr(res, 405, 'invalid_request', 'POST');
    if (p === '/register') {
      if (tooMany(regs, ip, 20, 3600000)) return oerr(res, 429, 'invalid_request', 'too many registrations from this address');
      const b = await body(req), uris = Array.isArray(b.redirect_uris) ? b.redirect_uris.map(String) : [];
      if (!uris.length || uris.length > 10 || !uris.every(redirectOk)) return oerr(res, 400, 'invalid_redirect_uri', 'redirect_uris: 1 to 10 https URLs, or http on localhost / 127.0.0.1');
      if (b.token_endpoint_auth_method && b.token_endpoint_auth_method !== 'none') return oerr(res, 400, 'invalid_client_metadata', 'only public clients (token_endpoint_auth_method none) with PKCE');
      const s = load();
      if (s.clients.length >= maxClients) { const old = s.clients.shift(); s.tokens = s.tokens.filter(t => t.clientId !== old.id); } // the oldest registration goes, with its tokens
      const c = { id: rnd('solvc_', 12), name: String(b.client_name || 'MCP client').slice(0, 100), redirects: uris, created: now() };
      s.clients.push(c); save(s);
      return json(res, 201, { client_id: c.id, client_id_issued_at: Math.floor(c.created / 1000), client_name: c.name, redirect_uris: uris, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' });
    }
    if (p === '/authorize' && req.method === 'GET') {
      if (tooMany(views, ip, 60, 60000)) return html(res, 429, notice('Too many sign-in pages from this address. Wait a minute.'));
      const q = { ...Object.fromEntries(url.searchParams), base }, c = checkAuthorize(q, load());
      if (typeof c === 'string') return html(res, 400, notice('This sign-in link is not valid: ' + c + '.'));
      return html(res, 200, page(q, c, newNonce(q)));
    }
    if (p === '/authorize' && req.method === 'POST') {
      const origin = req.headers.origin;
      if (origin && origin !== 'null' && origin !== new URL(base).origin) return html(res, 403, notice('Cross-site form refused.'));
      const b = await body(req), n = String(b.nonce || ''), held = pending.get(n);
      pending.delete(n);
      if (!held || held.exp <= now()) return html(res, 400, notice('This consent form has expired or was already used. Start the sign-in again.'));
      const q = held.q, client = checkAuthorize(q, load());
      if (typeof client === 'string') return html(res, 400, notice(client));
      const back = params => { const u = new URL(q.redirect_uri); for (const [k, v] of Object.entries(params)) if (v != null) u.searchParams.set(k, v); res.writeHead(302, { location: u.href, 'cache-control': 'no-store' }); res.end(); return true; };
      if (b.action === 'deny') return back({ error: 'access_denied', state: q.state, iss: base });
      if (tooMany(fails, ip, 10, 900000)) return html(res, 429, notice('Too many wrong keys. Wait 15 minutes.'));
      const key = keys.check(String(b.key || '').trim());
      if (!key) return html(res, 401, page(q, client, newNonce(q), 'That key is not valid, or it was revoked.'));
      const scope = scopesOf(q.scope, key);
      if (!scope.length) return back({ error: 'invalid_scope', error_description: 'this key allows none of the scopes asked for', state: q.state, iss: base });
      sweep(codes); const code = rnd('solvac_');
      codes.set(sha(code), { clientId: client.id, redirect: q.redirect_uri, challenge: q.code_challenge, keyId: key.id, scope, exp: now() + 60000 });
      return back({ code, state: q.state, iss: base });
    }
    const b = await body(req), s = load();
    if (p === '/token') {
      if (b.grant_type === 'authorization_code') {
        const h = sha(b.code || ''), c = codes.get(h); codes.delete(h); // single use: a failed attempt burns it too
        if (!c || c.exp <= now() || c.clientId !== b.client_id || c.redirect !== b.redirect_uri) return oerr(res, 400, 'invalid_grant', 'the code is unknown, expired, used, or for another client / redirect_uri');
        if (!VERIFIER.test(b.code_verifier || '') || b64(b.code_verifier) !== c.challenge) return oerr(res, 400, 'invalid_grant', 'code_verifier does not match the code_challenge');
        if (!keys.get(c.keyId)) return oerr(res, 400, 'invalid_grant', 'the key behind this sign-in was revoked');
        return json(res, 200, issue(s, c));
      }
      if (b.grant_type === 'refresh_token') {
        const h = sha(b.refresh_token || ''), t = s.tokens.find(x => x.hash === h && x.kind === 'refresh'), replay = !t && s.used.find(x => x.hash === h);
        if (replay) { s.tokens = s.tokens.filter(x => x.family !== replay.family); save(s); return oerr(res, 400, 'invalid_grant', 'this refresh token was already used: the sign-in is revoked, sign in again'); }
        if (!t || t.exp <= now() || t.clientId !== b.client_id || !keys.get(t.keyId)) return oerr(res, 400, 'invalid_grant', 'the refresh token is unknown, expired, already used or revoked');
        s.tokens = s.tokens.filter(x => x.family !== t.family); // rotation: the old refresh and access tokens of this sign-in die
        s.used.push({ hash: h, family: t.family, exp: t.exp });
        return json(res, 200, issue(s, t));
      }
      return oerr(res, 400, 'unsupported_grant_type', 'authorization_code or refresh_token');
    }
    const t = s.tokens.find(x => x.hash === sha(b.token || '')); // /revoke: always 200 (RFC 7009)
    if (t) { s.tokens = s.tokens.filter(x => (t.kind === 'refresh' ? x.family !== t.family : x.hash !== t.hash)); save(s); }
    res.writeHead(200, { 'cache-control': 'no-store' }); res.end(); return true;
  }

  /** An access token -> { keyId, scope } or null (unknown, expired, revoked). */
  function verify(token) {
    if (!/^solvat_[\w-]{20,}$/.test(token || '')) return null;
    const h = sha(token), t = load().tokens.find(x => x.hash === h && x.kind === 'access');
    return t && t.exp > now() ? { keyId: t.keyId, scope: t.scope } : null;
  }
  return { route, verify };
}
