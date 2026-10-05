// Tenant isolation (T-10-04): a member of organisation B can neither read, find nor change anything that belongs
// to organisation A, on every organisation-scoped route, over real HTTP on a throwaway in-memory database.
// The server listens on a random port and is closed before exit. Usage: npm run test:server-tenants
import { createServer, request } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { KINDS } from '../../server/records.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

const mailer = memoryMailer();
const db = await openTestDb();
const srv = createServer(createApp({ db, mailer, baseDomain: 'schedmate.test' }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, session) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, body: json, text, cookie: res.headers.get('set-cookie') || '' };
};
// WS-001: the same server reached under another Host (fetch does not let a caller set it)
const onHost = (host, method, path, body, session) => new Promise((resolve, reject) => {
  const req = request(base + path, { method, headers: { host, 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) } }, (res) => {
    let text = ''; res.on('data', d => { text += d; }); res.on('end', () => { let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ } resolve({ status: res.statusCode, body: json }); });
  });
  req.on('error', reject); req.end(body ? JSON.stringify(body) : undefined);
});
const linkFrom = (to, key) => { const m = [...mailer.outbox].reverse().find(x => x.to === to); const t = m && new RegExp(key + '=([\\w-]+)').exec(m.text); return t ? t[1] : ''; };
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const r = await call('POST', '/api/auth/signin', { token: linkFrom(email, 'signin'), name: email.split('@')[0] });
  return (/sm_session=([^;]+)/.exec(r.cookie) || [])[1];
};

try {
  const ana = await signIn('ana@example.com'), bo = await signIn('bo@example.com'), vi = await signIn('vi@example.com');
  const A = (await call('POST', '/api/orgs', { name: 'Org A' }, ana)).body.id;
  const B = (await call('POST', '/api/orgs', { name: 'Org B' }, bo)).body.id;
  ok(A && B && A !== B, 'two organisations, one owner each');

  console.log('records inside one organisation');
  const secret = 'Riverside A secret';
  for (const kind of KINDS) {
    const r = await call('PUT', `/api/orgs/${A}/records/${kind}/r1`, { project: 'p1', data: { name: secret, kind } }, ana);
    ok(r.status === 200 && r.body.data.name === secret && r.body.updatedBy, `the owner saves a ${kind}`);
  }
  ok((await call('GET', `/api/orgs/${A}/records/project/r1`, null, ana)).body.data.name === secret, 'the owner reads it back');
  ok((await call('GET', `/api/orgs/${A}/records/version?project=p1`, null, ana)).body.length === 1, 'versions list by project');
  ok((await call('GET', `/api/orgs/${A}/records/lesson?q=riverside`, null, ana)).body.length === 1, 'search finds the lesson in its own organisation');
  ok((await call('GET', `/api/orgs/${A}/records/secrets`, null, ana)).status === 404, 'an unknown record kind is not found');
  ok((await call('GET', `/api/orgs/${A}/records/project/r1`)).status === 401, 'signed out: sign in first');

  console.log('organisation B against organisation A');
  // B saves a record with the same id in its own organisation: a separate row, A's stays untouched.
  ok((await call('PUT', `/api/orgs/${B}/records/project/r1`, { data: { name: 'B own' } }, bo)).status === 200, 'B saves its own project with the same id');
  ok((await call('GET', `/api/orgs/${A}/records/project/r1`, null, ana)).body.data.name === secret, "A's project with that id is unchanged");
  ok((await call('GET', `/api/orgs/${B}/records/project/r1`, null, bo)).body.data.name === 'B own', 'B reads only its own row');
  ok((await call('GET', `/api/orgs/${B}/records/lesson?q=riverside`, null, bo)).body.length === 0, "search in B never finds A's lesson");

  // Every organisation-scoped route, called by B with A's organisation id: never 200, never A's data.
  const attempts = [];
  for (const kind of KINDS) {
    attempts.push(['GET', `/api/orgs/${A}/records/${kind}`], ['GET', `/api/orgs/${A}/records/${kind}?q=riverside`], ['GET', `/api/orgs/${A}/records/${kind}/r1`],
      ['PUT', `/api/orgs/${A}/records/${kind}/r1`, { data: { name: 'overwritten by B' } }], ['PUT', `/api/orgs/${A}/records/${kind}/new`, { data: { name: 'planted by B' } }],
      ['DELETE', `/api/orgs/${A}/records/${kind}/r1`]);
  }
  attempts.push(['GET', `/api/orgs/${A}/members`], ['POST', `/api/orgs/${A}/invites`, { email: 'x@example.com', role: 'owner' }], ['PUT', `/api/orgs/${A}/members/anything`, { role: 'owner' }]);
  const leaks = [];
  for (const [method, path, body] of attempts) {
    const r = await call(method, path, body, bo);
    if (r.status === 200 || r.text.includes(secret)) leaks.push(`${method} ${path} → ${r.status}`);
    else if (r.status !== 404) leaks.push(`${method} ${path} → ${r.status} (expected 404)`);
  }
  ok(!leaks.length, `B gets 404 on all ${attempts.length} organisation-scoped calls against A` + (leaks.length ? ': ' + leaks.join('; ') : ''));
  const aRows = await db.all('SELECT kind, id, data FROM records WHERE account_id = ?', A);
  ok(aRows.length === KINDS.length && aRows.every(r => r.id === 'r1' && r.data.includes(secret)), "after B's attempts A holds the same six records, unchanged");
  ok(!(await call('GET', '/api/auth/me', null, bo)).body.orgs.some(o => o.id === A), "A is not in B's organisation list");

  console.log('roles inside organisation A');
  const inv = await call('POST', `/api/orgs/${A}/invites`, { email: 'vi@example.com', role: 'viewer' }, ana);
  await call('POST', '/api/invites/accept', { token: inv.body.token }, vi);
  ok((await call('GET', `/api/orgs/${A}/records/project/r1`, null, vi)).body.data.name === secret, 'a viewer reads the project');
  ok((await call('PUT', `/api/orgs/${A}/records/project/r1`, { data: { name: 'viewer edit' } }, vi)).status === 403, 'a viewer cannot change it');
  ok((await call('DELETE', `/api/orgs/${A}/records/project/r1`, null, vi)).status === 403, 'a viewer cannot delete it');
  ok((await call('DELETE', `/api/orgs/${A}/records/scenario/r1`, null, ana)).status === 200, 'the owner deletes a scenario');
  console.log('one subdomain per organisation (WS-001)');
  const sub = (org, subdomain, s) => call('PUT', `/api/orgs/${org}/subdomain`, { subdomain }, s);
  ok((await sub(A, 'acme', vi)).status === 403, 'a viewer cannot set the workspace address');
  ok((await sub(A, 'acme', bo)).status === 404, 'an outsider gets not found');
  for (const bad of ['a', 'Bad_Name', '-acme', 'acme-', 'a.b', 'www', 'api', 'x'.repeat(40)]) ok((await sub(A, bad, ana)).status === 400, `"${bad.slice(0, 12)}" is refused`);
  const set = await sub(A, ' Acme ', ana);
  ok(set.status === 200 && set.body.subdomain === 'acme' && set.body.host === 'acme.schedmate.test', 'the owner sets it; the reply gives the host');
  ok((await sub(B, 'acme', bo)).status === 409, 'a taken address is refused');
  ok((await sub(B, 'beta', bo)).status === 200, 'organisation B takes its own');
  const info = await onHost('acme.schedmate.test:443', 'GET', '/api/tenant');
  ok(info.status === 200 && info.body.tenant.id === A && info.body.tenant.name === 'Org A' && info.body.tenant.sso === false, 'GET /api/tenant on the subdomain names the organisation');
  ok((await call('GET', '/api/tenant')).body.tenant === null, 'the plain host has no tenant');
  ok((await onHost('www.schedmate.test', 'GET', '/api/tenant')).body.tenant === null, 'a reserved name is the plain host');
  ok((await onHost('acme.other.test', 'GET', '/api/tenant')).body.tenant === null, 'another domain is the plain host');
  ok((await onHost('nobody.schedmate.test', 'GET', '/api/tenant')).status === 404, 'an unknown subdomain is not found');
  ok((await onHost('nobody.schedmate.test', 'GET', '/health')).status === 200, '/health answers on any host');
  ok((await onHost('acme.schedmate.test', 'GET', `/api/orgs/${A}/records/project/r1`, null, ana)).body.data.name === secret, 'on its subdomain the organisation is served');
  // vi belongs to A only; make bo a member of A too, so only the host stands between bo and A's data on B's subdomain
  const inv2 = await call('POST', `/api/orgs/${A}/invites`, { email: 'bo@example.com', role: 'viewer' }, ana);
  await call('POST', '/api/invites/accept', { token: inv2.body.token }, bo);
  ok((await call('GET', `/api/orgs/${A}/records/project/r1`, null, bo)).status === 200, 'a member of both reads A on the plain host');
  ok((await onHost('beta.schedmate.test', 'GET', `/api/orgs/${A}/records/project/r1`, null, bo)).status === 404, 'not on the subdomain of B');
  ok((await onHost('beta.schedmate.test', 'GET', `/api/ai/setup?org=${A}`, null, bo)).status === 404, 'nor through ?org=');
  ok((await onHost('beta.schedmate.test', 'GET', '/api/ai/usage', null, bo)).status === 200 && (await onHost('acme.schedmate.test', 'GET', '/api/ai/usage', null, ana)).status === 200, 'a route without an organisation in the path acts for the tenant of the host');
  ok((await onHost('acme.schedmate.test', 'GET', `/api/orgs/${A}/records/project/r1`, null, null)).status === 401, 'the subdomain grants nothing without a session');
  ok((await sub(A, '', ana)).body.subdomain === null && (await onHost('acme.schedmate.test', 'GET', '/api/tenant')).status === 404, 'an empty value clears the address');
} finally {
  await new Promise(r => srv.close(r));
  await db.close();
}

console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ tenant isolation passed');
process.exit(fails ? 1 : 0);
