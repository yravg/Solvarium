// PLG-063: connectors with admin-held secrets and scheduled server runs (server/connectors.mjs over real HTTP, SQLite in memory or PostgreSQL
// through test:server-pg). A local fake HTTP service stands in for the outside system. Checked: only an owner sets a connector up; the secret
// is sealed, never answered, never in the audit trail and never handed to the extension; a JS command placed on routine.cadence with run
// 'server' runs in the sandbox (sandbox.mjs) at its cadence and on Run now; inside it the connector is the only network (fetchText, fetch,
// another connector, path tricks all refused); every call and run is an audit row of the organisation; the kill list stops a scheduled run.
// Synthetic: "Acme Planning" is the demo organisation.
// Usage: npm run test:plg-connectors
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { createConnectors, capped, MAX_ANSWER } from '../../server/connectors.mjs';
import { pinnedFetch } from '../../server/guard.mjs';
import { validateManifest } from '../src/plugins/manifest.js';
import { scopeText } from '../src/plugins/schema.js';

let fails = 0, passed = 0;
const ok = (c, m, extra) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || extra === undefined ? '' : ' | ' + JSON.stringify(extra))); if (c) passed++; else fails++; };

// ---- the outside system: records every request it gets
const hits = [];
const fake = createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  hits.push({ method: req.method, url: req.url, key: req.headers['x-api-key'] || null, host: req.headers.host, body });
  if (req.url.startsWith('/api/items') && req.method === 'GET') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify([{ id: 1, trade: 'civil' }, { id: 2, trade: 'mech' }])); }
  if (req.url === '/api/items' && req.method === 'POST') { res.writeHead(201, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ stored: JSON.parse(body || 'null') })); }
  if (req.url === '/api/moved') { res.writeHead(302, { location: 'http://127.0.0.1:1/elsewhere' }); return res.end(); }
  res.writeHead(404); res.end('no');
});
await new Promise(r => fake.listen(0, '127.0.0.1', r));
const FAKE = `http://127.0.0.1:${fake.address().port}`;
const SECRET = 'sk-test-connector-0123456789';

let clock = Date.parse('2026-10-25T08:00:00Z');
const mailer = memoryMailer();
const db = await openTestDb();
const app = createApp({ db, mailer, now: () => clock, admins: ['ops@example.com'], triggerSecret: 'cron-secret',
  connectors: { secret: 'test-connector-seal', allowPrivate: true } }); // allowPrivate: the fake service listens on 127.0.0.1
const srv = createServer(app);
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, session, headers = {}) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, body: json, text };
};
const linkFrom = (to, key) => { const m = [...mailer.outbox].reverse().find(x => x.to === to); const t = m && new RegExp(key + '=([\\w-]+)').exec(m.text); return t ? t[1] : ''; };
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const res = await fetch(base + '/api/auth/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: linkFrom(email, 'signin'), name: email.split('@')[0] }) });
  return (/sm_session=([^;]+)/.exec(res.headers.get('set-cookie') || '') || [])[1];
};
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const PULL = `const ctx = await api.context();
const r = await api.connector('crm', { path: '/items', query: { since: '2026-10-01' } });
const w = await api.connector('crm', { path: '/items', method: 'POST', body: { from: ctx.key, count: r.body.length } });
await api.log('pulled ' + r.body.length);
return { count: r.body.length, status: r.status, stored: w.status, trigger: ctx.trigger };`;
const PROBE = `const out = {};
try { await fetchText('https://example.com/'); out.fetchText = 'reached'; } catch (e) { out.fetchText = 'refused: ' + e.message; }
try { await fetch('${FAKE}/api/items'); out.fetch = 'reached'; } catch (e) { out.fetch = 'refused'; }
try { await api.connector('erp', { path: '/' }); out.erp = 'reached'; } catch (e) { out.erp = e.message; }
try { await api.connector('crm', { path: '/../admin' }); out.dots = 'reached'; } catch (e) { out.dots = e.message; }
try { await api.connector('crm', { path: '//evil.example/x' }); out.host = 'reached'; } catch (e) { out.host = e.message; }
try { await api.connector('crm', { path: '/items', method: 'TRACE' }); out.method = 'reached'; } catch (e) { out.method = e.message; }
const moved = await api.connector('crm', { path: '/moved' });
out.redirect = moved.status;
out.context = Object.keys(await api.context()).sort().join(',');
out.apis = Object.keys(api).sort().join(',');
return out;`;
const pkg = (version) => ({
  manifest: { key: 'acme.sync', name: 'CRM sync', version, apps: ['solvarium'], author: { name: 'Acme Planning' }, scopes: ['connectors:crm'],
    commands: [
      { id: 'pull', kind: 'js', file: 'pull.js', placements: [{ at: 'routine.cadence', cadence: 'hourly', run: 'server' }] },
      { id: 'probe', kind: 'js', file: 'probe.js', placements: [{ at: 'routine.cadence', cadence: 'daily', run: 'server' }] },
      { id: 'local', kind: 'js', file: 'pull.js', placements: [{ at: 'palette' }] },
    ] },
  files: { 'pull.js': b64(PULL), 'probe.js': b64(PROBE) },
});

try {
  console.log('answer cap');
  ok(await capped(new Response('ok')) === 'ok', 'a small answer is read whole');
  let big = ''; try { await capped(new Response(new Uint8Array(MAX_ANSWER + 1))); } catch (e) { big = e.message; }
  ok(/over 1 MB/.test(big), 'an answer over 1 MB is refused while it streams', big);
  console.log('manifest: connectors:<name> and run "server"');
  const m0 = pkg('1.0.0').manifest, files0 = { 'pull.js': new Uint8Array(1), 'probe.js': new Uint8Array(1) };
  ok(validateManifest(m0, { files: files0 }).ok, 'a JS command on routine.cadence with run "server" and the scope connectors:crm is valid');
  ok(validateManifest({ ...m0, commands: [m0.commands[2]] }).errors.some(e => /connectors:crm.*not needed/.test(e)), 'connectors:crm with no server command: "not needed"');
  ok(validateManifest({ ...m0, scopes: ['connectors:CRM'] }).errors.some(e => /unknown scope/.test(e)), 'connectors:CRM (capitals): unknown scope');
  ok(validateManifest({ ...m0, commands: [{ ...m0.commands[0], kind: 'spider-script', file: 'pull.spd' }] }).errors.some(e => /only a JS command runs on the server/.test(e)), 'a Spider script cannot run on the server');
  ok(validateManifest({ ...m0, commands: [{ ...m0.commands[0], placements: [{ at: 'palette', run: 'server' }] }] }).errors.some(e => /run belongs to routine.cadence only/.test(e)), 'run on another placement is refused');
  const st = scopeText(['connectors:crm'], 'id')[0];
  ok(st.tier === 'T3' && /konektor crm/.test(st.text) && /crm connector/.test(scopeText(['connectors:crm'])[0].text), 'the install dialog says it in plain words (en + id), tier T3');

  const ana = await signIn('ana@example.com'), ed = await signIn('ed@example.com'), vi = await signIn('vi@example.com'), bo = await signIn('bo@example.com'), ops = await signIn('ops@example.com');
  const A = (await call('POST', '/api/orgs', { name: 'Acme Planning' }, ana)).body.id;
  await call('POST', '/api/orgs', { name: 'Other org' }, bo);
  for (const [s, email, role] of [[ed, 'ed@example.com', 'editor'], [vi, 'vi@example.com', 'viewer']]) {
    const inv = await call('POST', `/api/orgs/${A}/invites`, { email, role }, ana);
    await call('POST', '/api/invites/accept', { token: inv.body.token }, s);
  }
  const C = `/api/orgs/${A}/connectors`;

  console.log('connector setup (owner only, secret sealed)');
  ok((await call('PUT', C + '/crm', { baseUrl: FAKE + '/api', header: 'x-api-key', secret: SECRET }, ed)).status === 403, 'an editor cannot set up a connector: 403');
  ok((await call('PUT', C + '/crm', { baseUrl: FAKE + '/api', secret: SECRET }, bo)).status === 404, 'a stranger: 404');
  ok((await call('PUT', C + '/crm', { baseUrl: 'ftp://files.example/x' }, ana)).status === 400, 'an ftp:// address: 400');
  ok((await call('PUT', C + '/crm', { baseUrl: FAKE + '/api', header: 'cookie' }, ana)).status === 400, 'the secret header cannot be cookie or host: 400');
  let r = await call('PUT', C + '/crm', { baseUrl: FAKE + '/api', header: 'x-api-key', secret: SECRET }, ana);
  ok(r.status === 200 && r.body.connector.secretSet && r.body.connector.hint === '...6789' && !r.text.includes(SECRET), 'the owner sets up crm: secretSet, hint ...6789, the secret is not in the answer');
  r = await call('GET', C, null, vi);
  ok(r.status === 200 && r.body.connectors.length === 1 && !r.text.includes(SECRET), 'a viewer lists the connector without its secret');
  const stored = await db.get('SELECT secret_enc FROM ext_connectors WHERE account_id = ?', A);
  ok(stored.secret_enc && !stored.secret_enc.includes(SECRET) && !Buffer.from(stored.secret_enc.split('.')[2], 'base64').toString().includes(SECRET), 'the stored secret is sealed (AES-GCM), not plain text');
  r = await call('PUT', C + '/crm', { secret: '' }, ana);
  ok(r.body.connector.secretSet && r.body.connector.hint === '...6789' && r.body.connector.baseUrl === FAKE + '/api', 'a blank secret keeps the stored one (and the address)');
  const strict = createConnectors({ db, auth: app.auth, secret: 'x', allowPrivate: false, lookup: async () => [{ address: '10.0.0.5' }] });
  let e1 = null; try { await strict.save({ id: (await db.get("SELECT id FROM users WHERE email = 'ana@example.com'")).id, email: 'ana@example.com' }, A, 'erp', { baseUrl: 'https://erp.example/api' }); } catch (e) { e1 = e; }
  ok(e1 && e1.status === 400 && /private network/.test(e1.message), 'without the private switch an address that resolves to a private network is refused');
  e1 = null; try { await createConnectors({ db, auth: app.auth, secret: '', allowPrivate: true }).save({ id: (await db.get("SELECT id FROM users WHERE email = 'ana@example.com'")).id, email: 'ana@example.com' }, A, 'erp', { baseUrl: FAKE, secret: 's' }); } catch (e) { e1 = e; }
  ok(e1 && e1.status === 503, 'without SCHEDMATE_CONNECTOR_SECRET no secret can be stored: 503');

  console.log('the extension');
  const X = `/api/orgs/${A}/extensions`;
  ok((await call('POST', X + '/acme.sync/versions', pkg('1.0.0'), ed)).status === 200, 'an editor creates acme.sync@1.0.0 (static scan passes)');
  ok((await call('POST', X + '/acme.sync/deploy', { version: '1.0.0' }, ana)).body.added.join() === 'connectors:crm', 'the deploy asks consent for connectors:crm');
  await call('PUT', X + '/policy', { blockT3: true }, ana);
  ok((await call('POST', X + '/acme.sync/deploy', { version: '1.0.0', consent: true }, ana)).body.code === 'blocked_t3', 'the F172 switch "block T3" refuses a connector extension');
  await call('PUT', X + '/policy', { blockT3: false }, ana);
  ok((await call('POST', X + '/acme.sync/deploy', { version: '1.0.0', consent: true }, ana)).body.live === '1.0.0', 'with consent 1.0.0 goes live');
  r = await call('GET', X + '/acme.sync/runs', null, vi);
  ok(r.status === 200 && r.body.runs.map(x => x.command + ':' + x.cadence).join() === 'pull:hourly,probe:daily' && r.body.runs.every(x => x.status === null), 'two server runs listed (the palette command is not one), never run yet');

  console.log('scheduled runs');
  ok((await call('POST', '/api/triggers/extensions', {}, null, { 'x-trigger-secret': 'wrong' })).status === 401, 'the cron door needs the trigger secret: 401');
  r = await call('POST', '/api/triggers/extensions', {}, null, { 'x-trigger-secret': 'cron-secret' });
  ok(r.status === 200 && r.body.ran.map(x => x.command + ':' + x.status).join() === 'pull:ok,probe:ok', 'the cron tick runs both due commands', r.body);
  const gets = hits.filter(h => h.method === 'GET' && h.url.startsWith('/api/items'));
  ok(gets.length === 1 && gets[0].url === '/api/items?since=2026-10-01' && gets[0].key === SECRET, 'the outside system got GET /api/items?since=... with the secret header the host added');
  const posts = hits.filter(h => h.method === 'POST');
  ok(posts.length === 1 && JSON.parse(posts[0].body).from === 'acme.sync' && JSON.parse(posts[0].body).count === 2, 'and the POST with the JSON body');
  r = await call('GET', X + '/acme.sync/runs', null, vi);
  const pull = r.body.runs.find(x => x.command === 'pull'), probe = r.body.runs.find(x => x.command === 'probe').result;
  ok(pull.status === 'ok' && pull.result.count === 2 && pull.result.stored === 201 && pull.result.trigger === 'schedule' && pull.calls === 2, 'the run state keeps the result (2 items, stored 201, trigger schedule, 2 calls)');
  ok(/^refused: Network access to example\.com is not allowed/.test(probe.fetchText), 'inside: fetchText is refused (no host is allowed)', probe.fetchText);
  ok(probe.fetch === 'refused', 'inside: there is no fetch');
  ok(/^SCOPE_DENIED/.test(probe.erp), 'inside: a connector the manifest does not name is refused (SCOPE_DENIED)', probe.erp);
  ok(/^VALIDATION/.test(probe.dots) && /^VALIDATION/.test(probe.host) && /^VALIDATION/.test(probe.method), 'inside: "..", "//host" and an unknown method are refused (VALIDATION)', probe);
  ok(probe.redirect === 302 && !hits.some(h => h.url === '/elsewhere'), 'a redirect comes back as 302, never followed');
  ok(probe.context === 'at,command,key,org,trigger,version' && probe.apis === 'connector,context,log', 'the code sees only connector, context and log; the context has no secret');
  ok(hits.length === 3, 'the outside system saw exactly the three connector calls (GET, POST, the redirect), nothing else', hits.map(h => h.method + ' ' + h.url));
  r = await call('POST', '/api/triggers/extensions', {}, null, { 'x-trigger-secret': 'cron-secret' });
  ok(r.body.ran.length === 0, 'a second tick in the same hour runs nothing');
  clock += 3600e3 + 1000;
  r = await call('POST', '/api/triggers/extensions', {}, null, { 'x-trigger-secret': 'cron-secret' });
  ok(r.body.ran.map(x => x.command).join() === 'pull', 'an hour later the hourly pull runs again, the daily probe does not');

  console.log('run now');
  ok((await call('POST', X + '/acme.sync/runs/pull', {}, vi)).status === 403, 'a viewer cannot run it: 403');
  ok((await call('POST', X + '/acme.sync/runs/pull', {}, bo)).status === 404, 'a stranger: 404');
  ok((await call('POST', X + '/acme.sync/runs/local', {}, ed)).status === 404, 'a command that is not a server run: 404');
  r = await call('POST', X + '/acme.sync/runs/pull', {}, ed);
  ok(r.status === 200 && r.body.status === 'ok' && r.body.result.trigger === 'manual' && r.body.logs[0] === 'pulled 2', 'an editor runs pull now: ok, trigger manual, its log line');

  console.log('audit');
  const rows = await db.all("SELECT \"user\" AS u, subject, result, detail, message FROM audit_log WHERE account_id = ? AND action = 'connector' ORDER BY id", A);
  const calls = rows.filter(x => x.subject === 'x:acme.sync@1.0.0 -> crm');
  ok(calls.length === 7 && calls.every(x => JSON.parse(x.detail).path), 'every connector call is an audit row (7: 3 on the first tick, 2 an hour later, 2 on Run now; refused calls make none), with method and path', calls.length);
  ok(calls.some(x => x.u === 'x:acme.sync@1.0.0' && JSON.parse(x.detail).trigger === 'schedule') && calls.some(x => x.u === 'ed@example.com' && JSON.parse(x.detail).trigger === 'manual'), 'the actor is x:acme.sync@1.0.0 on a schedule and the member on Run now');
  ok(rows.some(x => x.subject === 'x:acme.sync@1.0.0 run pull') && rows.some(x => x.subject === 'setup crm'), 'runs and the setup are audited too');
  ok(!(await db.all('SELECT detail, message, subject FROM audit_log')).some(x => JSON.stringify(x).includes(SECRET)), 'the secret is in no audit row');

  console.log('DNS rebinding: the address is resolved and checked again at call time, and the request is pinned to it');
  {
    const anaUser = { id: (await db.get("SELECT id FROM users WHERE email = 'ana@example.com'")).id, email: 'ana@example.com' };
    const was = await db.get('SELECT base_url FROM ext_connectors WHERE account_id = ? AND name = ?', A, 'crm');
    let answer = '93.184.216.34'; const asked = [], sent = [];
    const rebind = createConnectors({ db, auth: app.auth, now: () => clock, secret: 'test-connector-seal', allowPrivate: false,
      lookup: async (h) => { asked.push(h); return [{ address: answer, family: answer.includes(':') ? 6 : 4 }]; },
      fetchImpl: async (url, init, pin) => { sent.push({ url, pin, key: init.headers['x-api-key'] }); return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }); },
      run: async ({ api }) => { try { return { ok: true, value: await api.connector('crm', { path: '/items' }) }; } catch (e) { return { ok: false, error: e.message }; } } });
    await rebind.save(anaUser, A, 'crm', { baseUrl: 'https://crm.rebind.example/api' });
    ok(asked.join() === 'crm.rebind.example', 'save: the name resolves to a public address and is stored');
    r = await rebind.runNow(anaUser, A, 'acme.sync', 'pull');
    ok(r.status === 'ok' && sent.length === 1 && sent[0].pin && sent[0].pin.address === '93.184.216.34' && sent[0].key === SECRET && asked.length === 2,
      'a public answer at call time: resolved again, and the request is pinned to that checked address', { r, sent });
    for (const bad of ['127.0.0.1', '10.0.0.7', '169.254.169.254', '::1']) {
      answer = bad; const n = sent.length;
      r = await rebind.runNow(anaUser, A, 'acme.sync', 'pull');
      ok(r.status === 'error' && /CONNECTOR: The connector address points to a private network/.test(r.error) && sent.length === n,
        'public at save, ' + bad + ' at call: refused before any request', r);
    }
    await db.run('UPDATE ext_connectors SET base_url = ? WHERE account_id = ? AND name = ?', was.base_url, A, 'crm');
    const hostSeen = hits.length;
    const res = await pinnedFetch('http://rebind.invalid:' + fake.address().port + '/api/items', { headers: { 'x-api-key': 'k' } }, { address: '127.0.0.1' });
    ok(res.status === 200 && (await res.json()).length === 2 && hits.length === hostSeen + 1 && hits[hostSeen].host === 'rebind.invalid:' + fake.address().port,
      'pinnedFetch connects to the pinned address without asking DNS (rebind.invalid never resolves), Host header kept');
    hits.length = hostSeen;
  }

  console.log('kill list and removal');
  await call('POST', '/api/extensions/kill-list', { key: 'acme.sync', reason: 'leaks data' }, ops);
  clock += 3600e3 + 1000;
  const before = hits.length;
  r = await call('POST', '/api/triggers/extensions', {}, null, { 'x-trigger-secret': 'cron-secret' });
  ok(r.body.ran.map(x => x.status).join() === 'refused' && hits.length === before, 'a killed extension does not run: refused, no call made');
  await call('DELETE', '/api/extensions/kill-list/acme.sync', null, ops);
  ok((await call('DELETE', C + '/crm', null, ed)).status === 403 && (await call('DELETE', C + '/crm', null, ana)).status === 200, 'only the owner removes the connector');
  r = await call('POST', X + '/acme.sync/runs/pull', {}, ed);
  ok(r.body.status === 'error' && /NOT_FOUND/.test(r.body.error) && hits.length === before, 'without the connector the run fails with NOT_FOUND and makes no call');
} catch (e) { fails++; console.error(e); }

srv.close(); fake.close(); await db.close();
console.log(`\n${passed} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
