// Request guards of the API (strict review 2026-10-05, T-12-07). Pure helpers, no routes.
//   (rate limits and the client address: hardening.mjs, the one limiter of the API)
//   isPrivateAddress(ip)     loopback, RFC 1918, link-local (cloud metadata), CGNAT, ULA, unspecified, multicast
//   publicUrlGuard(opts)     async (url) => throws HttpError 400 unless the host resolves only to public addresses (QA-03)
//   guardedFetch(fetch, g)   fetch that checks every URL first and never follows a redirect on its own
//   pinnedFetch(url, init, pin)  fetch that connects to the address the guard checked (pin.address), not a second DNS answer
//   csrfProblem(req)         a cookie-authenticated write from another site, or with a non-JSON body (QA-09)
// Opt-in for self-hosting a model next to the API (Ollama, LM Studio, a private router): SCHEDMATE_ALLOW_PRIVATE_AI=1.
import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { Readable } from 'node:stream';
import { HttpError } from './auth.mjs';

// An IPv6 address as 8 numbers ('::' expanded, a dotted IPv4 tail read as two groups), or null when it is not one.
const groups6 = (a) => {
  const dotted = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(a);
  if (dotted) { const [p, q, r, s] = dotted[2].split('.').map(Number); a = dotted[1] + ((p << 8) | q).toString(16) + ':' + ((r << 8) | s).toString(16); }
  const [head, tail, more] = a.split('::');
  if (more !== undefined) return null;
  const part = (x) => (x ? x.split(':') : []);
  const h = part(head), t = part(tail);
  const all = tail === undefined ? h : [...h, ...Array(8 - h.length - t.length).fill('0'), ...t];
  return all.length === 8 && all.every((g) => /^[0-9a-f]{1,4}$/.test(g)) ? all.map((g) => parseInt(g, 16)) : null;
};
// IPv4-compatible (::a.b.c.d, ::7f00:1) and IPv4-mapped (::ffff:a.b.c.d, ::ffff:7f00:1) addresses, in any IPv6 spelling, as the IPv4
// address they carry ('::' and '::1' stay IPv6).
const embeddedV4 = (a) => {
  const g = isIP(a) === 6 && groups6(a);
  if (!g || g.slice(0, 5).some(Boolean) || (g[5] !== 0 && g[5] !== 0xffff) || (g[5] === 0 && g[6] === 0 && g[7] <= 1)) return null;
  return [g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255].join('.');
};
const v4 = (ip) => ip.split('.').map(Number);
export function isPrivateAddress(ip) {
  let a = String(ip || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '');
  a = embeddedV4(a) || a;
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
 * a name that resolves to both a public and an internal address is refused too. The URL it returns carries `address`, the first checked
 * address: guardedFetch hands it to the fetch as the pin, and pinnedFetch connects there (DNS rebinding: a resolver that answers with a
 * private address a moment later is never asked again). A fetch that ignores the pin (globalThis.fetch, the AI providers) is not pinned.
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
    u.address = addrs[0];
    return u;
  };
}

/** fetch with the guard in front of every call; a redirect comes back as the 3xx answer, never followed to an unchecked host. */
export function guardedFetch(fetchImpl, guard) {
  return async (url, init = {}) => { const u = await guard(typeof url === 'string' ? url : url.url || String(url)); return fetchImpl(url, { ...init, redirect: 'manual' }, u && u.address ? { address: u.address } : null); };
}

/** fetch over node:http(s) that connects to pin.address instead of resolving the host again; TLS still checks the certificate for the
 *  host name, the Host header is the URL's. No pin: globalThis.fetch. Never follows a redirect (the 3xx comes back). */
export function pinnedFetch(url, init = {}, pin = null) {
  if (!pin || !pin.address) return fetch(url, init);
  const u = new URL(url), address = pin.address, family = isIP(address);
  const lookup = (_host, o, cb) => (o && o.all ? cb(null, [{ address, family }]) : cb(null, address, family));
  return new Promise((resolve, reject) => {
    const req = (u.protocol === 'https:' ? httpsRequest : httpRequest)(u, { method: init.method || 'GET', headers: init.headers || {}, lookup, signal: init.signal }, (res) => {
      const headers = new Headers();
      for (const [k, v] of Object.entries(res.headers)) for (const x of [].concat(v)) headers.append(k, x);
      const empty = [204, 205, 304].includes(res.statusCode) || req.method === 'HEAD';
      if (empty) res.resume();
      resolve(new Response(empty ? null : Readable.toWeb(res), { status: res.statusCode, statusText: res.statusMessage, headers }));
    });
    req.on('error', reject);
    req.end(init.body);
  });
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
