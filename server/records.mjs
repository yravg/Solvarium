// Organisation-scoped records (T-10-04): the tenant check every read and write goes through.
// A caller who is not a member of the organisation gets 404 (never 403), so a record id from another
// organisation is indistinguishable from one that does not exist. Viewers read; owners and editors write.
import { HttpError } from './auth.mjs';

export const KINDS = ['project', 'version', 'scenario', 'update', 'session', 'lesson', 'benchmark', 'setting'];

export function createRecords({ db, auth, now = () => Date.now() }) {
  const iso = () => new Date(now()).toISOString();
  const kindOf = (k) => { if (!KINDS.includes(k)) throw new HttpError(404, 'Not found.'); return k; };
  // The tenant check: membership of THIS organisation, looked up per request, never taken from the body.
  const member = (user, orgId) => {
    const role = auth.roleIn(user.id, orgId);
    if (!role) throw new HttpError(404, 'Not found.');
    return role;
  };
  const writer = (user, orgId) => {
    if (member(user, orgId) === 'viewer') throw new HttpError(403, 'Viewers cannot change records.');
  };
  const row = (r) => r && { kind: r.kind, id: r.id, project: r.project, data: JSON.parse(r.data), updatedBy: r.updated_by, updatedAt: r.updated_at };

  return {
    list(user, orgId, kind, { project, q } = {}) {
      member(user, orgId); kindOf(kind);
      let rows = db.prepare('SELECT * FROM records WHERE account_id = ? AND kind = ?' + (project ? ' AND project = ?' : '') + ' ORDER BY updated_at DESC')
        .all(Number(orgId), kind, ...(project ? [String(project)] : []));
      if (q) { const needle = String(q).toLowerCase(); rows = rows.filter(r => r.data.toLowerCase().includes(needle)); }
      return rows.map(row);
    },
    get(user, orgId, kind, id) {
      member(user, orgId); kindOf(kind);
      const r = db.prepare('SELECT * FROM records WHERE account_id = ? AND kind = ? AND id = ?').get(Number(orgId), kind, String(id));
      if (!r) throw new HttpError(404, 'Not found.');
      return row(r);
    },
    put(user, orgId, kind, id, { project = null, data } = {}) {
      writer(user, orgId); kindOf(kind);
      if (data === undefined) throw new HttpError(400, 'Give the record data.');
      const json = JSON.stringify(data); // size capped by the request body limit in index.mjs
      db.prepare(`INSERT INTO records (account_id, kind, id, project, data, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (account_id, kind, id) DO UPDATE SET project = excluded.project, data = excluded.data, updated_by = excluded.updated_by, updated_at = excluded.updated_at`)
        .run(Number(orgId), kind, String(id), project == null ? null : String(project), json, user.id, iso());
      return this.get(user, orgId, kind, id);
    },
    remove(user, orgId, kind, id) {
      writer(user, orgId); kindOf(kind);
      const r = db.prepare('DELETE FROM records WHERE account_id = ? AND kind = ? AND id = ?').run(Number(orgId), kind, String(id));
      if (!r.changes) throw new HttpError(404, 'Not found.');
      return { deleted: true };
    },
  };
}

// Routes for index.mjs, in its [method, pattern, handler, signedIn] shape.
export function recordRoutes(records) {
  const base = '^\\/api\\/orgs\\/([\\w-]+)\\/records\\/([a-z]+)';
  const one = new RegExp(base + '\\/([\\w.:-]+)$');
  return [
    ['GET', new RegExp(base + '$'), ({ user, m, req }) => { const u = new URL(req.url, 'http://x'); return records.list(user, m[1], m[2], { project: u.searchParams.get('project'), q: u.searchParams.get('q') }); }, true],
    ['GET', one, ({ user, m }) => records.get(user, m[1], m[2], m[3]), true],
    ['PUT', one, ({ user, m, body }) => records.put(user, m[1], m[2], m[3], body), true],
    ['DELETE', one, ({ user, m }) => records.remove(user, m[1], m[2], m[3]), true],
  ];
}
