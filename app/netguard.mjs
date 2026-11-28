// Which hosts the local model-setup server (modelsetup.mjs) may call with a provider key (AI Capabilities, SSRF guard).
//   loopback (localhost, 127.x, ::1)      always: Ollama, LM Studio and other servers on this computer, http allowed
//   a host the user added to Local hosts  allowed on the private network over http, never link-local (cloud metadata)
//   anything else                         https only, and the name must resolve to public addresses only
// checkUrlShape runs on save (no DNS, 400 on a bad URL); checkBaseUrl runs before every call (DNS) through guardFetch.
import { isIP } from 'node:net';
import { lookup as dnsLookup } from 'node:dns/promises';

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
function norm(ip) {
  const a = String(ip || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '');
  return embeddedV4(a) || a;
}

// shortcut: same classifier as server/guard.mjs isPrivateAddress (server/ is not in the web-app image; test-agent checks both agree), share one file once that claim is free
export function isPrivateAddress(ip) {
  const a = norm(ip), kind = isIP(a);
  if (kind === 4) {
    const [x, y] = a.split('.').map(Number);
    return x === 0 || x === 10 || x === 127 || (x === 169 && y === 254) || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168)
      || (x === 100 && y >= 64 && y <= 127) || (x === 192 && y === 0) || (x === 198 && (y === 18 || y === 19)) || x >= 224;
  }
  if (kind === 6) return a === '::' || a === '::1' || /^f[cd]/.test(a) || /^fe[89ab]/.test(a) || /^ff/.test(a) || /^64:ff9b:/.test(a) || /^2001:db8:/.test(a);
  return true; // not an address at all: refuse
}

const isLinkLocal = (ip) => { const a = norm(ip); return /^169\.254\./.test(a) || (isIP(a) === 6 && /^fe[89ab]/.test(a)); };
const isLoopbackHost = (h) => { const a = norm(h); return a === 'localhost' || a === '::1' || (isIP(a) === 4 && a.startsWith('127.')); };
const HOSTNAME = /^[a-z0-9]([a-z0-9-]{0,62})(\.[a-z0-9]([a-z0-9-]{0,62}))*$/;
const PRIVATE_NAME = /(^|\.)(localhost|local|internal|lan|home|corp|intranet)$/;

/** A Local hosts entry: a host name or an IP address (no scheme, no port), lower case; never link-local or a metadata name. */
export function cleanLocalHost(raw) {
  const h = norm(String(raw || '').trim());
  if (!h || !(isIP(h) || HOSTNAME.test(h))) throw new Error('"' + String(raw).slice(0, 80) + '" is not a host name or IP address (leave out http:// and the port).');
  if (isLinkLocal(h) || /^metadata\b/.test(h)) throw new Error(h + ' is a link-local (cloud metadata) address and can never be added.');
  return h;
}

/** Save-time check, no DNS. -> { url, host, local: 'loopback' | 'lan' | '' }; throws an Error that reads as an instruction. */
export function checkUrlShape(raw, localHosts = []) {
  let u;
  try { u = new URL(String(raw)); } catch { throw new Error('The base URL is not a valid URL.'); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('The base URL must start with https:// (or http:// for a host on this computer or your network).');
  if (u.username || u.password) throw new Error('The base URL must not carry a user name or password; put the key in the API key field.');
  const host = norm(u.hostname);
  if (isLoopbackHost(host)) return { url: u, host, local: 'loopback' };
  if (isLinkLocal(host)) throw new Error(host + ' is a link-local (cloud metadata) address; it can never be called.');
  if (localHosts.includes(host)) return { url: u, host, local: 'lan' };
  if (isIP(host) ? isPrivateAddress(host) : PRIVATE_NAME.test(host)) throw new Error(host + ' is on a private network. Add it under Local hosts first to allow it.');
  if (u.protocol !== 'https:') throw new Error('An online host needs https://. For a server on your network, add it under Local hosts first.');
  return { url: u, host, local: '' };
}

const defaultLookup = (h) => dnsLookup(h, { all: true, verbatim: true });

/** Call-time check: checkUrlShape, then DNS: an online host must resolve to public addresses only, an added host never to link-local. */
export async function checkBaseUrl(raw, localHosts = [], lookup = defaultLookup) {
  const s = checkUrlShape(raw, localHosts);
  if (s.local === 'loopback') return s.url;
  let addrs;
  if (isIP(s.host)) addrs = [s.host];
  else {
    try { addrs = (await lookup(s.host)).map(r => (typeof r === 'string' ? r : r.address)); } catch { throw new Error(s.host + ' could not be resolved.'); }
  }
  if (!addrs.length) throw new Error(s.host + ' could not be resolved.');
  if (addrs.some(isLinkLocal)) throw new Error(s.host + ' resolves to a link-local (cloud metadata) address; it can never be called.');
  if (s.local !== 'lan' && addrs.some(isPrivateAddress)) throw new Error(s.host + ' resolves to a private network address. Add it under Local hosts first to allow it.');
  return s.url;
}

/** fetch that checks every URL first and never follows a redirect on its own (a 3xx comes back as the answer).
 *  shortcut: fetch resolves the name again (no address pin, unlike server/guard.mjs pinnedFetch), so a DNS rebinding in between is not caught; pin when the setup server runs outside this computer. */
export function guardFetch(fetchImpl, localHosts = [], lookup = defaultLookup) {
  return async (url, init = {}) => { await checkBaseUrl(url, localHosts, lookup); return fetchImpl(url, { ...init, redirect: 'manual' }); };
}
