// test:local-request: "is this request really from this computer?" (app/localRequest.mjs) and the API host guard (app/allowed-hosts.mjs).
// A request is local only when the peer is loopback, no proxy / tunnel header is present and the Host header is loopback.
// Behind `tailscale serve`, Funnel or any reverse proxy every request arrives from 127.0.0.1, so the peer alone proves nothing.
import { isLocalRequest, isHostOwner, isLoopbackPeer, isLoopbackHost, hasProxyHeader } from '../localRequest.mjs';
import { isHostOwner as cliHostOwner, isLoopback as cliLoopback } from '../claudeCli.mjs';
import { ALLOWED_HOSTS, hostAllowed, apiHostList, DEV_HEADERS } from '../allowed-hosts.mjs';

let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL  ' + m); } };
const req = (peer, headers = {}) => ({ socket: { remoteAddress: peer }, headers });

// [label, peer, headers, expected isLocalRequest]
const TABLE = [
  ['plain localhost', '127.0.0.1', { host: 'localhost:33033' }, true],
  ['127.0.0.1 host', '127.0.0.1', { host: '127.0.0.1:33033' }, true],
  ['127.0.0.1 host without port', '127.0.0.1', { host: '127.0.0.1' }, true],
  ['ipv6 loopback', '::1', { host: '[::1]:33033' }, true],
  ['ipv6 loopback no port', '::1', { host: '[::1]' }, true],
  ['mapped v4 peer', '::ffff:127.0.0.1', { host: 'localhost' }, true],
  ['upper-case Host', '127.0.0.1', { host: 'LOCALHOST:33033' }, true],
  ['desktop sidecar', '127.0.0.1', { host: '127.0.0.1:41234' }, true],
  ['tailscale serve shape: loopback peer + x-forwarded-for', '127.0.0.1', { host: 'localhost:33033', 'x-forwarded-for': '100.101.102.103' }, false],
  ['tailscale serve shape: ts.net Host', '127.0.0.1', { host: 'solvarium.tail314bf8.ts.net' }, false],
  ['tailscale serve identity header', '127.0.0.1', { host: 'localhost', 'tailscale-user-login': 'someone@example.com' }, false],
  ['funnel header', '127.0.0.1', { host: 'localhost', 'tailscale-funnel-request': '?1' }, false],
  ['any tailscale-* header', '127.0.0.1', { host: 'localhost', 'tailscale-user-name': 'x' }, false],
  ['x-forwarded-host', '127.0.0.1', { host: 'localhost', 'x-forwarded-host': 'evil.example' }, false],
  ['x-forwarded-proto', '127.0.0.1', { host: 'localhost', 'x-forwarded-proto': 'https' }, false],
  ['x-real-ip', '127.0.0.1', { host: 'localhost', 'x-real-ip': '203.0.113.9' }, false],
  ['forwarded', '127.0.0.1', { host: 'localhost', forwarded: 'for=203.0.113.9' }, false],
  ['via', '127.0.0.1', { host: 'localhost', via: '1.1 caddy' }, false],
  ['cloudflare tunnel', '127.0.0.1', { host: 'localhost', 'cf-connecting-ip': '203.0.113.9' }, false],
  ['empty proxy header still counts', '127.0.0.1', { host: 'localhost', 'x-forwarded-for': '' }, false],
  ['forged Host', '127.0.0.1', { host: 'evil.example' }, false],
  ['Host that only starts with localhost', '127.0.0.1', { host: 'localhost.evil.example' }, false],
  ['Host with user-info trick', '127.0.0.1', { host: 'localhost@evil.example' }, false],
  ['Host with a bad port', '127.0.0.1', { host: 'localhost:abc' }, false],
  ['bare ::1 Host (not valid in a Host header)', '::1', { host: '::1' }, false],
  ['no Host header', '127.0.0.1', {}, false],
  ['LAN peer', '192.168.1.20', { host: 'localhost' }, false],
  ['tailnet peer', '100.101.102.103', { host: 'localhost' }, false],
  ['no socket', undefined, { host: 'localhost' }, false],
];
for (const [label, peer, headers, want] of TABLE) ok(isLocalRequest(req(peer, headers)) === want, `isLocalRequest: ${label} -> ${want}`);
ok(isLocalRequest({ headers: { host: 'localhost' } }) === false, 'isLocalRequest: request without a socket -> false');
ok(isLocalRequest(null) === false, 'isLocalRequest: null -> false');

// pieces
ok(isLoopbackPeer('127.0.0.5') && isLoopbackPeer('::1') && isLoopbackPeer('::ffff:127.0.0.1') && !isLoopbackPeer('10.0.0.1') && !isLoopbackPeer(''), 'isLoopbackPeer');
ok(isLoopbackHost('localhost') && isLoopbackHost('[::1]:1') && !isLoopbackHost('127.0.0.2') && !isLoopbackHost(''), 'isLoopbackHost: only localhost, 127.0.0.1, [::1]');
ok(hasProxyHeader({ 'x-forwarded-for': '1.2.3.4' }) && !hasProxyHeader({ host: 'localhost', 'user-agent': 'x' }), 'hasProxyHeader');

// the host-owner rule: local, or (deliberate trust widening, SOLV_ACCOUNTS_TAILNET=1) a direct Tailscale peer
const tailEnv = { SOLV_ACCOUNTS_TAILNET: '1' };
ok(isHostOwner(req('127.0.0.1', { host: 'localhost' }), {}) === true, 'isHostOwner: local');
ok(isHostOwner(req('127.0.0.1', { host: 'localhost', 'x-forwarded-for': '1.2.3.4' }), {}) === false, 'isHostOwner: proxied loopback refused');
ok(isHostOwner(req('100.101.102.103', { host: 'solvarium.tail314bf8.ts.net' }), {}) === false, 'isHostOwner: tailnet peer refused without the opt-in');
ok(isHostOwner(req('100.101.102.103', { host: 'solvarium.tail314bf8.ts.net' }), tailEnv) === true, 'isHostOwner: tailnet peer passes with SOLV_ACCOUNTS_TAILNET=1');
ok(isHostOwner(req('127.0.0.1', { host: 'solvarium.tail314bf8.ts.net', 'tailscale-user-login': 'a@b' }), tailEnv) === false, 'isHostOwner: tailscale serve (loopback peer) refused even with the opt-in');
ok(isHostOwner(req('203.0.113.9', { host: 'localhost' }), tailEnv) === false, 'isHostOwner: public peer refused with the opt-in');

// claudeCli re-exports the same rule (cliPty, modelsetup, providerAccounts and managedAccounts use it)
ok(cliLoopback(req('127.0.0.1', { host: 'localhost:33033' })) === true, 'claudeCli.isLoopback: local');
ok(cliLoopback(req('127.0.0.1', { host: 'localhost:33033', 'x-forwarded-for': '1.2.3.4' })) === false, 'claudeCli.isLoopback: tailscale serve shape refused');
ok(cliLoopback(req('127.0.0.1', { host: 'solvarium.tail314bf8.ts.net' })) === false, 'claudeCli.isLoopback: ts.net Host refused');
ok(cliHostOwner(req('127.0.0.1', { host: 'evil.example' })) === false, 'claudeCli.isHostOwner: forged Host refused');

// library.mjs and cliPty.mjs refuse a forged request with 403 and accept a direct one
{
  const { folderLibrary } = await import('../library.mjs');
  let mw = null; folderLibrary.configureServer({ middlewares: { use(fn) { mw = fn; } } });
  const call = (headers, method = 'POST', url = '/api/library/folders') => new Promise((done) => {
    const r = { url, method, headers: { 'content-type': 'application/json', ...headers }, socket: { remoteAddress: '127.0.0.1' }, on(ev, fn) { if (ev === 'end') setImmediate(fn); return r; }, destroy() {} };
    const res = { statusCode: 200, setHeader() {}, writeHead(s) { res.statusCode = s; }, end() { done(res.statusCode); } };
    mw(r, res, () => done('next'));
  });
  ok(await call({ host: 'localhost:33033', 'x-forwarded-for': '1.2.3.4' }) === 403, 'library add: tailscale serve shape -> 403');
  ok(await call({ host: 'evil.example' }) === 403, 'library add: forged Host -> 403');
  ok(await call({ host: 'localhost:33033', 'tailscale-funnel-request': '?1' }) === 403, 'library add: funnel -> 403');
  ok(await call({ host: 'localhost:33033' }) !== 403, 'library add: direct localhost passes the local check');
}
{
  const { cliPtyMiddleware } = await import('../cliPty.mjs');
  const mw = cliPtyMiddleware({ bridge: { list: () => [] }, grants: { list: () => [] } });
  const call = (headers) => new Promise((done) => {
    const r = { url: '/api/fs/grants', method: 'GET', headers, socket: { remoteAddress: '127.0.0.1' } };
    const res = { statusCode: 200, setHeader() {}, end() { done(res.statusCode); } };
    mw(r, res, () => done('next'));
  });
  ok(await call({ host: 'localhost:33033', 'x-forwarded-for': '1.2.3.4' }) === 403, 'cli-pty: tailscale serve shape -> 403');
  ok(await call({ host: 'solvarium.tail314bf8.ts.net' }) === 403, 'cli-pty: ts.net Host -> 403');
  ok(await call({ host: 'localhost:33033' }) === 200, 'cli-pty: direct localhost -> 200');
}

// host guard (vite allowedHosts and the Node API)
ok(ALLOWED_HOSTS.includes('solvarium.tail314bf8.ts.net'), 'ALLOWED_HOSTS keeps the tailnet name');
ok(hostAllowed('localhost:33034', []) && hostAllowed('127.0.0.1:1', []) && hostAllowed('[::1]:1', []), 'hostAllowed: loopback always');
ok(hostAllowed('solvarium.tail314bf8.ts.net', ALLOWED_HOSTS) && !hostAllowed('evil.example', ALLOWED_HOSTS), 'hostAllowed: list');
ok(hostAllowed('acme.solvarium.test:443', ['.solvarium.test']) && hostAllowed('solvarium.test', ['.solvarium.test']) && !hostAllowed('evilsolvarium.test', ['.solvarium.test']), 'hostAllowed: suffix entry');
ok(!hostAllowed('', ALLOWED_HOSTS) && !hostAllowed(undefined, ALLOWED_HOSTS), 'hostAllowed: no Host refused');
ok(apiHostList({}) !== null, 'apiHostList: a local run (HOST unset = 127.0.0.1) has the guard on');
ok(apiHostList({ HOST: '0.0.0.0' }) === null, 'apiHostList: behind the deploy proxy (HOST=0.0.0.0) the guard is off');
ok(JSON.stringify(apiHostList({ HOST: '0.0.0.0', SOLVARIUM_ALLOWED_HOSTS: 'app.example, .example.org' })) === JSON.stringify([...ALLOWED_HOSTS, 'app.example', '.example.org']), 'apiHostList: SOLVARIUM_ALLOWED_HOSTS turns the guard on anywhere');
const tl = apiHostList({ SCHEDMATE_BASE_DOMAIN: 'solvarium.test', APP_URL: 'https://plan.example:8443/x' });
ok(hostAllowed('acme.solvarium.test', tl) && hostAllowed('plan.example:8443', tl) && !hostAllowed('evil.example', tl), 'apiHostList: tenant base domain and APP_URL host pass');
ok(DEV_HEADERS['X-Content-Type-Options'] === 'nosniff' && DEV_HEADERS['X-Frame-Options'] === 'SAMEORIGIN' && /no-referrer|same-origin/.test(DEV_HEADERS['Referrer-Policy']) && /camera=\(\)/.test(DEV_HEADERS['Permissions-Policy']), 'DEV_HEADERS: hardening.rs set (frames same-origin for GridCraft / PdfCraft)');

// the Node API refuses an unknown Host when the guard is on, and answers a loopback one
{
  const { createApp } = await import('../../server/index.mjs');
  const { openDb } = await import('../../server/db/index.mjs');
  const db = await openDb(':memory:');
  const app = createApp({ db, allowedHosts: apiHostList({}) });
  const call = (host) => new Promise((done) => {
    const r = { url: '/health', method: 'GET', headers: host ? { host } : {}, socket: { remoteAddress: '127.0.0.1' }, [Symbol.asyncIterator]: async function* () {} };
    const res = { headersSent: false, writeHead(s) { res.statusCode = s; res.headersSent = true; }, end() { done(res.statusCode); }, setHeader() {} };
    res.req = r;
    app(r, res);
  });
  ok(await call('evil.example') === 403, 'Node API: unknown Host -> 403');
  ok(await call('localhost:33034') === 200, 'Node API: loopback Host -> 200');
  ok(await call('solvarium.tail314bf8.ts.net') === 200, 'Node API: tailnet name (vite proxy keeps the Host) -> 200');
  const open = createApp({ db });
  const r2 = await new Promise((done) => { const r = { url: '/health', method: 'GET', headers: { host: 'evil.example' }, socket: { remoteAddress: '127.0.0.1' } }; const res = { headersSent: false, writeHead(s) { res.statusCode = s; }, end() { done(res.statusCode); } }; res.req = r; open(r, res); });
  ok(r2 === 200, 'Node API: createApp without allowedHosts keeps no guard (tests, deploy behind Caddy)');
}

console.log(fails ? `test:local-request FAIL ${fails} of ${n}` : `test:local-request ok ${n} checks`);
process.exit(fails ? 1 : 0);
