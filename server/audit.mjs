// Audit trail (PRD "Audit Trail"): the organisation's append-only log of what its members did: imports, analysis
// runs, report exports, accepted proposals. POST appends, GET lists; there is no route to edit or delete a row, and
// the audit_log triggers refuse UPDATE and DELETE even from SQL. The user is the signed-in member, taken from the
// session. Entitlement decisions (allow / refuse with the plan) stay in plan_audit (plans.mjs) and are also
// returned by GET /plan. Any member (viewers too) can log what they did and read the trail.
import { HttpError } from './auth.mjs';

const MAX_ROWS = 500;     // rows in one POST (a local log migrating up)
const MAX_DETAIL = 16000; // chars of JSON detail per row
const MAX_TEXT = 500;
const text = (v) => (v == null || v === '' ? null : String(v).slice(0, MAX_TEXT));

export const ACTIONS = ['import', 'dcma', 'parity', 'montecarlo', 'export', 'accept', 'analysis', 'save', 'delete', 'open', 'other'];

export const out = (r) => ({
  id: r.id, at: r.at, user: r.user, action: r.action, project: r.project, version: r.version, subject: r.subject,
  result: r.result, message: r.message, detail: r.detail ? JSON.parse(r.detail) : null, ref: r.ref,
});

export function createAudit({ db, auth, now = () => Date.now(), publish = async () => {} }) {
  const iso = () => new Date(now()).toISOString();
  const member = async (user, orgId) => { if (!(await auth.roleIn(user.id, orgId))) throw new HttpError(404, 'Not found.'); return Number(orgId); };
  // ON CONFLICT DO NOTHING: the same (account, ref) stored before is skipped, and RETURNING id is empty for it
  const insert = `INSERT INTO audit_log (account_id, user_id, "user", action, project, version, subject, result, message, detail, ref, at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id`;
  const append = async (accountId, user, row) => {
    const action = String(row.action || row.kind || '').trim().toLowerCase().replace(/[^a-z0-9_.:-]+/g, '-').slice(0, 40);
    if (!action) throw new HttpError(400, 'Give the action.');
    const result = row.result == null ? null : String(row.result).slice(0, 12);
    // the client's own timestamp (a migrated local row) goes into the detail; the stored time is the server's
    const detail = { ...(row.detail && typeof row.detail === 'object' && !Array.isArray(row.detail) ? row.detail : {}), ...(row.clientAt != null ? { clientAt: row.clientAt } : {}) };
    const json = Object.keys(detail).length ? JSON.stringify(detail) : null;
    if (json && json.length > MAX_DETAIL) throw new HttpError(413, 'Audit detail is too large.');
    const r = await db.get(insert, accountId, user.id, user.email || user.name || String(user.id), action, text(row.project), text(row.version), text(row.subject),
      result, text(row.message), json, row.ref ? String(row.ref).slice(0, 80) : null, iso());
    return r ? Number(r.id) : null; // null: the same ref was stored before
  };
  return {
    // ADM-010: a row in an organisation's trail for someone who is not a member (a PlanLab operator); only operator.mjs calls it
    systemAdd: (user, accountId, row) => append(Number(accountId), user, row),
    // body: one row { action, project?, version?, subject?, result?, message?, detail?, ref? } or { rows: [...] }
    async add(user, orgId, body = {}) {
      const a = await member(user, orgId);
      // FEAT-20: a 'signoff' row is written only by POST /api/orgs/:org/signoff, after the role check; a member cannot post one here
      if ((Array.isArray(body.rows) ? body.rows : [body]).some(r => /^signoff$/i.test(String((r && (r.action || r.kind)) || '').trim()))) throw new HttpError(403, 'A sign-off is recorded through the sign-off route, not posted to the audit trail.');
      if (Array.isArray(body.rows)) {
        if (body.rows.length > MAX_ROWS) throw new HttpError(413, 'At most ' + MAX_ROWS + ' audit rows per request.');
        const ids = [];
        for (const r of body.rows) ids.push(await append(a, user, r || {})); // in order: a bad row stops the batch, earlier rows stay
        if (ids.some(Boolean)) await publish(a, 'audit', { added: ids.filter(Boolean).length }); // COL-001: the members' streams learn of new rows
        return { added: ids.filter(Boolean).length, skipped: ids.filter(x => !x).length };
      }
      const id = await append(a, user, body);
      if (id) await publish(a, 'audit', { added: 1 });
      return { id, added: 1 };
    },
    // newest `limit` rows (default 200), oldest first. Filters: action, project, since (an id: only newer rows).
    async list(user, orgId, { limit, action, project, since } = {}) {
      const a = await member(user, orgId);
      const n = Math.min(Math.max(parseInt(limit, 10) || 200, 1), 1000);
      const where = ['account_id = ?'], args = [a];
      if (action) { where.push('action = ?'); args.push(String(action)); }
      if (project) { where.push('project = ?'); args.push(String(project)); }
      if (since) { where.push('id > ?'); args.push(Number(since) || 0); }
      const rows = (await db.all('SELECT * FROM audit_log WHERE ' + where.join(' AND ') + ' ORDER BY id DESC LIMIT ?', ...args, n)).reverse().map(out);
      const total = (await db.get('SELECT COUNT(*) AS n FROM audit_log WHERE account_id = ?', a)).n;
      return { rows, total: Number(total) };
    },
  };
}

export function auditRoutes(audit) {
  const re = /^\/api\/orgs\/([\w-]+)\/audit$/;
  return [
    ['GET', re, ({ user, m, req }) => { const u = new URL(req.url, 'http://x').searchParams; return audit.list(user, m[1], { limit: u.get('limit'), action: u.get('action'), project: u.get('project'), since: u.get('since') }); }, true],
    ['POST', re, ({ user, m, body }) => audit.add(user, m[1], body), true],
  ];
}
