// G42 project folders: one level on the local store and on the server.
// Local: create, rename, move, refuse a non-empty delete, share fans out, delete never removes projects.
// Server: the same, with owner/admin, editor and viewer checks, and a name of 1-80 characters with no control characters.
// Usage: node scripts/test-project-folders.mjs
import fs from 'node:fs';
import * as E from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.js';
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const throws = async (fn, re, m) => { try { await fn(); ok(false, m + ' (no error)'); } catch (e) { ok(re.test(e.message), m + ' → ' + e.message); } };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

console.log('local store');
{
  const api = createStore({ E, storage: mem(), fetchText: async () => '' });
  const names = await api.projects();
  ok(Array.isArray(names), 'projects() still lists projects');
  if (typeof api.createFolder !== 'function') ok(false, 'createFolder is missing');
  else {
  await throws(() => api.createFolder({ name: '  \n ' }), /control/, 'a control character in a name is refused');
  await throws(() => api.createFolder({ name: '   ' }), /1 to 80/, 'a blank name is refused');
  await throws(() => api.createFolder({ name: 'a'.repeat(81) }), /1 to 80/, 'a name over 80 characters is refused');
  const folder = await api.createFolder({ name: '  Bridge  ' });
  ok(folder.name === 'Bridge' && folder.id != null, 'create trims the name');
  const renamed = await api.renameFolder(folder.id, 'Harbour');
  ok(renamed.name === 'Harbour', 'rename');
  const a = await api.createProject({ from_template: 'blank', name: 'Alpha' });
  const b = await api.createProject({ from_template: 'blank', name: 'Beta' });
  const c = await api.createProject({ from_template: 'blank', name: 'Gamma' });
  const before = (await api.projects()).length;
  await api.moveProject(a.id, folder.id);
  await api.moveProject(b.id, folder.id);
  await throws(() => api.deleteFolder(folder.id), /not empty|still has projects/i, 'a folder that still has projects is not deleted');
  ok((await api.projects()).length === before, 'the refused delete leaves every project');
  await api.shareProject(c.id, { userId: 'u2', role: 'grantee' });
  const shared = await api.shareFolder(folder.id, { userId: 'u2', role: 'grantee' });
  const rows = await api.projects();
  const access = (id) => (rows.find(p => p.id === id).access || []).map(x => x.userId + ':' + x.role).sort().join();
  ok(shared.projectIds.map(String).sort().join() === [a.id, b.id].map(String).sort().join(), 'folder share names the projects in the folder');
  ok(access(a.id) === access(c.id) && access(b.id) === access(c.id) && access(a.id) === 'u2:grantee', 'folder share writes the same per-project grant');
  ok(!rows.find(p => p.id === c.id).folder_id, 'a project outside the folder is not moved by the share');
  await api.moveProject(a.id, null);
  await api.moveProject(b.id, null);
  ok((await api.projects()).every(p => !p.folder_id), 'move out leaves projects loose');
  await api.deleteFolder(folder.id);
  const left = await api.projects();
  ok(left.length === before && !(await api.folders()).some(f => f.id === folder.id), 'deleting the empty folder keeps the projects and drops the folder');
  let homeList = null;
  try { ({ homeList } = await import('../src/projects/folders.js')); } catch { /* red until the module exists */ }
  if (homeList) {
    const held = await api.createFolder({ name: 'Yard' });
    await api.moveProject(a.id, held.id);
    const home = homeList(await api.folders(), await api.projects());
    ok(home.folders[0] && home.folders[0].id === held.id && home.folders[0].projects.some(p => p.id === a.id) && home.loose.every(p => p.id !== a.id), 'the list is folders first, then loose projects');
  } else ok(false, 'folders module missing');
  }
}

console.log('server routes');
{
  let t = Date.now();
  const mailer = memoryMailer();
  const db = await openTestDb();
  const srv = createServer(createApp({ db, mailer, now: () => t, admins: ['root@example.com'] }));
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const call = async (method, path, body, s) => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(s ? { authorization: 'Bearer ' + s } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const link = (to) => /signin=([\w-]+)/.exec([...mailer.outbox].reverse().find(x => x.to === to).text)[1];
  try {
    const sign = async (email) => {
      await call('POST', '/api/auth/link', { email });
      const token = link(email);
      const r = await fetch(base + '/api/auth/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, name: email.split('@')[0] }) });
      const cookie = r.headers.get('set-cookie') || '';
      return (/sm_session=([^;]+)/.exec(cookie) || [])[1];
    };
    const ana = await sign('ana@example.com');
    const ed = await sign('ed@example.com');
    const vi = await sign('vi@example.com');
    const root = await sign('root@example.com');
    const bo = await sign('bo@example.com');
    const A = (await call('POST', '/api/orgs', { name: 'Org A' }, ana)).body.id;
    const B = (await call('POST', '/api/orgs', { name: 'Org B' }, bo)).body.id;
    const invite = async (email, role) => {
      const inv = await call('POST', `/api/orgs/${A}/invites`, { email, role }, ana);
      await call('POST', '/api/invites/accept', { token: inv.body.token }, email === 'ed@example.com' ? ed : email === 'vi@example.com' ? vi : root);
    };
    await invite('ed@example.com', 'editor');
    await invite('vi@example.com', 'viewer');
    await invite('root@example.com', 'editor');
    const baseF = `/api/orgs/${A}/project-folders`;
    const cols = await db.columns('project_folders');
    ok(cols.includes('name') && cols.includes('updated_at'), 'migration adds project_folders');
    ok((await call('GET', baseF)).status === 401, 'signed out: sign in first');
    ok((await call('GET', baseF, null, bo)).status === 404, 'another organisation gets 404');
    ok((await call('POST', baseF, { name: 'A\nB' }, ana)).status === 400, 'a control character is 400');
    ok((await call('POST', baseF, { name: '' }, ana)).status === 400, 'an empty name is 400');
    ok((await call('POST', baseF, { name: 'a'.repeat(81) }, ana)).status === 400, '81 characters is 400');
    ok((await call('POST', baseF, { name: 'Yard' }, ed)).status === 403, 'an editor cannot create a folder');
    ok((await call('POST', baseF, { name: 'Yard' }, vi)).status === 403, 'a viewer cannot create a folder');
    t += 1000;
    const made = await call('POST', baseF, { name: '  Bridge  ' }, ana);
    ok(made.status === 200 && made.body.name === 'Bridge', 'the owner creates a folder');
    t += 1000;
    const byAdmin = await call('POST', baseF, { name: 'Admin yard' }, root);
    ok(byAdmin.status === 200, 'an instance admin can create a folder');
    t += 1000;
    const ren = await call('PATCH', baseF + '/' + made.body.id, { name: 'Harbour' }, ana);
    ok(ren.status === 200 && ren.body.name === 'Harbour', 'the owner renames');
    ok((await call('PATCH', baseF + '/' + made.body.id, { name: 'Nope' }, ed)).status === 403, 'an editor cannot rename');
    const list = await call('GET', baseF, null, vi);
    ok(list.status === 200 && Array.isArray(list.body) && list.body[0].id === made.body.id, 'a viewer can read, newest first');
    const plan = async (who, short, name) => (await call('POST', `/api/orgs/${A}/plan/import`, { identity: { short }, name }, who)).body.projectId;
    const anaPlan = await plan(ana, 'ANA1', 'Ana one');
    const edPlan = await plan(ed, 'ED1', 'Ed one');
    const idx = `/api/orgs/${A}/records/project/index`;
    const anaRow = { id: 2, code: 'ANA1', name: 'Ana one', kind: 'my', plan_id: anaPlan, cutoffs: [{ id: 21 }], updated_at: 't' };
    const edRow = { id: 3, code: 'ED1', name: 'Ed one', kind: 'my', plan_id: edPlan, cutoffs: [{ id: 31 }], updated_at: 't' };
    ok((await call('PUT', idx, { data: JSON.stringify({ seq: 31, projects: [anaRow] }) }, ana)).status === 200, 'Ana uploads her project');
    ok((await call('PUT', idx, { data: JSON.stringify({ seq: 31, projects: [edRow] }) }, ed)).status === 200, 'Ed uploads his project');
    const projectsOf = async (s) => { const r = await call('GET', idx, null, s); return r.status === 200 ? JSON.parse(r.body.data).projects.map(p => p.id) : []; };
    const move = (pid, folderId, s) => call('PUT', `/api/orgs/${A}/projects/${pid}/folder`, { folderId }, s);
    ok((await move(2, made.body.id, ed)).status === 404, 'an editor cannot move a project they cannot open');
    ok((await move(3, made.body.id, ed)).status === 200, 'an editor moves their own project');
    ok((await move(2, made.body.id, ana)).status === 200, 'the owner moves their own project');
    const viId = (await call('GET', '/api/auth/me', null, vi)).body.user.id;
    ok((await call('PUT', `/api/orgs/${A}/projects/3/access/${viId}`, {}, ed)).status === 200, 'Ed shares his own project with the viewer');
    ok((await move(3, made.body.id, vi)).status === 403, 'a viewer cannot move a project they can open');
    const full = await call('DELETE', baseF + '/' + made.body.id, null, ana);
    ok(full.status === 400, 'a non-empty folder is not deleted');
    ok((await projectsOf(ana)).includes(2) && (await projectsOf(ed)).includes(3), 'the refused delete leaves both projects');
    const share = await call('POST', baseF + '/' + made.body.id + '/share', { memberId: viId }, ana);
    ok(share.status === 200 && share.body.projectIds.map(String).sort().join() === '2,3', 'sharing the folder grants both projects');
    ok((await projectsOf(vi)).map(String).sort().join() === '2,3', 'the grantee can open every project in the folder');
    ok((await call('POST', baseF + '/' + made.body.id + '/share', { memberId: viId }, ed)).status === 403, 'an editor cannot share a folder');
    await move(2, null, ana);
    await move(3, null, ed);
    const gone = await call('DELETE', baseF + '/' + made.body.id, null, ana);
    ok(gone.status === 200 && (await projectsOf(ana)).includes(2) && (await projectsOf(ed)).includes(3), 'deleting the empty folder keeps the projects');
    const after = await call('GET', baseF, null, ana);
    ok(Array.isArray(after.body) && !after.body.some(f => f.id === made.body.id), 'the folder is gone');
    const trail = await call('GET', `/api/orgs/${A}/audit?action=other`, null, ana);
    ok(trail.status === 200 && trail.body.rows.some(r => /folder/.test(r.message || '')), 'folder changes are audited');
    ok(B > 0, 'the other organisation exists');
  } finally { srv.closeAllConnections(); await new Promise(r => srv.close(r)); await db.close(); }
}

const ui = new URL('../src/projects/ProjectFolders.jsx', import.meta.url);
if (fs.existsSync(ui)) {
  const src = fs.readFileSync(ui, 'utf8');
  const css = fs.readFileSync(new URL('../src/projects/projects-home.css', import.meta.url), 'utf8');
  ok(src.includes("tr('pf.new')") && src.includes("tr('pf.empty')") && src.includes('pf-name') && /title=\{[^}]*name/.test(src), 'no folders hint, empty folder, long names keep a title');
  ok(src.includes('is-drop') && src.includes('<select') && src.includes('disabled') && src.includes('role="alert"'), 'drop highlight, keyboard Move to, disabled actions, readable error');
  ok(src.includes('hasFolders ? <MoveTo') && src.includes("role === 'editor' ? tr('pf.editor_move')") && src.includes('contains(e.relatedTarget)'), 'MoveTo hidden without folders, editor-only tooltip, dragleave child guard');
  ok(/text-overflow:\s*ellipsis/.test(css) && css.includes('.pf-name'), 'long names use an ellipsis');
  const { folderStrings } = await import('../src/projects/folderStrings.js');
  const keys = Object.keys(folderStrings.en);
  ok(folderStrings.en['pf.new'] === 'New folder' && keys.every(k => folderStrings.id[k]), 'English and Indonesian strings');
} else ok(false, 'ProjectFolders.jsx missing');

console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ project folders passed');
process.exitCode = fails ? 1 : 0;
