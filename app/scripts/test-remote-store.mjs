// Organisation storage for projects, versions, scenarios, chat sessions and lessons (T-10-03), over real HTTP
// against the API on a throwaway in-memory database: what one browser saves, a second browser of the same
// user sees; another organisation sees nothing. The server is closed before exit.
// Usage: npm run test:remote-store
import { createServer } from 'node:http';
import fs from 'node:fs';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import * as E from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.js';
import { createSessions } from '../src/agent/sessions.js';
import { createLessons } from '../src/agent/brain.js';
import { openRemoteStorage, recordFor, chooseStorage } from '../src/projects/remoteStorage.js';
import { openPlanApi } from '../src/projects/planApi.js';
import { makeServe } from '../recordsync.mjs';
import { readAccount, pickOrg, requestLink, signIn as signInLink, signOut, createOrg, linkToken, initials, ORG_KEY } from '../src/projects/account.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

console.log('key mapping');
ok(JSON.stringify(['airl.projects.v1', 'airl.projects.v1.p.7', 'airl.projects.v1.r.7', 'airl.projects.v1.session', 'airl.agent.sessions.v1', 'airl.agent.lessons.v1'].map(k => recordFor(k, 'u-1')))
  === JSON.stringify([['project', 'index'], ['version', '7'], ['scenario', '7'], ['project', 'session'], ['session', 'u.u-1'], ['lesson', 'all']]), 'project, version, scenario, last-open, chat and lesson keys map to organisation records; chats per user (session/u.<id>)');
ok(recordFor('airl.agent.sessions.v1') === null, 'with no user id the chat sessions stay in the browser (home-hub SES-009)');
ok(recordFor('airl.view.tab') === null && recordFor('airl.projects.v1.px') === null, 'other keys stay in the browser');

const mailer = memoryMailer();
const db = await openTestDb();
const srv = createServer(createApp({ db, mailer, admins: ['root@example.com'] })); // root: a server admin, to prove sessions stay private even to admins
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, session) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie') || '' };
};
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const m = [...mailer.outbox].reverse().find(x => x.to === email), token = /signin=([\w-]+)/.exec(m.text)[1];
  return (/sm_session=([^;]+)/.exec((await call('POST', '/api/auth/signin', { token })).cookie) || [])[1];
};
const as = (session) => (u, init = {}) => fetch(base + u, { ...init, headers: { ...(init.headers || {}), authorization: 'Bearer ' + session } });
const fetchText = async (n) => fs.readFileSync(new URL('../public/uploads/' + n, import.meta.url), 'utf8');

try {
  const ana = await signIn('ana@example.com'), bo = await signIn('bo@example.com');
  const orgA = (await call('POST', '/api/orgs', { name: 'Org A' }, ana)).body.id;
  const orgB = (await call('POST', '/api/orgs', { name: 'Org B' }, bo)).body.id;
  const anaId = (await call('GET', '/api/auth/me', null, ana)).body.user.id;

  console.log('first browser saves');
  const s1 = await openRemoteStorage({ org: orgA, fetchImpl: as(ana), user: anaId });
  // signed in, the app asks the plan service for every import (App.jsx); the server refuses a project written without it
  const store1 = createStore({ E, storage: s1, fetchText, planApi: await openPlanApi({ org: orgA, fetchImpl: as(ana) }) });
  const demo = await store1.createProject({ from_template: 'demo-j30' });
  const v2 = await store1.saveVersion(demo.cutoffs[0].id, {});
  store1.saveRecord(v2.id, 'scenarios', { id: 'sc1', name: 'Crane delay' });
  store1.setSession(demo.id, v2.id);
  createSessions(s1).create({ project: demo.code });
  createLessons(s1).add({ text: 'Crane lead time is 6 weeks', nodes: [] });
  await s1.flush();
  // gzip: a big JSON answer is compressed when the client accepts it (slow VPS link), and plain when it does not
  const rawGet = (enc) => fetch(base + '/api/orgs/' + orgA + '/records/version', { headers: { authorization: 'Bearer ' + ana, 'accept-encoding': enc } });
  const plain = await rawGet('identity'), zipped = await rawGet('gzip');
  ok(plain.headers.get('content-encoding') === null && zipped.headers.get('content-encoding') === 'gzip', 'a records list is gzipped only when the client asks for gzip');
  ok(JSON.stringify(await plain.json()) === JSON.stringify(await zipped.json()), 'the gzipped list decodes to the same records');
  ok(s1.errors.length === 0, 'every write reached the server' + (s1.errors.length ? ': ' + s1.errors[0] : ''));

  console.log('second browser, same user');
  const s2 = await openRemoteStorage({ org: orgA, fetchImpl: as(ana), user: anaId });
  const store2 = createStore({ E, storage: s2, fetchText });
  const p2 = (await store2.projects()).find(p => p.id === demo.id);
  ok(p2 && p2.name === demo.name && p2.cutoffs.map(c => c.label).join() === 'Update 1,Update 2', 'the project and its dated "Update N" versions are there');
  const loaded = await store2.loadVersion(v2.id);
  ok(loaded.project.activities.length === demo.cutoffs[0].activity_count && E.solveCPM(loaded.project).ok, 'the saved version opens with the same activities and solves');
  ok(store2.loadRecords(v2.id, 'scenarios').some(r => r.name === 'Crane delay'), 'the scenario is there');
  ok(store2.session()?.cutoff_id === v2.id, 'after a reload the last open project and version come from the organisation');
  ok(createSessions(s2).list().length === 1 && createLessons(s2).list().some(l => /Crane lead time/.test(l.text)), 'the chat session and the lesson are there');

  console.log('chat sessions are per user (home-hub SES-009)');
  const ed = await signIn('ed@example.com');
  const inv = await call('POST', `/api/orgs/${orgA}/invites`, { email: 'ed@example.com', role: 'editor' }, ana);
  await call('POST', '/api/invites/accept', { token: inv.body.token }, ed);
  const edId = (await call('GET', '/api/auth/me', null, ed)).body.user.id;
  const sEd = await openRemoteStorage({ org: orgA, fetchImpl: as(ed), user: edId });
  ok(createSessions(sEd).list().length === 0, 'another member of the same organisation sees none of the first user\'s chats');
  createSessions(sEd).create({ project: demo.code }); await sEd.flush();
  ok(sEd.errors.length === 0 && createSessions(await openRemoteStorage({ org: orgA, fetchImpl: as(ana), user: anaId })).list().length === 1, 'their own chat goes to their own record; the first user still has exactly one');
  const listIds = async (who) => (await call('GET', `/api/orgs/${orgA}/records/session`, null, who)).body.map(r => r.id);
  ok(JSON.stringify(await listIds(ana)) === JSON.stringify(['u.' + anaId]) && JSON.stringify(await listIds(ed)) === JSON.stringify(['u.' + edId]), 'listing session records returns the caller\'s own only');
  const anaRec = `/api/orgs/${orgA}/records/session/u.${anaId}`;
  const edGet = await call('GET', anaRec, null, ed), edPut = await call('PUT', anaRec, { data: '[]' }, ed), edDel = await call('DELETE', anaRec, null, ed);
  ok(edGet.status === 403 && edPut.status === 403 && edDel.status === 403 && typeof edGet.body.error === 'string' && !('data' in edGet.body), 'another member gets 403 on GET / PUT / DELETE of a user\'s session record ({ error })');
  ok((await call('GET', anaRec, null, ana)).status === 200, 'the user still reads their own');
  ok((await call('GET', `/api/orgs/${orgA}/records/session/u.${edId}`, null, ana)).status === 403, 'the organisation owner is no exception');
  const root = await signIn('root@example.com');
  const invR = await call('POST', `/api/orgs/${orgA}/invites`, { email: 'root@example.com', role: 'editor' }, ana);
  await call('POST', '/api/invites/accept', { token: invR.body.token }, root);
  ok((await call('GET', anaRec, null, root)).status === 403 && (await listIds(root)).length === 0, 'a server admin is no exception either');
  const own = await call('GET', anaRec, null, ana), stale = await call('PUT', anaRec, { data: own.body.data, base: 'not-the-revision' }, ana);
  ok(stale.status === 409 && stale.body.current && stale.body.current.id === 'u.' + anaId, 'the base-revision 409 still answers the owner with their current record');
  // two devices of one user, both opened before either wrote: the 409 merge keeps both sessions
  const d1 = await openRemoteStorage({ org: orgA, fetchImpl: as(ana), user: anaId }), d2 = await openRemoteStorage({ org: orgA, fetchImpl: as(ana), user: anaId });
  createSessions(d1).create({ project: 'D1' }); await d1.flush();
  createSessions(d2).create({ project: 'D2' }); await d2.flush();
  const after = createSessions(await openRemoteStorage({ org: orgA, fetchImpl: as(ana), user: anaId })).list().map(s => s.project).sort();
  ok(d1.errors.length + d2.errors.length === 0 && JSON.stringify(after) === JSON.stringify([demo.code, 'D1', 'D2'].sort()), 'two devices of one user still merge on the server (' + after.join(', ') + ')');
  ok((await call('PUT', `/api/orgs/${orgA}/records/session/all`, { data: '[]' }, ed)).status === 200 && (await call('GET', `/api/orgs/${orgA}/records/session/all`, null, ana)).status === 200, 'the legacy session/all keeps today\'s behaviour for old builds');

  console.log('one account, two tabs: your own newer save is not "someone else"');
  const t1 = await openRemoteStorage({ org: orgA, fetchImpl: as(ana), user: anaId }); // opened first, so it does not know of later writes yet
  const t2 = await openRemoteStorage({ org: orgA, fetchImpl: as(ana), user: anaId });
  t2.setItem('airl.projects.v1.r.77', '{"by":"tab2"}'); await t2.flush();
  t1.setItem('airl.projects.v1.r.77', '{"by":"tab1"}'); await t1.flush(); // its revision is stale by now: this used to bounce
  ok(t1.errors.length === 0 && t2.errors.length === 0, 'neither tab of one account is bounced off a record its own account moved' + (t1.errors[0] ? ': ' + t1.errors[0] : ''));
  ok(JSON.parse((await call('GET', `/api/orgs/${orgA}/records/scenario/77`, null, ana)).body.data).by === 'tab1', 'the later save of the same account goes on top (last write wins between one user\'s tabs)');
  ok(JSON.parse(t1.getItem('airl.projects.v1.r.77')).by === 'tab1', 'the writing tab reads its own newer text back');

  console.log('a different member is still a colleague: their version is kept');
  const t3 = await openRemoteStorage({ org: orgA, fetchImpl: as(ed), user: edId });
  const t4 = await openRemoteStorage({ org: orgA, fetchImpl: as(ana), user: anaId }); // opened before ed writes r.78
  t3.setItem('airl.projects.v1.r.78', '{"by":"ed"}'); await t3.flush();
  t4.setItem('airl.projects.v1.r.78', '{"by":"ana"}'); await t4.flush();
  ok(t3.errors.length === 0 && t4.errors.length > 0, 'a write on a stale revision against another member\'s record is refused');
  ok(JSON.parse((await call('GET', `/api/orgs/${orgA}/records/scenario/78`, null, ana)).body.data).by === 'ed', 'the colleague\'s version is kept');

  console.log('storage choice (T-10-06)');
  const loc = { getItem: () => null, setItem() {}, removeItem() {} };
  const emb = await chooseStorage({ embed: true, local: loc, fetchImpl: () => { throw new Error('no network in the single file'); } });
  ok(emb.mode === 'local' && emb.storage === loc && emb.reason === 'single-file build', 'single-file build: localStorage, no call to the API');
  const out = await chooseStorage({ local: loc, fetchImpl: (u, i) => fetch(base + u, i) });
  ok(out.mode === 'local' && out.storage === loc && out.reason === 'signed out', 'signed out: localStorage');
  const noApi = await chooseStorage({ local: loc, fetchImpl: async () => new Response('<!doctype html>', { status: 200 }) });
  ok(noApi.mode === 'local', 'dev server with no API (HTML reply): localStorage');
  const inn = await chooseStorage({ local: loc, fetchImpl: as(ana) });
  ok(inn.mode === 'remote' && inn.storage.org === orgA, 'signed in: the organisation storage');

  console.log('account shell (T-10-02)');
  const api = (session) => (u, init = {}) => fetch(base + u, { ...init, headers: { ...(init.headers || {}), ...(session ? { authorization: 'Bearer ' + session } : {}) } });
  ok((await readAccount({ embed: true, fetchImpl: () => { throw new Error('no network'); } })).state === 'none', 'single-file build: no account UI, no call to the API');
  ok((await readAccount({ fetchImpl: async () => new Response('<!doctype html>', { status: 200 }) })).state === 'none', 'dev server or static host (HTML reply): no account UI');
  ok((await readAccount({ fetchImpl: async () => { throw new TypeError('offline'); } })).state === 'none', 'offline: no account UI');
  ok((await readAccount({ fetchImpl: api(null) })).state === 'signed-out', 'API reachable, no session: signed out (the Sign in button shows)');
  await requestLink('cy@example.com', api(null));
  const cyTok = linkToken('?' + /signin=[\w-]+/.exec([...mailer.outbox].reverse().find(x => x.to === 'cy@example.com').text)[0]);
  const cyIn = await signInLink(cyTok, 'Cy Planner', api(null));
  ok(cyIn.user.email === 'cy@example.com' && cyIn.user.name === 'Cy Planner', 'the link from the email signs in and creates the account with the name given');
  let reused = ''; try { await signInLink(cyTok, '', api(null)); } catch (e) { reused = e.message; }
  ok(/invalid or has expired/.test(reused), 'the same link does not sign in twice');
  const cy = await signIn('cy@example.com');
  const me0 = await readAccount({ fetchImpl: api(cy) });
  ok(me0.state === 'signed-in' && me0.me.user.name === 'Cy Planner' && me0.me.orgs.length === 0 && initials(me0.me.user) === 'CP', 'signed in: the menu shows the user; no organisation yet');
  const o1 = await createOrg('Cy North', api(cy)), o2 = await createOrg('Cy South', api(cy));
  const me = (await readAccount({ fetchImpl: api(cy) })).me;
  ok(me.orgs.length === 2 && me.orgs.every(o => o.role === 'owner'), 'creating organisations from the menu makes the user their owner');
  ok(pickOrg(me, null).id === o1.id && pickOrg(me, o2.id).id === o2.id && pickOrg(me, orgA).id === o1.id, 'switcher: the picked organisation, else the first; one the user is not in falls back');
  const pickedLoc = (id) => ({ getItem: (k) => (k === ORG_KEY ? String(id) : null), setItem() {}, removeItem() {} });
  const s1c = await chooseStorage({ local: pickedLoc(o1.id), fetchImpl: api(cy) });
  await createStore({ E, storage: s1c.storage, fetchText, planApi: await openPlanApi({ org: o1.id, fetchImpl: api(cy) }) }).createProject({ from_template: 'demo-j30' }); await s1c.storage.flush();
  const s2c = await chooseStorage({ local: pickedLoc(o2.id), fetchImpl: api(cy) });
  ok(s1c.storage.org === o1.id && s2c.storage.org === o2.id, 'after a switch the app opens the picked organisation storage');
  ok((await createStore({ E, storage: s2c.storage, fetchText }).projects()).length === 0, 'a project saved in one organisation does not show in the other');
  const snoop = await chooseStorage({ local: pickedLoc(o1.id), fetchImpl: as(ana) });
  ok(snoop.storage.org === orgA, 'a saved organisation the user does not belong to is ignored (their own opens)');
  await signOut(api(cy));
  ok((await readAccount({ fetchImpl: api(cy) })).state === 'signed-out', 'sign out ends the session');

  console.log('other organisation');
  let refused = 0; try { await openRemoteStorage({ org: orgA, fetchImpl: as(bo) }); } catch (e) { refused = e.status; }
  ok(refused === 404, 'a member of Org B cannot open Org A storage (404, as if it did not exist)');
  const sB = await openRemoteStorage({ org: orgB, fetchImpl: as(bo) });
  ok((await createStore({ E, storage: sB, fetchText }).projects()).length === 0 && createSessions(sB).list().length === 0, 'Org B storage holds none of Org A projects or chats');
  const httpErrors = [];
  const spy = (session) => async (u, init = {}) => {
    const r = await fetch(base + u, { ...init, headers: { ...(init.headers || {}), ...(session ? { authorization: 'Bearer ' + session } : {}) } });
    if (r.status >= 400) httpErrors.push(r.status + ' ' + u);
    return r;
  };
  const boId = (await call('GET', '/api/auth/me', null, bo)).body.user.id;
  ok((await readAccount({ fetchImpl: spy(null) })).state === 'signed-out', 'signed-out readAccount stays quiet');
  const quietStore = await openRemoteStorage({ org: orgB, fetchImpl: spy(bo), user: boId });
  await quietStore.pull('airl.projects.v1.l.99');
  ok(httpErrors.length === 0, 'optional auth/session/setting/live probes produce 0 HTTP 4xx/5xx errors' + (httpErrors.length ? ': ' + httpErrors.join(', ') : ''));
  ok((await call('GET', `/api/orgs/${orgB}/records/project?q=${encodeURIComponent(demo.name)}`, null, bo)).body.length === 0, 'searching Org B for the Org A project name finds nothing');
} finally {
  await new Promise(r => srv.close(r));
  await db.close();
}

console.log('sync button endpoint (recordsync.mjs)');
{
  const calls = [];
  const serve = makeServe(async (mode) => { calls.push(mode); return { ok: true, out: 'fake ' + mode }; });
  const s = createServer((req, res) => serve(req, res, () => { res.statusCode = 404; res.end(); }));
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  const at = (path, init) => fetch(`http://127.0.0.1:${s.address().port}${path}`, init).then(async r => ({ status: r.status, body: await r.json().catch(() => null) }));
  const post = (body, headers = {}) => at('/api/records-sync', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const good = await post({ mode: 'both' });
  ok(good.status === 200 && good.body.ok && calls[0] === 'both', 'a local POST {mode: both} runs the sync and returns its output');
  ok((await post({ mode: 'pull then more' })).status === 400 && calls.length === 1, 'an unknown mode is refused and nothing runs');
  ok((await at('/api/records-sync')).status === 405, 'GET is refused');
  ok((await post({ mode: 'both' }, { 'sec-fetch-site': 'cross-site' })).status === 403, 'a cross-site page cannot start a sync');
  ok((await post({ mode: 'both' }, { 'x-forwarded-for': '100.1.1.1' })).status === 403 && calls.length === 1, 'a request through a proxy (not this computer) is refused');
  await new Promise(r => s.close(r));
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exitCode = fails ? 1 : 0;
