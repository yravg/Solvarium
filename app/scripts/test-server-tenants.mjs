// Tenant isolation (T-10-04): a member of organisation B can neither read, find nor change anything that belongs
// to organisation A, on every organisation-scoped route, over real HTTP on a throwaway in-memory database.
// The server listens on a random port and is closed before exit. Usage: npm run test:server-tenants
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { KINDS } from '../../server/records.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

const mailer = memoryMailer();
const db = await openTestDb();
const srv = createServer(createApp({ db, mailer }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, session) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, body: json, text, cookie: res.headers.get('set-cookie') || '' };
};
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
} finally {
  await new Promise(r => srv.close(r));
  await db.close();
}

console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ tenant isolation passed');
process.exit(fails ? 1 : 0);
