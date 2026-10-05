// Request guards of the API (strict review 2026-10-05, T-12-07). Pure helpers, no routes.
//   (rate limits and the client address: hardening.mjs, the one limiter of the API)
//   isPrivateAddress(ip)     loopback, RFC 1918, link-local (cloud metadata), CGNAT, ULA, unspecified, multicast
//   publicUrlGuard(opts)     async (url) => throws HttpError 400 unless the host resolves only to public addresses (QA-03)
//   guardedFetch(fetch, g)   fetch that checks every URL first and never follows a redirect on its own
//   csrfProblem(req)         a cookie-authenticated write from another site, or with a non-JSON body (QA-09)
// Opt-in for self-hosting a model next to the API (Ollama, LM Studio, a private router): SCHEDMATE_ALLOW_PRIVATE_AI=1.
import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { HttpError } from './auth.mjs';

const v4 = (ip) => ip.split('.').map(Number);
export function isPrivateAddress(ip) {
  let a = String(ip || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '');
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(a) || /^::(\d+\.\d+\.\d+\.\d+)$/.exec(a);
  if (mapped) a = mapped[1];
  const hexMapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(a);
  if (hexMapped) { const h = parseInt(hexMapped[1], 16), l = parseInt(hexMapped[2], 16); a = [h >> 8, h & 255, l >> 8, l & 255].join('.'); }
  const kind = isIP(a);
  if (kind === 4) {
    const [x, y] = v4(a);
    return x === 0 || x === 10 || x === 127 || (x === 169 && y === 254) || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168)
      || (x === 100 && y >= 64 && y <= 127) || (x === 192 && y === 0) || (x === 198 && (y === 18 || y === 19)) || x >= 224;
  }
  if (kind === 6) {
    return a === '::' || a === '::1' || /^f[cd]/.test(a) || /^fe[89ab]/.test(a) || /^ff/.test(a) || /^64:ff9b:/.test(a) || /^2001:db8:/.test(a);
  }
  return true; // not an address at all: refuse
}

/**
 * opts: { allowPrivate, requireHttps = !allowPrivate, lookup }. The guard resolves the host and refuses when ANY address is private, so
 * a name that resolves to both a public and an internal address is refused too. Residual risk: a resolver that answers differently a
 * moment later (DNS rebinding) is not pinned; Node's fetch takes no lookup hook without an extra dependency.
 */
export function publicUrlGuard({ allowPrivate = process.env.SCHEDMATE_ALLOW_PRIVATE_AI === '1', requireHttps, lookup = (h) => dnsLookup(h, { all: true, verbatim: true }), what = 'The address' } = {}) {
  const https = requireHttps ?? !allowPrivate;
  return async (raw) => {
    let u;
    try { u = new URL(String(raw)); } catch { throw new HttpError(400, what + ' is not a valid URL.'); }
    if (u.protocol !== 'https:' && (https || u.protocol !== 'http:')) throw new HttpError(400, what + ' must start with https://.');
    if (u.username || u.password) throw new HttpError(400, what + ' must not carry a user name or password.');
    if (allowPrivate) return u;
    const host = u.hostname.replace(/^\[|\]$/g, '');
    let addrs;
    if (isIP(host)) addrs = [host];
    else {
      if (/^(localhost|.*\.localhost|.*\.local|.*\.internal|metadata\.google\.internal)$/i.test(host)) throw new HttpError(400, what + ' points to a private network; only public provider addresses are allowed.');
      try { addrs = (await lookup(host)).map(r => (typeof r === 'string' ? r : r.address)); } catch { throw new HttpError(400, what + ' could not be resolved: ' + host + '.'); }
    }
    if (!addrs.length || addrs.some(isPrivateAddress)) throw new HttpError(400, what + ' points to a private network; only public provider addresses are allowed.');
    return u;
  };
}

/** fetch with the guard in front of every call; a redirect comes back as the 3xx answer, never followed to an unchecked host. */
export function guardedFetch(fetchImpl, guard) {
  return async (url, init = {}) => { await guard(typeof url === 'string' ? url : url.url || String(url)); return fetchImpl(url, { ...init, redirect: 'manual' }); };
}

/** A write that rides on the session cookie must come from this site and carry JSON. Bearer-token calls (scripts, webhooks) are not cookie-borne. */
export function csrfProblem(req, cookieName) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return null;
  if (/^Bearer\s/i.test(req.headers.authorization || '')) return null;
  if (!new RegExp('(?:^|;\\s*)' + cookieName + '=').test(req.headers.cookie || '')) return null;
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') return 'Cross-site request refused.';
  const origin = req.headers.origin;
  if (origin && origin !== 'null') {
    let host = '';
    try { host = new URL(origin).host; } catch { /* unreadable origin: refused below */ }
    if (host !== req.headers.host && host !== req.headers['x-forwarded-host']) return 'Cross-site request refused.';
  }
  const len = Number(req.headers['content-length'] || 0), chunked = /chunked/i.test(req.headers['transfer-encoding'] || '');
  if ((len > 0 || chunked) && !/^application\/json\b/i.test(req.headers['content-type'] || '')) return 'Send the request body as application/json.';
  return null;
}
