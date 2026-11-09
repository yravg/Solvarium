// Project folders (G42). One level. Owner or instance admin: create, rename, delete, share.
// An editor moves only a project they own. A viewer reads. Sharing a folder calls the per-project grant for every project in it.
import { randomBytes } from 'node:crypto';
import { HttpError } from './auth.mjs';
import { folderName } from '../app/src/projects/folders.js';

const OPEN = ['demo', 'catalog'];
const parse = (d) => { if (typeof d === 'string') { try { return JSON.parse(d); } catch { return null; } } return d && typeof d === 'object' ? d : null; };

export function createFolders({ db, auth, audit, records, now = () => Date.now(), admins = [] }) {
  const iso = () => new Date(now()).toISOString();
  const adminSet = new Set(admins.map(e => String(e).trim().toLowerCase()).filter(Boolean));
  const isAdmin = (user) => adminSet.has(String(user.email || '').toLowerCase());
  const nameOf = (raw) => { try { return folderName(raw); } catch (e) { throw new HttpError(400, e.message); } };
  const member = async (user, orgId) => {
    const role = await auth.roleIn(user.id, orgId);
    if (!role) throw new HttpError(404, 'Not found.');
    return role;
  };
  const indexOf = async (h, orgId) => {
    const r = await h.get("SELECT data FROM records WHERE account_id = ? AND kind = 'project' AND id = 'index'", Number(orgId));
    const x = r ? parse(JSON.parse(r.data)) : null;
    return x && Array.isArray(x.projects) ? x : { projects: [] };
  };
  const accessRows = (h, orgId) => h.all('SELECT project_id, user_id, role FROM project_access WHERE account_id = ?', Number(orgId));
  const visible = (user, role, idx, acc, id) => {
    if (isAdmin(user)) return true;
    const p = (idx.projects || []).find(x => x && String(x.id) === String(id));
    if (!p) return false;
    if (OPEN.includes(p.kind)) return true;
    if (acc.some(a => a.user_id === user.id && String(a.project_id) === String(id))) return true;
    return role === 'owner' && !acc.some(a => String(a.project_id) === String(id));
  };
  const manage = (user, role) => role === 'owner' || isAdmin(user);
  const deny = (role, share) => {
    if (role === 'viewer' || role === 'approver') throw new HttpError(403, 'Viewers cannot change folders.');
    throw new HttpError(403, share ? 'Only an owner or an admin can share a folder.' : 'Only an owner or an admin can change folders.');
  };
  const writable = async (user, orgId) => {
    const role = await member(user, orgId);
    if (await auth.trialExpired(orgId)) throw new HttpError(403, 'The free trial of this organisation has ended: projects are read-only until a plan is chosen.');
    return role;
  };
  const folder = async (h, orgId, id) => {
    const row = await h.get('SELECT id, name, created_at, updated_at FROM project_folders WHERE account_id = ? AND id = ?', Number(orgId), String(id));
    if (!row) throw new HttpError(404, 'Folder not found.');
    return row;
  };
  let api;
  // audit is assigned on the returned object after createAudit (same as share.audit). Read it when the row is written.
  const log = (user, orgId, message, subject, detail) => api.audit.add(user, orgId, { action: 'other', subject, message, result: 'ok', detail });

  api = {
    async list(user, orgId) {
      const role = await member(user, orgId);
      const [idx, acc, folders, items] = await Promise.all([
        indexOf(db, orgId),
        accessRows(db, orgId),
        db.all('SELECT id, name, created_at, updated_at FROM project_folders WHERE account_id = ? ORDER BY updated_at DESC, id DESC', Number(orgId)),
        db.all('SELECT project_id, folder_id FROM project_folder_items WHERE account_id = ?', Number(orgId)),
      ]);
      return folders.map(f => ({
        ...f,
        projectIds: items.filter(i => i.folder_id === f.id && visible(user, role, idx, acc, i.project_id)).map(i => i.project_id),
      }));
    },
    async create(user, orgId, body = {}) {
      const role = await writable(user, orgId);
      if (!manage(user, role)) deny(role, false);
      const name = nameOf(body.name);
      const id = 'f' + randomBytes(8).toString('hex');
      const at = iso();
      await db.run('INSERT INTO project_folders (account_id, id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', Number(orgId), id, name, at, at);
      await log(user, orgId, 'folder created', name, { folderId: id });
      return { id, name, created_at: at, updated_at: at, projectIds: [] };
    },
    async rename(user, orgId, id, body = {}) {
      const role = await writable(user, orgId);
      if (!manage(user, role)) deny(role, false);
      const name = nameOf(body.name);
      const at = iso();
      await db.tx(async (t) => {
        await t.lockAccount(Number(orgId));
        await folder(t, orgId, id);
        await t.run('UPDATE project_folders SET name = ?, updated_at = ? WHERE account_id = ? AND id = ?', name, at, Number(orgId), String(id));
      });
      await log(user, orgId, 'folder renamed', name, { folderId: String(id) });
      return { ...(await folder(db, orgId, id)), projectIds: [] };
    },
    async remove(user, orgId, id) {
      const role = await writable(user, orgId);
      if (!manage(user, role)) deny(role, false);
      let name = '';
      await db.tx(async (t) => {
        await t.lockAccount(Number(orgId));
        const row = await folder(t, orgId, id);
        name = row.name;
        const n = await t.get('SELECT COUNT(*) AS n FROM project_folder_items WHERE account_id = ? AND folder_id = ?', Number(orgId), String(id));
        if (Number(n.n) > 0) throw new HttpError(400, 'This folder still has projects. Move them out before deleting it.');
        await t.run('DELETE FROM project_folders WHERE account_id = ? AND id = ?', Number(orgId), String(id));
      });
      await log(user, orgId, 'folder deleted', name, { folderId: String(id) });
      return { deleted: true };
    },
    async move(user, orgId, projectId, body = {}) {
      const role = await writable(user, orgId);
      const folderId = body.folderId == null || body.folderId === '' ? null : String(body.folderId);
      const idx = await indexOf(db, orgId);
      const acc = await accessRows(db, orgId);
      if (!visible(user, role, idx, acc, projectId)) throw new HttpError(404, 'Not found.');
      if (!manage(user, role)) {
        if (role !== 'editor') deny(role, false);
        const owns = acc.some(a => a.user_id === user.id && String(a.project_id) === String(projectId) && a.role === 'owner');
        if (!owns) throw new HttpError(403, 'You can move only projects you own.');
      }
      await db.tx(async (t) => {
        await t.lockAccount(Number(orgId));
        if (folderId) await folder(t, orgId, folderId);
        if (folderId) {
          await t.run(`INSERT INTO project_folder_items (account_id, project_id, folder_id) VALUES (?, ?, ?)
            ON CONFLICT (account_id, project_id) DO UPDATE SET folder_id = excluded.folder_id`, Number(orgId), String(projectId), folderId);
          await t.run('UPDATE project_folders SET updated_at = ? WHERE account_id = ? AND id = ?', iso(), Number(orgId), folderId);
        } else await t.run('DELETE FROM project_folder_items WHERE account_id = ? AND project_id = ?', Number(orgId), String(projectId));
      });
      await log(user, orgId, 'project moved', String(projectId), { folderId });
      return { projectId: String(projectId), folderId };
    },
    async share(user, orgId, id, body = {}) {
      const role = await writable(user, orgId);
      if (!manage(user, role)) deny(role, true);
      const memberId = body.memberId || body.userId;
      if (!memberId) throw new HttpError(400, 'Name who to share with.');
      const row = await folder(db, orgId, id);
      const items = await db.all('SELECT project_id FROM project_folder_items WHERE account_id = ? AND folder_id = ?', Number(orgId), String(id));
      const idx = await indexOf(db, orgId);
      const projectIds = [];
      for (const item of items) {
        const p = (idx.projects || []).find(x => x && String(x.id) === String(item.project_id));
        if (!p || OPEN.includes(p.kind)) continue;
        await records.grant(user, orgId, item.project_id, memberId, body.on !== false, { manager: true });
        projectIds.push(String(item.project_id));
      }
      await log(user, orgId, 'folder shared', row.name, { folderId: String(id), memberId, projectIds });
      return { projectIds };
    },
  };
  return api;
}

export function folderRoutes(folders) {
  const base = /^\/api\/orgs\/([\w-]+)\/project-folders$/;
  const one = /^\/api\/orgs\/([\w-]+)\/project-folders\/([\w-]+)$/;
  return [
    ['GET', base, ({ user, m }) => folders.list(user, m[1]), true],
    ['POST', base, ({ user, m, body }) => folders.create(user, m[1], body), true],
    ['PATCH', one, ({ user, m, body }) => folders.rename(user, m[1], m[2], body), true],
    ['DELETE', one, ({ user, m }) => folders.remove(user, m[1], m[2]), true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/project-folders\/([\w-]+)\/share$/, ({ user, m, body }) => folders.share(user, m[1], m[2], body), true],
    ['PUT', /^\/api\/orgs\/([\w-]+)\/projects\/([\w-]+)\/folder$/, ({ user, m, body }) => folders.move(user, m[1], m[2], body), true],
  ];
}
