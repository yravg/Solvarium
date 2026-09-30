// Organisation storage for projects, versions, scenarios, chat sessions and lessons (T-10-03), over real HTTP
// against the API on a throwaway in-memory database: what one browser saves, a second browser of the same
// user sees; another organisation sees nothing. The server is closed before exit.
// Usage: npm run test:remote-store
import { createServer } from 'node:http';
import fs from 'node:fs';
import { openDb } from '../../server/db/migrate.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import * as E from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.js';
import { createSessions } from '../src/agent/sessions.js';
import { createLessons } from '../src/agent/brain.js';
import { openRemoteStorage, recordFor, chooseStorage } from '../src/projects/remoteStorage.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

console.log('key mapping');
ok(JSON.stringify(['airl.projects.v1', 'airl.projects.v1.p.7', 'airl.projects.v1.r.7', 'airl.projects.v1.session', 'airl.agent.sessions.v1', 'airl.agent.lessons.v1'].map(recordFor))
  === JSON.stringify([['project', 'index'], ['version', '7'], ['scenario', '7'], ['project', 'session'], ['session', 'all'], ['lesson', 'all']]), 'project, version, scenario, last-open, chat and lesson keys map to organisation records');
ok(recordFor('airl.view.tab') === null && recordFor('airl.projects.v1.px') === null, 'other keys stay in the browser');

const mailer = memoryMailer();
const db = openDb(':memory:');
const srv = createServer(createApp({ db, mailer }));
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

  console.log('first browser saves');
  const s1 = await openRemoteStorage({ org: orgA, fetchImpl: as(ana) });
  const store1 = createStore({ E, storage: s1, fetchText });
  const demo = await store1.createProject({ from_template: 'demo-j30' });
  const v2 = await store1.saveVersion(demo.cutoffs[0].id, {});
  store1.saveRecord(v2.id, 'scenarios', { id: 'sc1', name: 'Crane delay' });
  store1.setSession(demo.id, v2.id);
  createSessions(s1).create({ project: demo.code });
  createLessons(s1).add({ text: 'Crane lead time is 6 weeks', nodes: [] });
  await s1.flush();
  ok(s1.errors.length === 0, 'every write reached the server' + (s1.errors.length ? ': ' + s1.errors[0] : ''));

  console.log('second browser, same user');
  const s2 = await openRemoteStorage({ org: orgA, fetchImpl: as(ana) });
  const store2 = createStore({ E, storage: s2, fetchText });
  const p2 = (await store2.projects()).find(p => p.id === demo.id);
  ok(p2 && p2.name === demo.name && p2.cutoffs.map(c => c.label).join() === 'Update 1,Update 2', 'the project and its dated "Update N" versions are there');
  const loaded = await store2.loadVersion(v2.id);
  ok(loaded.project.activities.length === demo.cutoffs[0].activity_count && E.solveCPM(loaded.project).ok, 'the saved version opens with the same activities and solves');
  ok(store2.loadRecords(v2.id, 'scenarios').some(r => r.name === 'Crane delay'), 'the scenario is there');
  ok(store2.session()?.cutoff_id === v2.id, 'after a reload the last open project and version come from the organisation');
  ok(createSessions(s2).list().length === 1 && createLessons(s2).list().some(l => /Crane lead time/.test(l.text)), 'the chat session and the lesson are there');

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

  console.log('other organisation');
  let refused = 0; try { await openRemoteStorage({ org: orgA, fetchImpl: as(bo) }); } catch (e) { refused = e.status; }
  ok(refused === 404, 'a member of Org B cannot open Org A storage (404, as if it did not exist)');
  const sB = await openRemoteStorage({ org: orgB, fetchImpl: as(bo) });
  ok((await createStore({ E, storage: sB, fetchText }).projects()).length === 0 && createSessions(sB).list().length === 0, 'Org B storage holds none of Org A projects or chats');
  ok((await call('GET', `/api/orgs/${orgB}/records/project?q=${encodeURIComponent(demo.name)}`, null, bo)).body.length === 0, 'searching Org B for the Org A project name finds nothing');
} finally {
  await new Promise(r => srv.close(r));
  db.close();
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exitCode = fails ? 1 : 0;
