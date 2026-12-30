// Security suite (T-12-07, strict review 2026-10-05): hostile inputs and the server's guards.
//   QA-01 XER %T __proto__ never reaches Object.prototype      QA-02 zip bomb refused before inflating
//   QA-03 SSRF guard on provider / identity-provider URLs       QA-04 auth rate limits (429 + Retry-After)
//   QA-05 expired links / sessions / invites purged             QA-06 CSP on the page, HSTS at the front door
//   QA-08 one HTML escaper, hostile names stay text             QA-09 Secure cookie from the scheme, CSRF check
//   QA-22 model setup locked when the front door has no auth    QA-23 no live-looking secrets in tracked files
//   FEAT-20 the approver role on the server
// Usage: npm run test:security  (no network: DNS answers and providers are injected)
import { zipSync, strToU8 } from 'fflate';
import { parseXER, xerToProject } from '../src/io/xer.js';
import { safeUnzip } from '../src/io/safeZip.ts';
import { listWorkbookSheets } from '../src/io/xlsxGantt.js';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import * as E from '../src/engine/engine.js';
import { facts, narrative } from '../src/analysis/reports/pack.ts';
import * as A from '../src/analysis/reports/audience.ts';
import { escapeHtml } from '../src/util/html.ts';
import { viewerScript } from '../src/workspace/logic/publish.ts';
import { lobDemo } from '../src/workspace/logic/lob.ts';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { createAuth, memoryMailer } from '../../server/auth.mjs';
import { isPrivateAddress, publicUrlGuard, csrfProblem } from '../../server/guard.mjs';
import { createLimiter, clientKey, trustProxyFrom, emailRuleFor } from '../../server/hardening.mjs';
import { createAi } from '../../server/ai.mjs';

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const APP = fileURLToPath(new URL('..', import.meta.url)), ROOT = path.join(APP, '..');
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name).split(path.sep).join('/')]);
const srcFiles = () => walk(path.join(APP, 'src')).filter(f => /\.(m?js|[jt]sx|ts)$/.test(f));
let fails = 0;
const ok = (c, m, extra) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || extra === undefined ? '' : '  -> ' + extra)); if (!c) fails++; };
const section = (t) => console.log('\n' + t);
const throws = (fn) => { try { fn(); return null; } catch (e) { return e; } };

section('QA-01 hostile XER table and field names');
{
  const xer = ['ERMHDR\t19.12\t2026-10-05\tProject\tadmin\tdb\tdb\tProject Management\tUSD',
    '%T\t__proto__', '%F\tpolluted\tother', '%R\tyes\tno',
    '%T\tconstructor', '%F\tprototype', '%R\tx',
    '%T\tTASK', '%F\ttask_id\t__proto__\ttask_code', '%R\t1\tevil\tA100', '%E'].join('\r\n');
  const e = throws(() => parseXER(xer));
  ok(!e, 'parseXER reads a file with %T __proto__ without throwing', e && e.message);
  ok(({}).fields === undefined && ({}).rows === undefined && ({}).polluted === undefined, 'Object.prototype gets no fields / rows / polluted');
  const px = e ? null : parseXER(xer);
  ok(px && Object.getPrototypeOf(px.tables) === null && px.tables.__proto__ && px.tables.__proto__.rows.length === 1, 'the table named __proto__ is an ordinary entry of a prototype-free map');
  ok(px && px.tables.TASK.rows[0].task_code === 'A100' && px.tables.TASK.rows[0].__proto__ === 'evil' && Object.getPrototypeOf(px.tables.TASK.rows[0]) === null, 'a field named __proto__ is plain data on the row');
  const e2 = throws(() => xerToProject(xer));
  ok(!e2 || !/prototype|undefined \(reading/.test(e2.message), 'xerToProject fails cleanly or not at all on the hostile file', e2 && e2.message);
  ok(({}).fields === undefined, 'still no pollution after xerToProject');
}

section('QA-02 zip bomb: decompressed size checked before inflating');
{
  const wb = '<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>';
  const rels = '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>';
  const pkg = { 'xl/workbook.xml': strToU8(wb), 'xl/_rels/workbook.xml.rels': strToU8(rels), 'xl/worksheets/sheet1.xml': strToU8('<worksheet><sheetData/></worksheet>') };
  const good = zipSync(pkg);
  ok(listWorkbookSheets(good).map(s => s.name).join() === 'S', 'a normal workbook still lists its sheets');
  // Forge the central directory: the sheet claims 300 MB unpacked (the real bomb has the same header; nothing is inflated to find out).
  const forge = (bytes, name, size) => {
    const b = bytes.slice(), dv = new DataView(b.buffer), nameBytes = strToU8(name);
    for (let i = 0; i < b.length - 46; i++) {
      if (dv.getUint32(i, true) !== 0x02014b50) continue;
      const n = dv.getUint16(i + 28, true);
      if (n === nameBytes.length && nameBytes.every((c, k) => b[i + 46 + k] === c)) { dv.setUint32(i + 24, size, true); return b; }
    }
    throw new Error('entry not found');
  };
  const bomb = forge(good, 'xl/worksheets/sheet1.xml', 300 * 1024 * 1024);
  const t0 = Date.now(), e = throws(() => listWorkbookSheets(bomb));
  ok(e && e.code === 'zip_bomb' && /300 MB/.test(e.message), 'a sheet declaring 300 MB is refused with a sentence naming the size', e && e.message);
  ok(Date.now() - t0 < 500, 'refused before anything is inflated (' + (Date.now() - t0) + ' ms)');
  const ratio = forge(good, 'xl/worksheets/sheet1.xml', 40 * 1024 * 1024);
  ok((throws(() => safeUnzip(ratio)) || {}).code === 'zip_bomb', 'a tiny package that claims 40 MB (ratio over 100) is refused');
  ok(Object.keys(safeUnzip(good)).length === 3, 'safeUnzip returns every part of a normal package');
  ok((throws(() => safeUnzip(zipSync({ a: new Uint8Array(3 * 1024 * 1024) }), { maxMB: 2 })) || {}).code === 'zip_bomb', 'a real 3 MB entry over a 2 MB cap is refused');
}

section('QA-02 every XLSX / ZIP reader goes through safeUnzip');
{
  const hits = srcFiles().filter(f => !f.endsWith('io/safeZip.ts') && /\bunzipSync\(/.test(readFileSync(f, 'utf8')));
  ok(hits.length === 0, 'no reader calls fflate unzipSync directly', hits.join(' | '));
}

const athrows = async (p) => { try { await p; return null; } catch (e) { return e; } };

section('QA-03 SSRF guard on provider and identity-provider addresses');
{
  const priv = ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:a9fe:a9fe', '224.0.0.1'];
  ok(priv.every(isPrivateAddress), 'loopback, RFC 1918, link-local / metadata, CGNAT, ULA, mapped and multicast are private', priv.filter(a => !isPrivateAddress(a)).join());
  ok(!['93.184.216.34', '8.8.8.8', '172.32.0.1', '2606:4700::1111'].some(isPrivateAddress), 'public addresses pass');
  // every IPv4-compatible (::/96) and IPv4-mapped (::ffff:0:0/96) form is judged by its IPv4 address, dotted or hex, canonical or not
  const embedded = ['::7f00:1', '::127.0.0.1', '::ffff:7f00:1', '::ffff:127.0.0.1', '::a00:1', '::ffff:a9fe:a9fe', '0:0:0:0:0:ffff:a00:1', '0::ffff:c0a8:101', '::0:7f00:1', '[::7f00:1]', '::2'];
  ok(embedded.every(isPrivateAddress), 'IPv4-compatible and IPv4-mapped forms of private addresses are private', embedded.filter(a => !isPrivateAddress(a)).join());
  ok(!['::808:808', '::8.8.8.8', '::ffff:808:808', '0:0:0:0:0:ffff:5db8:d822'].some(isPrivateAddress), 'IPv4-compatible and IPv4-mapped forms of public addresses are public');
  const dns = { 'api.example.com': ['93.184.216.34'], 'rebind.example.com': ['93.184.216.34', '10.0.0.5'], 'meta.example.com': ['169.254.169.254'] };
  const guard = publicUrlGuard({ allowPrivate: false, lookup: async (h) => (dns[h] || []).map(address => ({ address })) });
  ok(!(await athrows(guard('https://api.example.com/v1'))), 'an https provider on a public address passes');
  for (const [u, why] of [['http://api.example.com/v1', 'plain http'], ['https://169.254.169.254/latest/meta-data', 'the metadata address'], ['https://localhost:11434', 'localhost'],
    ['https://meta.example.com/', 'a name resolving to the metadata address'], ['https://rebind.example.com/', 'a name with one private address among public ones'], ['https://[::1]/', 'IPv6 loopback'],
    ['https://u:p@api.example.com/', 'credentials in the URL'], ['https://nowhere.example.com/', 'a name that does not resolve'], ['ftp://api.example.com/', 'another scheme']]) {
    const e = await athrows(guard(u));
    ok(e && e.status === 400, why + ' is refused with 400', e ? e.message : 'passed');
  }
  const self = publicUrlGuard({ allowPrivate: true });
  ok(!(await athrows(self('http://localhost:11434'))), 'SCHEDMATE_ALLOW_PRIVATE_AI=1 (allowPrivate) lets a self-hosted model on the private network through');
  // the AI service: nothing is fetched for a refused base URL, redirects are never followed
  const db = await openTestDb(), seen = [];
  const ai = createAi({ db, secret: 'test-secret', fetchImpl: async (url, init) => { seen.push([url, init.redirect]); return new Response('{"data":[]}', { status: 200 }); }, allowPrivate: false, lookup: async () => [{ address: '93.184.216.34' }] });
  await db.run("INSERT INTO accounts (name, created_at) VALUES ('Org', '2026-10-05')");
  const acc = (await db.get('SELECT id FROM accounts')).id;
  const t = await ai.test(acc, 'deepseek', { baseUrl: 'http://169.254.169.254/latest', apiKey: 'k-test' });
  ok(t.ok === false && /https|private/.test(t.detail) && seen.length === 0, 'POST /api/ai/setup/test with the metadata address: refused, no request made', JSON.stringify(t).slice(0, 160));
  await ai.test(acc, 'deepseek', { baseUrl: 'https://api.deepseek.com/v1', apiKey: 'k-test' });
  ok(seen.length === 1 && seen[0][1] === 'manual', 'a public provider is called with redirect: manual (a 3xx is never followed to an unchecked host)', JSON.stringify(seen));
  await db.close();
  const sso = readFileSync(path.join(ROOT, 'server', 'sso.mjs'), 'utf8');
  ok(/publicUrlGuard\(/.test(sso) && /redirect: 'manual'/.test(sso), 'the SSO issuer / token / JWKS fetches go through the same guard');
}

section('QA-04 rate limits on the auth routes');
{
  let clock = 0;
  const lim = createLimiter({ now: () => clock }); // the one limiter of the API (server/hardening.mjs)
  ok([1, 2, 3].map(() => lim.hit('k', 3, 60000)).every(w => w === 0) && lim.hit('k', 3, 60000) === 60, 'the 4th hit of a 3-per-minute key waits the rest of the window');
  clock = 60001;
  ok(lim.hit('k', 3, 60000) === 0, 'a new window starts clean');
  ok(clientKey({ headers: { 'x-forwarded-for': '1.1.1.1, 9.9.9.9' }, socket: { remoteAddress: '10.0.0.2' } }, true) === '9.9.9.9' && clientKey({ headers: { 'x-forwarded-for': '1.1.1.1' }, socket: { remoteAddress: '10.0.0.2' } }, false) === '10.0.0.2', 'X-Forwarded-For counts only behind a trusted proxy (its right-most entry)');
  ok(trustProxyFrom({ SCHEDMATE_TRUST_PROXY: 'yes' }) && trustProxyFrom({ TRUST_PROXY: '1' }) && !trustProxyFrom({}), 'SCHEDMATE_TRUST_PROXY, and TRUST_PROXY=1 as its alias');
  ok(emailRuleFor('POST', '/api/auth/link')[2] === 5 && emailRuleFor('POST', '/api/auth/signup') && !emailRuleFor('GET', '/api/auth/link'), 'the per-e-mail second key covers link, login and sign-up');
  const mailer = memoryMailer(), db = await openTestDb();
  const srv = createServer(createApp({ db, mailer }));
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + srv.address().port;
  const post = (p, body, h = {}) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) });
  try {
    const st = [];
    for (let i = 0; i < 6; i++) st.push((await post('/api/auth/link', { email: 'victim@example.com' })).status);
    const r6 = st[5];
    ok(st.slice(0, 5).every(s => s === 200) && r6 === 429, '5 sign-in links per e-mail per 15 min, the 6th gets 429', st.join());
    ok(mailer.outbox.filter(m => m.to === 'victim@example.com').length === 5, 'no mail is sent for a refused request');
    const r = await post('/api/auth/link', { email: 'victim@example.com' });
    ok(r.status === 429 && Number(r.headers.get('retry-after')) > 0 && /Too many attempts/.test((await r.json()).error), '429 carries Retry-After and a sentence');
    ok((await post('/api/auth/link', { email: 'other@example.com' })).status === 200, 'another e-mail from the same address is still served');
    const logins = [];
    for (let i = 0; i < 11; i++) logins.push((await post('/api/auth/login', { email: 'x@example.com', password: 'wrong-password' })).status);
    ok(logins.slice(0, 10).every(s => s === 401) && logins[10] === 429, 'password guessing on one account stops after 10 tries', logins.join());
  } finally { srv.closeAllConnections(); srv.close(); await db.close(); }
}

section('QA-05 expired links, sessions and invites are purged');
{
  let clock = Date.parse('2026-10-05T00:00:00Z');
  const db = await openTestDb(), mailer = memoryMailer();
  const auth = createAuth({ db, mailer, now: () => clock });
  await auth.requestLink('a@example.com');
  const t = /signin=([\w-]+)/.exec(mailer.outbox[0].text)[1];
  await auth.signIn(t, 'A');
  await auth.requestLink('b@example.com');
  clock += 31 * 86400000;
  const n = await auth.purgeExpired(true);
  ok(n.links >= 1 && n.sessions === 1, 'a month later the stale link and the expired session are deleted', JSON.stringify(n));
  ok((await db.get('SELECT COUNT(*) AS n FROM magic_links')).n === 0 && (await db.get('SELECT COUNT(*) AS n FROM sessions')).n === 0, 'nothing expired is left');
  await auth.requestLink('c@example.com');
  ok((await db.get('SELECT COUNT(*) AS n FROM magic_links')).n === 1, 'requestLink sweeps on its way (at most once a minute) and keeps the fresh link');
  await db.close();
}

section('QA-06 CSP on the page, HSTS at the front door');
{
  const serve = await import(pathToFileURL(path.join(ROOT, 'deploy', 'serve.mjs')).href);
  const csp = serve.contentSecurityPolicy('');
  const dir = (n) => (csp.split(';').map(s => s.trim()).find(s => s.startsWith(n + ' ')) || '');
  ok(/'self'/.test(dir('default-src')) && /'wasm-unsafe-eval'/.test(dir('script-src')) && !/'unsafe-inline'|'unsafe-eval'/.test(dir('script-src')) && dir('object-src') === "object-src 'none'" && dir('frame-ancestors') === "frame-ancestors 'self'", 'CSP: scripts from this origin + wasm-unsafe-eval only (no unsafe-inline / unsafe-eval), no plugins, no framing by others', csp);
  const hash = "'sha256-" + createHash('sha256').update(viewerScript(), 'utf8').digest('base64') + "'";
  ok(dir('script-src').includes(hash), 'the published-page preview script is allowed by its exact hash (update VIEWER_SCRIPT_HASH when publish.js changes)', hash);
  ok(dir('style-src').includes('https://fonts.googleapis.com') && dir('font-src').includes('https://fonts.gstatic.com'), 'the Google Fonts stylesheet and fonts still load');
  const tmp = mkdtempSync(path.join(process.env.TMPDIR || tmpdir(), 'sec-')), dist = path.join(tmp, 'dist');
  mkdirSync(path.join(dist, 'assets'), { recursive: true });
  writeFileSync(path.join(dist, 'index.html'), '<!doctype html><div id=root></div>');
  writeFileSync(path.join(dist, 'assets', 'a.js'), 'x');
  const srv = await serve.createApp({ appDir: APP, dist, dataDir: path.join(tmp, 'data'), libraryDir: '' });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const page = await fetch(base + '/');
    ok(page.headers.get('content-security-policy') === serve.contentSecurityPolicy(), 'serve.mjs sends the CSP with the page');
    ok(!(await fetch(base + '/assets/a.js')).headers.get('content-security-policy'), 'a script asset carries no page policy (module workers keep working)');
    // QA-22 on the same server: the model setup refuses writes from a public client when the front door has no password
    const pub = await fetch(base + '/api/model-setup', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9' }, body: '{}' });
    ok(pub.status === 403, 'QA-22: a model-setup write from a public address (no front-door auth, no admin token) gets 403', pub.status);
    ok((await fetch(base + '/api/model-setup')).status === 200, 'QA-22: reading the setup (key hints only) still works');
    const req = (h, ip = '203.0.113.9') => ({ method: 'PUT', headers: h, socket: { remoteAddress: ip } });
    ok(serve.modelSetupWriteAllowed(req({}, '127.0.0.1'), {}) && serve.modelSetupWriteAllowed(req({}), { SCHEDMATE_FRONT_AUTH: 'on' }) && !serve.modelSetupWriteAllowed(req({}), { SCHEDMATE_FRONT_AUTH: 'off' }),
      'QA-22: allowed on this machine, or behind the password (AUTH_MODE=on); refused for a public client with AUTH_MODE=off');
    ok(serve.modelSetupWriteAllowed(req({ 'x-solv-admin': '1' }), { SCHEDMATE_FRONT_AUTH: 'accounts' }) && !serve.modelSetupWriteAllowed(req({ 'x-solv-admin': '0' }), { SCHEDMATE_FRONT_AUTH: 'accounts' }) && !serve.modelSetupWriteAllowed(req({}, '127.0.0.1'), { SCHEDMATE_FRONT_AUTH: 'accounts' }),
      'AUTH_MODE=accounts: only an admin account (x-solv-admin from the gate) may write, not any signed-in user or a private address');
    ok(serve.modelSetupWriteAllowed(req({ 'x-schedmate-admin-token': 's3cret-token' }), { SCHEDMATE_ADMIN_TOKEN: 's3cret-token' }) && !serve.modelSetupWriteAllowed(req({ 'x-schedmate-admin-token': 'nope' }, '127.0.0.1'), { SCHEDMATE_ADMIN_TOKEN: 's3cret-token' }), 'QA-22: with SCHEDMATE_ADMIN_TOKEN set only the token counts');
    ok(!serve.modelSetupWriteAllowed(req({}, '192.168.1.5'), {}) && !serve.modelSetupWriteAllowed(req({}, '10.0.0.7'), {}) && serve.modelSetupWriteAllowed(req({}, '::1'), {}),
      'QA-22: a direct request (no proxy) from a LAN address may not write the model setup; only this machine may');
    ok(serve.modelSetupWriteAllowed(req({}, '172.17.0.1'), { SCHEDMATE_DIRECT_PRIVATE: '1' }) && !serve.modelSetupWriteAllowed(req({}, '203.0.113.9'), { SCHEDMATE_DIRECT_PRIVATE: '1' }), 'QA-22: inside the image (SCHEDMATE_DIRECT_PRIVATE=1) the Docker gateway may write, a public address may not');
    ok(serve.modelSetupWriteAllowed(req({ 'x-forwarded-for': '172.18.0.1' }, '172.18.0.3'), {}) && !serve.modelSetupWriteAllowed(req({ 'x-forwarded-for': '203.0.113.9' }, '172.18.0.3'), {}),
      'QA-22: behind the compose proxy (AUTH_MODE=off, bound to 127.0.0.1 by deploy.sh) the docker gateway still counts, a public client does not');
    ok(serve.DEFAULT_HOST === '127.0.0.1', 'serve.mjs listens on 127.0.0.1 unless HOST says otherwise (the Docker image sets HOST=0.0.0.0)');
  } finally { srv.closeAllConnections(); srv.close(); rmSync(tmp, { recursive: true, force: true }); }
  const caddy = readFileSync(path.join(ROOT, 'deploy', 'caddy', 'Caddyfile.on'), 'utf8'), compose = readFileSync(path.join(ROOT, 'deploy', 'docker-compose.yml'), 'utf8');
  ok(/header Strict-Transport-Security "max-age=31536000"/.test(caddy), 'Caddyfile.on sends HSTS (honoured by browsers on the https site)');
  ok(/SCHEDMATE_FRONT_AUTH: \$\{AUTH_MODE:-on\}/.test(compose), 'compose tells the app whether caddy asks for the password');
}

section('QA-08 one HTML escaper; hostile activity names stay text');
{
  ok(escapeHtml(`<img src=x onerror=alert(1)>"'&`) === '&lt;img src=x onerror=alert(1)&gt;&quot;&#39;&amp;', 'escapeHtml escapes & < > " and \'');
  const builders = ['analysis/reports/charts.ts', 'analysis/reports/cover.ts', 'analysis/reports/layout.ts', 'analysis/reports/manifest.ts', 'analysis/reports/pack.ts', 'workspace/logic/lob.ts', 'workspace/logic/printModel.ts'];
  const own = builders.filter(f => !/import \{ escapeHtml as esc \} from '\.\.\/\.\.\/util\/html\.(?:js|ts)'/.test(readFileSync(path.join(APP, 'src', f), 'utf8')));
  ok(own.length === 0, 'the report / print builders use the shared escaper, not a copy of their own', own.join());
  const EVIL = `<img src=x onerror=alert(1)>"`;
  const lob = lobDemo(), p0 = { ...lob.project, ext: lob.ext };
  const P = { ...p0, name: EVIL, activities: p0.activities.map((a, i) => ({ ...a, name: EVIL + i })) };
  const meta = { name: EVIL, rev: 'rev 02', dataDate: '01/07/2024', startDate: '2024-07-01' };
  const F = facts(E, P, meta.startDate, null);
  const V = A.visuals({ project: P, meta, F, sim: null });
  const rep = A.audienceReport(A.resolveAudience([], 'pmo'), { project: P, meta, F, sim: null, nar: narrative(P, meta, F, null, null), rows: P.activities.slice(0, 3).map(a => ({ id: a.id, name: a.name, checks: 0, slipWd: null })) });
  const html = [V.kpi.html, V.gantt.html, V.tl.html, A.audienceHtml(rep, { rev: 'rev 02', dataDate: '01/07/2024', parity: 'n/a', version: 'v', generated: 'now' })].join('\n');
  ok(!/<img\b/i.test(html) && !/\sonerror=/i.test(html.replace(/&lt;img src=x onerror=alert\(1\)&gt;/g, '')), 'Gantt, time-location, KPI and the audience page: no live <img> or onerror from a name');
  ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'), 'the hostile name is printed as text');
}

section('QA-09 Secure cookie from the scheme; cross-site writes refused');
{
  const r = (h, method = 'POST') => ({ method, headers: { host: 'app.example.com', cookie: 'sm_session=abc', 'content-type': 'application/json', ...h } });
  ok(csrfProblem(r({ 'sec-fetch-site': 'same-site' }), 'sm_session') && csrfProblem(r({ origin: 'https://evil.example.com' }), 'sm_session'), 'a cookie-borne write from a sibling subdomain or another origin is refused');
  ok(csrfProblem(r({ 'content-type': 'text/plain', 'content-length': '10' }), 'sm_session'), 'a cookie-borne form post (text/plain body) is refused');
  ok(!csrfProblem(r({ 'sec-fetch-site': 'same-origin', origin: 'https://app.example.com', 'content-length': '2' }), 'sm_session') && !csrfProblem({ method: 'POST', headers: { authorization: 'Bearer t', 'content-type': 'text/plain' } }, 'sm_session') && !csrfProblem(r({}, 'GET'), 'sm_session'),
    'same-origin JSON, a bearer-token script and a GET pass');
  const mailer = memoryMailer(), db = await openTestDb();
  const srv = createServer(createApp({ db, mailer, appUrl: 'https://app.example.com' }));
  await new Promise(res => srv.listen(0, '127.0.0.1', res));
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    await fetch(base + '/api/auth/link', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 's@example.com' }) });
    const tok = /signin=([\w-]+)/.exec(mailer.outbox[0].text)[1];
    const si = await fetch(base + '/api/auth/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: tok }) });
    ok(/;\s*Secure/.test(si.headers.get('set-cookie') || ''), 'APP_URL https -> the session cookie is Secure without NODE_ENV=production', si.headers.get('set-cookie'));
    const cookie = /sm_session=[^;]+/.exec(si.headers.get('set-cookie'))[0];
    const x = await fetch(base + '/api/orgs', { method: 'POST', headers: { cookie, 'content-type': 'text/plain' }, body: '{"name":"Evil"}' });
    ok(x.status === 403, 'over HTTP: a cookie-borne text/plain write is refused before the route runs', x.status);
  } finally { srv.closeAllConnections(); srv.close(); await db.close(); }
}

section('QA-23 no live-looking secrets in tracked text');
{
  const files = [...walk(path.join(APP, 'src')), ...walk(path.join(APP, 'scripts')), ...walk(path.join(ROOT, 'server')), ...walk(path.join(ROOT, 'deploy'))].filter(f => /\.(m?js|jsx|json|ya?ml|env|sh|sql)$/.test(f) && !/node_modules/.test(f));
  const PAT = /sk-ant-[A-Za-z0-9_-]{20,}|\bAKIA[0-9A-Z]{16}\b|\bAIza[0-9A-Za-z_-]{35}\b|\bghp_[A-Za-z0-9]{36}\b|xox[bp]-[A-Za-z0-9-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/;
  const hits = files.filter(f => PAT.test(readFileSync(f, 'utf8')));
  ok(hits.length === 0, 'no API-key / private-key pattern in app, server or deploy files', hits.join(' | '));
}

section('FEAT-20 the approver role on the server');
{
  const mailer = memoryMailer(), db = await openTestDb();
  const srv = createServer(createApp({ db, mailer }));
  await new Promise(res => srv.listen(0, '127.0.0.1', res));
  const base = 'http://127.0.0.1:' + srv.address().port;
  const call = async (method, p, body, session) => { const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
  const signIn = async (email) => {
    await call('POST', '/api/auth/link', { email });
    const t = /signin=([\w-]+)/.exec([...mailer.outbox].reverse().find(m => m.to === email).text)[1];
    const r = await fetch(base + '/api/auth/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: t }) });
    return /sm_session=([^;]+)/.exec(r.headers.get('set-cookie'))[1];
  };
  try {
    const own = await signIn('own@example.com'), org = (await call('POST', '/api/orgs', { name: 'Org' }, own)).body.id;
    const join = async (email, role) => {
      await call('POST', `/api/orgs/${org}/invites`, { email, role }, own);
      const t = /invite=([\w-]+)/.exec([...mailer.outbox].reverse().find(m => m.to === email).text)[1];
      const s = await signIn(email); const a = await call('POST', '/api/invites/accept', { token: t }, s); return [s, a];
    };
    const [apr, acc] = await join('apr@example.com', 'approver'), [ed] = await join('ed@example.com', 'editor');
    ok(acc.status === 200 && acc.body.role === 'approver', 'an owner invites an approver; the database accepts the role (migration 021)', JSON.stringify(acc));
    const put = await call('PUT', `/api/orgs/${org}/records/lesson/l1`, { data: { t: 1 } }, apr);
    ok(put.status === 403 && /Approvers/.test(put.body.error), 'an approver cannot write records (403)', JSON.stringify(put));
    const edSign = await call('POST', `/api/orgs/${org}/signoff`, { subject: 'CR-01 accept', project: 'P1' }, ed);
    ok(edSign.status === 403 && /only an approver or an owner signs off/.test(edSign.body.error), 'an editor calling the sign-off route gets 403 with the screens\' sentence', JSON.stringify(edSign));
    const aSign = await call('POST', `/api/orgs/${org}/signoff`, { subject: 'CR-01 accept', project: 'P1', ref: 'cr-01' }, apr);
    ok(aSign.status === 200 && aSign.body.role === 'approver', 'the approver signs off', JSON.stringify(aSign));
    ok((await call('POST', `/api/orgs/${org}/signoff`, { subject: 'merge', project: 'P1' }, own)).status === 200, 'an owner signs off too');
    const forged = await call('POST', `/api/orgs/${org}/audit`, { action: 'signoff', subject: 'CR-02 accept' }, ed);
    ok(forged.status === 403, 'an editor cannot forge a sign-off row through the audit trail', JSON.stringify(forged));
    const trail = await call('GET', `/api/orgs/${org}/audit?action=signoff`, null, own);
    ok(trail.status === 200 && trail.body.rows.length === 2 && trail.body.rows.every(r => r.action === 'signoff') && trail.body.rows[0].user === 'apr@example.com', 'the trail holds exactly the two real sign-offs', JSON.stringify(trail.body).slice(0, 200));
    ok((await call('POST', `/api/orgs/${org}/plan/import`, { name: 'X' }, apr)).status === 403, 'an approver cannot change projects through the plan route');
  } finally { srv.closeAllConnections(); srv.close(); await db.close(); }
}

console.log(fails ? `\n${fails} FAILED` : '\nall security checks passed');
process.exit(fails ? 1 : 0);
