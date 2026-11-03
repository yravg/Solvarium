// Account data export and admin deletion (T-12-06) over real HTTP on a throwaway in-memory database.
// The server listens on a random port and is closed before exit. Usage: npm run test:server-account
import { createServer } from 'node:http';
import { unzipSync, strFromU8 } from 'fflate';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

const mailer = memoryMailer();
const db = await openTestDb();
const srv = createServer(createApp({ db, mailer }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, session) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const buf = new Uint8Array(await res.arrayBuffer());
  let json = null; try { json = JSON.parse(strFromU8(buf)); } catch { /* a file */ }
  return { status: res.status, body: json, buf, type: res.headers.get('content-type') || '', disp: res.headers.get('content-disposition') || '', cookie: res.headers.get('set-cookie') || '' };
};
const linkFrom = (to, key) => { const m = [...mailer.outbox].reverse().find(x => x.to === to); const t = m && new RegExp(key + '=([\\w-]+)').exec(m.text); return t ? t[1] : ''; };
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const r = await call('POST', '/api/auth/signin', { token: linkFrom(email, 'signin'), name: email.split('@')[0] });
  return (/sm_session=([^;]+)/.exec(r.cookie) || [])[1];
};
const join = async (owner, org, email, role) => {
  const inv = await call('POST', `/api/orgs/${org}/invites`, { email, role }, owner);
  const s = await signIn(email);
  await call('POST', '/api/invites/accept', { token: inv.body.token }, s);
  return s;
};

try {
  const ana = await signIn('ana@example.com'), bo = await signIn('bo@example.com');
  const A = (await call('POST', '/api/orgs', { name: 'Org A' }, ana)).body.id;
  const B = (await call('POST', '/api/orgs', { name: 'Org B' }, bo)).body.id;
  const ed = await join(ana, A, 'ed@example.com', 'editor');
  const vi = await join(ana, A, 'vi@example.com', 'viewer');
  await call('PUT', `/api/orgs/${A}/records/project/p1`, { data: { name: 'Riverside test build', activities: 3 } }, ed);
  await call('PUT', `/api/orgs/${A}/records/version/v1`, { project: 'p1', data: { label: 'Baseline' } }, ana);
  await call('PUT', `/api/orgs/${A}/records/session/all`, { data: { sessions: [{ id: 's1', title: 'private chat' }] } }, ed); // home-hub: chat sessions are private
  await call('PUT', `/api/orgs/${B}/records/project/pb`, { data: { name: 'Org B only' } }, bo);

  console.log('export');
  const x = await call('GET', `/api/orgs/${A}/export`, null, vi);
  ok(x.status === 200 && x.type === 'application/zip' && /attachment; filename="schedmate-Org_A-\d{4}-\d\d-\d\d\.zip"/.test(x.disp), 'any member (here a viewer) downloads the organisation as a ZIP attachment');
  const zip = unzipSync(x.buf), names = Object.keys(zip);
  const read = (n) => JSON.parse(strFromU8(zip[n]));
  ok(['README.txt', 'organisation.json', 'members.json', 'records/project/p1.json', 'records/version/v1.json', 'account-audit.json', 'audit-log.json'].every(n => names.includes(n)), 'the ZIP holds the organisation, members, every record and the audit log');
  ok(read('records/project/p1.json').data.name === 'Riverside test build' && read('members.json').length === 3, 'record contents and all three members are in it');
  ok(!names.some(n => n.startsWith('records/session/')) && !Object.values(zip).some(b => strFromU8(b).includes('private chat')), 'chat sessions are private: none is in the organisation export (owner decision 2026-11-03)');
  ok(/sessions are private/i.test(strFromU8(zip['README.txt'])), 'the README says chat sessions are left out');
  ok(!names.some(n => strFromU8(zip[n]).includes('Org B only')), 'nothing from another organisation is in it');
  ok(read('model-setup.json').keySet === false && !names.some(n => /cfg_enc|apiKey/.test(strFromU8(zip[n]))), 'the model key never leaves the server');
  ok((await call('GET', `/api/orgs/${A}/export`, null, bo)).status === 404, 'an outsider gets 404 for the export');
  ok((await call('GET', `/api/orgs/${A}/export`)).status === 401, 'signed out gets 401');

  console.log('admin deletion');
  const edId = (await call('GET', '/api/auth/me', null, ed)).body.user.id;
  ok((await call('DELETE', `/api/orgs/${A}/members/${edId}`, null, vi)).status === 403, 'a viewer cannot delete an account');
  ok((await call('DELETE', `/api/orgs/${A}/members/${edId}`, null, bo)).status === 404, 'an owner of another organisation gets 404');
  const anaId = (await call('GET', '/api/auth/me', null, ana)).body.user.id;
  ok((await call('DELETE', `/api/orgs/${A}/members/${anaId}`, null, ana)).status === 409, 'an owner cannot delete their own account here');
  const shared = await join(bo, B, 'sam@example.com', 'editor');
  const invA = await call('POST', `/api/orgs/${A}/invites`, { email: 'sam@example.com', role: 'viewer' }, ana);
  await call('POST', '/api/invites/accept', { token: invA.body.token }, shared);
  const samId = (await call('GET', '/api/auth/me', null, shared)).body.user.id;
  ok((await call('DELETE', `/api/orgs/${A}/members/${samId}`, null, ana)).status === 409, 'someone who also belongs to an organisation the owner does not own is not deleted');

  const del = await call('DELETE', `/api/orgs/${A}/members/${edId}`, null, ana);
  ok(del.status === 200 && del.body.deleted === edId, 'the owner deletes the editor\'s account');
  ok((await call('GET', '/api/auth/me', null, ed)).status === 401, 'the deleted user\'s session no longer works');
  await call('POST', '/api/auth/link', { email: 'ed@example.com' });
  const again = await call('POST', '/api/auth/signin', { token: linkFrom('ed@example.com', 'signin') }, null);
  const newId = again.body && again.body.user && again.body.user.id;
  ok(newId && newId !== edId && again.body.orgs.length === 0, 'signing in again with that email reaches no organisation and none of the old data');
  const members = (await call('GET', `/api/orgs/${A}/members`, null, ana)).body;
  ok(!members.some(m => m.email === 'ed@example.com'), 'the members list no longer shows them');
  const p1 = (await call('GET', `/api/orgs/${A}/records/project/p1`, null, ana)).body;
  ok(p1.data.name === 'Riverside test build' && p1.updatedBy === anaId, 'the organisation keeps the project they wrote, now attributed to the owner');
  const audit = await db.all("SELECT * FROM account_audit WHERE action = 'delete-user'");
  ok(audit.length === 1 && audit[0].subject === edId && audit[0].actor === anaId && audit[0].account_id === A, 'the audit log keeps the deletion: who, whom and when');
  ok(!JSON.stringify(audit).includes('Riverside') && !JSON.stringify(audit).includes('ed@example.com'), 'the audit row holds no project content and no email');
  let blocked = false; try { await db.run('DELETE FROM account_audit'); } catch { blocked = true; }
  ok(blocked, 'the account audit is append-only');
} finally {
  srv.close();
  await db.close();
}

console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ account suite passed');
process.exit(fails ? 1 : 0);
