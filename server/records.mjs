// Organisation-scoped records (T-10-04): the tenant check every read and write goes through.
// A caller who is not a member of the organisation gets 404 (never 403), so a record id from another
// organisation is indistinguishable from one that does not exist. Viewers read; owners and editors write.
//
// Entitlement gate (US-EN01): the plan route (plans.mjs) is where a project takes a slot, but a client could skip it
// and write the records directly. So a write that adds or changes a library project (the project index, a version
// payload, a version's records) is checked here too: the project must have a plan row of this organisation, must not
// be archived and must not be read-only, or the answer is HTTP 402 with an entitlement code. Writing the archive
// flag itself (what archive / un-archive leave to sync) always passes. Refusals go to plan_audit.
//
// Per-project access (T-10-02): inside an organisation a member opens only the demo projects, the projects they own
// (created: their index write added the row) and the ones granted to them (project_access). A project with no owner row
// (written before the table) is open to the organisation's owners. Instance admins (SCHEDMATE_ADMIN_EMAILS) open all.
// Hidden projects are cut out of the project index a member reads, their versions and scenarios answer 404, and an
// index write keeps the rows the writer cannot see. Only the project owner or an admin grants (no re-share); a
// grant follows the member's organisation role (an editor writes, a viewer reads).
import { HttpError } from './auth.mjs';
import { planRow, auditRefusal } from './plans.mjs';

export const KINDS = ['project', 'version', 'scenario', 'update', 'session', 'lesson', 'benchmark', 'setting'];

const OPEN_KINDS = ['demo', 'catalog'];
const parse = (d) => { if (typeof d === 'string') { try { return JSON.parse(d); } catch { return null; } } return d && typeof d === 'object' ? d : null; };
const indexOf = async (h, orgId) => {
  const r = await h.get("SELECT data FROM records WHERE account_id = ? AND kind = 'project' AND id = 'index'", Number(orgId));
  return r ? parse(JSON.parse(r.data)) : null;
};
// T-10-02: which projects of an organisation a caller may open, shared by records.mjs, mcp.mjs and publicApi.mjs.
// scope(h, user, orgId, role) -> { idx (the stored project index), can(indexRow), canCut(versionId) }.
export function projectAccess(admins = []) {
  const adminSet = new Set(admins.map(e => String(e).trim().toLowerCase()).filter(Boolean));
  const isAdmin = (user) => adminSet.has(String(user.email || '').toLowerCase());
  const scope = async (h, user, orgId, role) => {
    const idx = await indexOf(h, orgId);
    let can = () => true;
    if (!isAdmin(user)) {
      const acc = await h.all('SELECT project_id, user_id FROM project_access WHERE account_id = ?', Number(orgId));
      const owned = new Set(acc.map(a => a.project_id)), mine = new Set(acc.filter(a => a.user_id === user.id).map(a => a.project_id));
      can = (p) => !p || OPEN_KINDS.includes(p.kind) || mine.has(String(p.id)) || (role === 'owner' && !owned.has(String(p.id)));
    }
    // a version not in the index yet (written before its index entry) is not hidden: no project claims it. A version two rows
    // claim is hidden when either is (a demo row cannot borrow a hidden project's version).
    const canCut = (id) => { const cid = String(id).replace(/^live\./, ''); return ((idx && idx.projects) || []).filter(p => p && Array.isArray(p.cutoffs) && p.cutoffs.some(c => String(c.id) === cid)).every(can); };
    return { idx, can, canCut };
  };
  return { isAdmin, scope };
}

export function createRecords({ db, auth, now = () => Date.now(), publish = async () => {}, admins = [] }) {
  const iso = () => new Date(now()).toISOString();
  const { isAdmin, scope: access } = projectAccess(admins);
  const kindOf = (k) => { if (!KINDS.includes(k)) throw new HttpError(404, 'Not found.'); return k; };
  // home-hub SES-009: a chat session list `session/u.<user id>` is private to that user: no member, owner or admin reads, writes,
  // deletes or lists another's. Every other kind and id (the legacy `session/all` included) is unchanged.
  const othersSession = (user, kind, id) => (kind === 'session' || kind === 'setting') && /^u\./.test(String(id)) && String(id) !== 'u.' + user.id;
  const ownSession = (user, kind, id) => { if (othersSession(user, kind, id)) throw new HttpError(403, kind === 'setting' ? 'This setting belongs to another user.' : 'This chat session list belongs to another user.'); };
  const ownUserSetting = (user, kind, id) => kind === 'setting' && String(id) === 'u.' + user.id;
  // The tenant check: membership of THIS organisation, looked up per request, never taken from the body.
  const member = async (user, orgId) => {
    const role = await auth.roleIn(user.id, orgId);
    if (!role) throw new HttpError(404, 'Not found.');
    return role;
  };
  const writer = async (user, orgId) => {
    const role = await member(user, orgId);
    if (role === 'viewer') throw new HttpError(403, 'Viewers cannot change records.');
    if (role === 'approver') throw new HttpError(403, 'Approvers read and sign off; they cannot change records.'); // FEAT-20
    if (await auth.trialExpired(orgId)) throw new HttpError(403, 'The free trial of this organisation has ended: projects are read-only until a plan is chosen.'); // T-15-03
    return role;
  };
  const refuse = async (h, user, orgId, id, p, code, message) => {
    const d = { code, message };
    try { await auditRefusal(h, Number(orgId), user.email || String(user.id), 'write', (p && p.name) || String(id), d, now()); } catch { /* the refusal stands without its log row */ }
    return new HttpError(402, message, { allow: false, message, code: 'entitlement_' + code });
  };
  // the stored version -> library project map: cutoff id -> the index row that holds it
  const rowOfCutoff = (idx, cid) => ((idx && idx.projects) || []).find(p => p && Array.isArray(p.cutoffs) && p.cutoffs.some(c => String(c.id) === String(cid)));
  // A change to a project needs its plan row, not archived and not read-only. flagsOnly = only the archive flag moved.
  // (A project written before this gate has no plan_id: the app adopts it through the plan route on its next edit.)
  const check = async (h, user, orgId, id, row, flagsOnly) => {
    if (flagsOnly) return null; // a project already in the index moving only its archive flag: the plan route decided that
    const plan = await planRow(h, Number(orgId), row.plan_id);
    if (!plan) return refuse(h, user, orgId, id, row, 'required', (row.name || 'This project') + ' has no plan entry. Import it through the plan service (POST /api/orgs/' + orgId + '/plan/import) first.');
    if (plan.archived) return refuse(h, user, orgId, id, row, 'project_archived', plan.name + ' is archived and read-only. Un-archive it to change it.');
    if (plan.readOnly) return refuse(h, user, orgId, id, row, 'project_read_only', plan.name + ' is read-only: it is beyond the plan limit. Archive another project or upgrade to change it.');
    return null;
  };
  const sameBesidesFlags = (a, b) => { const strip = ({ archived_at, updated_at, ...rest }) => JSON.stringify(rest); return strip(a) === strip(b); };
  // → an HttpError to throw, or null when the write may go on
  const entitlement = async (h, user, orgId, kind, id, data) => {
    if (kind === 'project') {
      if (id !== 'index') return null;
      const next = parse(data);
      if (!next || !Array.isArray(next.projects)) return null; // not the app's project index: nothing to gate
      const old = await indexOf(h, orgId), oldRows = new Map(((old && old.projects) || []).filter(Boolean).map(p => [String(p.id), p]));
      const rows = next.projects.filter(r => r && r.kind !== 'catalog');
      for (const row of rows) {
        const prev = oldRows.get(String(row.id));
        if (prev && JSON.stringify(prev) === JSON.stringify(row)) continue; // untouched
        // a new project cannot borrow the plan entry (the slot) of another project in the index
        if (!prev && row.plan_id != null && rows.some(o => o !== row && String(o.plan_id) === String(row.plan_id))) {
          return refuse(h, user, orgId, id, row, 'required', (row.name || 'This project') + ' shares its plan entry with another project: each project takes a slot of its own.');
        }
        const e = await check(h, user, orgId, id, row, !!prev && sameBesidesFlags(prev, row));
        if (e) return e;
      }
      return null;
    }
    if (kind === 'version' || kind === 'scenario') {
      const row = rowOfCutoff(await indexOf(h, orgId), String(id).replace(/^live\./, '')); // (live.<version>: its shared unsaved edits) a payload whose version is not in the index yet is written before the (gated) index write
      return row ? check(h, user, orgId, id, row, false) : null;
    }
    return null;
  };
  // T-10-02: projectAccess plus show(dbRow) -> the row with the hidden projects cut out of the index, or null
  const scope = async (h, user, orgId, role) => {
    const { idx, can, canCut } = await access(h, user, orgId, role);
    const show = (r) => {
      if (!r) return r;
      if ((r.kind === 'version' || r.kind === 'scenario') && !canCut(r.id)) return null;
      if (r.kind !== 'project' || r.id !== 'index') return r;
      const v = JSON.parse(r.data), x = parse(v);
      if (!x || !Array.isArray(x.projects) || x.projects.every(can)) return r;
      const cut = { ...x, projects: x.projects.filter(can) };
      return { ...r, data: JSON.stringify(typeof v === 'string' ? JSON.stringify(cut) : cut) }; // the same shape the writer sent
    };
    return { idx, can, canCut, show };
  };
  // An index write from a member who cannot see every project: the rows hidden from them are kept as stored.
  const keepHidden = (sc, data) => {
    const hidden = ((sc.idx && sc.idx.projects) || []).filter(p => !sc.can(p)), next = parse(data);
    if (!hidden.length || !next || !Array.isArray(next.projects)) return data;
    const hid = new Set(hidden.map(p => String(p.id)));
    const out = { ...next, seq: Math.max(Number(next.seq) || 0, Number(sc.idx.seq) || 0), projects: [...next.projects.filter(p => !p || !hid.has(String(p.id))), ...hidden] };
    return typeof data === 'string' ? JSON.stringify(out) : out;
  };
  // an index write that turns an existing project into a demo (open to every member) would share it past the grant
  const openedUp = (old, data) => {
    const was = new Map(((old && old.projects) || []).filter(Boolean).map(p => [String(p.id), p.kind]));
    return (((parse(data) || {}).projects) || []).some(p => p && OPEN_KINDS.includes(p.kind) && was.has(String(p.id)) && !OPEN_KINDS.includes(was.get(String(p.id))));
  };
  // after an index write: a new project row is owned by its writer; a removed one loses its access rows
  const settleOwners = async (h, user, orgId, old, data) => {
    const ids = (x) => new Set(((x && x.projects) || []).filter(p => p && !OPEN_KINDS.includes(p.kind)).map(p => String(p.id)));
    const before = ids(old), after = ids(parse(data));
    for (const id of after) if (!before.has(id)) await h.run('INSERT INTO project_access (account_id, project_id, user_id, role, granted_by, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', Number(orgId), id, user.id, 'owner', user.id, iso());
    for (const id of before) if (!after.has(id)) await h.run('DELETE FROM project_access WHERE account_id = ? AND project_id = ?', Number(orgId), id);
  };
  const row = (r) => r && { kind: r.kind, id: r.id, project: r.project, data: JSON.parse(r.data), updatedBy: r.updated_by, updatedAt: r.updated_at };

  return {
    async list(user, orgId, kind, { project, q } = {}) {
      const role = await member(user, orgId); kindOf(kind);
      const sc = await scope(db, user, orgId, role);
      let rows = (await db.all('SELECT * FROM records WHERE account_id = ? AND kind = ?' + (project ? ' AND project = ?' : '') + ' ORDER BY updated_at DESC',
        Number(orgId), kind, ...(project ? [String(project)] : []))).map(sc.show).filter(r => r && !othersSession(user, r.kind, r.id));
      if (q) { const needle = String(q).toLowerCase(); rows = rows.filter(r => r.data.toLowerCase().includes(needle)); }
      return rows.map(row);
    },
    async get(user, orgId, kind, id, { optional = false } = {}) {
      const role = await member(user, orgId); kindOf(kind); ownSession(user, kind, id);
      const sc = await scope(db, user, orgId, role);
      const raw = await db.get('SELECT * FROM records WHERE account_id = ? AND kind = ? AND id = ?', Number(orgId), kind, String(id));
      if (!raw) {
        if (!optional || ((kind === 'version' || kind === 'scenario') && !sc.canCut(id))) throw new HttpError(404, 'Not found.');
        return { kind, id: String(id), project: null, data: null, updatedBy: null, updatedAt: null, missing: true };
      }
      const r = sc.show(raw);
      if (!r) throw new HttpError(404, 'Not found.');
      return row(r);
    },
    async put(user, orgId, kind, id, { project = null, data, base } = {}) {
      const role = ownUserSetting(user, kind, id) ? await member(user, orgId) : await writer(user, orgId); kindOf(kind); ownSession(user, kind, id);
      if (data === undefined) throw new HttpError(400, 'Give the record data.');
      // COL-001: `base` is the updatedAt the caller read. A record someone changed since then is not overwritten: 409 with the
      // current record, so the caller merges (collab.mjs mergeEdits) and sends again. Without `base` the write is last-write-wins.
      // ponytail: compares timestamps (1 ms); a revision counter column is the upgrade if two writes can land in one millisecond.
      const stale = async (h, show = (r) => r) => {
        const cur = base == null ? null : await h.get('SELECT * FROM records WHERE account_id = ? AND kind = ? AND id = ?', Number(orgId), kind, String(id));
        return cur && cur.updated_at !== String(base) ? new HttpError(409, 'Someone else changed this after you opened it.', { conflict: true, current: row(show(cur)) }) : null;
      };
      // size capped by the request body limit in index.mjs
      const upsert = (h, json = JSON.stringify(data)) => h.run(`INSERT INTO records (account_id, kind, id, project, data, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (account_id, kind, id) DO UPDATE SET project = excluded.project, data = excluded.data, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      Number(orgId), kind, String(id), project == null ? null : String(project), json, user.id, iso());
      const gated = kind === 'project' || kind === 'version' || kind === 'scenario';
      if (gated || base != null) {
        // The gate reads plan state and the index, then the write follows: one transaction under the account's write
        // lock, so an archive or a second write cannot slip in between. A refusal is returned (its audit row commits)
        // and thrown after the commit.
        const blocked = await db.tx(async (t) => {
          await t.lockAccount(Number(orgId));
          if (!gated) { const e = await stale(t); if (!e) await upsert(t); return e; }
          const sc = await scope(t, user, orgId, role), index = kind === 'project' && String(id) === 'index';
          if (kind !== 'project' && !sc.canCut(id)) return new HttpError(404, 'Not found.');
          const next = index ? keepHidden(sc, data) : data;
          if (index && openedUp(sc.idx, next)) return new HttpError(403, 'Only a new project can be a demo project: share a project from its Share dialog.');
          const e = (await stale(t, sc.show)) || await entitlement(t, user, orgId, kind, String(id), next);
          if (!e) { await upsert(t, JSON.stringify(next)); if (index) await settleOwners(t, user, orgId, sc.idx, next); }
          return e;
        });
        if (blocked) throw blocked;
      } else await upsert(db);
      const saved = await this.get(user, orgId, kind, id);
      // COL-001: the organisation's listeners learn the new revision at once (collab.mjs stream); the data stays behind the GET
      await publish(orgId, 'record', { kind, id: saved.id, project: saved.project, updatedAt: saved.updatedAt, updatedBy: saved.updatedBy, by: user.name || user.email });
      return saved;
    },
    async remove(user, orgId, kind, id) {
      const role = ownUserSetting(user, kind, id) ? await member(user, orgId) : await writer(user, orgId); kindOf(kind); ownSession(user, kind, id);
      const sc = await scope(db, user, orgId, role);
      if ((kind === 'version' || kind === 'scenario') && !sc.canCut(id)) throw new HttpError(404, 'Not found.');
      if (kind === 'project' && String(id) === 'index' && ((sc.idx && sc.idx.projects) || []).some(p => !sc.can(p))) throw new HttpError(403, 'The project list holds projects of other members: it cannot be deleted.');
      const r = await db.run('DELETE FROM records WHERE account_id = ? AND kind = ? AND id = ?', Number(orgId), kind, String(id));
      if (!r.changes) throw new HttpError(404, 'Not found.');
      await publish(orgId, 'record', { kind, id: String(id), deleted: true, updatedBy: user.id, by: user.name || user.email });
      return { deleted: true };
    },
    // T-10-02: who owns a project and who it is granted to. 404 for a project the caller cannot open.
    async access(user, orgId, pid, h = db) {
      const role = await auth.roleIn(user.id, orgId, h);
      if (!role) throw new HttpError(404, 'Not found.');
      const sc = await scope(h, user, orgId, role), p = ((sc.idx && sc.idx.projects) || []).find(x => x && String(x.id) === String(pid));
      if (!p || !sc.can(p)) throw new HttpError(404, 'Not found.');
      const rows = await h.all('SELECT a.user_id AS id, a.role, u.email, u.name FROM project_access a JOIN users u ON u.id = a.user_id WHERE a.account_id = ? AND a.project_id = ? ORDER BY u.email' + h.bin, Number(orgId), String(pid));
      const owner = rows.find(r => r.role === 'owner') || null;
      return { owner, grants: rows.filter(r => r.role === 'grantee'), canGrant: isAdmin(user) || (owner ? owner.id === user.id : role === 'owner') };
    },
    // Grant (on) or revoke a project for one member. The owner or an admin only; an organisation owner granting a
    // project that has no owner yet becomes its owner.
    async grant(user, orgId, pid, memberId, on, opts = {}) {
      await db.tx(async (t) => {
        await t.lockAccount(Number(orgId));
        // Folder share (G42) already checked owner/admin. Same grantee row as a project share, including a project this caller cannot open.
        if (opts.manager) {
          if (!(await auth.roleIn(user.id, orgId, t))) throw new HttpError(404, 'Not found.');
          const idx = await indexOf(t, orgId);
          const p = ((idx && idx.projects) || []).find(x => x && String(x.id) === String(pid) && !OPEN_KINDS.includes(x.kind));
          if (!p) throw new HttpError(404, 'Not found.');
          if (!(await auth.roleIn(memberId, orgId, t))) throw new HttpError(404, 'That person is not a member of this organisation.');
          const owner = await t.get("SELECT user_id AS id FROM project_access WHERE account_id = ? AND project_id = ? AND role = 'owner'", Number(orgId), String(pid));
          if (owner && owner.id === memberId) throw new HttpError(400, 'The owner always has this project.');
          if (on) await t.run('INSERT INTO project_access (account_id, project_id, user_id, role, granted_by, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', Number(orgId), String(pid), memberId, 'grantee', user.id, iso());
          else await t.run("DELETE FROM project_access WHERE account_id = ? AND project_id = ? AND user_id = ? AND role = 'grantee'", Number(orgId), String(pid), memberId);
          return;
        }
        const a = await this.access(user, orgId, pid, t);
        if (!a.canGrant) throw new HttpError(403, 'Only the owner of this project or an admin can share it.');
        if (!(await auth.roleIn(memberId, orgId, t))) throw new HttpError(404, 'That person is not a member of this organisation.');
        if (a.owner && a.owner.id === memberId) throw new HttpError(400, 'The owner always has this project.');
        if (!a.owner && !isAdmin(user)) await t.run('INSERT INTO project_access (account_id, project_id, user_id, role, granted_by, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', Number(orgId), String(pid), user.id, 'owner', user.id, iso());
        if (on) await t.run('INSERT INTO project_access (account_id, project_id, user_id, role, granted_by, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', Number(orgId), String(pid), memberId, 'grantee', user.id, iso());
        else await t.run("DELETE FROM project_access WHERE account_id = ? AND project_id = ? AND user_id = ? AND role = 'grantee'", Number(orgId), String(pid), memberId);
      });
      if (opts.manager) return { projectId: String(pid) };
      return this.access(user, orgId, pid);
    },
  };
}

// Routes for index.mjs, in its [method, pattern, handler, signedIn] shape.
export function recordRoutes(records) {
  const base = '^\\/api\\/orgs\\/([\\w-]+)\\/records\\/([a-z]+)';
  const one = new RegExp(base + '\\/([\\w.:-]+)$');
  return [
    ['GET', new RegExp(base + '$'), ({ user, m, req }) => { const u = new URL(req.url, 'http://x'); return records.list(user, m[1], m[2], { project: u.searchParams.get('project'), q: u.searchParams.get('q') }); }, true],
    ['GET', one, ({ user, m, req }) => records.get(user, m[1], m[2], m[3], { optional: new URL(req.url, 'http://x').searchParams.get('optional') === '1' }), true],
    ['PUT', one, ({ user, m, body }) => records.put(user, m[1], m[2], m[3], body), true],
    ['DELETE', one, ({ user, m }) => records.remove(user, m[1], m[2], m[3]), true],
    ['GET', /^\/api\/orgs\/([\w-]+)\/projects\/([\w-]+)\/access$/, ({ user, m }) => records.access(user, m[1], m[2]), true],
    ['PUT', /^\/api\/orgs\/([\w-]+)\/projects\/([\w-]+)\/access\/([\w-]+)$/, ({ user, m }) => records.grant(user, m[1], m[2], m[3], true), true],
    ['DELETE', /^\/api\/orgs\/([\w-]+)\/projects\/([\w-]+)\/access\/([\w-]+)$/, ({ user, m }) => records.grant(user, m[1], m[2], m[3], false), true],
  ];
}
