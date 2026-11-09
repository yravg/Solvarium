// Operator access to customer workspaces (ADM-010, managed service). The operators are the e-mails in SCHEDMATE_OPERATORS (the same list as the
// operations page). An operator is not a member of the customer's organisation, so the ordinary tenant check answers 404 to them; this is the one
// separate door, and it is narrow: read-only, a written reason of at least 10 characters on every call, and every call (the list and each record
// read) is appended to the CUSTOMER'S audit trail as action 'operator-access' under the operator's e-mail, where the organisation's members can read it.
// A non-operator gets 404, an unknown organisation 404 with no row written, a missing reason 400 with no data returned.
//
// G46 P-07: support access is per project. The door itself is still one route per organisation, because that is how an operator opens a record.
// No project_support row means allowed (existing data is unchanged). allow_support 0 refuses that project with 403 and an audit row.
// shortcut: instance admins are SCHEDMATE_ADMIN_EMAILS, the same default createApp uses; a createApp({ admins }) override is unseen until index.mjs can pass it.
import { HttpError } from './auth.mjs';
import { projectAccess } from './records.mjs';

const MIN_REASON = 10;
const DENY = 'The owner of this project has not allowed support staff to open it.';

const adminsOf = () => (process.env.SCHEDMATE_ADMIN_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const blockedOf = (v) => v === 0 || v === '0' || v === false;

async function loadIndex(db, orgId) {
  const row = await db.get("SELECT data FROM records WHERE account_id = ? AND kind = 'project' AND id = 'index'", Number(orgId));
  if (!row) return null;
  try {
    let v = JSON.parse(row.data);
    if (typeof v === 'string') v = JSON.parse(v);
    return v && typeof v === 'object' ? v : null;
  } catch { return null; }
}

async function blockedSet(db, orgId) {
  const rows = await db.all('SELECT project_id FROM project_support WHERE account_id = ? AND allow_support = 0', Number(orgId));
  return new Set(rows.map(r => String(r.project_id)));
}

function blockedProject(rec, blocked, index) {
  if (!blocked.size || !rec) return null;
  if (rec.kind === 'project' && String(rec.id) === 'index') return null;
  if (rec.project && blocked.has(String(rec.project))) return String(rec.project);
  if (rec.kind === 'project' && blocked.has(String(rec.id))) return String(rec.id);
  if (index && (rec.kind === 'version' || rec.kind === 'scenario')) {
    const cid = String(rec.id).replace(/^live\./, '');
    const p = (index.projects || []).find(x => x && blocked.has(String(x.id)) && Array.isArray(x.cutoffs) && x.cutoffs.some(c => String(c.id) === cid));
    if (p) return String(p.id);
  }
  return null;
}

function hideProjects(data, blocked) {
  if (!blocked.size) return data;
  const wrapped = typeof data === 'string';
  let v = data;
  if (wrapped) { try { v = JSON.parse(data); } catch { return data; } }
  if (!v || typeof v !== 'object' || !Array.isArray(v.projects)) return data;
  const next = { ...v, projects: v.projects.filter(p => !p || !blocked.has(String(p.id))) };
  return wrapped ? JSON.stringify(next) : next;
}

async function gate(db, user, orgId, pid) {
  const org = Number(orgId);
  if (!Number.isFinite(org)) return { status: 404 };
  const member = await db.get('SELECT role FROM members WHERE account_id = ? AND user_id = ?', org, user.id);
  if (!member) return { status: 404 };
  const admins = adminsOf();
  const admin = admins.includes(String(user.email || '').toLowerCase());
  const index = await loadIndex(db, org);
  const row = index && Array.isArray(index.projects) ? index.projects.find(p => p && String(p.id) === String(pid)) : null;
  if (row && !(await projectAccess(admins).scope(db, user, org, member.role)).can(row)) return { status: 404 };
  const owner = await db.get("SELECT user_id FROM project_access WHERE account_id = ? AND project_id = ? AND role = 'owner'", org, String(pid));
  const canChange = admin || (owner ? String(owner.user_id) === String(user.id) : member.role === 'owner');
  return { canChange, org };
}

export function createOperator({ db, audit, usage }) {
  const iso = () => new Date().toISOString();
  return {
    // body: { reason, kind?, id? }. Without kind and id: the record list (no payloads). With both: that one record's data.
    async read(user, orgId, body = {}) {
      usage.operator(user);
      const reason = String(body.reason || '').trim();
      if (reason.length < MIN_REASON) throw new HttpError(400, 'Give the reason for this access (at least ' + MIN_REASON + ' characters). It is shown to the organisation.');
      const org = await db.get('SELECT id, name FROM accounts WHERE id = ?', Number(orgId));
      if (!org) throw new HttpError(404, 'Not found.');
      const blocked = await blockedSet(db, org.id);
      const index = blocked.size ? await loadIndex(db, org.id) : null;
      const one = body.kind != null || body.id != null;
      let out;
      if (one) {
        if (String(body.kind) === 'session') throw new HttpError(404, 'Not found.'); // home-hub, owner decision 2026-11-03: chat sessions are private, never readable here
        const r = await db.get('SELECT kind, id, project, data, updated_at FROM records WHERE account_id = ? AND kind = ? AND id = ?', org.id, String(body.kind), String(body.id));
        if (!r) throw new HttpError(404, 'Not found.');
        const hit = blockedProject(r, blocked, index);
        if (hit) {
          await audit.systemAdd(user, org.id, { action: 'operator-access', project: hit, subject: body.kind + '/' + body.id, message: reason.slice(0, 500), result: 'denied' });
          throw new HttpError(403, DENY);
        }
        let data = JSON.parse(r.data);
        if (r.kind === 'project' && String(r.id) === 'index') data = hideProjects(data, blocked);
        out = { org: org.id, record: { kind: r.kind, id: r.id, project: r.project, updated_at: r.updated_at, data } };
      } else {
        const rows = await db.all("SELECT kind, id, project, updated_at FROM records WHERE account_id = ? AND kind <> 'session' ORDER BY kind, id", org.id); // chat sessions stay private
        out = { org: org.id, name: org.name, records: rows.filter(r => !blockedProject(r, blocked, index)).map(r => ({ kind: r.kind, id: r.id, project: r.project, updated_at: r.updated_at })) };
      }
      await audit.systemAdd(user, org.id, { action: 'operator-access', subject: one ? body.kind + '/' + body.id : 'record list', message: reason.slice(0, 500), result: 'read' });
      return out;
    },
    async supportGet(user, orgId, pid) {
      const id = String(pid || '');
      if (!/^[\w-]{1,80}$/.test(id) || id === 'index') throw new HttpError(400, 'That project id is not valid.');
      const g = await gate(db, user, orgId, id);
      if (g.status) throw new HttpError(g.status, 'Not found.');
      const row = await db.get('SELECT allow_support FROM project_support WHERE account_id = ? AND project_id = ?', g.org, id);
      return { allow: !row || !blockedOf(row.allow_support), canChange: g.canChange };
    },
    async supportSet(user, orgId, pid, body = {}) {
      const id = String(pid || '');
      if (!/^[\w-]{1,80}$/.test(id) || id === 'index') throw new HttpError(400, 'That project id is not valid.');
      if (!body || typeof body.allow !== 'boolean') throw new HttpError(400, 'allow must be true or false.');
      const g = await gate(db, user, orgId, id);
      if (g.status) throw new HttpError(g.status, 'Not found.');
      if (!g.canChange) throw new HttpError(403, 'Only the owner of this project or an admin can change support access.');
      await db.tx(async (t) => {
        await t.lockAccount(g.org);
        await t.run(`INSERT INTO project_support (account_id, project_id, allow_support, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT (account_id, project_id) DO UPDATE SET allow_support = excluded.allow_support, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
        g.org, id, body.allow ? 1 : 0, user.id, iso());
      });
      await audit.systemAdd(user, g.org, { action: 'support-access', project: id, subject: id, result: body.allow ? 'allow' : 'block', message: body.allow ? 'Support staff may open this project.' : 'Support staff may not open this project.' });
      return { project: id, allow: body.allow };
    },
  };
}

export function operatorRoutes(op) {
  return [
    ['POST', /^\/api\/ops\/orgs\/([\w-]+)\/read$/, ({ user, m, body }) => op.read(user, m[1], body), true],
    ['GET', /^\/api\/orgs\/([\w-]+)\/projects\/([\w-]+)\/support$/, ({ user, m }) => op.supportGet(user, m[1], m[2]), true],
    ['PUT', /^\/api\/orgs\/([\w-]+)\/projects\/([\w-]+)\/support$/, ({ user, m, body }) => op.supportSet(user, m[1], m[2], body), true],
  ];
}
