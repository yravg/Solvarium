// Organisation-scoped records (T-10-04): the tenant check every read and write goes through.
// A caller who is not a member of the organisation gets 404 (never 403), so a record id from another
// organisation is indistinguishable from one that does not exist. Viewers read; owners and editors write.
//
// Entitlement gate (US-EN01): the plan route (plans.mjs) is where a project takes a slot, but a client could skip it
// and write the records directly. So a write that adds or changes a library project (the project index, a version
// payload, a version's records) is checked here too: the project must have a plan row of this organisation, must not
// be archived and must not be read-only, or the answer is HTTP 402 with an entitlement code. Writing the archive
// flag itself (what archive / un-archive leave to sync) always passes. Refusals go to plan_audit.
import { HttpError } from './auth.mjs';
import { planRow, auditRefusal } from './plans.mjs';

export const KINDS = ['project', 'version', 'scenario', 'update', 'session', 'lesson', 'benchmark', 'setting'];

export function createRecords({ db, auth, now = () => Date.now(), publish = async () => {} }) {
  const iso = () => new Date(now()).toISOString();
  const kindOf = (k) => { if (!KINDS.includes(k)) throw new HttpError(404, 'Not found.'); return k; };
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
  };
  const parse = (d) => { if (typeof d === 'string') { try { return JSON.parse(d); } catch { return null; } } return d && typeof d === 'object' ? d : null; };
  const indexOf = async (h, orgId) => {
    const r = await h.get("SELECT data FROM records WHERE account_id = ? AND kind = 'project' AND id = 'index'", Number(orgId));
    return r ? parse(JSON.parse(r.data)) : null;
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
  const row = (r) => r && { kind: r.kind, id: r.id, project: r.project, data: JSON.parse(r.data), updatedBy: r.updated_by, updatedAt: r.updated_at };

  return {
    async list(user, orgId, kind, { project, q } = {}) {
      await member(user, orgId); kindOf(kind);
      let rows = await db.all('SELECT * FROM records WHERE account_id = ? AND kind = ?' + (project ? ' AND project = ?' : '') + ' ORDER BY updated_at DESC',
        Number(orgId), kind, ...(project ? [String(project)] : []));
      if (q) { const needle = String(q).toLowerCase(); rows = rows.filter(r => r.data.toLowerCase().includes(needle)); }
      return rows.map(row);
    },
    async get(user, orgId, kind, id) {
      await member(user, orgId); kindOf(kind);
      const r = await db.get('SELECT * FROM records WHERE account_id = ? AND kind = ? AND id = ?', Number(orgId), kind, String(id));
      if (!r) throw new HttpError(404, 'Not found.');
      return row(r);
    },
    async put(user, orgId, kind, id, { project = null, data, base } = {}) {
      await writer(user, orgId); kindOf(kind);
      if (data === undefined) throw new HttpError(400, 'Give the record data.');
      // COL-001: `base` is the updatedAt the caller read. A record someone changed since then is not overwritten: 409 with the
      // current record, so the caller merges (collab.mjs mergeEdits) and sends again. Without `base` the write is last-write-wins.
      // ponytail: compares timestamps (1 ms); a revision counter column is the upgrade if two writes can land in one millisecond.
      const stale = async (h) => {
        const cur = base == null ? null : await h.get('SELECT * FROM records WHERE account_id = ? AND kind = ? AND id = ?', Number(orgId), kind, String(id));
        return cur && cur.updated_at !== String(base) ? new HttpError(409, 'Someone else changed this after you opened it.', { conflict: true, current: row(cur) }) : null;
      };
      const json = JSON.stringify(data); // size capped by the request body limit in index.mjs
      const upsert = (h) => h.run(`INSERT INTO records (account_id, kind, id, project, data, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (account_id, kind, id) DO UPDATE SET project = excluded.project, data = excluded.data, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      Number(orgId), kind, String(id), project == null ? null : String(project), json, user.id, iso());
      const gated = kind === 'project' || kind === 'version' || kind === 'scenario';
      if (gated || base != null) {
        // The gate reads plan state and the index, then the write follows: one transaction under the account's write
        // lock, so an archive or a second write cannot slip in between. A refusal is returned (its audit row commits)
        // and thrown after the commit.
        const blocked = await db.tx(async (t) => {
          await t.lockAccount(Number(orgId));
          const e = (await stale(t)) || (gated ? await entitlement(t, user, orgId, kind, String(id), data) : null);
          if (!e) await upsert(t);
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
      await writer(user, orgId); kindOf(kind);
      const r = await db.run('DELETE FROM records WHERE account_id = ? AND kind = ? AND id = ?', Number(orgId), kind, String(id));
      if (!r.changes) throw new HttpError(404, 'Not found.');
      await publish(orgId, 'record', { kind, id: String(id), deleted: true, updatedBy: user.id, by: user.name || user.email });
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
