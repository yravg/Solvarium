// Upload local projects (T-10-05): what this browser saved is copied into an organisation through the real
// records API over HTTP, and the summary names what was copied and what was skipped. Throwaway in-memory
// database and in-memory storage. Usage: npm run test:upload-local
import { createServer } from 'node:http';
import { localBundle, uploadLocalProjects, recordsApi } from '../src/projects/uploadLocal.js';
import { openDb } from '../../server/db/migrate.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const storage = (obj) => { const m = new Map(Object.entries(obj).map(([k, v]) => [k, JSON.stringify(v)])); return { get length() { return m.size; }, key: i => [...m.keys()][i], getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

const act = (n) => Array.from({ length: n }, (_, i) => ({ id: 'A' + i, name: 'Task ' + i, dur: 5 }));
const local = storage({
  'airl.projects.v1': { seq: 4, projects: [
    { id: 1, code: 'RIV-1', name: 'Riverside build', cutoffs: [{ id: 1, label: 'Update 1', cutoff_date: '2026-09-01', ver: 1 }, { id: 2, label: 'Update 2', cutoff_date: '2026-09-08', ver: 2 }] },
    { id: 2, code: 'HARB', name: 'Harbour wall', cutoffs: [{ id: 3, label: 'Update 1', cutoff_date: '2026-09-02', ver: 1 }] },
    { id: 3, code: 'DEMO', name: 'Demo', kind: 'demo', cutoffs: [{ id: 4, label: 'Update 1', cutoff_date: '2026-09-01', ver: 1 }] },
  ] },
  'airl.projects.v1.p.1': { project: { activities: act(3) }, startDate: '2026-09-01' },
  'airl.projects.v1.p.2': { project: { activities: act(4) }, startDate: '2026-09-01' },
  'airl.projects.v1.r.2': { risks: { rows: [{ id: 'r1' }], carry: true } },
  'airl.projects.v1.p.3': { project: { activities: act(2) }, startDate: '2026-09-02' },
  'airl.scenarios.v1:RIV-1|Update 2|Riverside build': [{ id: 's1', name: 'Crash A1 2d' }],
  'airl.agent.sessions.v1': [{ id: 'c1', project: 'RIV-1', turns: [] }, { id: 'c2', project: 'HARB', turns: [] }, { id: 'c3', project: 'OTHER', turns: [] }],
  'airl.agent.lessons.v1': [{ id: 'l1', project: 'RIV-1', summary: 'Crash A1' }],
  'airl.updates.v1': [{ t: 1.5, kind: 'accepted', title: 'Crash A1', when: '2026-09-08T00:00:00Z' }],
});

console.log('local bundle');
const b = localBundle(local);
const riv = b.projects.find(p => p.code === 'RIV-1');
ok(riv.records.map(r => r[0]).join() === 'project,version,version,scenario,session,lesson', 'Riverside: the project, both dated versions, its scenarios, its chat session and its lesson');
ok(riv.records[1][3].payload.project.activities.length === 3 && riv.records[1][3].cutoff.label === 'Update 1', 'each version carries its activities and its Update label');
ok(b.projects.find(p => p.code === 'DEMO').demo && b.updates.length === 1, 'the demo is marked, and the updates feed is included');

console.log('upload over the records API');
const mailer = memoryMailer();
const db = await openDb(':memory:');
const srv = createServer(createApp({ db, mailer }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, s) => { const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(s ? { authorization: 'Bearer ' + s } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => null), cookie: r.headers.get('set-cookie') || '' }; };
const link = (to) => /signin=([\w-]+)/.exec([...mailer.outbox].reverse().find(x => x.to === to).text)[1];
const signIn = async (email) => { await call('POST', '/api/auth/link', { email }); return /sm_session=([^;]+)/.exec((await call('POST', '/api/auth/signin', { token: link(email) })).cookie)[1]; };
const authed = (s) => (url, opts = {}) => fetch(base + url, { ...opts, headers: { ...(opts.headers || {}), authorization: 'Bearer ' + s } });
try {
  const ana = await signIn('ana@example.com');
  const A = (await call('POST', '/api/orgs', { name: 'Org A' }, ana)).body.id;
  await call('PUT', `/api/orgs/${A}/records/project/HARB`, { data: { code: 'HARB', name: 'Harbour wall (already here)' } }, ana);

  const sum = await uploadLocalProjects(local, recordsApi(A, authed(ana)));
  ok(sum.copied.length === 1 && sum.copied[0].code === 'RIV-1' && sum.copied[0].versions === 2 && sum.copied[0].scenarios === 1 && sum.copied[0].sessions === 1 && sum.copied[0].lessons === 1, 'the summary lists Riverside as copied with 2 versions, 1 scenario, 1 chat session and 1 lesson');
  ok(sum.skipped.map(s => s.code + ':' + s.reason).sort().join() === 'DEMO:demo,HARB:exists', 'the summary lists the demo and the project already in the organisation as skipped, with the reason');
  ok(sum.updates === 1, 'the updates feed entry is copied');
  const v = (await call('GET', `/api/orgs/${A}/records/version?project=RIV-1`, null, ana)).body;
  ok(v.length === 2 && v.map(x => x.data.cutoff.label).sort().join() === 'Update 1,Update 2' && v.every(x => x.data.payload.project.activities.length === JSON.parse(local.getItem('airl.projects.v1.p.' + x.data.cutoff.id)).project.activities.length), 'in the organisation, Riverside opens with both Update versions and the same activities');
  ok((await call('GET', `/api/orgs/${A}/records/project/HARB`, null, ana)).body.data.name === 'Harbour wall (already here)', 'the project already in the organisation is not overwritten');

  const again = await uploadLocalProjects(local, recordsApi(A, authed(ana)));
  ok(again.copied.length === 0 && again.skipped.filter(s => s.reason === 'exists').length === 2 && again.updates === 0, 'uploading twice copies nothing new');

  const inv = await call('POST', `/api/orgs/${A}/invites`, { email: 'vi@example.com', role: 'viewer' }, ana);
  const vi = await signIn('vi@example.com');
  await call('POST', '/api/invites/accept', { token: inv.body.token }, vi);
  const bo = await signIn('bo@example.com');
  const B = (await call('POST', '/api/orgs', { name: 'Org B' }, bo)).body.id;
  const viewer = await uploadLocalProjects(local, recordsApi(B, authed(vi)));
  ok(viewer.copied.length === 0 && viewer.skipped.some(s => s.reason === 'refused'), 'an upload the server refuses is listed as refused, with the server\'s reason');

  const C = (await call('POST', '/api/orgs', { name: 'Org C' }, ana)).body.id;
  const demoOnly = storage({
    'airl.projects.v1': { seq: 2, projects: [
      { id: 1, code: 'DEMO-RIV', name: 'Riverside Depot — new build copy', kind: 'demo', cutoffs: [{ id: 1, label: 'Update 1', cutoff_date: '2026-09-01', ver: 1 }] },
      { id: 2, code: 'SP-ROAD-5', name: 'Demo and benchmark: 1km road #5 copy', kind: 'demo', cutoffs: [{ id: 2, label: 'Update 1', cutoff_date: '2026-09-01', ver: 1 }] },
    ] },
    'airl.updates.v1': Array.from({ length: 60 }, (_, i) => ({ t: i + 1, kind: 'calc', title: 'Update ' + i })),
  });
  const demoOnlyRes = await uploadLocalProjects(demoOnly, recordsApi(C, authed(ana)));
  ok(demoOnlyRes.copied.length === 0 && demoOnlyRes.skipped.length === 2 && demoOnlyRes.updates === 0, 'when 0 projects are copied (only unmodified demos), 0 updates feed entries are copied');

  const dupAndEdited = storage({
    'airl.projects.v1': { seq: 4, projects: [
      { id: 1, code: 'DEMO-RIV-2', name: 'Riverside Depot — new build copy copy', kind: 'my', cutoffs: [{ id: 1, label: 'Update 1', cutoff_date: '2026-09-01', ver: 1 }] },
      { id: 2, code: 'SP-ROAD-5', name: 'Demo and benchmark: 1km road #5 copy', kind: 'demo', cutoffs: [{ id: 2, label: 'Update 1', cutoff_date: '2026-09-01', ver: 1 }, { id: 3, label: 'Update 2', cutoff_date: '2026-09-08', ver: 2 }] },
      { id: 3, code: 'DEMO-J30', name: 'PSPLIB j301_1 copy', kind: 'demo', cutoffs: [{ id: 4, label: 'Update 1', cutoff_date: '2026-09-01', ver: 1 }] },
    ] },
    'airl.projects.v1.p.1': { project: { activities: act(3) }, startDate: '2026-09-01' },
    'airl.projects.v1.p.2': { project: { activities: act(4) }, startDate: '2026-09-01' },
    'airl.projects.v1.p.3': { project: { activities: act(5) }, startDate: '2026-09-08' },
  });
  let sawOptional = false;
  const spyFetch = (u, opts) => { if (String(u).includes('?optional=1')) sawOptional = true; return authed(ana)(u, opts); };
  const dupRes = await uploadLocalProjects(dupAndEdited, recordsApi(C, spyFetch));
  ok(dupRes.copied.map(c => c.code).sort().join() === 'DEMO-RIV-2,SP-ROAD-5', 'duplicated demo (kind my) and multi-version edited demo are copied, not skipped');
  ok(dupRes.skipped.map(s => s.code + ':' + s.reason).join() === 'DEMO-J30:demo', 'unmodified single-version gallery demo is still skipped');
  ok(sawOptional, 'recordsApi.exists uses ?optional=1 to avoid 404 console spam');
} finally { srv.closeAllConnections(); await new Promise(r => srv.close(r)); }

console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ upload suite passed');
process.exitCode = fails ? 1 : 0;
